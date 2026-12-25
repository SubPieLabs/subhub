"""Strict Pydantic V2 boundary schemas for SubHub OSS (zero Bark, extra='forbid')."""
from __future__ import annotations

from datetime import date, datetime
import re
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Currency = Literal["CNY", "USD", "INR", "EUR", "GBP", "JPY", "HKD", "CAD", "AUD", "SGD", "TWD", "KRW", "CHF"]
Cadence = Literal["monthly", "quarterly", "yearly", "one_off"]
Status = Literal["active", "paused", "cancelled", "archived"]
Category = Literal["ai", "video", "music", "tools", "storage", "vps", "domain", "other"]
ReminderChannel = Literal["site", "email", "telegram", "webhook"]
PrimaryChannel = Literal["site", "email", "telegram"]
FallbackChannel = Literal["site", "email", "none"]

_BILLING_ACCOUNT_FORBIDDEN_RE = re.compile(
    r"https?://|\b(?:password|passwd|pwd|passcode|secret|token|api[_\s-]?key|access[_\s-]?key|cookie|session|bearer|totp|seed|private[_\s-]?key)\b"
    r"|\bsk-[A-Za-z0-9_-]{8,}\b"
    r"|(?:密码|口令|密钥|私钥|令牌|验证码|恢复码)\s*[:：=是为]?"
    r"|\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b",
    re.IGNORECASE,
)

_FULL_CARD_DIGITS_RE = re.compile(r"\d{10,}")
_GROUPED_CARD_RE = re.compile(r"(?:\d[\s-]?){12,}")

REDACTION_SENTINELS: tuple[str, ...] = (
    "[screenshot]",
    "[auth]",
    "[email]",
    "[card]",
    "[phone]",
    "[order]",
    "[num]",
    "[redacted]",
)


def validate_safe_billing_account(value: str) -> str:
    if not value:
        return ""
    cleaned = value.strip()
    if len(cleaned) > 120:
        raise ValueError("账单账号备注不能超过 120 个字符")
    if any(ord(ch) < 32 for ch in cleaned):
        raise ValueError("账单账号备注包含无效控制字符")
    if _BILLING_ACCOUNT_FORBIDDEN_RE.search(cleaned):
        raise ValueError("账单账号备注仅可填写邮箱或账号名，严禁包含密码、令牌、Cookie、卡号或验证链接")
    return cleaned


def validate_masked_payment_method(value: str) -> str:
    if not value:
        return ""
    cleaned = value.strip()
    if _FULL_CARD_DIGITS_RE.search(cleaned):
        raise ValueError("出于安全，请勿存储完整银行卡号，仅保留前 4–6 位与后 4 位")
    for match in _GROUPED_CARD_RE.finditer(cleaned):
        if sum(ch.isdigit() for ch in match.group(0)) >= 12:
            raise ValueError("出于安全，请勿存储完整银行卡号，仅保留前 4–6 位与后 4 位")
    return cleaned


def normalize_reminder_days_list(days: list[int] | None) -> list[int]:
    if days is None:
        return []
    if len(days) > 6:
        raise ValueError("多级提醒最多设置 6 个提前天数")
    cleaned: set[int] = set()
    for item in days:
        if type(item) is not int or item < 1 or item > 60:
            raise ValueError("每个提醒天数必须为 1–60 的整数")
        cleaned.add(item)
    return sorted(cleaned, reverse=True)


def validate_safe_http_url(value: str) -> str:
    if not value:
        return value
    parsed = urlsplit(value)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or any(c.isspace() for c in value)
        or "\\" in value
    ):
        raise ValueError("请输入完整的 http 或 https 网站地址")
    return value


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


# --- Ledger Schemas ---


class ScreenshotInput(_Strict):
    filename: str = Field(min_length=1, max_length=128)
    content_base64: str = Field(min_length=1, max_length=6_990_508)


