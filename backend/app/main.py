"""SubHub OSS FastAPI entrypoint: SQLite WAL, hourly reminders, MCP endpoint & static SPA host."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from sqlalchemy import text

from .config import get_settings
from .crypto import configure_cipher
from .database import create_tables, dispose_database, get_session_factory, init_database
from .exceptions import SubHubError
from .reminders import reminder_loop
from .routers import auth, mcp, notifications, subscriptions
from .service import seed_canonical_services


def _resolve_static_dir() -> Path | None:
    configured = get_settings().static_dir.strip()
    candidates = [Path(configured)] if configured else [
        Path("/app/static"),
        Path(__file__).resolve().parents[2] / "frontend" / "out",
    ]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate.resolve()
    return None


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_cipher(settings.secret_key, settings.data_dir)
    engine, session_factory = init_database(settings.db_path)
    await create_tables(engine)
    async with session_factory() as session:
        await seed_canonical_services(session)

    stop_event = asyncio.Event()
    scheduler_task: asyncio.Task[None] | None = None
    if settings.reminder_interval_seconds > 0:
        scheduler_task = asyncio.create_task(
            reminder_loop(session_factory, settings.reminder_interval_seconds, stop_event),
            name="subhub-reminder-loop",
        )
    app.state.static_dir = _resolve_static_dir()
    try:
        yield
    finally:
        stop_event.set()
        if scheduler_task is not None:
            scheduler_task.cancel()
            with suppress(asyncio.CancelledError):
                await scheduler_task
        await dispose_database()


def create_app() -> FastAPI:
    app = FastAPI(
        title="SubHub OSS",
        version="0.1.0",
        description="Self-hosted personal subscription ledger with multi-level reminders, import/export, BYOK quick-parse, and MCP.",
        lifespan=lifespan,
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        response.headers.setdefault("X-Frame-Options", "DENY")
        return response

    @app.exception_handler(SubHubError)
    async def subhub_error_handler(request: Request, exc: SubHubError) -> JSONResponse:
        del request
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message, "code": exc.code})

    @app.get("/healthz", tags=["system"])
    async def healthz() -> JSONResponse:
        try:
            async with get_session_factory()() as session:
                await session.execute(text("SELECT 1"))
        except Exception:
            return JSONResponse(status_code=503, content={"status": "unhealthy"})
        return JSONResponse(content={"status": "ok", "service": "subhub-oss"})

    app.include_router(auth.router)
    app.include_router(subscriptions.router)
    app.include_router(notifications.router)
    app.include_router(mcp.router)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str) -> Response:
        if full_path.startswith("api/"):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        static_dir: Path | None = getattr(app.state, "static_dir", None)
        if static_dir is None:
            return JSONResponse(
                content={
                    "service": "subhub-oss",
                    "status": "api_only",
                    "message": "Frontend static export not found. Build frontend with NEXT_EXPORT=1 npm run build.",
                }
            )
        if full_path:
            if "\x00" in full_path:
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
            try:
                target = (static_dir / full_path).resolve()
                if target.is_relative_to(static_dir) and target.is_file():
                    return FileResponse(target)
                index_candidate = (static_dir / full_path / "index.html").resolve()
                if index_candidate.is_relative_to(static_dir) and index_candidate.is_file():
                    return FileResponse(index_candidate)
            except (OSError, ValueError):
                return JSONResponse(status_code=404, content={"detail": "Not Found"})
        return FileResponse(static_dir / "index.html")

    return app


app = create_app()
