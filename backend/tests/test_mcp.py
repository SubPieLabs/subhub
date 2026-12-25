from __future__ import annotations

import json

import httpx


async def test_mcp_bearer_auth_scopes_and_tools(auth_client: httpx.AsyncClient) -> None:
    # Missing Bearer token returns 401
    r0 = await auth_client.post("/api/v1/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    assert r0.status_code == 401

    # Create read-only token
    ro_tok = await auth_client.post(
        "/api/v1/auth/tokens",
        json={"name": "ReadOnly", "scopes": ["subhub:read"]},
    )
    assert ro_tok.status_code == 201
    ro_secret = ro_tok.json()["token"]
    assert ro_secret.startswith("sh_live_")

    # List tools only exposes read tools
    tl = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {ro_secret}"},
        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
    )
    assert tl.status_code == 200
    names = {t["name"] for t in tl.json()["result"]["tools"]}
    assert names == {"subhub.list_subscriptions", "subhub.cost_summary", "subhub.export_ledger"}

    # Attempting write tool with read-only token fails cleanly
    deny = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {ro_secret}"},
        json={
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "subhub.create_entry", "arguments": {"title": "Denied"}},
        },
    )
    assert deny.status_code == 200
    assert deny.json()["result"]["isError"] is True

    # Create read+write token
    rw_tok = await auth_client.post(
        "/api/v1/auth/tokens",
        json={"name": "Cursor", "scopes": ["subhub:read", "subhub:write"]},
    )
    assert rw_tok.status_code == 201
    rw_secret = rw_tok.json()["token"]
    rw_id = rw_tok.json()["id"]

    # Create entry via MCP
    create = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {rw_secret}"},
        json={
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {
                "name": "subhub.create_entry",
                "arguments": {
                    "title": "Cursor Pro",
                    "category": "ai",
                    "currency": "USD",
                    "amount_cents": 2000,
                    "cadence": "monthly",
                },
            },
        },
    )
    assert create.status_code == 200
    assert create.json()["result"]["isError"] is False

    summary = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {rw_secret}"},
        json={
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {"name": "subhub.cost_summary", "arguments": {}},
        },
    )
    assert summary.status_code == 200
    parsed = json.loads(summary.json()["result"]["content"][0]["text"])
    assert parsed["total"] == 1
    assert parsed["budgets"][0]["monthly_cents"] == 2000

    # Revoke token immediately blocks subsequent calls
    rev = await auth_client.delete(f"/api/v1/auth/tokens/{rw_id}")
    assert rev.status_code == 204
    blocked = await auth_client.post(
        "/api/v1/mcp",
        headers={"Authorization": f"Bearer {rw_secret}"},
        json={"jsonrpc": "2.0", "id": 6, "method": "ping"},
    )
    assert blocked.status_code == 401
