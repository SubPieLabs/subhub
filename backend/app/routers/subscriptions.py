"""SubHub personal subscription ledger REST endpoints."""
from __future__ import annotations

import asyncio
from datetime import date
import json
import logging
from typing import Annotated, Any, Literal, cast

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..ai_client import text_quick_parse_completion, vision_quick_parse_completion
from ..auth import require_user
from ..canonical_catalog import extract_subscription_draft, match_canonical_service, redact_pii
from ..config import get_settings
from ..database import get_session, get_session_factory
from ..exceptions import ConflictError, NotFoundError, ValidationError
from ..models import HubSubscription, HubSubscriptionReminderLog, User
from ..private_images import clean_private_image, prepare_vision_image_data_url
from ..reminders import run_subhub_due_reminders
from ..schemas import (
    CanonicalServiceOut,
    EntryInput,
    EntryUpdate,
    EntryView,
    HubReport,
    QuickParseImageInput,
    QuickParseInput,
    QuickParseResult,
    ReminderChannel,
    ReminderLogItem,
    ReminderLogListResponse,
    SubHubImportError,
    SubHubImportInput,
    SubHubImportItemPreview,
    SubHubImportResult,
    validate_safe_billing_account,
    validate_safe_http_url,
)
from ..service import (
    apply_entry,
    build_hub_report,
    entry_dedup_key,
    entry_view,
    export_entries_csv,
    export_entries_json,
    load_canonical_services,
    local_today,
    parse_import_rows,
)

router = APIRouter(prefix="/api/v1/subscription-hub", tags=["subscription-hub"])
logger = logging.getLogger(__name__)
Session = Annotated[AsyncSession, Depends(get_session)]
CurrentUser = Annotated[User, Depends(require_user)]

_ALLOWED_CATEGORIES = frozenset({"ai", "video", "music", "tools", "storage", "vps", "domain", "other"})
_ALLOWED_CURRENCIES = frozenset({"CNY", "USD", "INR", "EUR", "GBP", "JPY", "HKD", "CAD", "AUD", "SGD", "TWD", "KRW", "CHF"})
_ALLOWED_CADENCES = frozenset({"monthly", "quarterly", "yearly", "one_off"})


