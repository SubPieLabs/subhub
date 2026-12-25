"""SubHub hourly renewal reminder scheduler & SSRF-hardened generic HTTPS Webhook dispatcher."""
from __future__ import annotations

import asyncio
from datetime import date, datetime, timedelta, timezone
import hashlib
import hmac
import json
import logging
import re
import ssl
import time
from typing import Any
from weakref import WeakKeyDictionary

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .channels import create_in_app_notification, send_email_notification, send_telegram_notification
from .config import Settings, get_settings
from .crypto import SensitiveDataDecryptionError, decrypt_string_strict
from .models import HubSubscription, HubSubscriptionReminderLog, UserNotificationPreference
from .service import effective_reminder_days, local_today
from .transports import (
    MAX_HEADER_BYTES,
    MAX_WEBHOOK_BYTES,
    PinnedEndpoint,
    TransportRejected,
    validate_endpoint,
)

logger = logging.getLogger(__name__)
_MAX_LOOKAHEAD_DAYS = 60
_SCAN_PAGE_SIZE = 200
_MAX_WEBHOOK_RESPONSE_BYTES = 65_536
_WEBHOOK_CONCURRENCY = 8
_WEBHOOK_FLUSH_CHUNK = 20
_MAX_CONNECT_IPS = 4
_STATUS_LINE_RE = re.compile(r"HTTP/1\.[01] ([0-9]{3})(?: .*)?")
_SCAN_LOCKS: WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = WeakKeyDictionary()


def _get_scan_lock() -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    lock = _SCAN_LOCKS.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _SCAN_LOCKS[loop] = lock
    return lock


async def _drain_chunked_body(reader: asyncio.StreamReader, max_bytes: int) -> None:
    total = 0
    while True:
        size_line = await reader.readline()
        if not size_line or len(size_line) > MAX_HEADER_BYTES:
            raise TransportRejected("invalid_chunked_response")
        hex_part = size_line.split(b";", 1)[0].strip()
        if not hex_part:
            raise TransportRejected("invalid_chunked_response")
        try:
            chunk_size = int(hex_part, 16)
        except ValueError:
            raise TransportRejected("invalid_chunked_response") from None
        if chunk_size < 0:
            raise TransportRejected("invalid_chunked_response")
        if chunk_size == 0:
            trailer_bytes = 0
            while True:
                line = await reader.readline()
                if not line:
                    return
                trailer_bytes += len(line)
                if trailer_bytes > MAX_HEADER_BYTES:
                    raise TransportRejected("response_headers_too_large")
                if line in (b"\r\n", b"\n"):
                    return
        total += chunk_size
        if total > max_bytes:
            raise TransportRejected("response_too_large")
        await reader.readexactly(chunk_size)
        crlf = await reader.readexactly(2)
        if crlf != b"\r\n":
            raise TransportRejected("invalid_chunked_response")


