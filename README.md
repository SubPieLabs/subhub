# SubHub OSS

**Self-hosted personal subscription ledger — zero PostgreSQL, zero Redis, single container, Obsidian Dark & Light dual themes, built-in MCP server.**

**可独立部署的开源个人订阅账本 —— 零 PostgreSQL / 零 Redis 依赖，单容器开箱即用，完整深浅双主题与内置 MCP 服务。**

> Extracted cleanly from the SubHub personal ledger module under the **MIT License**. Zero ads, zero telemetry, zero commercial couplings, and zero Bark support.

---

## Features / 核心特性

- **High-Density 3-Track Ledger Cards / 高密度三段式卡片账本**
  - 8 built-in categories (`AI` / `VPS` / `Domain` / `Video` / `Music` / `Tools` / `Storage` / `Other`).
  - Exact multi-currency monthly & yearly spend KPIs (`Fraction` arithmetic — zero floating-point drift).
  - Drag-and-drop custom ordering (`@dnd-kit`), batch renew/pause/delete, optimistic version locking.
  - Masked payment card manager (prefix 4–6 + last 4 digits only — full card numbers are rejected client- and server-side).
  - Billing account note (`billing_account`) with secret/password/token/URL rejection.
  - Direct renewal (`manage_url`) & cancellation (`cancel_url`) shortcuts.
  - Local receipt screenshot upload/paste (`Ctrl+V`) with Pillow EXIF stripping (stored strictly in local SQLite).
- **Multi-Level Renewal Reminders (No Bark) / 多级到期提醒（零 Bark）**
  - Up to 6 lead days per subscription (e.g., `30 / 14 / 7 / 3 / 1` days).
  - In-process hourly scanner with strict SQLite idempotency: `(user_id, subscription_id, expires_on, reminder_day, channel)`.
  - Channels: **In-App Bell**, optional **SMTP Email**, optional **Telegram Bot**, and **Generic HTTPS Webhook** (public port 443 only, DNS pinning against SSRF, HMAC-SHA256 signing, chunked & multi-value header support, no redirects, one-click test).
  - Built-in Delivery Logs panel with one-click manual scan trigger.
- **Data Sovereignty / 数据主权迁入迁出**
  - One-click export to **JSON** or formula-injection-safe **CSV**.
  - Two-step **Wallos JSON / CSV** batch import: preview (`dry_run`) new / duplicate-skipped / invalid rows before committing (up to 200 items per batch).
- **Privacy-First Quick-Parse (Optional BYOK / Ollama) / AI 快录（默认离线可用）**
  - Text quick-parse works **100% offline** via PII redaction + regex + 30 built-in canonical services (ChatGPT, Claude, Cursor, Netflix, Spotify, Hetzner, Vultr, Cloudflare, Porkbun, etc.).
  - Optional OpenAI-compatible or local **Ollama** LLM text enhancement (`SUBHUB_AI_*`).
  - Optional multimodal receipt screenshot parsing (`SUBHUB_VISION_*`). Receipt images never leave your instance unless you explicitly trigger screenshot parsing.
- **Built-in SubHub MCP Endpoint / 内置 MCP 协议接口**
  - Independent Bearer Token auth (`subhub:read` / `subhub:write`), SHA-256 hashed at rest, revocable anytime.
  - Tools: `subhub.list_subscriptions`, `subhub.cost_summary`, `subhub.export_ledger`, `subhub.create_entry`.
- **Single-Container Security / 单容器安全开箱即用**
  - SQLite WAL (`/data/subhub.db`), **first-run admin setup wizard** (no hardcoded default password!), Argon2id password hashing, HttpOnly SameSite=Lax sessions, Origin CSRF guard, auto-generated persistent Fernet key (`/data/.secret_key`).
  - Full **Obsidian Dark & Light** dual theme + **简体中文 / English** switcher.

---

## Quick Start with Docker / Docker 一键启动

```bash
cp .env.example .env   # optional — all external integrations are opt-in
docker compose up -d --build
```

Open `http://localhost:8080`. On first launch, SubHub prompts you to create your local admin account.

Data is persisted in the named Docker volume `subhub_data` (owned by non-root UID/GID `10001:10001`). If you prefer a host bind mount on Linux, run `chown -R 10001:10001 ./data` first.

Health check endpoint: `GET /healthz` → `{"status":"ok","service":"subhub-oss"}`.

> **Note for reproducible builds**: generate and commit `frontend/package-lock.json` via `cd frontend && npm install --package-lock-only` in an environment with npm registry access so Docker automatically switches from `npm install` to `npm ci`.

---

## Local Development / 本地开发

### Backend (Python 3.12+)
```bash
cd backend
pip install -r requirements.txt
SUBHUB_DB_PATH=./data/subhub.db SUBHUB_COOKIE_SECURE=false uvicorn app.main:app --reload --port 8080
```

Run backend tests:
```bash
cd backend
pytest -v
```

### Frontend (Node 22+)
```bash
cd frontend
npm install
npm run dev      # proxies /api/v1/* to http://127.0.0.1:8080
# Or build static export served directly by FastAPI:
npm run export
```

---

## MCP Configuration / MCP 客户端配置

1. Open **Settings → MCP Tokens** inside SubHub.
2. Create a token with `subhub:read` (or `subhub:read` + `subhub:write`).
3. Add the endpoint to **Claude Desktop**, **Cursor**, or **Antigravity**:

```json
{
  "mcpServers": {
    "subhub": {
      "url": "http://127.0.0.1:8080/api/v1/mcp",
      "headers": {
        "Authorization": "Bearer sh_live_YOUR_TOKEN_HERE"
      }
    }
  }
}
```

---

## Generic HTTPS Webhook Signature Verification / Webhook 签名校验

When a signing secret is configured, each `POST` includes:
- `X-SubHub-Timestamp`: Unix epoch seconds
- `X-SubHub-Signature`: `v1=<hex(HMAC-SHA256(secret, f"{timestamp}.{raw_body}"))>`

Python verification snippet:
```python
import hashlib, hmac

def verify_subhub_webhook(raw_body: bytes, timestamp: str, signature: str, secret: str) -> bool:
    expected = "v1=" + hmac.new(
        secret.encode("utf-8"),
        f"{timestamp}.".encode("ascii") + raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)
```

---

## Privacy & License / 隐私与协议

See [PRIVACY.md](./PRIVACY.md) and [LICENSE](./LICENSE) (**MIT**).
