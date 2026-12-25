"""Core SubHub ledger service: multi-currency Fraction math, export/import, and canonical seeding."""
from __future__ import annotations

from collections.abc import Sequence
import csv
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fractions import Fraction
import io
import json
from typing import Any, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import ValidationError as PydanticValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .canonical_catalog import CANONICAL_SERVICES, CanonicalService
from .config import get_settings
from .exceptions import ValidationError
from .models import HubSubscription, SubscriptionHubCanonicalService
from .private_images import clean_private_image
from .schemas import Budget, Cadence, Category, Currency, EntryInput, EntryView, HubReport

MAX_IMPORT_ITEMS = 200
_EXPORT_COLUMNS = (
    "title",
    "plan",
    "category",
    "currency",
    "amount_cents",
    "cadence",
    "starts_on",
    "expires_on",
    "auto_renew",
    "reminder_days",
    "reminder_days_list",
    "status",
    "payment_method",
    "billing_account",
    "website",
    "manage_url",
    "cancel_url",
    "notes",
)
_ALLOWED_CATEGORIES = frozenset({"ai", "video", "music", "tools", "storage", "vps", "domain", "other"})
_ALLOWED_CURRENCIES = frozenset({"CNY", "USD", "INR", "EUR", "GBP", "JPY", "HKD", "CAD", "AUD", "SGD", "TWD", "KRW", "CHF"})
_ALLOWED_STATUSES = frozenset({"active", "paused", "cancelled", "archived"})
_CSV_DANGEROUS_PREFIXES = ("=", "+", "-", "@", "＝", "＋", "－", "＠")


def effective_reminder_days(row: HubSubscription) -> list[int]:
    raw_list = row.reminder_days_list
    if isinstance(raw_list, list) and raw_list:
        cleaned = sorted({int(d) for d in raw_list if type(d) is int and 1 <= d <= 60}, reverse=True)
        if cleaned:
            return cleaned
    if isinstance(row.reminder_days, int) and 1 <= row.reminder_days <= 60:
        return [row.reminder_days]
    return []


def apply_entry(row: HubSubscription, body: EntryInput, *, cleaned_screenshot: bytes | None = None) -> None:
    payload = body.model_dump(exclude={"screenshot", "remove_screenshot", "version"})
    if payload.get("reminder_days_list") is None:
        days = int(payload.get("reminder_days") or 0)
        payload["reminder_days_list"] = [days] if days > 0 else []
    for key, value in payload.items():
        setattr(row, key, value)
    if body.remove_screenshot:
        row.screenshot, row.screenshot_name, row.screenshot_size = None, None, None
    if body.screenshot:
        image_bytes = cleaned_screenshot if cleaned_screenshot is not None else clean_private_image(body.screenshot.content_base64)
        row.screenshot = image_bytes
        row.screenshot_name = body.screenshot.filename.rsplit("/", 1)[-1].rsplit("\\", 1)[-1]
        row.screenshot_size = len(image_bytes)


def local_today() -> date:
    tz_name = get_settings().timezone or "Asia/Shanghai"
    try:
        tz = ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        tz = ZoneInfo("UTC")
    return datetime.now(tz).date()


def entry_view(row: HubSubscription, today: date) -> EntryView:
    remaining = (row.expires_on - today).days if row.expires_on else None
    status = row.status
    if status == "active":
        if remaining is not None and remaining < 0:
            status = "expired"
        elif row.starts_on and row.starts_on > today:
            status = "upcoming"
    eff_days = effective_reminder_days(row)
    max_day = max(eff_days) if eff_days else 0
    return EntryView.model_validate({
        "id": row.id,
        "title": row.title,
        "plan": row.plan,
        "category": row.category,
        "currency": row.currency,
        "amount_cents": row.amount_cents,
        "cadence": row.cadence,
        "starts_on": row.starts_on,
        "expires_on": row.expires_on,
        "auto_renew": bool(row.auto_renew),
        "reminder_days": row.reminder_days,
        "reminder_days_list": eff_days,
        "status": row.status,
        "payment_method": row.payment_method,
        "billing_account": row.billing_account or "",
        "website": row.website,
        "manage_url": row.manage_url or "",
        "cancel_url": row.cancel_url or "",
        "notes": row.notes,
        "screenshot_name": row.screenshot_name,
        "screenshot_size": row.screenshot_size,
        "version": row.version,
        "updated_at": row.updated_at,
        "effective_status": status,
        "days_remaining": remaining,
        "reminder_due": status == "active" and max_day > 0 and remaining is not None and 0 <= remaining <= max_day,
    })