async def _send_webhook_to_endpoint(
    endpoint: PinnedEndpoint,
    body: bytes,
    headers: dict[str, str],
    *,
    port: int = 443,
    ssl_context: ssl.SSLContext | None = None,
) -> tuple[bool, int | None, str | None]:
    """Bounded HTTPS/1.1 POST to DNS-pinned public IP(s); supports chunked & multi-value headers."""
    writer = None
    ctx = ssl_context or ssl.create_default_context()
    try:
        async with asyncio.timeout(10):
            reader = None
            last_connect_err: BaseException | None = None
            for ip_addr in endpoint.addresses[:_MAX_CONNECT_IPS]:
                try:
                    reader, writer = await asyncio.open_connection(
                        ip_addr,
                        port,
                        ssl=ctx,
                        server_hostname=endpoint.hostname,
                        limit=MAX_HEADER_BYTES + 1,
                    )
                    break
                except (OSError, TimeoutError) as exc:
                    last_connect_err = exc
                    continue
            if reader is None or writer is None:
                raise TransportRejected("webhook_connect_failed") from last_connect_err

            host = f"[{endpoint.hostname}]" if ":" in endpoint.hostname else endpoint.hostname
            header_lines = [
                f"POST {endpoint.path} HTTP/1.1",
                f"Host: {host}",
                "Connection: close",
                f"Content-Length: {len(body)}",
            ]
            header_lines.extend(f"{name}: {value}" for name, value in headers.items())
            writer.write(("\r\n".join(header_lines) + "\r\n\r\n").encode("ascii") + body)
            await writer.drain()

            raw_headers = await reader.readuntil(b"\r\n\r\n")
            if len(raw_headers) > MAX_HEADER_BYTES:
                return False, None, "response_headers_too_large"
            lines = raw_headers.decode("iso-8859-1").split("\r\n")
            match = _STATUS_LINE_RE.fullmatch(lines[0])
            if not match:
                return False, None, "invalid_http_response"
            status = int(match[1])

            response_headers: dict[str, list[str]] = {}
            for line in lines[1:]:
                if not line:
                    continue
                key, separator, value = line.partition(":")
                if not separator or line[0].isspace():
                    return False, status, "invalid_http_headers"
                response_headers.setdefault(key.lower().strip(), []).append(value.strip())

            if 300 <= status < 400:
                return False, status, "redirect_blocked"

            # RFC 9112: 1xx, 204, and 304 responses must not contain a message body.
            if status < 200 or status == 304:
                return False, status, "webhook_http_error"
            if status == 204:
                return True, status, None

            te_values = ",".join(response_headers.get("transfer-encoding", ())).lower()
            cl_values = response_headers.get("content-length", [])
            if len(set(cl_values)) > 1:
                return False, status, "invalid_http_headers"

            if "chunked" in te_values:
                await _drain_chunked_body(reader, _MAX_WEBHOOK_RESPONSE_BYTES)
            elif cl_values:
                length_text = cl_values[0]
                if not length_text.isdecimal() or int(length_text) > _MAX_WEBHOOK_RESPONSE_BYTES:
                    return False, status, "response_too_large"
                await reader.readexactly(int(length_text))
            else:
                total = 0
                while chunk := await reader.read(min(4096, _MAX_WEBHOOK_RESPONSE_BYTES + 1 - total)):
                    total += len(chunk)
                    if total > _MAX_WEBHOOK_RESPONSE_BYTES:
                        return False, status, "response_too_large"

            if not 200 <= status < 300:
                return False, status, "webhook_http_error"
            return True, status, None
    except TransportRejected as exc:
        return False, None, str(exc)[:120]
    except (OSError, TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError):
        return False, None, "webhook_transport_failed"
    finally:
        if writer is not None:
            writer.close()
            try:
                async with asyncio.timeout(1):
                    await writer.wait_closed()
            except (OSError, TimeoutError):
                pass


async def send_generic_webhook(
    url: str,
    payload: dict[str, Any],
    *,
    secret: str | None = None,
) -> tuple[bool, int | None, str | None]:
    """Send a bounded JSON POST to a validated public HTTPS 443 endpoint with optional HMAC-SHA256."""
    try:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    except (TypeError, ValueError):
        return False, None, "invalid_payload"
    if len(body) > MAX_WEBHOOK_BYTES:
        return False, None, "payload_too_large"

    headers: dict[str, str] = {
        "Content-Type": "application/json",
        "User-Agent": "SubHub-OSS-Webhook/1.0",
    }
    clean_secret = (secret or "").strip()
    if clean_secret:
        ts = str(int(time.time()))
        signed_msg = f"{ts}.".encode("ascii") + body
        sig = hmac.new(clean_secret.encode("utf-8"), signed_msg, hashlib.sha256).hexdigest()
        headers["X-SubHub-Timestamp"] = ts
        headers["X-SubHub-Signature"] = f"v1={sig}"

    try:
        endpoint = await validate_endpoint(url)
    except TransportRejected as exc:
        return False, None, str(exc)[:120]
    except Exception:
        logger.warning("SubHub webhook validation failure")
        return False, None, "webhook_validation_error"

    return await _send_webhook_to_endpoint(endpoint, body, headers)


def _build_reminder_summary(sub: HubSubscription, days_remaining: int) -> str:
    label = f"{sub.title}（{sub.plan}）" if (sub.plan or "").strip() else sub.title
    when = "今日到期" if days_remaining == 0 else f"将在 {days_remaining} 天后到期"
    exp = sub.expires_on.isoformat() if sub.expires_on else ""
    parts = [f"订阅「{label}」{when}（{exp}）"]
    if sub.auto_renew:
        parts.append("已开启自动续费，请核对扣款余额或及时取消")
    else:
        parts.append("未开启自动续费，如需续期请提前处理")
    return "，".join(parts) + "。"


