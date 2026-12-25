from __future__ import annotations

import os
from pathlib import Path
from typing import AsyncIterator

import httpx
import pytest
import pytest_asyncio

from app.auth import auth_rate_limiter
from app.config import reset_settings_cache
from app.main import create_app


@pytest_asyncio.fixture
async def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[httpx.AsyncClient]:
    auth_rate_limiter.clear()
    db_file = tmp_path / "test_subhub.db"
    monkeypatch.setenv("SUBHUB_DB_PATH", str(db_file))
    monkeypatch.setenv("SUBHUB_REMINDER_INTERVAL_SECONDS", "0")
    monkeypatch.setenv("SUBHUB_COOKIE_SECURE", "false")
    monkeypatch.delenv("SUBHUB_SECRET_KEY", raising=False)
    monkeypatch.delenv("SUBHUB_AI_BASE_URL", raising=False)
    monkeypatch.delenv("SUBHUB_AI_MODEL", raising=False)
    monkeypatch.delenv("SUBHUB_VISION_MODEL", raising=False)
    monkeypatch.delenv("SUBHUB_SMTP_HOST", raising=False)
    monkeypatch.delenv("SUBHUB_TELEGRAM_BOT_TOKEN", raising=False)
    auth_rate_limiter.clear()
    reset_settings_cache()

    app = create_app()
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            yield ac
    auth_rate_limiter.clear()
    reset_settings_cache()


@pytest_asyncio.fixture
async def auth_client(client: httpx.AsyncClient) -> httpx.AsyncClient:
    resp = await client.post(
        "/api/v1/auth/setup",
        json={
            "username": "owner",
            "display_name": "Owner",
            "password": "StrongPassword!123",
        },
    )
    assert resp.status_code == 201, resp.text
    return client