def build_hub_report(rows: list[HubSubscription], today: date | None = None) -> HubReport:
    today = today or local_today()
    entries = [entry_view(row, today) for row in rows]
    currency_data: dict[str, dict[str, Any]] = {}
    factors = {"monthly": Fraction(1), "quarterly": Fraction(1, 3), "yearly": Fraction(1, 12)}
    for entry in entries:
        if entry.effective_status != "active" or entry.cadence not in factors:
            continue
        budget = currency_data.setdefault(
            entry.currency,
            {"monthly": Fraction(0), "recurring_count": 0, "missing_amount_count": 0},
        )
        budget["recurring_count"] += 1
        if entry.amount_cents is None:
            budget["missing_amount_count"] += 1
        else:
            budget["monthly"] += entry.amount_cents * factors[entry.cadence]

    def cents(value: Fraction) -> int:
        return (value.numerator * 2 + value.denominator) // (value.denominator * 2)

    return HubReport(
        today=today,
        total=len(entries),
        active=sum(e.effective_status == "active" for e in entries),
        upcoming=sum(e.effective_status == "upcoming" for e in entries),
        expiring=sum(
            e.effective_status == "active" and e.days_remaining is not None and 0 <= e.days_remaining <= 30
            for e in entries
        ),
        expired=sum(e.effective_status == "expired" for e in entries),
        reminders=sum(e.reminder_due for e in entries),
        budgets=[
            Budget(
                currency=currency,
                monthly_cents=cents(b["monthly"]),
                yearly_cents=cents(b["monthly"] * 12),
                recurring_count=b["recurring_count"],
                missing_amount_count=b["missing_amount_count"],
            )
            for currency, b in sorted(currency_data.items(), key=lambda kv: (-kv[1]["recurring_count"], kv[0]))
        ],
        entries=entries,
    )


def _csv_safe_cell(value: Any) -> str:
    text = "" if value is None else str(value)
    if text and (
        text.lstrip().startswith(_CSV_DANGEROUS_PREFIXES)
        or text.startswith(("\t", "\r", "\n"))
    ):
        return f"'{text}"
    return text


def export_entries_json(rows: Sequence[HubSubscription], *, include_archived: bool = False) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for row in rows:
        if not include_archived and row.status == "archived":
            continue
        eff_days = effective_reminder_days(row)
        out.append({
            "title": row.title,
            "plan": row.plan or "",
            "category": row.category,
            "currency": row.currency,
            "amount_cents": row.amount_cents,
            "cadence": row.cadence,
            "starts_on": row.starts_on.isoformat() if row.starts_on else None,
            "expires_on": row.expires_on.isoformat() if row.expires_on else None,
            "auto_renew": bool(row.auto_renew),
            "reminder_days": row.reminder_days,
            "reminder_days_list": eff_days,
            "status": row.status,
            "payment_method": row.payment_method or "",
            "billing_account": row.billing_account or "",
            "website": row.website or "",
            "manage_url": row.manage_url or "",
            "cancel_url": row.cancel_url or "",
            "notes": row.notes or "",
        })
    return out


def export_entries_csv(rows: Sequence[HubSubscription], *, include_archived: bool = False) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(_EXPORT_COLUMNS)
    for item in export_entries_json(rows, include_archived=include_archived):
        row_cells = []
        for col in _EXPORT_COLUMNS:
            val = item[col]
            if col == "reminder_days_list":
                val = ",".join(str(d) for d in val)
            elif col == "auto_renew":
                val = "true" if val else "false"
            row_cells.append(_csv_safe_cell(val))
        writer.writerow(row_cells)
    return buf.getvalue()


def entry_dedup_key(title: str, plan: str, expires_on: date | None, cadence: str) -> tuple[str, str, str, str]:
    return (
        " ".join((title or "").split()).lower(),
        " ".join((plan or "").split()).lower(),
        expires_on.isoformat() if expires_on else "",
        (cadence or "monthly").lower(),
    )


def _normalize_category(raw: Any) -> Category:
    val = str(raw or "").strip().lower()
    if val in _ALLOWED_CATEGORIES:
        return cast(Category, val)
    mapping: dict[str, Category] = {
        "ai": "ai",
        "llm": "ai",
        "streaming": "video",
        "video": "video",
        "media": "video",
        "entertainment": "video",
        "music": "music",
        "audio": "music",
        "software": "tools",
        "productivity": "tools",
        "tools": "tools",
        "work": "tools",
        "cloud": "storage",
        "storage": "storage",
        "backup": "storage",
        "vps": "vps",
        "server": "vps",
        "hosting": "vps",
        "domain": "domain",
        "dns": "domain",
    }
    for token, mapped in mapping.items():
        if token in val:
            return mapped
    return "other"


