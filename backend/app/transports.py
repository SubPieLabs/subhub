"""SSRF-hardened HTTPS 443 DNS-pinning endpoint validator (zero redirects, bounded framing)."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
import ipaddress
import socket
from urllib.parse import urlsplit

MAX_WEBHOOK_BYTES = 16_384
MAX_HEADER_BYTES = 16_384


class TransportRejected(ValueError):
    """Safe error code without URLs, secrets, or upstream response bodies."""


@dataclass(frozen=True)
class PinnedEndpoint:
    hostname: str
    path: str
    addresses: tuple[str, ...]


def _public_address(value: str) -> bool:
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return False
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    return address.is_global and not address.is_multicast and not address.is_reserved


async def validate_endpoint(url: str) -> PinnedEndpoint:
    """Resolve all DNS records, reject private/mixed/non-global IPs, and pin to port 443."""
    try:
        parts = urlsplit(url)
        hostname = parts.hostname
        valid = (
            parts.scheme == "https"
            and hostname
            and parts.port in (None, 443)
            and parts.username is None
            and parts.password is None
            and not parts.fragment
        )
    except ValueError as exc:
        raise TransportRejected("invalid_webhook_url") from exc
    if not valid or len(url) > 512 or any(c.isspace() or ord(c) < 32 for c in url) or "\\" in url:
        raise TransportRejected("invalid_webhook_url")
    try:
        hostname = hostname.encode("idna").decode("ascii").lower()
    except UnicodeError as exc:
        raise TransportRejected("invalid_webhook_host") from exc
    if hostname.endswith(".") or "%" in hostname:
        raise TransportRejected("invalid_webhook_host")
    try:
        literal = ipaddress.ip_address(hostname)
    except ValueError:
        try:
            async with asyncio.timeout(3):
                records = await asyncio.get_running_loop().getaddrinfo(hostname, 443, type=socket.SOCK_STREAM)
        except (OSError, TimeoutError) as exc:
            raise TransportRejected("webhook_dns_failed") from exc
        addresses = tuple(dict.fromkeys(record[4][0] for record in records))
    else:
        addresses = (str(literal),)
    if not addresses or len(addresses) > 16 or any(not _public_address(address) for address in addresses):
        raise TransportRejected("webhook_address_blocked")
    path = parts.path or "/"
    if parts.query:
        path += "?" + parts.query
    try:
        path.encode("ascii")
    except UnicodeEncodeError as exc:
        raise TransportRejected("webhook_path_requires_encoding") from exc
    return PinnedEndpoint(hostname=hostname, path=path, addresses=addresses)


def mask_webhook_url(url: str | None) -> str | None:
    if not url:
        return None
    try:
        parts = urlsplit(url)
    except ValueError:
        return None
    if not parts.hostname:
        return None
    path = parts.path or "/"
    if len(path) > 14:
        path = path[:10] + "…"
    return f"https://{parts.hostname}{path}"