def _resolve_external_channels(
    pref: UserNotificationPreference | None,
    settings: Settings,
) -> list[str]:
    """Return at most one external channel (primary, or fallback when primary is unavailable)."""
    if pref is None or not pref.reminders_enabled:
        return []
    email_ready = settings.smtp_configured and bool(pref.email_target.strip())
    tg_ready = settings.telegram_configured and bool(pref.telegram_chat_id.strip())
    if pref.primary_channel == "site":
        return []
    if pref.primary_channel == "email":
        return ["email"] if email_ready else []
    if pref.primary_channel == "telegram":
        if tg_ready:
            return ["telegram"]
        if pref.fallback_channel == "email" and email_ready:
            return ["email"]
    return []


async def _record_log_safe(
    session: AsyncSession,
    *,
    user_id: int,
    subscription_id: int,
    subscription_title: str,
    expires_on: date,
    reminder_day: int,
    channel: str,
    status: str,
    failure_reason: str | None = None,
) -> bool:
    log_row = HubSubscriptionReminderLog(
        user_id=user_id,
        subscription_id=subscription_id,
        subscription_title=subscription_title[:100],
        expires_on=expires_on,
        reminder_day=reminder_day,
        channel=channel,
        status=status,
        failure_reason=failure_reason[:160] if failure_reason else None,
    )
    try:
        async with session.begin_nested():
            session.add(log_row)
            await session.flush()
        return True
    except IntegrityError:
        return False


async def _dispatch_webhook_chunk(
    session_factory: async_sessionmaker[AsyncSession],
    chunk: list[dict[str, Any]],
    stats: dict[str, int],
) -> None:
    sem = asyncio.Semaphore(_WEBHOOK_CONCURRENCY)

    async def _send_one(task: dict[str, Any]) -> tuple[dict[str, Any], bool, str | None]:
        async with sem:
            ok, status_code, reason = await send_generic_webhook(
                task["url"],
                task["payload"],
                secret=task["secret"],
            )
            if not ok and status_code is not None and reason == "webhook_http_error":
                reason = f"http_{status_code}"
            return task, ok, reason

    results = await asyncio.gather(*(_send_one(t) for t in chunk))
    async with session_factory() as log_session:
        for task, ok, reason in results:
            inserted = await _record_log_safe(
                log_session,
                user_id=task["user_id"],
                subscription_id=task["subscription_id"],
                subscription_title=task["subscription_title"],
                expires_on=task["expires_on"],
                reminder_day=task["reminder_day"],
                channel="webhook",
                status="sent" if ok else "failed",
                failure_reason=None if ok else (reason or "webhook_failed"),
            )
            if inserted:
                stats["sent_webhook" if ok else "failed"] += 1
        await log_session.commit()


async def run_subhub_due_reminders(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    today: date | None = None,
    settings: Settings | None = None,
) -> dict[str, int]:
    """Scan active subscriptions and dispatch site / email / telegram / webhook idempotently."""
    async with _get_scan_lock():
        return await _run_subhub_due_reminders_locked(
            session_factory,
            today=today,
            settings=settings,
        )


