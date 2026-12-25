"""Optional notification delivery channels: In-App, SMTP Email, and Telegram Bot (zero Bark)."""
from __future__ import annotations

import asyncio
from email.message import EmailMessage
import logging
import smtplib
import ssl
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .models import InAppNotification

logger = logging.getLogger(__name__)


async def create_in_app_notification(
    session: AsyncSession,
    *,
    user_id: int,
    title: str,
    content: str,
    meta_data: dict[str, Any] | None = None,
) -> InAppNotification:
    row = InAppNotification(
        user_id=user_id,
        title=title[:160],
        content=content,
        is_read=False,
        meta_data=meta_data or {},
    )
    session.add(row)
    await session.flush()
    return row


def _send_smtp_sync(settings: Settings, to_email: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.smtp_from.strip()
    msg["To"] = to_email.strip()
    msg["Subject"] = subject
    msg.set_content(body)

    host = settings.smtp_host.strip()
    port = settings.smtp_port
    context = ssl.create_default_context()
    if settings.smtp_use_ssl:
        with smtplib.SMTP_SSL(host, port, timeout=12, context=context) as smtp:
            if settings.smtp_user.strip():
                smtp.login(settings.smtp_user.strip(), settings.smtp_password)
            smtp.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=12) as smtp:
            smtp.ehlo()
            if settings.smtp_use_tls:
                smtp.starttls(context=context)
                smtp.ehlo()
            if settings.smtp_user.strip():
                smtp.login(settings.smtp_user.strip(), settings.smtp_password)
            smtp.send_message(msg)


async def send_email_notification(
    settings: Settings,
    *,
    to_email: str,
    subject: str,
    body: str,
) -> tuple[bool, str | None]:
    if not settings.smtp_configured:
        return False, "smtp_not_configured"
    if not to_email.strip() or "@" not in to_email:
        return False, "email_target_missing"
    try:
        await asyncio.to_thread(_send_smtp_sync, settings, to_email, subject, body)
        return True, None
    except (smtplib.SMTPException, OSError, TimeoutError) as exc:
        logger.warning("SMTP send failed: %s", type(exc).__name__)
        return False, "smtp_send_failed"


async def send_telegram_notification(
    settings: Settings,
    *,
    chat_id: str,
    text: str,
) -> tuple[bool, str | None]:
    if not settings.telegram_configured:
        return False, "telegram_not_configured"
    if not chat_id.strip():
        return False, "telegram_chat_id_missing"
    token = settings.telegram_bot_token.strip()
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
            resp = await client.post(
                url,
                json={
                    "chat_id": chat_id.strip(),
                    "text": text[:3500],
                    "disable_web_page_preview": True,
                },
            )
            if 200 <= resp.status_code < 300:
                return True, None
            logger.warning("Telegram API returned HTTP %s", resp.status_code)
            return False, f"telegram_http_{resp.status_code}"
    except httpx.HTTPError as exc:
        logger.warning("Telegram request failed: %s", type(exc).__name__)
        return False, "telegram_transport_failed"
