"""Authentication, first-run setup, password update, and MCP Bearer token endpoints."""
from __future__ import annotations

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import (
    DUMMY_PASSWORD_HASH,
    auth_rate_limiter,
    clear_session_cookie,
    enforce_same_origin,
    get_client_ip,
    is_system_initialized,
    require_user,
    resolve_session_user,
    set_session_cookie,
    setup_lock,
)
from ..config import get_settings
from ..crypto import (
    generate_mcp_token,
    generate_session_token,
    hash_password,
    hash_token,
    needs_rehash,
    verify_password,
)
from ..database import get_session, utc_now
from ..exceptions import ConflictError, NotFoundError, UnauthorizedError, ValidationError
from ..models import ApiToken, User, UserSession
from ..schemas import (
    ApiTokenCreatedResponse,
    ApiTokenCreateInput,
    ApiTokenView,
    AuthStatusResponse,
    ChangePasswordInput,
    LoginInput,
    SetupAdminInput,
    UserView,
)

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
Session = Annotated[AsyncSession, Depends(get_session)]
CurrentUser = Annotated[User, Depends(require_user)]


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store, private"


async def _issue_session(session: AsyncSession, response: Response, request: Request, user_id: int) -> None:
    settings = get_settings()
    raw_token = generate_session_token()
    session.add(
        UserSession(
            token_hash=hash_token(raw_token),
            user_id=user_id,
            expires_at=utc_now() + timedelta(days=settings.session_ttl_days),
        )
    )
    await session.flush()
    set_session_cookie(response, request, raw_token, settings)


@router.get("/status", response_model=AuthStatusResponse)
async def auth_status(request: Request, response: Response, session: Session) -> AuthStatusResponse:
    _no_store(response)
    settings = get_settings()
    initialized = await is_system_initialized(session)
    user = await resolve_session_user(request, session) if initialized else None
    authenticated = user is not None
    return AuthStatusResponse(
        initialized=initialized,
        authenticated=authenticated,
        user=UserView.model_validate(user) if user is not None else None,
        ai_text_enabled=settings.ai_text_configured if authenticated else False,
        ai_vision_enabled=settings.ai_vision_configured if authenticated else False,
        smtp_enabled=settings.smtp_configured if authenticated else False,
        telegram_enabled=settings.telegram_configured if authenticated else False,
    )


@router.post("/setup", response_model=UserView, status_code=201)
async def setup_admin(
    body: SetupAdminInput,
    request: Request,
    response: Response,
    session: Session,
) -> UserView:
    _no_store(response)
    enforce_same_origin(request)
    async with setup_lock:
        if await is_system_initialized(session):
            raise ConflictError("管理员账号已初始化，请直接登录")
        user = User(
            username=body.username.lower(),
            email=body.email or None,
            display_name=body.display_name.strip() or body.username,
            password_hash=hash_password(body.password),
            is_admin=True,
        )
        session.add(user)
        await session.flush()
        await _issue_session(session, response, request, user.id)
        await session.commit()
        await session.refresh(user)
        return UserView.model_validate(user)


@router.post("/login", response_model=UserView)
async def login(
    body: LoginInput,
    request: Request,
    response: Response,
    session: Session,
) -> UserView:
    _no_store(response)
    enforce_same_origin(request)
    settings = get_settings()
    client_ip = get_client_ip(request, settings)
    norm_user = body.username.lower()

    ok_ip, retry_ip = auth_rate_limiter.check(f"login:ip:{client_ip}", limit=30, window_seconds=300)
    if not ok_ip:
        raise HTTPException(
            status_code=429,
            detail="登录尝试过于频繁，请稍后再试",
            headers={"Retry-After": str(max(retry_ip, 1)), "Cache-Control": "no-store, private"},
        )
    ok_pair, retry_pair = auth_rate_limiter.check(f"login:u:{client_ip}:{norm_user}", limit=10, window_seconds=300)
    if not ok_pair:
        raise HTTPException(
            status_code=429,
            detail="登录尝试过于频繁，请稍后再试",
            headers={"Retry-After": str(max(retry_pair, 1)), "Cache-Control": "no-store, private"},
        )

    user = await session.scalar(select(User).where(User.username == norm_user))
    if user is None:
        # Execute a dummy Argon2id verification to equalize response timing.
        verify_password(DUMMY_PASSWORD_HASH, body.password)
        raise UnauthorizedError("账号或密码不正确")
    if not verify_password(user.password_hash, body.password):
        raise UnauthorizedError("账号或密码不正确")
    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(body.password)
    await _issue_session(session, response, request, user.id)
    await session.commit()
    return UserView.model_validate(user)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, session: Session) -> None:
    _no_store(response)
    enforce_same_origin(request)
    settings = get_settings()
    raw_token = request.cookies.get(settings.cookie_name)
    if raw_token:
        await session.execute(delete(UserSession).where(UserSession.token_hash == hash_token(raw_token)))
        await session.commit()
    clear_session_cookie(response, request, settings)