class EntryInput(_Strict):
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
    screenshot: ScreenshotInput | None = None
    remove_screenshot: bool = Field(default=False, strict=True)

    @field_validator("website", "manage_url", "cancel_url")
    @classmethod
    def safe_website(cls, value: str) -> str:
        return validate_safe_http_url(value)

    @field_validator("billing_account")
    @classmethod
    def safe_billing_account(cls, value: str) -> str:
        return validate_safe_billing_account(value)

    @field_validator("payment_method")
    @classmethod
    def safe_payment_method(cls, value: str) -> str:
        return validate_masked_payment_method(value)

    @field_validator("reminder_days_list")
    @classmethod
    def safe_reminder_days_list(cls, value: list[int] | None) -> list[int] | None:
        if value is None:
            return None
        return normalize_reminder_days_list(value)

    @model_validator(mode="after")
    def consistent(self) -> EntryInput:
        if self.starts_on and self.expires_on and self.expires_on < self.starts_on:
            raise ValueError("到期日期不能早于开始日期")
        if self.remove_screenshot and self.screenshot:
            raise ValueError("不能同时移除和上传截图")
        if self.reminder_days_list is not None:
            self.reminder_days = max(self.reminder_days_list) if self.reminder_days_list else 0
        else:
            self.reminder_days_list = [self.reminder_days] if self.reminder_days > 0 else []
        return self


class EntryUpdate(EntryInput):
    version: int = Field(strict=True, ge=1)


class EntryView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    title: str
    plan: str
    category: Category
    currency: Currency
    amount_cents: int | None
    cadence: Cadence
    starts_on: date | None
    expires_on: date | None
    auto_renew: bool
    reminder_days: int
    reminder_days_list: list[int] = Field(default_factory=list)
    status: Status
    payment_method: str
    billing_account: str = ""
    website: str
    manage_url: str = ""
    cancel_url: str = ""
    notes: str
    screenshot_name: str | None
    screenshot_size: int | None
    version: int
    updated_at: datetime
    effective_status: Literal["active", "upcoming", "expired", "paused", "cancelled", "archived"]
    days_remaining: int | None
    reminder_due: bool


class Budget(BaseModel):
    currency: str
    monthly_cents: int
    yearly_cents: int
    recurring_count: int
    missing_amount_count: int


class HubReport(BaseModel):
    today: date
    total: int
    active: int
    upcoming: int
    expiring: int
    expired: int
    reminders: int
    budgets: list[Budget]
    entries: list[EntryView]


class QuickParseInput(_Strict):
    raw_text: str = Field(min_length=2, max_length=2000)


class QuickParseImageInput(_Strict):
    image_data_url: str = Field(min_length=32, max_length=6_000_000)
    note: str = Field(default="", max_length=300)


class QuickParseConfidence(_Strict):
    title: Literal["high", "medium", "low"]
    amount: Literal["high", "medium", "low"]
    cadence: Literal["high", "medium", "low"]
    expires_on: Literal["high", "medium", "low"]


class QuickParseResult(_Strict):
    redacted_snippet: str
    matched_canonical_key: str | None
    matched_service_name: str | None
    title: str
    plan: str
    category: Category
    currency: Currency
    amount_cents: int | None
    cadence: Cadence
    expires_on: date | None
    website: str
    manage_url: str = ""
    billing_account: str = ""
    ai_enhanced: bool = False
    confidence: QuickParseConfidence


class ReminderLogItem(_Strict):
    id: int
    subscription_id: int
    subscription_title: str
    expires_on: date
    reminder_day: int
    channel: ReminderChannel
    status: Literal["sent", "failed", "skipped"]
    failure_reason: str | None = None
    created_at: datetime


class ReminderLogListResponse(_Strict):
    items: list[ReminderLogItem]
    total: int = Field(strict=True)
    page: int = Field(strict=True)
    page_size: int = Field(strict=True)


class SubHubImportInput(_Strict):
    format: Literal["wallos_json", "csv"]
    content: str = Field(min_length=2, max_length=500_000)
    dry_run: bool = Field(default=True, strict=True)
    skip_duplicates: bool = Field(default=True, strict=True)


class SubHubImportItemPreview(_Strict):
    row_index: int
    title: str
    plan: str = ""
    category: Category
    currency: Currency
    amount_cents: int | None
    cadence: Cadence
    expires_on: date | None
    action: Literal["create", "skip_duplicate"]


class SubHubImportError(_Strict):
    row_index: int
    title: str = ""
    reason: str


class SubHubImportResult(_Strict):
    format: Literal["wallos_json", "csv"]
    dry_run: bool
    total_rows: int
    created_count: int
    skipped_duplicate_count: int
    error_count: int
    items: list[SubHubImportItemPreview] = Field(default_factory=list)
    errors: list[SubHubImportError] = Field(default_factory=list)


