from __future__ import annotations

import base64
from io import BytesIO

import httpx
from PIL import Image


def _make_png_b64() -> str:
    img = Image.new("RGB", (32, 32), color=(16, 185, 129))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


async def test_crud_validation_receipt_and_budgets(auth_client: httpx.AsyncClient) -> None:
    # Reject secret in billing_account
    bad_acct = await auth_client.post(
        "/api/v1/subscription-hub",
        json={"title": "ChatGPT", "billing_account": "password=12345"},
    )
    assert bad_acct.status_code == 422

    # Reject full card number in payment_method
    bad_card = await auth_client.post(
        "/api/v1/subscription-hub",
        json={"title": "Netflix", "payment_method": "Visa 4392 1234 5678 4242"},
    )
    assert bad_card.status_code == 422

    # Reject Bark or unknown fields (extra='forbid')
    bad_extra = await auth_client.post(
        "/api/v1/subscription-hub",
        json={"title": "Claude", "bark_key": "nope"},
    )
    assert bad_extra.status_code == 422

    # Create yearly USD entry + monthly USD entry + receipt image
    e1 = await auth_client.post(
        "/api/v1/subscription-hub",
        json={
            "title": "Hetzner Cloud",
            "plan": "CX22",
            "category": "vps",
            "currency": "USD",
            "amount_cents": 12000,
            "cadence": "yearly",
            "expires_on": "2027-06-01",
            "auto_renew": True,
            "reminder_days_list": [30, 14, 7, 3, 1],
            "payment_method": "Visa 4392····4242",
            "billing_account": "ops@example.com",
            "manage_url": "https://console.hetzner.cloud",
            "cancel_url": "https://console.hetzner.cloud/billing",
            "screenshot": {"filename": "receipt.png", "content_base64": _make_png_b64()},
        },
    )
    assert e1.status_code == 201, e1.text
    row1 = e1.json()
    assert row1["reminder_days_list"] == [30, 14, 7, 3, 1]
    assert row1["reminder_days"] == 30
    assert row1["screenshot_name"] == "receipt.png"

    # Fetch cleaned JPEG receipt
    shot = await auth_client.get(f"/api/v1/subscription-hub/{row1['id']}/screenshot")
    assert shot.status_code == 200
    assert shot.headers["content-type"] == "image/jpeg"

    e2 = await auth_client.post(
        "/api/v1/subscription-hub",
        json={
            "title": "ChatGPT Plus",
            "category": "ai",
            "currency": "USD",
            "amount_cents": 2000,
            "cadence": "monthly",
        },
    )
    assert e2.status_code == 201

    report = (await auth_client.get("/api/v1/subscription-hub")).json()
    assert report["total"] == 2
    usd = next(b for b in report["budgets"] if b["currency"] == "USD")
    assert usd["monthly_cents"] == 3000  # 12000/12 + 2000
    assert usd["yearly_cents"] == 36000

    # Optimistic concurrency conflict
    stale = await auth_client.put(
        f"/api/v1/subscription-hub/{row1['id']}",
        json={"title": "Hetzner Renamed", "version": 99},
    )
    assert stale.status_code == 409

    ok_upd = await auth_client.put(
        f"/api/v1/subscription-hub/{row1['id']}",
        json={"title": "Hetzner Updated", "version": row1["version"], "category": "vps"},
    )
    assert ok_upd.status_code == 200
    assert ok_upd.json()["version"] == row1["version"] + 1

    # Delete
    deleted = await auth_client.delete(
        f"/api/v1/subscription-hub/{row1['id']}?version={ok_upd.json()['version']}"
    )
    assert deleted.status_code == 204
