from __future__ import annotations

import httpx


async def test_healthz_and_first_run_setup(client: httpx.AsyncClient) -> None:
    hz = await client.get("/healthz")
    assert hz.status_code == 200
    assert hz.json()["status"] == "ok"

    st0 = await client.get("/api/v1/auth/status")
    assert st0.status_code == 200
    assert st0.json()["initialized"] is False
    assert st0.json()["authenticated"] is False

    # Protected routes reject unauthenticated access
    unauth = await client.get("/api/v1/subscription-hub")
    assert unauth.status_code == 401

    # First-run setup creates admin & sets HttpOnly cookie
    created = await client.post(
        "/api/v1/auth/setup",
        json={"username": "AdminUser", "display_name": "Boss", "password": "MySecretPassword123"},
    )
    assert created.status_code == 201
    assert created.json()["username"] == "adminuser"
    assert "httponly" in created.headers.get("set-cookie", "").lower()

    # Second setup must fail closed with 409
    dup = await client.post(
        "/api/v1/auth/setup",
        json={"username": "hacker", "display_name": "Eve", "password": "AnotherPassword123"},
    )
    assert dup.status_code == 409

    # Cross-origin mutation rejected
    csrf = await client.post(
        "/api/v1/subscription-hub",
        headers={"Origin": "https://evil.example"},
        json={"title": "Blocked"},
    )
    assert csrf.status_code == 403

    # Logout and re-login
    out = await client.post("/api/v1/auth/logout")
    assert out.status_code == 204
    assert (await client.get("/api/v1/auth/me")).status_code == 401

    bad = await client.post("/api/v1/auth/login", json={"username": "adminuser", "password": "wrong"})
    assert bad.status_code == 401

    good = await client.post("/api/v1/auth/login", json={"username": "adminuser", "password": "MySecretPassword123"})
    assert good.status_code == 200

    # Password change works and keeps caller authenticated
    ch = await client.post(
        "/api/v1/auth/password",
        json={"current_password": "MySecretPassword123", "new_password": "BrandNewPassword456"},
    )
    assert ch.status_code == 204
    assert (await client.get("/api/v1/auth/me")).status_code == 200