class CanonicalServiceOut(_Strict):
    key: str
    display_name: str
    category: Category
    default_cadence: Cadence
    website: str
    aliases: list[str]
    is_active: bool = True


# --- Auth & First-Run Setup Schemas ---


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    email: str | None = None
    display_name: str
    is_admin: bool


class AuthStatusResponse(_Strict):
    initialized: bool
    authenticated: bool
    user: UserView | None = None
    ai_text_enabled: bool = False
    ai_vision_enabled: bool = False
    smtp_enabled: bool = False
    telegram_enabled: bool = False


class SetupAdminInput(_Strict):
    username: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9_.@-]+$")
    display_name: str = Field(default="Owner", min_length=1, max_length=64)
    email: str | None = Field(default=None, max_length=255)
    password: str = Field(min_length=8, max_length=128)


class LoginInput(_Strict):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordInput(_Strict):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


# --- MCP Bearer Token Schemas ---


class ApiTokenCreateInput(_Strict):
    name: str = Field(min_length=1, max_length=80)
    scopes: list[Literal["subhub:read", "subhub:write"]] = Field(min_length=1, max_length=2)
    expires_in_days: int | None = Field(default=None, strict=True, ge=1, le=3650)


class ApiTokenView(_Strict):
    id: int
    name: str
    token_prefix: str
    scopes: list[str]
    last_used_at: datetime | None = None
    expires_at: datetime | None = None
    revoked_at: datetime | None = None
    created_at: datetime


class ApiTokenCreatedResponse(ApiTokenView):
    token: str


# --- Notifications & Preferences Schemas ---


class ChannelAvailabilityView(_Strict):
    available: bool
    bound: bool
    global_enabled: bool
    label: str
    masked_target: str | None = None
    reason: str | None = None


class NotificationChannelsMap(_Strict):
    site: ChannelAvailabilityView
    email: ChannelAvailabilityView
    telegram: ChannelAvailabilityView
    webhook: ChannelAvailabilityView


class NotificationPreferencesView(_Strict):
    primary_channel: PrimaryChannel
    fallback_channel: FallbackChannel
    reminders_enabled: bool
    email_target: str = ""
    telegram_chat_id: str = ""
    version: int
    effective_primary_channel: PrimaryChannel
    fallback_active: bool = False
    fallback_reason: str | None = None
    webhook_enabled: bool = False
    webhook_masked_url: str | None = None
    webhook_has_secret: bool = False
    channels: NotificationChannelsMap


class NotificationPreferencesUpdate(_Strict):
    primary_channel: PrimaryChannel = "site"
    fallback_channel: FallbackChannel = "none"
    reminders_enabled: bool = Field(default=True, strict=True)
    email_target: str | None = Field(default=None, max_length=255)
    telegram_chat_id: str | None = Field(default=None, max_length=64)
    expected_version: int = Field(strict=True, ge=0)
    webhook_url: str | None = Field(default=None, max_length=512)
    webhook_enabled: bool | None = Field(default=None, strict=True)
    webhook_secret: str | None = Field(default=None, max_length=256)
    clear_webhook: bool = Field(default=False, strict=True)

    @field_validator("email_target")
    @classmethod
    def check_email(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return value
        if "@" not in value or any(ch.isspace() for ch in value):
            raise ValueError("请输入有效的邮箱地址")
        return value

    @field_validator("telegram_chat_id")
    @classmethod
    def check_chat_id(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return value
        if not re.fullmatch(r"-?[0-9]{4,20}", value):
            raise ValueError("Telegram Chat ID 需为纯数字（支持群组负号开头）")
        return value


class WebhookTestInput(_Strict):
    webhook_url: str | None = Field(default=None, max_length=512)
    webhook_secret: str | None = Field(default=None, max_length=256)


class WebhookTestResult(_Strict):
    ok: bool
    status_code: int | None = None
    reason: str | None = None


class InAppNotificationView(_Strict):
    id: int
    title: str
    content: str
    is_read: bool
    meta_data: dict[str, object] = Field(default_factory=dict)
    created_at: datetime


class MarkNotificationsReadInput(_Strict):
    ids: list[int] = Field(min_length=1, max_length=200)
