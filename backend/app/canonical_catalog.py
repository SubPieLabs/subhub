"""Canonical subscription catalog (30 starter services) & offline PII-safe regex parser."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
import re
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

from .schemas import Cadence, Category, Currency

Confidence = Literal["high", "medium", "low"]


@dataclass(frozen=True)
class CanonicalService:
    key: str
    display_name: str
    category: Category
    default_cadence: Cadence
    website: str
    aliases: tuple[str, ...]


CANONICAL_SERVICES: tuple[CanonicalService, ...] = (
    CanonicalService("chatgpt", "ChatGPT Plus", "ai", "monthly", "https://chatgpt.com", ("chatgpt", "openai", "gpt-4", "gpt plus")),
    CanonicalService("claude", "Claude Pro", "ai", "monthly", "https://claude.ai", ("claude", "anthropic")),
    CanonicalService("cursor", "Cursor Pro", "ai", "monthly", "https://cursor.com", ("cursor", "anysphere")),
    CanonicalService("copilot", "GitHub Copilot", "tools", "monthly", "https://github.com/features/copilot", ("github copilot", "copilot pro")),
    CanonicalService("perplexity", "Perplexity Pro", "ai", "monthly", "https://www.perplexity.ai", ("perplexity",)),
    CanonicalService("midjourney", "Midjourney", "ai", "monthly", "https://www.midjourney.com", ("midjourney",)),
    CanonicalService("netflix", "Netflix", "video", "monthly", "https://www.netflix.com", ("netflix", "奈飞", "网飞")),
    CanonicalService("youtube", "YouTube Premium", "video", "monthly", "https://www.youtube.com/premium", ("youtube", "油管")),
    CanonicalService("disney", "Disney+", "video", "monthly", "https://www.disneyplus.com", ("disney+", "disney plus", "迪士尼")),
    CanonicalService("bilibili", "Bilibili 大会员", "video", "monthly", "https://www.bilibili.com", ("bilibili", "b站", "大会员")),
    CanonicalService("spotify", "Spotify", "music", "monthly", "https://www.spotify.com", ("spotify", "声田")),
    CanonicalService("apple_music", "Apple Music", "music", "monthly", "https://music.apple.com", ("apple music",)),
    CanonicalService("qq_music", "QQ 音乐", "music", "monthly", "https://y.qq.com", ("qq音乐", "qq 音乐", "绿钻")),
    CanonicalService("netease_music", "网易云音乐", "music", "monthly", "https://music.163.com", ("网易云", "黑胶vip")),
    CanonicalService("apple_one", "Apple One", "other", "monthly", "https://www.apple.com/apple-one", ("apple one",)),
    CanonicalService("icloud", "iCloud+", "storage", "monthly", "https://www.icloud.com", ("icloud", "apple.com/bill")),
    CanonicalService("baidu_pan", "百度网盘", "storage", "monthly", "https://pan.baidu.com", ("百度网盘",)),
    CanonicalService("quark_pan", "夸克网盘", "storage", "monthly", "https://pan.quark.cn", ("夸克网盘",)),
    CanonicalService("adobe", "Adobe Creative Cloud", "tools", "monthly", "https://www.adobe.com", ("adobe", "creative cloud", "photoshop")),
    CanonicalService("notion", "Notion", "tools", "monthly", "https://www.notion.so", ("notion",)),
    CanonicalService("microsoft_365", "Microsoft 365", "tools", "yearly", "https://www.microsoft.com/microsoft-365", ("microsoft 365", "office 365", "onedrive")),
    CanonicalService("wps", "WPS 超级会员", "tools", "yearly", "https://www.wps.cn", ("wps",)),
    CanonicalService("nso", "Nintendo Switch Online", "other", "yearly", "https://www.nintendo.com", ("nintendo", "switch online", "任天堂")),
    CanonicalService("hetzner", "Hetzner Cloud", "vps", "monthly", "https://www.hetzner.com", ("hetzner",)),
    CanonicalService("vultr", "Vultr", "vps", "monthly", "https://www.vultr.com", ("vultr",)),
    CanonicalService("digitalocean", "DigitalOcean", "vps", "monthly", "https://www.digitalocean.com", ("digitalocean", "digital ocean")),
    CanonicalService("oracle_cloud", "Oracle Cloud", "vps", "monthly", "https://www.oracle.com/cloud", ("oracle cloud", "oracle oci")),
    CanonicalService("cloudflare", "Cloudflare", "domain", "yearly", "https://www.cloudflare.com", ("cloudflare",)),
    CanonicalService("porkbun", "Porkbun", "domain", "yearly", "https://porkbun.com", ("porkbun",)),
    CanonicalService("namecheap", "Namecheap", "domain", "yearly", "https://www.namecheap.com", ("namecheap",)),
)

_DATA_URI_RE = re.compile(r"data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+", re.IGNORECASE)
_URL_USERINFO_RE = re.compile(r"(https?://)[^\s/?#@]+@([^\s]+)", re.IGNORECASE)
_URL_QUERY_FRAGMENT_RE = re.compile(r"(https?://[^\s<>\"'?#]+)[?#][^\s<>\"']*", re.IGNORECASE)
_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?<!\d)(?<!\d[-.])(?:\+?86[-\s]?)?1[3-9]\d{9}(?!\d)")
_SPACED_CN_PHONE_RE = re.compile(r"(?<!\d)(?<!\d[-.])(?:\+?86[-\s]?)?1[3-9]\d{1,2}[-\s]\d{4}[-\s]\d{4}(?!\d)")
_INTL_PHONE_RE = re.compile(
    r"(?<!\d)(?<!\d[-.])(?:"
    r"\+\d{1,3}(?:[-\s.]?\(\d{1,4}\)|[-\s.]\d{1,4})(?:[-\s.]?\d{2,4})?[-\s.]\d{3,8}"
    r"|"
    r"(?:\(\d{2,4}\)|\d{3})[-\s.]\d{3,4}[-\s.]\d{4}"
    r")(?!\d)"
)
_AMEX_CARD_RE = re.compile(r"(?<!\d)\d{4}[-\s]\d{6}[-\s]\d{5}(?!\d)")
_SPACED_CARD_RE = re.compile(r"(?<!\d)(?:\d{4}[-\s]){3}\d{1,4}(?!\d)")
_ORDER_ID_RE = re.compile(
    r"(?i)((?:order(?:\s*(?:id|no\.?|#))?|invoice(?:\s*(?:id|no\.?|#))?|receipt(?:\s*(?:id|no\.?|#))?|trade[_\s]*no|订单(?:号|编号)?|交易(?:单号|号)|流水号)\s*[:：#]?\s*)[A-Za-z0-9_-]{5,32}"
)
_CARD_LAST4_RE = re.compile(
    r"(?i)((?:card\s*(?:ending(?:\s*in)?|no\.?|#)|visa|mastercard|amex|尾号(?:为)?|卡号)\s*[:：*#xX\s-]*)\d{4}(?!\d|[-/.]\d)"
)
_LONG_DIGITS_RE = re.compile(r"(?<!\d)\d{6,19}(?!\d)")
_URL_RE = re.compile(r"https?://[^\s<>\"']+", re.IGNORECASE)
_ISO_DATE_RE = re.compile(r"\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b")

_AMOUNT_PATTERNS: tuple[tuple[re.Pattern[str], Currency], ...] = (
    (re.compile(r"(?:¥|￥|RMB|CNY)\s*(\d+(?:\.\d{1,2})?)", re.IGNORECASE), "CNY"),
    (re.compile(r"(\d+(?:\.\d{1,2})?)\s*(?:元|块|RMB|CNY)", re.IGNORECASE), "CNY"),
    (re.compile(r"(?:US\$|\$|USD)\s*(\d+(?:\.\d{1,2})?)", re.IGNORECASE), "USD"),
    (re.compile(r"(\d+(?:\.\d{1,2})?)\s*(?:USD|美元)", re.IGNORECASE), "USD"),
    (re.compile(r"(?:€|EUR)\s*(\d+(?:\.\d{1,2})?)", re.IGNORECASE), "EUR"),
    (re.compile(r"(?:£|GBP)\s*(\d+(?:\.\d{1,2})?)", re.IGNORECASE), "GBP"),
    (re.compile(r"(?:HK\$|HKD)\s*(\d+(?:\.\d{1,2})?)", re.IGNORECASE), "HKD"),
    (re.compile(r"(?:JPY|日元)\s*(\d+)", re.IGNORECASE), "JPY"),
)


def redact_pii(raw_text: str) -> str:
    """Strip screenshots, URL secrets/queries, emails, phones, and card/order digits."""
    cleaned = _DATA_URI_RE.sub("[screenshot]", raw_text)
    cleaned = _URL_USERINFO_RE.sub(r"\1[auth]@\2", cleaned)
    cleaned = _URL_QUERY_FRAGMENT_RE.sub(r"\1", cleaned)
    cleaned = _EMAIL_RE.sub("[email]", cleaned)
    cleaned = _PHONE_RE.sub("[phone]", cleaned)
    cleaned = _SPACED_CN_PHONE_RE.sub("[phone]", cleaned)
    cleaned = _INTL_PHONE_RE.sub("[phone]", cleaned)
    cleaned = _AMEX_CARD_RE.sub("[card]", cleaned)
    cleaned = _SPACED_CARD_RE.sub("[card]", cleaned)
    cleaned = _ORDER_ID_RE.sub(r"\1[order]", cleaned)
    cleaned = _CARD_LAST4_RE.sub(r"\1[card]", cleaned)
    cleaned = _LONG_DIGITS_RE.sub("[num]", cleaned)
    return " ".join(cleaned.split())[:300]


def sanitize_website_url(raw_url: str) -> str:
    candidate = raw_url.strip()
    if not candidate or any(c.isspace() for c in candidate) or "\\" in candidate:
        return ""
    if "data:image/" in candidate.lower():
        return ""
    redacted = redact_pii(candidate)
    try:
        parsed = urlsplit(redacted)
        port = parsed.port
    except ValueError:
        return ""
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.hostname
        or parsed.username is not None
        or parsed.password is not None
        or "[" in parsed.hostname
        or "]" in parsed.hostname
    ):
        return ""
    netloc = parsed.hostname if port is None else f"{parsed.hostname}:{port}"
    return urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))[:500]


def match_canonical_service(
    text: str,
    *,
    services: Sequence[CanonicalService] = CANONICAL_SERVICES,
) -> CanonicalService | None:
    lowered = text.lower()
    for svc in services:
        if any(alias.lower() in lowered for alias in svc.aliases):
            return svc
    return None


def _extract_amount(text: str) -> tuple[int | None, Currency, Confidence]:
    for pattern, currency in _AMOUNT_PATTERNS:
        m = pattern.search(text)
        if m:
            cents = round(float(m.group(1)) * 100)
            if 0 <= cents <= 100_000_000:
                return cents, currency, "high"
    return None, "CNY", "low"


def _extract_cadence(text: str, default_cadence: Cadence) -> tuple[Cadence, Confidence]:
    lowered = text.lower()
    if any(k in lowered for k in ("/yr", "/year", "yearly", "annual", "年付", "包年", "每年", "/年")):
        return "yearly", "high"
    if any(k in lowered for k in ("quarter", "季付", "包季", "每季", "/季")):
        return "quarterly", "high"
    if any(k in lowered for k in ("/mo", "/month", "monthly", "月付", "包月", "每月", "/月", "连续包月")):
        return "monthly", "high"
    if any(k in lowered for k in ("买断", "一次性", "one-off", "lifetime")):
        return "one_off", "medium"
    return default_cadence, "low"


def _extract_date(text: str) -> tuple[date | None, Confidence]:
    m = _ISO_DATE_RE.search(text)
    if not m:
        return None, "low"
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3))), "high"
    except ValueError:
        return None, "low"


def extract_subscription_draft(
    raw_text: str,
    *,
    services: Sequence[CanonicalService] = CANONICAL_SERVICES,
) -> dict[str, object]:
    """Run offline canonical normalization + regex extraction on pasted billing text."""
    redacted = redact_pii(raw_text)
    matched = match_canonical_service(redacted, services=services)
    url_match = _URL_RE.search(redacted)
    extracted_url = sanitize_website_url(url_match.group(0)) if url_match else ""
    website = extracted_url or (matched.website if matched else "")
    amount_cents, currency, amount_conf = _extract_amount(redacted)
    cadence, cadence_conf = _extract_cadence(redacted, matched.default_cadence if matched else "monthly")
    expires_on, date_conf = _extract_date(redacted)

    if matched:
        title = matched.display_name
        category: Category = matched.category
        title_conf: Confidence = "high"
    else:
        first_token = re.split(r"[\n\r|·,，]", redacted)[0].strip()[:40]
        title = first_token or "未命名订阅"
        category = "other"
        title_conf = "low"

    return {
        "redacted_snippet": redacted,
        "matched_canonical_key": matched.key if matched else None,
        "matched_service_name": matched.display_name if matched else None,
        "title": title,
        "plan": "",
        "category": category,
        "currency": currency,
        "amount_cents": amount_cents,
        "cadence": cadence,
        "expires_on": expires_on.isoformat() if expires_on else None,
        "website": website[:500],
        "manage_url": "",
        "billing_account": "",
        "ai_enhanced": False,
        "confidence": {
            "title": title_conf,
            "amount": amount_conf,
            "cadence": cadence_conf,
            "expires_on": date_conf,
        },
    }