def _private(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, private"


async def _own_entry(session: AsyncSession, user_id: int, entry_id: int) -> HubSubscription:
    row = await session.scalar(
        select(HubSubscription).where(HubSubscription.id == entry_id, HubSubscription.user_id == user_id)
    )
    if row is None:
        raise NotFoundError("订阅记录不存在")
    return row


@router.get("", response_model=HubReport)
async def report(response: Response, session: Session, user: CurrentUser) -> HubReport:
    _private(response)
    rows = list(
        (
            await session.scalars(
                select(HubSubscription)
                .where(HubSubscription.user_id == user.id)
                .order_by(HubSubscription.created_at.desc(), HubSubscription.id.desc())
            )
        ).all()
    )
    return build_hub_report(rows)


@router.get("/export")
async def export_subscriptions(
    response: Response,
    session: Session,
    user: CurrentUser,
    format: Literal["json", "csv"] = Query(default="json"),
    include_archived: bool = Query(default=False),
) -> Response:
    _private(response)
    rows = list(
        (
            await session.scalars(
                select(HubSubscription)
                .where(HubSubscription.user_id == user.id)
                .order_by(HubSubscription.created_at.desc(), HubSubscription.id.desc())
            )
        ).all()
    )
    if format == "csv":
        csv_body = export_entries_csv(rows, include_archived=include_archived)
        return Response(
            content="\ufeff" + csv_body,
            media_type="text/csv; charset=utf-8",
            headers={
                "Cache-Control": "no-store, private",
                "X-Content-Type-Options": "nosniff",
                "Content-Disposition": 'attachment; filename="subhub-export.csv"',
            },
        )
    payload = export_entries_json(rows, include_archived=include_archived)
    return Response(
        content=json.dumps({"subscriptions": payload}, ensure_ascii=False, indent=2),
        media_type="application/json; charset=utf-8",
        headers={
            "Cache-Control": "no-store, private",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": 'attachment; filename="subhub-export.json"',
        },
    )


@router.post("/import", response_model=SubHubImportResult)
async def import_subscriptions(
    body: SubHubImportInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> SubHubImportResult:
    _private(response)
    parsed_items, raw_errors = parse_import_rows(body.format, body.content)
    existing_rows = list(
        (await session.scalars(select(HubSubscription).where(HubSubscription.user_id == user.id))).all()
    )
    seen_batch_keys = {entry_dedup_key(r.title, r.plan, r.expires_on, r.cadence) for r in existing_rows}

    items_preview: list[SubHubImportItemPreview] = []
    errors = [SubHubImportError.model_validate(e) for e in raw_errors]
    to_create: list[EntryInput] = []
    skipped_dup = 0

    for row_index, entry in parsed_items:
        dkey = entry_dedup_key(entry.title, entry.plan, entry.expires_on, entry.cadence)
        if body.skip_duplicates and dkey in seen_batch_keys:
            skipped_dup += 1
            items_preview.append(
                SubHubImportItemPreview(
                    row_index=row_index,
                    title=entry.title,
                    plan=entry.plan,
                    category=entry.category,
                    currency=entry.currency,
                    amount_cents=entry.amount_cents,
                    cadence=entry.cadence,
                    expires_on=entry.expires_on,
                    action="skip_duplicate",
                )
            )
            continue
        seen_batch_keys.add(dkey)
        to_create.append(entry)
        items_preview.append(
            SubHubImportItemPreview(
                row_index=row_index,
                title=entry.title,
                plan=entry.plan,
                category=entry.category,
                currency=entry.currency,
                amount_cents=entry.amount_cents,
                cadence=entry.cadence,
                expires_on=entry.expires_on,
                action="create",
            )
        )

    max_entries = get_settings().max_entries_per_user
    if len(existing_rows) + len(to_create) > max_entries:
        raise ValidationError(
            f"导入后总数将超过 {max_entries} 条上限（当前已有 {len(existing_rows)} 条，待新增 {len(to_create)} 条）"
        )

    if not body.dry_run and to_create:
        for entry in to_create:
            row = HubSubscription(user_id=user.id)
            apply_entry(row, entry)
            session.add(row)
        await session.commit()

    return SubHubImportResult(
        format=body.format,
        dry_run=body.dry_run,
        total_rows=len(parsed_items) + len(errors),
        created_count=len(to_create),
        skipped_duplicate_count=skipped_dup,
        error_count=len(errors),
        items=items_preview,
        errors=errors,
    )


@router.get("/reminder-logs", response_model=ReminderLogListResponse)
async def list_reminder_logs(
    response: Response,
    session: Session,
    user: CurrentUser,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ReminderLogListResponse:
    _private(response)
    total = int(
        await session.scalar(
            select(func.count(HubSubscriptionReminderLog.id)).where(
                HubSubscriptionReminderLog.user_id == user.id
            )
        )
        or 0
    )
    rows = list(
        (
            await session.scalars(
                select(HubSubscriptionReminderLog)
                .where(HubSubscriptionReminderLog.user_id == user.id)
                .order_by(HubSubscriptionReminderLog.created_at.desc(), HubSubscriptionReminderLog.id.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        ).all()
    )
    return ReminderLogListResponse(
        items=[
            ReminderLogItem(
                id=r.id,
                subscription_id=r.subscription_id,
                subscription_title=r.subscription_title,
                expires_on=r.expires_on,
                reminder_day=r.reminder_day,
                channel=cast(ReminderChannel, r.channel),
                status=cast(Literal["sent", "failed", "skipped"], r.status),
                failure_reason=r.failure_reason,
                created_at=r.created_at,
            )
            for r in rows
        ],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("/reminders/run-now")
async def run_reminders_now(response: Response, user: CurrentUser) -> dict[str, int]:
    del user
    _private(response)
    return await run_subhub_due_reminders(get_session_factory())


@router.get("/canonical-catalog", response_model=list[CanonicalServiceOut])
async def canonical_catalog(response: Response, session: Session, user: CurrentUser) -> list[CanonicalServiceOut]:
    del user
    _private(response)
    services = await load_canonical_services(session)
    return [
        CanonicalServiceOut(
            key=svc.key,
            display_name=svc.display_name,
            category=svc.category,
            default_cadence=svc.default_cadence,
            website=svc.website,
            aliases=list(svc.aliases),
            is_active=True,
        )
        for svc in services
    ]


def _safe_optional_url(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return ""
    try:
        return validate_safe_http_url(raw.strip())[:500]
    except ValueError:
        return ""


def _safe_optional_billing_account(raw: Any) -> str:
    if not isinstance(raw, str) or not raw.strip():
        return ""
    try:
        return validate_safe_billing_account(raw.strip())
    except ValueError:
        return ""


@router.post("/quick-parse", response_model=QuickParseResult)
async def quick_parse(
    body: QuickParseInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> QuickParseResult:
    del user
    _private(response)
    services = await load_canonical_services(session)
    draft = extract_subscription_draft(body.raw_text, services=services)

    settings = get_settings()
    conf = cast(dict[str, str], draft["confidence"])
    needs_ai = conf.get("title") == "low" or draft.get("amount_cents") is None
    snippet = str(draft.get("redacted_snippet") or "").strip()

    if settings.ai_text_configured and needs_ai and len(snippet) >= 4:
        raw = await text_quick_parse_completion(
            settings,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Parse a redacted personal subscription note into strict JSON with optional keys: "
                        '{"title": str, "plan": str, "category": "ai|video|music|tools|storage|vps|domain|other", '
                        '"currency": "CNY|USD|INR|EUR|GBP|JPY|HKD|CAD|AUD|SGD|TWD|KRW|CHF", "amount_cents": int|null, '
                        '"cadence": "monthly|quarterly|yearly|one_off", "expires_on": "YYYY-MM-DD"|null}. '
                        "Never invent amounts or dates not present in the text."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Known services: {', '.join(s.key for s in services[:30])}\nRedacted text: {snippet[:400]}",
                },
            ],
        )
        if raw:
            try:
                parsed = json.loads(raw)
            except ValueError:
                parsed = None
            if isinstance(parsed, dict):
                merged = dict(draft)
                next_conf = dict(conf)
                enhanced = False
                if conf.get("title") == "low" and isinstance(parsed.get("title"), str) and parsed["title"].strip():
                    merged["title"] = parsed["title"].strip()[:100]
                    next_conf["title"] = "medium"
                    enhanced = True
                if not merged.get("plan") and isinstance(parsed.get("plan"), str) and parsed["plan"].strip():
                    merged["plan"] = parsed["plan"].strip()[:100]
                    enhanced = True
                if merged.get("category") == "other" and parsed.get("category") in _ALLOWED_CATEGORIES:
                    merged["category"] = parsed["category"]
                    enhanced = True
                if parsed.get("currency") in _ALLOWED_CURRENCIES and merged.get("amount_cents") is None:
                    merged["currency"] = parsed["currency"]
                if merged.get("amount_cents") is None and type(parsed.get("amount_cents")) is int:
                    cents = parsed["amount_cents"]
                    if 0 <= cents <= 100_000_000:
                        merged["amount_cents"] = cents
                        next_conf["amount"] = "medium"
                        enhanced = True
                if conf.get("cadence") == "low" and parsed.get("cadence") in _ALLOWED_CADENCES:
                    merged["cadence"] = parsed["cadence"]
                    next_conf["cadence"] = "medium"
                    enhanced = True
                if merged.get("expires_on") is None and isinstance(parsed.get("expires_on"), str):
                    try:
                        merged["expires_on"] = date.fromisoformat(parsed["expires_on"].strip()[:10]).isoformat()
                        next_conf["expires_on"] = "medium"
                        enhanced = True
                    except ValueError:
                        logger.debug("Ignored non-ISO AI expires_on")
                merged["confidence"] = next_conf
                merged["ai_enhanced"] = enhanced
                draft = merged

    return QuickParseResult.model_validate(draft)


@router.post("/quick-parse-image", response_model=QuickParseResult)
async def quick_parse_image(
    body: QuickParseImageInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> QuickParseResult:
    del user
    _private(response)
    settings = get_settings()
    if not settings.ai_vision_configured:
        raise HTTPException(
            status_code=503,
            detail="未配置多模态 AI（SUBHUB_VISION_MODEL），原图已保留作凭证，请手动或使用文本快录",
        )
    services = await load_canonical_services(session)
    try:
        safe_data_url = await asyncio.to_thread(
            prepare_vision_image_data_url,
            body.image_data_url,
            max_side=1280,
            max_raw_bytes=4 * 1024 * 1024,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    clean_note = redact_pii(body.note) if body.note else ""
    raw = await vision_quick_parse_completion(
        settings,
        messages=[
            {
                "role": "system",
                "content": (
                    "Read this subscription billing/receipt screenshot and output strict JSON only with keys: "
                    '{"title": str, "plan": str, "category": "ai|video|music|tools|storage|vps|domain|other", '
                    '"currency": "CNY|USD|INR|EUR|GBP|JPY|HKD|CAD|AUD|SGD|TWD|KRW|CHF", '
                    '"amount_cents": int|null, "cadence": "monthly|quarterly|yearly|one_off", '
                    '"expires_on": "YYYY-MM-DD"|null, "website": str, "manage_url": str, "billing_account": str}. '
                    "Never invent prices or dates not visible in the image. Never output passwords, tokens, cookies, or full card numbers."
                ),
            },
            {
                "role": "user",
                "content": [
                    {
                        "type": "text",
                        "text": f"Known services: {', '.join(s.key for s in services[:30])}\nUser note: {clean_note[:200]}",
                    },
                    {"type": "image_url", "image_url": {"url": safe_data_url}},
                ],
            },
        ],
    )
    if not raw:
        raise HTTPException(status_code=503, detail="多模态识图服务暂不可用，请稍后重试或手动填写")
    try:
        parsed = json.loads(raw)
    except ValueError:
        raise HTTPException(status_code=502, detail="识图返回格式无效，请重试或手动录入") from None
    if not isinstance(parsed, dict):
        raise HTTPException(status_code=502, detail="识图返回格式无效，请重试或手动录入")

    title = str(parsed.get("title") or "").strip()[:100]
    plan = str(parsed.get("plan") or "").strip()[:100]
    website = _safe_optional_url(parsed.get("website"))
    manage_url = _safe_optional_url(parsed.get("manage_url"))
    billing_account = _safe_optional_billing_account(parsed.get("billing_account"))
    matched = match_canonical_service(" ".join(p for p in (title, plan, website, clean_note) if p), services=services)

    if not title and matched:
        title = matched.display_name
    if not title:
        title = "未命名订阅"
    if not website and matched:
        website = matched.website

    raw_cat = str(parsed.get("category") or "").strip().lower()
    category = raw_cat if raw_cat in _ALLOWED_CATEGORIES else (matched.category if matched else "other")
    raw_cur = str(parsed.get("currency") or "").strip().upper()
    currency = raw_cur if raw_cur in _ALLOWED_CURRENCIES else "CNY"
    amount_cents = (
        parsed["amount_cents"]
        if type(parsed.get("amount_cents")) is int and 0 <= parsed["amount_cents"] <= 100_000_000
        else None
    )
    raw_cadence = str(parsed.get("cadence") or "").strip().lower()
    cadence = raw_cadence if raw_cadence in _ALLOWED_CADENCES else (matched.default_cadence if matched else "monthly")
    expires_on: date | None = None
    if isinstance(parsed.get("expires_on"), str) and parsed["expires_on"].strip():
        try:
            expires_on = date.fromisoformat(parsed["expires_on"].strip()[:10])
        except ValueError:
            expires_on = None

    return QuickParseResult.model_validate({
        "redacted_snippet": redact_pii(" ".join(p for p in (title, plan, clean_note) if p))[:300],
        "matched_canonical_key": matched.key if matched else None,
        "matched_service_name": matched.display_name if matched else None,
        "title": title,
        "plan": plan,
        "category": category,
        "currency": currency,
        "amount_cents": amount_cents,
        "cadence": cadence,
        "expires_on": expires_on,
        "website": website,
        "manage_url": manage_url,
        "billing_account": billing_account,
        "ai_enhanced": True,
        "confidence": {
            "title": "high" if matched else ("medium" if title != "未命名订阅" else "low"),
            "amount": "medium" if amount_cents is not None else "low",
            "cadence": "medium" if raw_cadence in _ALLOWED_CADENCES else "low",
            "expires_on": "medium" if expires_on is not None else "low",
        },
    })


@router.post("", response_model=EntryView, status_code=201)
async def create_entry(
    body: EntryInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> EntryView:
    _private(response)
    max_entries = get_settings().max_entries_per_user
    count = int(
        await session.scalar(select(func.count(HubSubscription.id)).where(HubSubscription.user_id == user.id))
        or 0
    )
    if count >= max_entries:
        raise ValidationError(f"最多管理 {max_entries} 个订阅，请先整理已有记录")
    row = HubSubscription(user_id=user.id)
    cleaned_shot = (
        await asyncio.to_thread(clean_private_image, body.screenshot.content_base64)
        if body.screenshot
        else None
    )
    apply_entry(row, body, cleaned_screenshot=cleaned_shot)
    session.add(row)
    await session.flush()
    await session.refresh(row)
    result = entry_view(row, local_today())
    await session.commit()
    return result


@router.put("/{entry_id}", response_model=EntryView)
async def update_entry(
    entry_id: int,
    body: EntryUpdate,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> EntryView:
    _private(response)
    row = await _own_entry(session, user.id, entry_id)
    if row.version != body.version:
        raise ConflictError("记录已更新，请刷新后重新编辑")
    cleaned_shot = (
        await asyncio.to_thread(clean_private_image, body.screenshot.content_base64)
        if body.screenshot
        else None
    )
    apply_entry(row, body, cleaned_screenshot=cleaned_shot)
    row.version += 1
    await session.flush()
    await session.refresh(row)
    result = entry_view(row, local_today())
    await session.commit()
    return result


@router.get("/{entry_id}/screenshot")
async def get_screenshot(entry_id: int, session: Session, user: CurrentUser) -> Response:
    row = await _own_entry(session, user.id, entry_id)
    data = await session.scalar(select(HubSubscription.screenshot).where(HubSubscription.id == row.id))
    if not data:
        raise NotFoundError("截图不存在")
    return Response(
        content=data,
        media_type="image/jpeg",
        headers={"Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/{entry_id}", status_code=204)
async def delete_entry(
    entry_id: int,
    response: Response,
    session: Session,
    user: CurrentUser,
    version: int = Query(ge=1),
) -> None:
    _private(response)
    row = await _own_entry(session, user.id, entry_id)
    if row.version != version:
        raise ConflictError("记录已更新，请刷新后再删除")
    await session.delete(row)
    await session.commit()