async def _run_subhub_due_reminders_locked(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    today: date | None = None,
    settings: Settings | None = None,
) -> dict[str, int]:
    cfg = settings or get_settings()
    ref_today = today or local_today()
    horizon = ref_today + timedelta(days=_MAX_LOOKAHEAD_DAYS)
    stats = {
        "scanned": 0,
        "matched": 0,
        "sent_site": 0,
        "sent_email": 0,
        "sent_telegram": 0,
        "sent_webhook": 0,
        "failed": 0,
        "skipped_duplicate": 0,
    }

    webhook_tasks: list[dict[str, Any]] = []
    external_tasks: list[dict[str, Any]] = []
    last_id = 0

    while True:
        async with session_factory() as session:
            rows = list(
                (
                    await session.scalars(
                        select(HubSubscription)
                        .where(
                            HubSubscription.id > last_id,
                            HubSubscription.status == "active",
                            HubSubscription.expires_on.is_not(None),
                            HubSubscription.expires_on >= ref_today,
                            HubSubscription.expires_on <= horizon,
                            or_(
                                HubSubscription.starts_on.is_(None),
                                HubSubscription.starts_on <= ref_today,
                            ),
                        )
                        .order_by(HubSubscription.id.asc())
                        .limit(_SCAN_PAGE_SIZE)
                    )
                ).all()
            )
            if not rows:
                break

            last_id = rows[-1].id
            stats["scanned"] += len(rows)

            due_items: list[tuple[HubSubscription, int]] = []
            for sub in rows:
                if sub.expires_on is None:
                    continue
                remaining = (sub.expires_on - ref_today).days
                if remaining in effective_reminder_days(sub):
                    due_items.append((sub, remaining))

            stats["matched"] += len(due_items)
            if not due_items:
                if len(rows) < _SCAN_PAGE_SIZE:
                    break
                continue

            sub_ids = [sub.id for sub, _ in due_items]
            existing_rows = list(
                (
                    await session.scalars(
                        select(HubSubscriptionReminderLog).where(
                            HubSubscriptionReminderLog.subscription_id.in_(sub_ids),
                            HubSubscriptionReminderLog.expires_on >= ref_today,
                            HubSubscriptionReminderLog.expires_on <= horizon,
                        )
                    )
                ).all()
            )
            logged_keys = {
                (r.user_id, r.subscription_id, r.expires_on, r.reminder_day, r.channel)
                for r in existing_rows
            }

            user_ids = sorted({sub.user_id for sub, _ in due_items})
            prefs_rows = list(
                (
                    await session.scalars(
                        select(UserNotificationPreference).where(
                            UserNotificationPreference.user_id.in_(user_ids)
                        )
                    )
                ).all()
            )
            prefs_by_user = {p.user_id: p for p in prefs_rows}

            for sub, remaining in due_items:
                assert sub.expires_on is not None
                exp = sub.expires_on
                uid = sub.user_id
                pref = prefs_by_user.get(uid)
                opted_out = pref is not None and not pref.reminders_enabled
                summary = _build_reminder_summary(sub, remaining)

                # 1. In-app site notification (or skipped marker when muted)
                if (uid, sub.id, exp, remaining, "site") not in logged_keys:
                    if opted_out:
                        inserted = await _record_log_safe(
                            session,
                            user_id=uid,
                            subscription_id=sub.id,
                            subscription_title=sub.title,
                            expires_on=exp,
                            reminder_day=remaining,
                            channel="site",
                            status="skipped",
                            failure_reason="user_opted_out",
                        )
                        if inserted:
                            logged_keys.add((uid, sub.id, exp, remaining, "site"))
                    else:
                        try:
                            async with session.begin_nested():
                                session.add(
                                    HubSubscriptionReminderLog(
                                        user_id=uid,
                                        subscription_id=sub.id,
                                        subscription_title=sub.title[:100],
                                        expires_on=exp,
                                        reminder_day=remaining,
                                        channel="site",
                                        status="sent",
                                    )
                                )
                                await session.flush()
                                await create_in_app_notification(
                                    session,
                                    user_id=uid,
                                    title=f"到期提醒：{sub.title}",
                                    content=summary,
                                    meta_data={
                                        "subscription_id": sub.id,
                                        "expires_on": exp.isoformat(),
                                        "reminder_day": remaining,
                                    },
                                )
                            logged_keys.add((uid, sub.id, exp, remaining, "site"))
                            stats["sent_site"] += 1
                        except IntegrityError:
                            stats["skipped_duplicate"] += 1
                else:
                    stats["skipped_duplicate"] += 1

                # 2. Optional SMTP email & Telegram Bot (outside DB transaction)
                for ch in _resolve_external_channels(pref, cfg):
                    if (uid, sub.id, exp, remaining, ch) in logged_keys:
                        continue
                    assert pref is not None
                    external_tasks.append({
                        "channel": ch,
                        "user_id": uid,
                        "subscription_id": sub.id,
                        "subscription_title": sub.title,
                        "expires_on": exp,
                        "reminder_day": remaining,
                        "email_target": pref.email_target,
                        "telegram_chat_id": pref.telegram_chat_id,
                        "subject": f"[SubHub] {sub.title} 到期提醒",
                        "summary": summary,
                    })

                # 3. Optional generic HTTPS Webhook (outside DB transaction)
                if (
                    pref is not None
                    and pref.webhook_enabled
                    and pref.webhook_url
                    and not opted_out
                    and (uid, sub.id, exp, remaining, "webhook") not in logged_keys
                ):
                    secret: str | None = None
                    if pref.webhook_secret_ciphertext:
                        try:
                            secret = decrypt_string_strict(pref.webhook_secret_ciphertext) or None
                        except SensitiveDataDecryptionError:
                            logger.error("Webhook secret decryption failed for user_id=%s sub_id=%s", uid, sub.id)
                            inserted = await _record_log_safe(
                                session,
                                user_id=uid,
                                subscription_id=sub.id,
                                subscription_title=sub.title,
                                expires_on=exp,
                                reminder_day=remaining,
                                channel="webhook",
                                status="failed",
                                failure_reason="webhook_secret_decrypt_failed",
                            )
                            if inserted:
                                logged_keys.add((uid, sub.id, exp, remaining, "webhook"))
                                stats["failed"] += 1
                            continue

                    webhook_tasks.append({
                        "user_id": uid,
                        "subscription_id": sub.id,
                        "subscription_title": sub.title,
                        "expires_on": exp,
                        "reminder_day": remaining,
                        "url": pref.webhook_url,
                        "secret": secret,
                        "payload": {
                            "event": "subscription.renewal.due_soon",
                            "subscription_id": sub.id,
                            "title": sub.title,
                            "plan": sub.plan or "",
                            "category": sub.category,
                            "currency": sub.currency,
                            "amount_cents": sub.amount_cents,
                            "cadence": sub.cadence,
                            "expires_on": exp.isoformat(),
                            "days_remaining": remaining,
                            "reminder_day": remaining,
                            "auto_renew": bool(sub.auto_renew),
                            "summary": summary,
                            "sent_at": datetime.now(timezone.utc).isoformat(),
                        },
                    })

            await session.commit()

        if len(rows) < _SCAN_PAGE_SIZE:
            break

    # Dispatch external email / Telegram outside DB transaction
    for task in external_tasks:
        if task["channel"] == "email":
            ok, reason = await send_email_notification(
                cfg,
                to_email=task["email_target"],
                subject=task["subject"],
                body=task["summary"],
            )
            stat_key = "sent_email"
        else:
            ok, reason = await send_telegram_notification(
                cfg,
                chat_id=task["telegram_chat_id"],
                text=f"{task['subject']}\n{task['summary']}",
            )
            stat_key = "sent_telegram"
        async with session_factory() as log_session:
            inserted = await _record_log_safe(
                log_session,
                user_id=task["user_id"],
                subscription_id=task["subscription_id"],
                subscription_title=task["subscription_title"],
                expires_on=task["expires_on"],
                reminder_day=task["reminder_day"],
                channel=task["channel"],
                status="sent" if ok else "failed",
                failure_reason=None if ok else reason,
            )
            await log_session.commit()
            if inserted:
                stats[stat_key if ok else "failed"] += 1

    # Dispatch generic HTTPS webhooks outside DB transaction in bounded chunks
    for start in range(0, len(webhook_tasks), _WEBHOOK_FLUSH_CHUNK):
        await _dispatch_webhook_chunk(session_factory, webhook_tasks[start : start + _WEBHOOK_FLUSH_CHUNK], stats)

    return stats


async def reminder_loop(
    session_factory: async_sessionmaker[AsyncSession],
    interval_seconds: int,
    stop_event: asyncio.Event,
) -> None:
    """In-process background loop executing renewal reminder checks once per interval."""
    while not stop_event.is_set():
        try:
            stats = await run_subhub_due_reminders(session_factory)
            if stats["matched"] > 0:
                logger.info("SubHub reminder scan finished: %s", stats)
        except Exception:
            logger.exception("SubHub reminder scan encountered an unexpected error")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval_seconds)
        except TimeoutError:
            continue
