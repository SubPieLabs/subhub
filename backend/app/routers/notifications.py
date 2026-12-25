"""In-app notifications & reminder channel preferences (Site / Email / Telegram / HTTPS Webhook)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Response
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import require_user
from ..config import get_settings
from ..crypto import SensitiveDataDecryptionError, decrypt_string_strict, encrypt_string
from ..database import get_session
from ..exceptions import ConflictError, ValidationError
from ..models import InAppNotification, User, UserNotificationPreference
from ..reminders import send_generic_webhook
from ..schemas import (
    ChannelAvailabilityView,
    FallbackChannel,
    InAppNotificationView,
    MarkNotificationsReadInput,
    NotificationChannelsMap,
    NotificationPreferencesUpdate,
    NotificationPreferencesView,
    PrimaryChannel,
    WebhookTestInput,
    WebhookTestResult,
)
from ..transports import TransportRejected, mask_webhook_url, validate_endpoint

router = APIRouter(prefix="/api/v1/notifications", tags=["notifications"])
Session = Annotated[AsyncSession, Depends(get_session)]
CurrentUser = Annotated[User, Depends(require_user)]


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, private"


def _build_pref_view(pref: UserNotificationPreference | None) -> NotificationPreferencesView:
    settings = get_settings()
    primary = cast(PrimaryChannel, pref.primary_channel if pref else "site")
    fallback = cast(FallbackChannel, pref.fallback_channel if pref else "none")
    reminders_enabled = pref.reminders_enabled if pref else True
    email_target = pref.email_target if pref else ""
    telegram_chat_id = pref.telegram_chat_id if pref else ""
    webhook_enabled = bool(pref.webhook_enabled) if pref else False
    webhook_url = pref.webhook_url if pref else None
    webhook_masked = mask_webhook_url(webhook_url)
    webhook_has_secret = bool(pref and pref.webhook_secret_ciphertext)
    version = pref.version if pref else 0

    site_ch = ChannelAvailabilityView(
        available=True,
        bound=True,
        global_enabled=True,
        label="站内信",
        masked_target="SubHub",
        reason=None,
    )
    email_available = settings.smtp_configured and bool(email_target.strip())
    email_ch = ChannelAvailabilityView(
        available=email_available,
        bound=bool(email_target.strip()),
        global_enabled=settings.smtp_configured,
        label="SMTP 邮件",
        masked_target=email_target.strip() or None,
        reason=None if settings.smtp_configured else "未配置 SUBHUB_SMTP_HOST",
    )
    tg_available = settings.telegram_configured and bool(telegram_chat_id.strip())
    tg_ch = ChannelAvailabilityView(
        available=tg_available,
        bound=bool(telegram_chat_id.strip()),
        global_enabled=settings.telegram_configured,
        label="Telegram Bot",
        masked_target=telegram_chat_id.strip() or None,
        reason=None if settings.telegram_configured else "未配置 SUBHUB_TELEGRAM_BOT_TOKEN",
    )
    wh_ch = ChannelAvailabilityView(
        available=bool(webhook_enabled and webhook_masked),
        bound=bool(webhook_masked),
        global_enabled=True,
        label="HTTPS Webhook",
        masked_target=webhook_masked,
        reason="已保存但未开启开关" if (webhook_masked and not webhook_enabled) else None,
    )

    effective_primary: PrimaryChannel = primary
    fallback_active = False
    fallback_reason: str | None = None
    if primary == "email" and not email_available:
        effective_primary = "site"
        fallback_active = True
        fallback_reason = "SMTP 未配置或未填写接收邮箱，已回落至站内信"
    elif primary == "telegram" and not tg_available:
        if fallback == "email" and email_available:
            effective_primary = "email"
            fallback_active = True
            fallback_reason = "Telegram 未就绪，已回落至邮件"
        else:
            effective_primary = "site"
            fallback_active = True
            fallback_reason = "Telegram 未配置或未填写 Chat ID，已回落至站内信"

    return NotificationPreferencesView(
        primary_channel=primary,
        fallback_channel=fallback,
        reminders_enabled=reminders_enabled,
        email_target=email_target,
        telegram_chat_id=telegram_chat_id,
        version=version,
        effective_primary_channel=effective_primary,
        fallback_active=fallback_active,
        fallback_reason=fallback_reason,
        webhook_enabled=webhook_enabled,
        webhook_masked_url=webhook_masked,
        webhook_has_secret=webhook_has_secret,
        channels=NotificationChannelsMap(site=site_ch, email=email_ch, telegram=tg_ch, webhook=wh_ch),
    )


@router.get("", response_model=list[InAppNotificationView])
async def list_notifications(response: Response, session: Session, user: CurrentUser) -> list[InAppNotificationView]:
    _no_store(response)
    rows = list(
        (
            await session.scalars(
                select(InAppNotification)
                .where(InAppNotification.user_id == user.id)
                .order_by(InAppNotification.created_at.desc(), InAppNotification.id.desc())
                .limit(100)
            )
        ).all()
    )
    return [
        InAppNotificationView(
            id=r.id,
            title=r.title,
            content=r.content,
            is_read=bool(r.is_read),
            meta_data=dict(r.meta_data or {}),
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/read", status_code=204)
async def mark_read(
    body: MarkNotificationsReadInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> None:
    _no_store(response)
    await session.execute(
        update(InAppNotification)
        .where(InAppNotification.user_id == user.id, InAppNotification.id.in_(body.ids))
        .values(is_read=True)
    )
    await session.commit()


@router.delete("", status_code=204)
async def clear_notifications(response: Response, session: Session, user: CurrentUser) -> None:
    _no_store(response)
    await session.execute(delete(InAppNotification).where(InAppNotification.user_id == user.id))
    await session.commit()


@router.get("/preferences", response_model=NotificationPreferencesView)
async def get_preferences(response: Response, session: Session, user: CurrentUser) -> NotificationPreferencesView:
    _no_store(response)
    pref = await session.scalar(
        select(UserNotificationPreference).where(UserNotificationPreference.user_id == user.id)
    )
    return _build_pref_view(pref)


@router.put("/preferences", response_model=NotificationPreferencesView)
async def update_preferences(
    body: NotificationPreferencesUpdate,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> NotificationPreferencesView:
    _no_store(response)
    pref = await session.scalar(
        select(UserNotificationPreference).where(UserNotificationPreference.user_id == user.id)
    )
    current_version = pref.version if pref is not None else 0
    if body.expected_version != current_version:
        raise ConflictError("偏好设置已在别处更新，请刷新后重试")

    if pref is None:
        pref = UserNotificationPreference(user_id=user.id, version=0)
        session.add(pref)

    pref.primary_channel = body.primary_channel
    pref.fallback_channel = body.fallback_channel
    pref.reminders_enabled = body.reminders_enabled
    if body.email_target is not None:
        pref.email_target = body.email_target
    if body.telegram_chat_id is not None:
        pref.telegram_chat_id = body.telegram_chat_id

    if body.clear_webhook:
        pref.webhook_enabled = False
        pref.webhook_url = None
        pref.webhook_secret_ciphertext = None
    else:
        url_changed = False
        if body.webhook_url is not None:
            clean_url = body.webhook_url.strip()
            if not clean_url:
                raise ValidationError("Webhook 地址不能为空（如需移除请点击解绑）")
            try:
                await validate_endpoint(clean_url)
            except TransportRejected as exc:
                raise ValidationError(f"Webhook 地址被拒绝：{exc}") from None
            url_changed = clean_url != (pref.webhook_url or "")
            pref.webhook_url = clean_url
        if body.webhook_secret is not None:
            clean_secret = body.webhook_secret.strip()
            if clean_secret:
                pref.webhook_secret_ciphertext = encrypt_string(clean_secret)
            else:
                pref.webhook_secret_ciphertext = None
        elif url_changed:
            # Never reuse an existing secret when switching to a different Webhook URL.
            pref.webhook_secret_ciphertext = None
        if body.webhook_enabled is not None:
            if body.webhook_enabled and not pref.webhook_url:
                raise ValidationError("启用 Webhook 前请先填写公网 HTTPS 地址")
            pref.webhook_enabled = body.webhook_enabled

    pref.version = current_version + 1
    await session.flush()
    await session.refresh(pref)
    await session.commit()
    return _build_pref_view(pref)


@router.post("/preferences/webhook/test", response_model=WebhookTestResult)
async def test_webhook(
    body: WebhookTestInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> WebhookTestResult:
    _no_store(response)
    pref = await session.scalar(
        select(UserNotificationPreference).where(UserNotificationPreference.user_id == user.id)
    )
    saved_url = (pref.webhook_url if pref else "") or ""
    requested_url = (body.webhook_url or "").strip()
    target_url = requested_url or saved_url
    if not target_url:
        return WebhookTestResult(ok=False, status_code=None, reason="请先填写或保存有效的 HTTPS Webhook 地址")

    is_different_url = bool(requested_url and requested_url != saved_url)
    secret: str | None = (body.webhook_secret or "").strip() or None
    if (
        secret is None
        and not is_different_url
        and pref is not None
        and pref.webhook_secret_ciphertext
    ):
        try:
            secret = decrypt_string_strict(pref.webhook_secret_ciphertext) or None
        except SensitiveDataDecryptionError:
            return WebhookTestResult(ok=False, status_code=None, reason="已保存的签名密钥解密失败，请重新输入")

    ok, status_code, reason = await send_generic_webhook(
        target_url,
        {
            "event": "subhub.webhook.test",
            "summary": "SubHub OSS Webhook 连通测试成功",
            "sent_at": datetime.now(timezone.utc).isoformat(),
        },
        secret=secret,
    )
    return WebhookTestResult(ok=ok, status_code=status_code, reason=reason)
