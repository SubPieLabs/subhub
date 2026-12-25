from __future__ import annotations

import httpx


async def test_offline_quick_parse_and_vision_disabled_503(auth_client: httpx.AsyncClient) -> None:
    resp = await auth_client.post(
        "/api/v1/subscription-hub/quick-parse",
        json={
            "raw_text": "ChatGPT Plus $20/mo 2026-12-30 alice@example.com visa 4242 order#INV-987654",
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["matched_canonical_key"] == "chatgpt"
    assert data["category"] == "ai"
    assert data["currency"] == "USD"
    assert data["amount_cents"] == 2000
    assert data["cadence"] == "monthly"
    assert data["expires_on"] == "2026-12-30"
    assert data["ai_enhanced"] is False
    # PII must be redacted
    assert "alice@example.com" not in data["redacted_snippet"]
    assert "4242" not in data["redacted_snippet"]
    assert "INV-987654" not in data["redacted_snippet"]

    # VPS canonical service detection
    vps = await auth_client.post(
        "/api/v1/subscription-hub/quick-parse",
        json={"raw_text": "Hetzner Cloud €4.50/mo 2027-01-10"},
    )
    assert vps.status_code == 200
    assert vps.json()["category"] == "vps"
    assert vps.json()["currency"] == "EUR"
    assert vps.json()["amount_cents"] == 450

    # Vision endpoint fails cleanly with 503 when unconfigured
    img_resp = await auth_client.post(
        "/api/v1/subscription-hub/quick-parse-image",
        json={"image_data_url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="},
    )
    assert img_resp.status_code == 503

    # Canonical catalog contains 30 seeded services
    cat = await auth_client.get("/api/v1/subscription-hub/canonical-catalog")
    assert cat.status_code == 200
    assert len(cat.json()) >= 30
