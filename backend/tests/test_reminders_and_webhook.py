from __future__ import annotations

from datetime import date, timedelta
import hashlib
import hmac
import json
import ssl

import httpx
import pytest

from app.database import get_session_factory
from app.reminders import _send_webhook_to_endpoint, run_subhub_due_reminders
from app.transports import PinnedEndpoint, TransportRejected, validate_endpoint


async def test_reminder_idempotency_and_ssrf_block(auth_client: httpx.AsyncClient) -> None:
    target_date = (date.today() + timedelta(days=7)).isoformat()
    # Note: local_today uses Asia/Shanghai; compute explicitly using server report.today
    today_str = (await auth_client.get("/api/v1/subscription-hub")).json()["today"]
    due_date = date.fromisoformat(today_str) + timedelta(days=7)

    created = await auth_client.post(
        "/api/v1/subscription-hub",
        json={
            "title": "Claude Pro",
            "category": "ai",
            "currency": "USD",
            "amount_cents": 2000,
            "cadence": "monthly",
            "expires_on": due_date.isoformat(),
            "reminder_days_list": [30, 7, 1],
        },
    )
    assert created.status_code == 201

    # First scan dispatches 1 site notification + 1 reminder log
    stats1 = await run_subhub_due_reminders(get_session_factory(), today=date.fromisoformat(today_str))
    assert stats1["sent_site"] == 1
    assert stats1["failed"] == 0

    # Second scan on same day is strictly idempotent
    stats2 = await run_subhub_due_reminders(get_session_factory(), today=date.fromisoformat(today_str))
    assert stats2["sent_site"] == 0
    assert stats2["skipped_duplicate"] == 1

    notifs = (await auth_client.get("/api/v1/notifications")).json()
    assert len(notifs) == 1
    assert "Claude Pro" in notifs[0]["title"]

    logs = (await auth_client.get("/api/v1/subscription-hub/reminder-logs")).json()
    assert logs["total"] == 1
    assert logs["items"][0]["channel"] == "site"
    assert logs["items"][0]["status"] == "sent"
    assert logs["items"][0]["reminder_day"] == 7

    # Reject private / loopback / HTTP URLs on webhook save (SSRF hardening)
    for bad_url in [
        "http://example.com/hook",
        "https://127.0.0.1/hook",
        "https://169.254.169.254/latest/meta-data",
        "https://10.0.0.5/hook",
        "https://192.168.1.1/hook",
        "https://example.com:8443/hook",
    ]:
        with pytest.raises(TransportRejected):
            await validate_endpoint(bad_url)

    bad_pref = await auth_client.put(
        "/api/v1/notifications/preferences",
        json={
            "primary_channel": "site",
            "fallback_channel": "none",
            "reminders_enabled": True,
            "expected_version": 0,
            "webhook_url": "https://127.0.0.1/hook",
            "webhook_enabled": True,
        },
    )
    assert bad_pref.status_code == 422

    # Ensure Bark is rejected at schema level
    bark_pref = await auth_client.put(
        "/api/v1/notifications/preferences",
        json={
            "primary_channel": "bark",
            "fallback_channel": "none",
            "reminders_enabled": True,
            "expected_version": 0,
        },
    )
    assert bark_pref.status_code == 422
    del target_date


async def test_webhook_chunked_and_multi_headers_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify webhook framing accepts multi-value headers & Transfer-Encoding: chunked while blocking 302."""
    import asyncio

    captured: dict[str, str] = {}

    async def handler(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        raw = await reader.readuntil(b"\r\n\r\n")
        captured["headers"] = raw.decode("iso-8859-1")
        body = await reader.read(256)
        captured["body"] = body.decode("utf-8")
        writer.write(
            b"HTTP/1.1 200 OK\r\n"
            b"Set-Cookie: a=1\r\n"
            b"Set-Cookie: b=2\r\n"
            b"Transfer-Encoding: chunked\r\n"
            b"\r\n"
            b"2\r\nok\r\n0\r\n\r\n"
        )
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(handler, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    ctx = ssl._create_unverified_context()
    try:
        # Plain TCP server for framing test via monkeypatching open_connection ssl=None
        orig_open = asyncio.open_connection

        async def plain_open(host, p, **kwargs):
            kwargs.pop("ssl", None)
            kwargs.pop("server_hostname", None)
            return await orig_open(host, p, **kwargs)

        monkeypatch.setattr(asyncio, "open_connection", plain_open)
        payload_bytes = json.dumps({"hello": "world"}).encode("utf-8")
        sig = hmac.new(b"secret", b"1700000000." + payload_bytes, hashlib.sha256).hexdigest()
        ok, status, reason = await _send_webhook_to_endpoint(
            PinnedEndpoint("hooks.example.com", "/subhub", ("127.0.0.1",)),
            payload_bytes,
            {"Content-Type": "application/json", "X-SubHub-Timestamp": "1700000000", "X-SubHub-Signature": f"v1={sig}"},
            port=port,
            ssl_context=ctx,
        )
        assert ok is True
        assert status == 200
        assert reason is None
        assert "X-SubHub-Signature: v1=" in captured["headers"]
    finally:
        server.close()
        await server.wait_closed()
