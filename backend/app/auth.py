"""Local session cookie auth, strict CSRF origin check, rate limiting, and MCP Bearer token auth."""
from __future__ import annotations

import asyncio
from collections import defaultdict, deque
import hmac
import time
from urllib.parse import urlsplit

from fastapi import Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings, get_settings
from .crypto import hash_password, hash_token
from .database import get_session, utc_now
from .exceptions import ForbiddenError, UnauthorizedError
from .models import ApiToken, User, UserSession

setup_lock = asyncio.Lock()

# Precomputed dummy Argon2id hash so non-existent usernames take the same verification time.
DUMMY_PASSWORD_HASH = hash_password("subhub-dummy-timing-shield-not-a-real-password")


class SlidingWindowLimiter:
    """Bounded in-memory sliding-window rate limiter for auth endpoints."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._max_keys = 10_000

    def check(self, key: str, *, limit: int, window_seconds: float) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - window_seconds
        if len(self._buckets) > self._max_keys:
            stale = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
            for k in stale:
                self._buckets.pop(k, None)
        bucket = self._buckets[key]
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
            return False, retry_after
        bucket.append(now)
        return True, 0

    def clear(self) -> None:
        self._buckets.clear()


auth_rate_limiter = SlidingWindowLimiter()


def get_client_ip(request: Request, settings: Settings | None = None) -> str:
    cfg = settings or get_settings()
    if cfg.trust_proxy_headers:
        forwarded_for = (request.headers.get("x-forwarded-for") or "").split(",", 1)[0].strip()
        if forwarded_for:
            return forwarded_for[:64]
    if request.client and request.client.host:
        return request.client.host[:64]
    return "unknown"


def _effective_scheme(request: Request, settings: Settings) -> str:
    if settings.trust_proxy_headers:
        forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",", 1)[0].strip().lower()
        if forwarded_proto in {"http", "https"}:
            return forwarded_proto
    return request.url.scheme.lower()


def _effective_host(request: Request, settings: Settings) -> str:
    if settings.trust_proxy_headers:
        forwarded_host = (request.headers.get("x-forwarded-host") or "").split(",", 1)[0].strip().lower()
        if forwarded_host:
            return forwarded_host
    return (request.headers.get("host") or "").strip().lower()


def is_cookie_secure(request: Request, settings: Settings) -> bool:
    if settings.cookie_secure == "true":
        return True
    if settings.cookie_secure == "false":
        return False
    return _effective_scheme(request, settings) == "https"


def set_session_cookie(response: Response, request: Request, raw_token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.cookie_name,
        value=raw_token,
        httponly=True,
        samesite="lax",
        secure=is_cookie_secure(request, settings),
        path="/",
        max_age=settings.session_ttl_days * 86400,
    )


def clear_session_cookie(response: Response, request: Request, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.cookie_name,
        httponly=True,
        samesite="lax",
        secure=is_cookie_secure(request, settings),
        path="/",
    )


def _normalize_origin(raw: str) -> str | None:
    stripped = raw.strip()
    if not stripped or stripped.lower() == "null":
        return None
    try:
        parsed = urlsplit(stripped)
    except ValueError:
        return None
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return None
    if parsed.username is not None or parsed.password is not None:
        return None
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"


def enforce_same_origin(request: Request) -> None:
    """Fail-closed CSRF protection for any mutating request carrying an Origin header."""
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    if "origin" not in request.headers:
        return
    raw_origin = request.headers.get("origin", "")
    normalized_origin = _normalize_origin(raw_origin)
    if normalized_origin is None:
        raise ForbiddenError("Cross-origin request rejected")

    settings = get_settings()
    allowed: set[str] = set()
    req_scheme = _effective_scheme(request, settings)
    req_host = _effective_host(request, settings)
    if req_scheme in {"http", "https"} and req_host:
        allowed.add(f"{req_scheme}://{req_host}")
    if settings.public_origin.strip():
        pub = _normalize_origin(settings.public_origin.strip())
        if pub is not None:
            allowed.add(pub)
    if normalized_origin not in allowed:
        raise ForbiddenError("Cross-origin request rejected")


async def is_system_initialized(session: AsyncSession) -> bool:
    count = await session.scalar(select(func.count(User.id)))
    return bool(count and count > 0)


async def resolve_session_user(request: Request, session: AsyncSession) -> User | None:
    settings = get_settings()
    raw_token = request.cookies.get(settings.cookie_name)
    if not raw_token or len(raw_token) > 256:
        return None
    token_hash = hash_token(raw_token)
    now = utc_now()
    row = await session.scalar(
        select(UserSession).where(UserSession.token_hash == token_hash, UserSession.expires_at > now)
    )
    if row is None:
        return None
    return await session.get(User, row.user_id)


async def require_user(request: Request, session: AsyncSession = Depends(get_session)) -> User:
    enforce_same_origin(request)
    user = await resolve_session_user(request, session)
    if user is None:
        raise UnauthorizedError("请先登录")
    return user


async def resolve_mcp_bearer_token(request: Request, session: AsyncSession) -> tuple[ApiToken, User]:
    auth_header = (request.headers.get("authorization") or "").strip()
    if not auth_header.lower().startswith("bearer "):
        raise UnauthorizedError("Missing Bearer token")
    raw_token = auth_header[7:].strip()
    if not raw_token or len(raw_token) > 256:
        raise UnauthorizedError("Invalid Bearer token")
    token_hash = hash_token(raw_token)
    now = utc_now()
    token_row = await session.scalar(
        select(ApiToken).where(ApiToken.token_hash == token_hash, ApiToken.revoked_at.is_(None))
    )
    if token_row is None or not hmac.compare_digest(token_row.token_hash, token_hash):
        raise UnauthorizedError("Invalid or revoked MCP token")
    if token_row.expires_at is not None and token_row.expires_at <= now:
        raise UnauthorizedError("MCP token has expired")
    user = await session.get(User, token_row.user_id)
    if user is None:
        raise UnauthorizedError("Token owner no longer exists")
    token_row.last_used_at = now
    await session.flush()
    return token_row, user