def _normalize_currency(raw: Any) -> Currency:
    val = str(raw or "").strip().upper()
    if not val:
        return "CNY"
    if val in _ALLOWED_CURRENCIES:
        return cast(Currency, val)
    aliases: dict[str, Currency] = {
        "$": "USD", "US$": "USD", "¥": "CNY", "￥": "CNY",
        "RMB": "CNY", "€": "EUR", "£": "GBP", "HK$": "HKD",
    }
    if val in aliases:
        return aliases[val]
    raise ValueError(f"不支持的币种: {val}")


def _normalize_cadence(raw: Any, frequency: Any = None) -> Cadence:
    val = str(raw or "").strip().lower()
    try:
        freq = int(frequency) if frequency not in (None, "") else 1
    except (TypeError, ValueError):
        freq = 1
    if val in {"monthly", "month", "months", "月付", "月"}:
        return "quarterly" if freq == 3 else ("yearly" if freq == 12 else "monthly")
    if val in {"quarterly", "quarter", "季付", "季"}:
        return "quarterly"
    if val in {"yearly", "annual", "year", "years", "年付", "年"}:
        return "yearly"
    if val in {"one_off", "one_time", "once", "lifetime", "买断", "一次性"}:
        return "one_off"
    return "monthly"


def _parse_iso_date(raw: Any) -> date | None:
    if raw is None:
        return None
    text = str(raw).strip()
    if not text:
        return None
    return date.fromisoformat(text.replace("/", "-")[:10])


def _parse_bool(raw: Any) -> bool:
    if isinstance(raw, bool):
        return raw
    if isinstance(raw, (int, float)):
        return bool(raw)
    return str(raw or "").strip().lower() in {"1", "true", "yes", "y", "是"}


def _parse_reminder_list(raw: Any) -> list[int] | None:
    if raw is None or raw == "":
        return None
    if isinstance(raw, list):
        return [int(x) for x in raw]
    text = str(raw).strip()
    if not text:
        return None
    return [int(p.strip()) for p in text.replace(";", ",").split(",") if p.strip()]


