"""Standalone SubHub MCP tool schemas and dispatcher (JSON-RPC 2.0 via /api/v1/mcp)."""
from __future__ import annotations

from collections.abc import Sequence
import csv
from dataclasses import dataclass
from datetime import date
import io
import re
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .exceptions import ForbiddenError, ValidationError
from .models import HubSubscription
from .schemas import Cadence, Category, Currency, EntryInput, Status, validate_safe_billing_account
from .service import apply_entry, build_hub_report, entry_view, local_today

_CREDENTIAL_PATTERN = re.compile(
    r"https?://|@|(?:password|cookie|session|token|验证码|密码)\s*[:：=]",
    re.I,
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SubHubEmptyArgs(_Strict):
    pass


class SubHubListArgs(_Strict):
    status: Literal["active", "upcoming", "expiring", "expired", "paused", "cancelled", "archived"] | None = None
    category: Category | None = None
    expiring_within_days: int | None = Field(default=None, ge=1, le=365, strict=True)


class SubHubExportArgs(_Strict):
    format: Literal["json", "csv"] = "json"
    include_archived: bool = Field(default=False, strict=True)


class SubHubCreateEntryArgs(_Strict):
    title: str = Field(min_length=1, max_length=100)
    plan: str = Field(default="", max_length=100)
    category: Category = "other"
    currency: Currency = "CNY"
    amount_cents: int | None = Field(default=None, strict=True, ge=0, le=100_000_000)
    cadence: Cadence = "monthly"
    starts_on: date | None = None
    expires_on: date | None = None
    auto_renew: bool = Field(default=False, strict=True)
    reminder_days: int = Field(default=7, strict=True, ge=0, le=60)
    reminder_days_list: list[int] | None = Field(default=None, max_length=6)
    status: Status = "active"
    payment_method: str = Field(default="", max_length=40)
    billing_account: str = Field(default="", max_length=120)
    website: str = Field(default="", max_length=500)
    manage_url: str = Field(default="", max_length=500)
    cancel_url: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=1000)

    @field_validator("notes")
    @classmethod
    def no_credentials(cls, value: str) -> str:
        if _CREDENTIAL_PATTERN.search(value):
            raise ValueError("仅提交脱敏备注，不提交凭证、密码或验证链接")
        return value

    @field_validator("billing_account")
    @classmethod
    def safe_account(cls, value: str) -> str:
        return validate_safe_billing_account(value)


@dataclass(frozen=True)
class SubHubMcpContext:
    owner_id: int
    scopes: tuple[str, ...]
    token_id: int


def _has_scope(scopes: Sequence[str], required: str) -> bool:
    return required in scopes


def _require_scope(ctx: SubHubMcpContext, required: str) -> None:
    if not _has_scope(ctx.scopes, required):
        raise ForbiddenError(f"当前 Token 缺少权限：{required}")


def subhub_tool_definitions(scopes: Sequence[str]) -> list[dict[str, Any]]:
    defs: list[dict[str, Any]] = []
    if _has_scope(scopes, "subhub:read"):
        defs.extend([
            {
                "name": "subhub.list_subscriptions",
                "description": "Query personal SubHub subscriptions with optional status, category, or expiring-within-days filters.",
                "inputSchema": SubHubListArgs.model_json_schema(),
            },
            {
                "name": "subhub.cost_summary",
                "description": "Summarize monthly and yearly recurring spend by currency plus upcoming renewal reminders.",
                "inputSchema": SubHubEmptyArgs.model_json_schema(),
            },
            {
                "name": "subhub.export_ledger",
                "description": "Export personal SubHub entries in JSON or formula-safe CSV format (excludes receipt images).",
                "inputSchema": SubHubExportArgs.model_json_schema(),
            },
        ])
    if _has_scope(scopes, "subhub:write"):
        defs.append({
            "name": "subhub.create_entry",
            "description": "Add a new subscription record to the SubHub ledger (masked card digits and non-secret notes only).",
            "inputSchema": SubHubCreateEntryArgs.model_json_schema(),
        })
    return defs


async def _load_hub_rows(session: AsyncSession, owner_id: int) -> list[HubSubscription]:
    return list(
        (
            await session.scalars(
                select(HubSubscription)
                .where(HubSubscription.user_id == owner_id)
                .order_by(HubSubscription.created_at.desc(), HubSubscription.id.desc())
            )
        ).all()
    )


async def _call_list(session: AsyncSession, ctx: SubHubMcpContext, raw: dict[str, Any]) -> dict[str, Any]:
    _require_scope(ctx, "subhub:read")
    args = SubHubListArgs.model_validate(raw)
    report = build_hub_report(await _load_hub_rows(session, ctx.owner_id))
    items = report.entries
    if args.status == "expiring":
        items = [e for e in items if e.effective_status == "active" and e.days_remaining is not None and 0 <= e.days_remaining <= 30]
    elif args.status:
        items = [e for e in items if e.effective_status == args.status]
    if args.category:
        items = [e for e in items if e.category == args.category]
    if args.expiring_within_days is not None:
        items = [
            e for e in items
            if e.effective_status == "active" and e.days_remaining is not None and 0 <= e.days_remaining <= args.expiring_within_days
        ]
    return {
        "today": report.today.isoformat(),
        "total": report.total,
        "filtered_count": len(items),
        "items": [e.model_dump(mode="json", exclude={"screenshot_name", "screenshot_size"}) for e in items],
    }


