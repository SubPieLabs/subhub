"""JSON-RPC 2.0 HTTP MCP Endpoint (/api/v1/mcp) with independent Bearer token auth."""
from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request, Response
from pydantic import ValidationError as PydanticValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from ..auth import resolve_mcp_bearer_token
from ..database import get_session
from ..exceptions import ForbiddenError, UnauthorizedError, ValidationError
from ..mcp import SubHubMcpContext, dispatch_subhub_tool, subhub_tool_definitions

router = APIRouter(prefix="/api/v1/mcp", tags=["mcp"])
Session = Annotated[AsyncSession, Depends(get_session)]

_PROTOCOL_VERSION = "2025-03-26"
_MAX_MCP_BODY_BYTES = 65_536


def _rpc_result(req_id: Any, result: Any) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _rpc_error(req_id: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


@router.post("")
async def mcp_endpoint(request: Request, response: Response, session: Session) -> Response:
    response_headers = {"Cache-Control": "no-store, private"}
    try:
        token_row, user = await resolve_mcp_bearer_token(request, session)
    except UnauthorizedError as exc:
        return Response(
            content=json.dumps(_rpc_error(None, -32001, exc.message), ensure_ascii=False),
            status_code=401,
            media_type="application/json",
            headers={**response_headers, "WWW-Authenticate": 'Bearer realm="subhub-mcp"'},
        )

    cl_raw = request.headers.get("content-length")
    if cl_raw and cl_raw.isdecimal() and int(cl_raw) > _MAX_MCP_BODY_BYTES:
        await session.commit()
        return Response(
            content=json.dumps(_rpc_error(None, -32600, "Request payload exceeds 64 KB limit"), ensure_ascii=False),
            status_code=413,
            media_type="application/json",
            headers=response_headers,
        )

    raw_chunks = bytearray()
    async for chunk in request.stream():
        raw_chunks.extend(chunk)
        if len(raw_chunks) > _MAX_MCP_BODY_BYTES:
            await session.commit()
            return Response(
                content=json.dumps(_rpc_error(None, -32600, "Request payload exceeds 64 KB limit"), ensure_ascii=False),
                status_code=413,
                media_type="application/json",
                headers=response_headers,
            )

    try:
        body = json.loads(raw_chunks.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        await session.commit()
        return Response(
            content=json.dumps(_rpc_error(None, -32700, "Parse error"), ensure_ascii=False),
            status_code=400,
            media_type="application/json",
            headers=response_headers,
        )

    if not isinstance(body, dict) or body.get("jsonrpc") != "2.0" or not isinstance(body.get("method"), str):
        await session.commit()
        return Response(
            content=json.dumps(_rpc_error(body.get("id") if isinstance(body, dict) else None, -32600, "Invalid Request"), ensure_ascii=False),
            status_code=400,
            media_type="application/json",
            headers=response_headers,
        )

    req_id = body.get("id")
    method = body["method"]
    params = body.get("params") if isinstance(body.get("params"), dict) else {}
    ctx = SubHubMcpContext(
        owner_id=user.id,
        scopes=tuple(token_row.scopes_json or ()),
        token_id=token_row.id,
    )

    if method == "notifications/initialized":
        await session.commit()
        return Response(status_code=202, headers=response_headers)

    if method == "ping":
        await session.commit()
        return Response(
            content=json.dumps(_rpc_result(req_id, {}), ensure_ascii=False),
            media_type="application/json",
            headers=response_headers,
        )

    if method == "initialize":
        await session.commit()
        return Response(
            content=json.dumps(
                _rpc_result(
                    req_id,
                    {
                        "protocolVersion": _PROTOCOL_VERSION,
                        "capabilities": {"tools": {"listChanged": False}},
                        "serverInfo": {"name": "subhub-oss", "version": "0.1.0"},
                    },
                ),
                ensure_ascii=False,
            ),
            media_type="application/json",
            headers=response_headers,
        )

    if method == "tools/list":
        await session.commit()
        return Response(
            content=json.dumps(_rpc_result(req_id, {"tools": subhub_tool_definitions(ctx.scopes)}), ensure_ascii=False),
            media_type="application/json",
            headers=response_headers,
        )

    if method == "tools/call":
        tool_name = params.get("name")
        arguments = params.get("arguments")
        if not isinstance(tool_name, str) or (arguments is not None and not isinstance(arguments, dict)):
            await session.commit()
            return Response(
                content=json.dumps(_rpc_error(req_id, -32602, "Invalid tool call params"), ensure_ascii=False),
                media_type="application/json",
                headers=response_headers,
            )
        try:
            data = await dispatch_subhub_tool(session, ctx, tool_name, arguments or {})
            await session.commit()
            return Response(
                content=json.dumps(
                    _rpc_result(
                        req_id,
                        {
                            "content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False)}],
                            "structuredContent": data,
                            "isError": False,
                        },
                    ),
                    ensure_ascii=False,
                ),
                media_type="application/json",
                headers=response_headers,
            )
        except KeyError:
            await session.rollback()
            return Response(
                content=json.dumps(_rpc_error(req_id, -32601, f"Unknown tool: {tool_name}"), ensure_ascii=False),
                media_type="application/json",
                headers=response_headers,
            )
        except (ForbiddenError, ValidationError, PydanticValidationError) as exc:
            await session.rollback()
            msg = exc.message if hasattr(exc, "message") else str(exc).splitlines()[0][:240]
            return Response(
                content=json.dumps(
                    _rpc_result(
                        req_id,
                        {"content": [{"type": "text", "text": msg}], "isError": True},
                    ),
                    ensure_ascii=False,
                ),
                media_type="application/json",
                headers=response_headers,
            )

    await session.commit()
    return Response(
        content=json.dumps(_rpc_error(req_id, -32601, f"Method not found: {method}"), ensure_ascii=False),
        media_type="application/json",
        headers=response_headers,
    )