def _parse_amount_cents(row: dict[str, Any]) -> int | None:
    if row.get("amount_cents") not in (None, ""):
        try:
            raw_cents = Decimal(str(row["amount_cents"]).replace(",", "").strip())
        except (InvalidOperation, ValueError, OverflowError) as exc:
            raise ValidationError("金额数值无效") from exc
        if not raw_cents.is_finite() or raw_cents != raw_cents.to_integral_value():
            raise ValidationError("金额分值必须为有限整数")
        if raw_cents < 0 or raw_cents > Decimal(100_000_000):
            raise ValidationError("金额超出允许范围")
        return int(raw_cents)
    raw_price = row.get("price") if row.get("price") not in (None, "") else row.get("amount")
    if raw_price in (None, ""):
        return None
    try:
        dec = Decimal(str(raw_price).replace(",", "").strip())
    except (InvalidOperation, ValueError, OverflowError) as exc:
        raise ValidationError("金额数值无效") from exc
    if not dec.is_finite():
        raise ValidationError("金额必须为有限数值")
    if dec < 0 or dec > Decimal(1_000_000):
        raise ValidationError("金额超出允许范围")
    return int((dec * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def parse_import_rows(fmt: str, content: str) -> tuple[list[tuple[int, EntryInput]], list[dict[str, Any]]]:
    raw_rows: list[dict[str, Any]] = []
    if fmt == "wallos_json":
        try:
            loaded = json.loads(content)
        except ValueError as exc:
            raise ValidationError("JSON 格式无效，请确认文件内容完整") from exc
        if isinstance(loaded, list):
            raw_rows = [r for r in loaded if isinstance(r, dict)]
        elif isinstance(loaded, dict):
            for key in ("subscriptions", "entries", "items"):
                if isinstance(loaded.get(key), list):
                    raw_rows = [r for r in loaded[key] if isinstance(r, dict)]
                    break
            else:
                raise ValidationError("JSON 需为订阅数组，或包含 subscriptions / entries / items 数组字段")
        else:
            raise ValidationError("JSON 顶层格式不支持")
    elif fmt == "csv":
        reader = csv.DictReader(io.StringIO(content.lstrip("\ufeff")))
        if not reader.fieldnames:
            raise ValidationError("CSV 缺少表头")
        for r in reader:
            raw_rows.append({str(k).strip().lower(): v for k, v in r.items() if k is not None})
            if len(raw_rows) > MAX_IMPORT_ITEMS:
                break
    else:
        raise ValidationError("不支持的导入格式")

    if len(raw_rows) > MAX_IMPORT_ITEMS:
        raise ValidationError(f"单次最多导入 {MAX_IMPORT_ITEMS} 条记录（当前 {len(raw_rows)} 条）")
    if not raw_rows:
        return [], []

    parsed: list[tuple[int, EntryInput]] = []
    errors: list[dict[str, Any]] = []
    for idx, raw in enumerate(raw_rows, start=1):
        title = str(raw.get("title") or raw.get("name") or "").strip()
        try:
            status_val = str(raw.get("status") or ("inactive" if raw.get("inactive") is True else "active")).strip().lower()
            if status_val not in _ALLOWED_STATUSES:
                status_val = "paused" if status_val in {"inactive", "disabled"} else "active"
            rem_list = _parse_reminder_list(raw.get("reminder_days_list"))
            rem_days = int(raw["reminder_days"]) if raw.get("reminder_days") not in (None, "") else (
                int(raw["notify_days_before"]) if raw.get("notify_days_before") not in (None, "") else 7
            )
            if rem_days < 0 or rem_days > 60:
                raise ValueError("提醒天数必须为 0–60 的整数")
            payload: dict[str, Any] = {
                "title": title,
                "plan": str(raw.get("plan") or "").strip()[:100],
                "category": _normalize_category(raw.get("category") or raw.get("category_name")),
                "currency": _normalize_currency(raw.get("currency") or raw.get("currency_code")),
                "amount_cents": _parse_amount_cents(raw),
                "cadence": _normalize_cadence(raw.get("cadence") or raw.get("cycle"), raw.get("frequency")),
                "starts_on": _parse_iso_date(raw.get("starts_on") or raw.get("start_date")),
                "expires_on": _parse_iso_date(raw.get("expires_on") or raw.get("next_payment")),
                "auto_renew": _parse_bool(raw.get("auto_renew")),
                "reminder_days": rem_days,
                "reminder_days_list": rem_list,
                "status": status_val,
                "payment_method": str(raw.get("payment_method") or raw.get("payment_method_name") or "").strip()[:40],
                "billing_account": str(raw.get("billing_account") or "").strip()[:120],
                "website": str(raw.get("website") or raw.get("url") or "").strip()[:500],
                "manage_url": str(raw.get("manage_url") or "").strip()[:500],
                "cancel_url": str(raw.get("cancel_url") or "").strip()[:500],
                "notes": str(raw.get("notes") or "").strip()[:1000],
            }
            entry = EntryInput.model_validate(payload)
            parsed.append((idx, entry))
        except (ValueError, TypeError, PydanticValidationError) as exc:
            err_msg = str(exc).splitlines()[0][:160]
            errors.append({"row_index": idx, "title": title[:60], "reason": err_msg})
    return parsed, errors


async def seed_canonical_services(session: AsyncSession) -> None:
    existing_keys = set((await session.scalars(select(SubscriptionHubCanonicalService.key))).all())
    added = 0
    for idx, svc in enumerate(CANONICAL_SERVICES):
        if svc.key in existing_keys:
            continue
        session.add(
            SubscriptionHubCanonicalService(
                key=svc.key,
                display_name=svc.display_name,
                category=svc.category,
                default_cadence=svc.default_cadence,
                website=svc.website,
                aliases_json=list(svc.aliases),
                sort_order=idx,
                is_active=True,
            )
        )
        added += 1
    if added:
        await session.commit()


async def load_canonical_services(session: AsyncSession) -> list[CanonicalService]:
    rows = list(
        (
            await session.scalars(
                select(SubscriptionHubCanonicalService)
                .where(SubscriptionHubCanonicalService.is_active.is_(True))
                .order_by(SubscriptionHubCanonicalService.sort_order.asc(), SubscriptionHubCanonicalService.id.asc())
            )
        ).all()
    )
    if not rows:
        return list(CANONICAL_SERVICES)
    return [
        CanonicalService(
            key=r.key,
            display_name=r.display_name,
            category=cast(Category, r.category),
            default_cadence=cast(Cadence, r.default_cadence),
            website=r.website,
            aliases=tuple(r.aliases_json or ()),
        )
        for r in rows
    ]
