"""SQLAlchemy models for standalone SubHub OSS (zero Prism commercial tables, zero Bark)."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    JSON,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base, UTCDateTime


class User(Base):
    __tablename__ = "users"

    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    display_name: Mapped[str] = mapped_column(String(64), default="Owner")
    password_hash: Mapped[str] = mapped_column(String(255))
    is_admin: Mapped[bool] = mapped_column(Boolean, default=True)


class UserSession(Base):
    __tablename__ = "user_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime(), index=True)


class ApiToken(Base):
    __tablename__ = "api_tokens"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    token_prefix: Mapped[str] = mapped_column(String(24))
    scopes_json: Mapped[list[str]] = mapped_column(JSON, default=list)
    last_used_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)


class HubSubscription(Base):
    __tablename__ = "subscription_hub_entries"
    __table_args__ = (
        CheckConstraint(
            "category IN ('ai','video','music','tools','storage','vps','domain','other')",
            name="ck_sub_hub_entry_category",
        ),
        CheckConstraint(
            "cadence IN ('monthly','quarterly','yearly','one_off')",
            name="ck_sub_hub_entry_cadence",
        ),
        CheckConstraint(
            "status IN ('active','paused','cancelled','archived')",
            name="ck_sub_hub_entry_status",
        ),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(100))
    plan: Mapped[str] = mapped_column(String(100), default="")
    category: Mapped[str] = mapped_column(String(30), default="other")
    currency: Mapped[str] = mapped_column(String(3), default="CNY")
    amount_cents: Mapped[int | None] = mapped_column(Integer, nullable=True)
    cadence: Mapped[str] = mapped_column(String(16), default="monthly")
    starts_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    expires_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=False)
    reminder_days: Mapped[int] = mapped_column(Integer, default=7)
    reminder_days_list: Mapped[list[int]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    status: Mapped[str] = mapped_column(String(16), default="active")
    payment_method: Mapped[str] = mapped_column(String(40), default="")
    billing_account: Mapped[str] = mapped_column(String(120), default="", server_default="")
    website: Mapped[str] = mapped_column(String(500), default="")
    manage_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    cancel_url: Mapped[str] = mapped_column(String(500), default="", server_default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    screenshot_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    screenshot_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    screenshot: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True, deferred=True)
    version: Mapped[int] = mapped_column(Integer, default=1)


class HubSubscriptionReminderLog(Base):
    __tablename__ = "subscription_hub_reminder_logs"
    __table_args__ = (
        UniqueConstraint(
            "user_id",
            "subscription_id",
            "expires_on",
            "reminder_day",
            "channel",
            name="uq_sub_hub_reminder_idempotency",
        ),
        CheckConstraint(
            "channel IN ('site','email','telegram','webhook')",
            name="ck_sub_hub_reminder_channel",
        ),
        CheckConstraint(
            "status IN ('sent','failed','skipped')",
            name="ck_sub_hub_reminder_status",
        ),
        CheckConstraint(
            "reminder_day >= 0 AND reminder_day <= 60",
            name="ck_sub_hub_reminder_day_range",
        ),
        Index("ix_sub_hub_reminder_logs_user_created", "user_id", "created_at", "id"),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    subscription_id: Mapped[int] = mapped_column(
        ForeignKey("subscription_hub_entries.id", ondelete="CASCADE"),
        index=True,
    )
    expires_on: Mapped[date] = mapped_column(Date)
    reminder_day: Mapped[int] = mapped_column(Integer)
    channel: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(16))
    failure_reason: Mapped[str | None] = mapped_column(String(160), nullable=True)
    subscription_title: Mapped[str] = mapped_column(String(100), default="", server_default="")


class SubscriptionHubCanonicalService(Base):
    __tablename__ = "subscription_hub_canonical_services"
    __table_args__ = (
        CheckConstraint(
            "category IN ('ai','video','music','tools','storage','vps','domain','other')",
            name="ck_sub_hub_canonical_category",
        ),
        CheckConstraint(
            "default_cadence IN ('monthly','quarterly','yearly','one_off')",
            name="ck_sub_hub_canonical_cadence",
        ),
        Index("ix_sub_hub_canonical_active_sort", "is_active", "sort_order", "id"),
    )

    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(100))
    category: Mapped[str] = mapped_column(String(30), default="other", server_default="other")
    default_cadence: Mapped[str] = mapped_column(String(16), default="monthly", server_default="monthly")
    website: Mapped[str] = mapped_column(String(500), default="", server_default="")
    aliases_json: Mapped[list[str]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)


class UserNotificationPreference(Base):
    __tablename__ = "user_notification_preferences"
    __table_args__ = (
        CheckConstraint(
            "primary_channel IN ('site','email','telegram')",
            name="ck_notif_pref_primary",
        ),
        CheckConstraint(
            "fallback_channel IN ('site','email','none')",
            name="ck_notif_pref_fallback",
        ),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    primary_channel: Mapped[str] = mapped_column(String(16), default="site")
    fallback_channel: Mapped[str] = mapped_column(String(16), default="none")
    reminders_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    email_target: Mapped[str] = mapped_column(String(255), default="")
    telegram_chat_id: Mapped[str] = mapped_column(String(64), default="")
    webhook_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    webhook_url: Mapped[str | None] = mapped_column(String(512), nullable=True)
    webhook_secret_ciphertext: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)


class InAppNotification(Base):
    __tablename__ = "in_app_notifications"
    __table_args__ = (
        Index("ix_in_app_notif_user_created", "user_id", "created_at", "id"),
    )

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    content: Mapped[str] = mapped_column(Text, default="")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    meta_data: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
