"""Regression tests covering Round-1 L2 security & edge-case findings (P0/P1/P2)."""
from __future__ import annotations

import asyncio
import json
import ssl
from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest

from app.ai_client import openai_chat_completion
from app.auth import auth_rate_limiter
from app.config import Settings, reset_settings_cache
from app.database import get_session_factory
from app.models import UserNotificationPreference
from app.reminders import _resolve_external_channels, _send_webhook_to_endpoint
from app.transports import PinnedEndpoint
from sqlalchemy import select


async def test_origin_null_csrf_and_unauth_status_redaction(
    client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("SUBHUB_SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SUBHUB_SMTP_FROM", "bot@example.com")
    monkeypatch.setenv("SUBHUB_TELEGRAM_BOT_TOKEN", "123456:fake-token")
    monkeypatch.setenv("SUBHUB_AI_BASE_URL", "https://ai.example.com/v1")
    monkeypatch.setenv("SUBHUB_AI_MODEL", "gpt-test")
    reset_settings_cache()

    # Unauthenticated /status must NOT leak configured SMTP/Telegram/AI flags
    st_unauth = (await client.get("/api/v1/auth/status")).json()
    assert st_unauth["smtp_enabled"] is False
    assert st_unauth["telegram_enabled"] is False
    assert st_unauth["ai_text_enabled"] is False
    assert st_unauth["ai_vision_enabled"] is False

    # Origin: null must fail closed with 403 on setup/login/mutations
    r_null = await client.post(
        "/api/v1/auth/setup",
        headers={"Origin": "null"},
        json={"username": "owner", "display_name": "Owner", "password": "StrongPassword!123"},
    )
    assert r_null.status_code == 403

    # Same-origin setup succeeds
    r_ok = await client.post(
        "/api/v1/auth/setup",
        headers={"Origin": "http://testserver"},
        json={"username": "owner", "display_name": "Owner", "password": "StrongPassword!123"},
    )
    assert r_ok.status_code == 201

    # Authenticated /status now shows configured integration readiness
    st_auth = (await client.get("/api/v1/auth/status")).json()
    assert st_auth["smtp_enabled"] is True
    assert st_auth["telegram_enabled"] is True
    assert st_auth["ai_text_enabled"] is True

    # Scheme mismatch against http://testserver is rejected when trust_proxy_headers=False
    r_scheme = await client.post(
        "/api/v1/subscription-hub",
        headers={"Origin": "https://testserver", "X-Forwarded-Proto": "https"},
        json={"title": "Blocked"},
    )
    assert r_scheme.status_code == 403


async def test_login_rate_limit_and_null_byte_path_404(auth_client: httpx.AsyncClient) -> None:
    await auth_client.post("/api/v1/auth/logout")

    statuses = []
    for _ in range(11):
        resp = await auth_client.post(
            "/api/v1/auth/login",
            json={"username": "nonexistent_user", "password": "wrongpassword"},
        )
        statuses.append(resp.status_code)
    assert statuses[:10] == [401] * 10
    assert statuses[10] == 429

    # Null byte in URL path must never cause HTTP 500
    r_nul = await auth_client.get("/foo%00bar")
    assert r_nul.status_code == 404

    # Exhaust IP bucket (30/300s) and confirm new usernames do not allocate login:u: buckets
    for i in range(19):
        resp = await auth_client.post(
            "/api/v1/auth/login",
            json={"username": f"probe_{i % 3}", "password": "wrongpassword"},
        )
        assert resp.status_code in {401, 429}
    before_keys = set(auth_rate_limiter._buckets.keys())
    blocked = await auth_client.post(
        "/api/v1/auth/login",
        json={"username": "should_not_allocate_bucket", "password": "wrongpassword"},
    )
    assert blocked.status_code == 429
    assert not any("should_not_allocate_bucket" in k for k in auth_rate_limiter._buckets.keys())
    assert set(auth_rate_limiter._buckets.keys()) == before_keys


async def test_import_non_finite_amounts_422_and_max_entries_cap(
    auth_client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for bad_price in ("1e309", "inf", "-inf", "nan"):
        payload = json.dumps({"subscriptions": [{"name": "Bad", "currency": "USD", "price": bad_price}]})
        resp = await auth_client.post(
            "/api/v1/subscription-hub/import",
            json={"format": "wallos_json", "content": payload, "dry_run": True},
        )
        assert resp.status_code == 422, f"Expected 422 for {bad_price}, got {resp.status_code}: {resp.text}"

    # Respect SUBHUB_MAX_ENTRIES_PER_USER even if < 200
    monkeypatch.setenv("SUBHUB_MAX_ENTRIES_PER_USER", "1")
    reset_settings_cache()
    payload_two = json.dumps({
        "subscriptions": [
            {"name": "One", "currency": "USD", "price": "5"},
            {"name": "Two", "currency": "USD", "price": "5"},
        ]
    })
    over = await auth_client.post(
        "/api/v1/subscription-hub/import",
        json={"format": "wallos_json", "content": payload_two, "dry_run": True},
    )
    assert over.status_code == 422


def test_resolve_external_channels_no_duplicates_and_no_site_spam() -> None:
    settings_both = Settings(
        smtp_host="smtp.example.com",
        smtp_from="bot@example.com",
        telegram_bot_token="123:tok",
    )
    settings_email_only = Settings(
        smtp_host="smtp.example.com",
        smtp_from="bot@example.com",
    )

    pref_site = SimpleNamespace(
        reminders_enabled=True,
        primary_channel="site",
        fallback_channel="email",
        email_target="a@example.com",
        telegram_chat_id="12345",
    )
    assert _resolve_external_channels(pref_site, settings_both) == []

    pref_email = SimpleNamespace(
        reminders_enabled=True,
        primary_channel="email",
        fallback_channel="site",
        email_target="a@example.com",
        telegram_chat_id="",
    )
    assert _resolve_external_channels(pref_email, settings_email_only) == ["email"]

    pref_tg_fallback = SimpleNamespace(
        reminders_enabled=True,
        primary_channel="telegram",
        fallback_channel="email",
        email_target="a@example.com",
        telegram_chat_id="12345",
    )
    assert _resolve_external_channels(pref_tg_fallback, settings_both) == ["telegram"]
    assert _resolve_external_channels(pref_tg_fallback, settings_email_only) == ["email"]


async def test_webhook_204_no_body_and_secret_not_reused_on_new_url(
    auth_client: httpx.AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 1. RFC 9112: 204 returns ok immediately without attempting to read a body
    async def handler_204(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        await reader.readuntil(b"\r\n\r\n")
        await reader.read(64)
        writer.write(b"HTTP/1.1 204 No Content\r\n\r\n")
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(handler_204, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    orig_open = asyncio.open_connection

    async def plain_open(host, p, **kwargs):
        kwargs.pop("ssl", None)
        kwargs.pop("server_hostname", None)
        return await orig_open(host, p, **kwargs)

    try:
        monkeypatch.setattr(asyncio, "open_connection", plain_open)
        ok, status, reason = await _send_webhook_to_endpoint(
            PinnedEndpoint("hooks.example.com", "/subhub", ("127.0.0.1",)),
            b'{"ping":true}',
            {"Content-Type": "application/json"},
            port=port,
            ssl_context=ssl._create_unverified_context(),
        )
        assert ok is True
        assert status == 204
        assert reason is None
    finally:
        server.close()
        await server.wait_closed()

    # 2. Saving a webhook URL with a secret, then changing URL clears the old secret
    fake_endpoint = PinnedEndpoint("hooks-a.example.com", "/a", ("93.184.216.34",))
    with patch("app.routers.notifications.validate_endpoint", return_value=fake_endpoint):
        saved = await auth_client.put(
            "/api/v1/notifications/preferences",
            json={
                "primary_channel": "site",
                "fallback_channel": "none",
                "reminders_enabled": True,
                "expected_version": 0,
                "webhook_url": "https://hooks-a.example.com/a",
                "webhook_secret": "super-secret-a",
                "webhook_enabled": True,
            },
        )
        assert saved.status_code == 200
        assert saved.json()["webhook_has_secret"] is True

        # Testing a DIFFERENT URL without passing webhook_secret must NOT pass old secret
        seen_secrets: list[str | None] = []

        async def fake_send(url: str, payload: dict, *, secret: str | None = None):
            seen_secrets.append(secret)
            return True, 200, None

        with patch("app.routers.notifications.send_generic_webhook", side_effect=fake_send):
            t_resp = await auth_client.post(
                "/api/v1/notifications/preferences/webhook/test",
                json={"webhook_url": "https://hooks-b.example.com/b"},
            )
            assert t_resp.status_code == 200
            assert seen_secrets == [None]

        # Updating URL without supplying a new secret must clear the old stored secret
        updated = await auth_client.put(
            "/api/v1/notifications/preferences",
            json={
                "primary_channel": "site",
                "fallback_channel": "none",
                "reminders_enabled": True,
                "expected_version": saved.json()["version"],
                "webhook_url": "https://hooks-b.example.com/b",
            },
        )
        assert updated.status_code == 200
        assert updated.json()["webhook_has_secret"] is False

    async with get_session_factory()() as session:
        pref = await session.scalar(select(UserNotificationPreference))
        assert pref is not None
        assert pref.webhook_secret_ciphertext is None


async def test_mcp_body_limit_413_and_ai_invalid_url_safe(auth_client: httpx.AsyncClient) -> None:
    tok = (
        await auth_client.post(
            "/api/v1/auth/tokens",
            json={"name": "BigTest", "scopes": ["subhub:read"]},
        )
    ).json()["token"]

    oversized = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "ping", "pad": "x" * 70_000})
    r_big = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"},
        content=oversized,
    )
    assert r_big.status_code == 413

    # Malformed AI base URL must safely return None without crashing
    res = await openai_chat_completion(
        base_url="not-a-valid-url://[::1",
        api_key="",
        model="demo",
        messages=[{"role": "user", "content": "hi"}],
    )
    assert res is None