@router.get("/me", response_model=UserView)
async def me(response: Response, user: CurrentUser) -> UserView:
    _no_store(response)
    return UserView.model_validate(user)


@router.post("/password", status_code=204)
async def change_password(
    body: ChangePasswordInput,
    request: Request,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> None:
    _no_store(response)
    ok_pwd, retry_pwd = auth_rate_limiter.check(f"pwd:u:{user.id}", limit=10, window_seconds=300)
    if not ok_pwd:
        raise HTTPException(
            status_code=429,
            detail="密码修改尝试过于频繁，请稍后再试",
            headers={"Retry-After": str(retry_pwd), "Cache-Control": "no-store, private"},
        )
    if not verify_password(user.password_hash, body.current_password):
        raise UnauthorizedError("当前密码不正确")
    user.password_hash = hash_password(body.new_password)
    # Revoke all previous sessions and issue a fresh one for the current client.
    await session.execute(delete(UserSession).where(UserSession.user_id == user.id))
    await _issue_session(session, response, request, user.id)
    await session.commit()


# --- MCP Bearer Token Management ---


@router.get("/tokens", response_model=list[ApiTokenView])
async def list_tokens(response: Response, session: Session, user: CurrentUser) -> list[ApiTokenView]:
    _no_store(response)
    rows = list(
        (
            await session.scalars(
                select(ApiToken)
                .where(ApiToken.user_id == user.id)
                .order_by(ApiToken.created_at.desc(), ApiToken.id.desc())
            )
        ).all()
    )
    return [
        ApiTokenView(
            id=r.id,
            name=r.name,
            token_prefix=r.token_prefix,
            scopes=list(r.scopes_json or ()),
            last_used_at=r.last_used_at,
            expires_at=r.expires_at,
            revoked_at=r.revoked_at,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/tokens", response_model=ApiTokenCreatedResponse, status_code=201)
async def create_token(
    body: ApiTokenCreateInput,
    response: Response,
    session: Session,
    user: CurrentUser,
) -> ApiTokenCreatedResponse:
    _no_store(response)
    active_count = int(
        await session.scalar(
            select(func.count(ApiToken.id)).where(ApiToken.user_id == user.id, ApiToken.revoked_at.is_(None))
        )
        or 0
    )
    if active_count >= 20:
        raise ValidationError("最多同时保留 20 个有效 MCP Token")
    raw_token, prefix = generate_mcp_token()
    unique_scopes = sorted(set(body.scopes))
    expires_at = utc_now() + timedelta(days=body.expires_in_days) if body.expires_in_days else None
    row = ApiToken(
        user_id=user.id,
        name=body.name,
        token_hash=hash_token(raw_token),
        token_prefix=prefix,
        scopes_json=unique_scopes,
        expires_at=expires_at,
    )
    session.add(row)
    await session.flush()
    await session.refresh(row)
    await session.commit()
    return ApiTokenCreatedResponse(
        id=row.id,
        name=row.name,
        token_prefix=row.token_prefix,
        scopes=unique_scopes,
        last_used_at=row.last_used_at,
        expires_at=row.expires_at,
        revoked_at=row.revoked_at,
        created_at=row.created_at,
        token=raw_token,
    )


@router.delete("/tokens/{token_id}", status_code=204)
async def revoke_token(token_id: int, response: Response, session: Session, user: CurrentUser) -> None:
    _no_store(response)
    row = await session.scalar(select(ApiToken).where(ApiToken.id == token_id, ApiToken.user_id == user.id))
    if row is None:
        raise NotFoundError("Token 不存在")
    if row.revoked_at is None:
        row.revoked_at = utc_now()
        await session.commit()