async def _call_cost_summary(session: AsyncSession, ctx: SubHubMcpContext, raw: dict[str, Any]) -> dict[str, Any]:
    _require_scope(ctx, "subhub:read")
    SubHubEmptyArgs.model_validate(raw)
    report = build_hub_report(await _load_hub_rows(session, ctx.owner_id))
    upcoming = [
        {
            "id": e.id,
            "title": e.title,
            "plan": e.plan,
            "expires_on": e.expires_on.isoformat() if e.expires_on else None,
            "days_remaining": e.days_remaining,
            "amount_cents": e.amount_cents,
            "currency": e.currency,
            "auto_renew": e.auto_renew,
        }
        for e in report.entries
        if e.reminder_due or (e.effective_status == "active" and e.days_remaining is not None and 0 <= e.days_remaining <= 30)
    ]
    return {
        "today": report.today.isoformat(),
        "total": report.total,
        "active": report.active,
        "upcoming": report.upcoming,
        "expiring": report.expiring,
        "expired": report.expired,
        "reminders": report.reminders,
        "budgets": [b.model_dump(mode="json") for b in report.budgets],
        "upcoming_reminders": upcoming[:20],
    }


def _csv_field(value: Any) -> Any:
    if isinstance(value, str) and (
        value.lstrip().startswith(("=", "+", "-", "@", "＝", "＋", "－", "＠"))
        or value.startswith(("\t", "\r", "\n"))
    ):
        return "'" + value
    return value


async def _call_export(session: AsyncSession, ctx: SubHubMcpContext, raw: dict[str, Any]) -> dict[str, Any]:
    _require_scope(ctx, "subhub:read")
    args = SubHubExportArgs.model_validate(raw)
    report = build_hub_report(await _load_hub_rows(session, ctx.owner_id))
    entries = report.entries if args.include_archived else [e for e in report.entries if e.effective_status != "archived"]
    exported = [e.model_dump(mode="json", exclude={"screenshot_name", "screenshot_size"}) for e in entries]
    if args.format == "csv":
        buf = io.StringIO(newline="")
        fields = [
            "id", "title", "plan", "category", "currency", "amount_cents", "cadence",
            "starts_on", "expires_on", "auto_renew", "status", "effective_status",
            "days_remaining", "payment_method", "billing_account", "website", "manage_url", "cancel_url", "notes",
        ]
        writer = csv.DictWriter(buf, fieldnames=fields, quoting=csv.QUOTE_NONNUMERIC)
        writer.writeheader()
        for row in exported:
            writer.writerow({field: _csv_field(row[field]) for field in fields})
        return {"format": "csv", "today": report.today.isoformat(), "count": len(exported), "content": buf.getvalue()}
    return {
        "format": "json",
        "today": report.today.isoformat(),
        "count": len(exported),
        "budgets": [b.model_dump(mode="json") for b in report.budgets],
        "entries": exported,
    }


async def _call_create_entry(session: AsyncSession, ctx: SubHubMcpContext, raw: dict[str, Any]) -> dict[str, Any]:
    _require_scope(ctx, "subhub:write")
    args = SubHubCreateEntryArgs.model_validate(raw)
    entry_input = EntryInput(
        title=args.title,
        plan=args.plan,
        category=args.category,
        currency=args.currency,
        amount_cents=args.amount_cents,
        cadence=args.cadence,
        starts_on=args.starts_on,
        expires_on=args.expires_on,
        auto_renew=args.auto_renew,
        reminder_days=args.reminder_days,
        reminder_days_list=args.reminder_days_list,
        status=args.status,
        payment_method=args.payment_method,
        billing_account=args.billing_account,
        website=args.website,
        manage_url=args.manage_url,
        cancel_url=args.cancel_url,
        notes=args.notes,
    )
    max_entries = get_settings().max_entries_per_user
    count = int(
        await session.scalar(select(func.count(HubSubscription.id)).where(HubSubscription.user_id == ctx.owner_id))
        or 0
    )
    if count >= max_entries:
        raise ValidationError(f"最多管理 {max_entries} 个订阅，请先整理已有记录")
    row = HubSubscription(user_id=ctx.owner_id)
    apply_entry(row, entry_input)
    session.add(row)
    await session.flush()
    await session.refresh(row)
    view = entry_view(row, local_today())
    return {
        "entry": view.model_dump(mode="json", exclude={"screenshot_name", "screenshot_size"}),
    }


_HANDLERS = {
    "subhub.list_subscriptions": _call_list,
    "subhub.cost_summary": _call_cost_summary,
    "subhub.export_ledger": _call_export,
    "subhub.create_entry": _call_create_entry,
}


async def dispatch_subhub_tool(
    session: AsyncSession,
    ctx: SubHubMcpContext,
    tool_name: str,
    raw_args: dict[str, Any],
) -> dict[str, Any]:
    handler = _HANDLERS.get(tool_name)
    if handler is None:
        raise KeyError(f"Unknown SubHub tool: {tool_name}")
    return await handler(session, ctx, raw_args)
