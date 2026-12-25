"""Environment-driven configuration for SubHub OSS (zero hardcoded secrets)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SUBHUB_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Storage & Security
    db_path: str = "/data/subhub.db"
    secret_key: str = ""
    cookie_secure: Literal["auto", "true", "false"] = "auto"
    cookie_name: str = "subhub_session"
    session_ttl_days: int = Field(default=30, ge=1, le=365)
    public_origin: str = ""
    trust_proxy_headers: bool = False
    static_dir: str = ""
    reminder_interval_seconds: int = Field(default=3600, ge=0, le=86400)
    timezone: str = "Asia/Shanghai"
    max_entries_per_user: int = Field(default=200, ge=1, le=1000)

    # Optional SMTP Email Reminders
    smtp_host: str = ""
    smtp_port: int = Field(default=587, ge=1, le=65535)
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False

    # Optional Telegram Bot Reminders
    telegram_bot_token: str = ""

    # Optional BYOK / Ollama AI Quick-Parse (text enhancement)
    ai_base_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""

    # Optional Multimodal Vision Quick-Parse (billing screenshots)
    vision_base_url: str = ""
    vision_api_key: str = ""
    vision_model: str = ""

    @property
    def data_dir(self) -> Path:
        return Path(self.db_path).expanduser().resolve().parent

    @property
    def smtp_configured(self) -> bool:
        return bool(self.smtp_host.strip() and self.smtp_from.strip())

    @property
    def telegram_configured(self) -> bool:
        return bool(self.telegram_bot_token.strip())

    @property
    def ai_text_configured(self) -> bool:
        return bool(self.ai_base_url.strip() and self.ai_model.strip())

    @property
    def ai_vision_configured(self) -> bool:
        base = (self.vision_base_url or self.ai_base_url).strip()
        model = self.vision_model.strip()
        return bool(base and model)

    @property
    def resolved_vision_base_url(self) -> str:
        return (self.vision_base_url or self.ai_base_url).strip()

    @property
    def resolved_vision_api_key(self) -> str:
        return (self.vision_api_key or self.ai_api_key).strip()


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()
