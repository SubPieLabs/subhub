from __future__ import annotations

import json

import httpx


async def test_import_dry_run_commit_dedup_and_safe_export(auth_client: httpx.AsyncClient) -> None:
    # Seed a dangerous formula string in notes to verify CSV formula neutralization
    payload = json.dumps({
        "subscriptions": [
            {
                "name": "Cloudflare Domain",
                "category": "domain",
                "currency": "USD",
                "price": "10.44",
                "cycle": "yearly",
                "next_payment": "2027-01-15",
                "notes": "=cmd|' /C calc'!A0",
            },
            {
                "name": "Cloudflare Domain",
                "category": "domain",
                "currency": "USD",
                "price": "10.44",
                "cycle": "yearly",
                "next_payment": "2027-01-15",
            },
            {
                "name": "",
                "currency": "USD",
            },
        ]
    })

    # Step 1: dry_run preview
    dry = await auth_client.post(
        "/api/v1/subscription-hub/import",
        json={"format": "wallos_json", "content": payload, "dry_run": True, "skip_duplicates": True},
    )
    assert dry.status_code == 200, dry.text
    d = dry.json()
    assert d["created_count"] == 1
    assert d["skipped_duplicate_count"] == 1
    assert d["error_count"] == 1
    assert (await auth_client.get("/api/v1/subscription-hub")).json()["total"] == 0

    # Step 2: commit
    commit = await auth_client.post(
        "/api/v1/subscription-hub/import",
        json={"format": "wallos_json", "content": payload, "dry_run": False, "skip_duplicates": True},
    )
    assert commit.status_code == 200
    assert (await auth_client.get("/api/v1/subscription-hub")).json()["total"] == 1

    # Export CSV neutralizes formula injection
    csv_resp = await auth_client.get("/api/v1/subscription-hub/export?format=csv")
    assert csv_resp.status_code == 200
    assert "'=cmd" in csv_resp.text

    # Export JSON round-trips cleanly
    json_resp = await auth_client.get("/api/v1/subscription-hub/export?format=json")
    assert json_resp.status_code == 200
    exported = json_resp.json()
    assert len(exported["subscriptions"]) == 1
    assert exported["subscriptions"][0]["title"] == "Cloudflare Domain"
    assert exported["subscriptions"][0]["amount_cents"] == 1044

    # Generic CSV import skips existing duplicate
    csv_content = "title,plan,category,currency,amount,cadence,expires_on\nCloudflare Domain,,domain,USD,10.44,yearly,2027-01-15\nPorkbun,,domain,USD,11.00,yearly,2027-05-01\n"
    csv_imp = await auth_client.post(
        "/api/v1/subscription-hub/import",
        json={"format": "csv", "content": csv_content, "dry_run": False, "skip_duplicates": True},
    )
    assert csv_imp.status_code == 200
    assert csv_imp.json()["created_count"] == 1
    assert csv_imp.json()["skipped_duplicate_count"] == 1
