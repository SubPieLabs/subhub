# Privacy Policy / 隐私说明

SubHub OSS is designed as a **local-first, single-tenant or small-household self-hosted** personal subscription ledger.

## What Data Is Stored
- **Ledger records**: service name, plan, category, currency, amount, billing cycle, renewal/start dates, reminder lead days, masked payment card label (prefix/last 4 digits only — full card numbers are rejected), optional billing account note (passwords, tokens, cookies, and URLs are rejected), URLs, notes, and optional receipt screenshots.
- **Local account & sessions**: username/email, display name, Argon2id password hash, and hashed session/MCP tokens.
- **Notification preferences & logs**: in-app notification rows, optional email address / Telegram chat ID, optional encrypted HTTPS webhook secret (`Fernet`), and delivery status logs (no response bodies are logged).

All data lives exclusively in your local SQLite database (`SUBHUB_DB_PATH`, default `/data/subhub.db`).

## Zero Telemetry
SubHub OSS includes **no analytics, no crash reporting, no tracking pixels, no external ads, no affiliate links, and no phone-home requests**.

## Optional External Integrations (Opt-In Only)
Network calls happen **only** if you explicitly configure and trigger them:
1. **SMTP Email / Telegram Bot / Generic HTTPS Webhook**: sends renewal alert summaries strictly to the target you configured. Generic webhooks enforce public HTTPS port 443, DNS pinning, SSRF blocking, HMAC-SHA256 signing, and no redirect following.
2. **AI Quick-Parse (BYOK / Ollama)**:
   - By default, text quick-parse runs **100% offline** using built-in regex and PII redaction.
   - If you configure `SUBHUB_AI_*` or `SUBHUB_VISION_*`, only PII-redacted snippets (text) or metadata-stripped resized screenshots (when explicitly clicked/pasted for AI parsing) are sent to **your chosen endpoint**.

## Data Portability
You can export your complete ledger to JSON or CSV (with CSV formula-injection protection) at any time, or delete your entries and database file directly.

---

## 简体中文说明
SubHub OSS 是一个**本地优先、可自托管**的个人订阅账本，零遥测、零广告、零外部追踪：
- 所有订阅记录、掩码银行卡备注、本地凭证截图、账号哈希（Argon2id）、提醒日志均仅保存在你自己的 SQLite 数据库（默认 `/data/subhub.db`）。
- 表单在前端与后端双重拦截完整银行卡号、密码、令牌与 Cookie。
- 文本快录默认**完全离线运行**（本地脱敏 + 正则匹配 30 个常用服务）；仅当你自行配置 `SUBHUB_AI_*` / `SUBHUB_VISION_*`（如 OpenAI 兼容接口或本地 Ollama）并主动触发时，才会将脱敏文本或去元数据缩放图发送到你指定的地址。
- 提醒通道（站内信 / SMTP / Telegram Bot / 通用 HTTPS Webhook，不含 Bark）均为按需配置；支持随时导出 JSON / CSV 或直接删除数据库文件。
