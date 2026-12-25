"""Optional BYOK OpenAI-compatible / Ollama chat completion client for SubHub quick-parse."""
from __future__ import annotations

import logging
from typing import Any

import httpx

from .config import Settings

logger = logging.getLogger(__name__)


def _build_endpoint(base_url: str) -> str:
    clean = base_url.strip().rstrip("/")
    if clean.endswith("/chat/completions"):
        return clean
    return f"{clean}/chat/completions"


async def openai_chat_completion(
    *,
    base_url: str,
    api_key: str,
    model: str,
    messages: list[dict[str, Any]],
    temperature: float = 0.0,
    max_tokens: int = 260,
    json_object: bool = True,
    timeout_seconds: float = 20.0,
) -> str | None:
    """Invoke an OpenAI-compatible / Ollama endpoint; return assistant text or None on failure."""
    endpoint = _build_endpoint(base_url)
    headers: dict[str, str] = {"Content-Type": "application/json"}
    if api_key.strip():
        headers["Authorization"] = f"Bearer {api_key.strip()}"

    body: dict[str, Any] = {
        "model": model.strip(),
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_object:
        body["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds, follow_redirects=False) as client:
            resp = await client.post(endpoint, headers=headers, json=body)
            if resp.status_code == 400 and json_object:
                # Some Ollama/OpenAI-compatible models reject response_format; retry once without it.
                body.pop("response_format", None)
                resp = await client.post(endpoint, headers=headers, json=body)
            if not 200 <= resp.status_code < 300:
                logger.warning("AI endpoint returned HTTP %s", resp.status_code)
                return None
            data = resp.json()
    except (httpx.HTTPError, httpx.InvalidURL, ValueError) as exc:
        logger.warning("AI endpoint call failed: %s", type(exc).__name__)
        return None

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError):
        return None
    if not isinstance(content, str):
        return None
    stripped = content.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if len(lines) >= 3 and lines[-1].strip() == "```":
            stripped = "\n".join(lines[1:-1]).strip()
    return stripped or None


async def text_quick_parse_completion(settings: Settings, messages: list[dict[str, Any]]) -> str | None:
    if not settings.ai_text_configured:
        return None
    return await openai_chat_completion(
        base_url=settings.ai_base_url,
        api_key=settings.ai_api_key,
        model=settings.ai_model,
        messages=messages,
        max_tokens=180,
        json_object=True,
    )


async def vision_quick_parse_completion(settings: Settings, messages: list[dict[str, Any]]) -> str | None:
    if not settings.ai_vision_configured:
        return None
    return await openai_chat_completion(
        base_url=settings.resolved_vision_base_url,
        api_key=settings.resolved_vision_api_key,
        model=settings.vision_model,
        messages=messages,
        max_tokens=280,
        json_object=True,
        timeout_seconds=30.0,
    )
