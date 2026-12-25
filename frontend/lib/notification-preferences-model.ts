export type PrimaryNotificationChannel = "telegram" | "email" | "site";
export type FallbackNotificationChannel = "email" | "site" | "none";

export type ChannelAvailabilityView = {
  available: boolean;
  bound: boolean;
  global_enabled: boolean;
  label: string;
  masked_target: string | null;
  reason: string | null;
};

export type NotificationChannelsMap = {
  site: ChannelAvailabilityView;
  email: ChannelAvailabilityView;
  telegram: ChannelAvailabilityView;
  webhook: ChannelAvailabilityView;
};

export type NotificationPreferencesView = {
  primary_channel: PrimaryNotificationChannel;
  fallback_channel: FallbackNotificationChannel;
  reminders_enabled: boolean;
  email_target: string;
  telegram_chat_id: string;
  version: number;
  effective_primary_channel: PrimaryNotificationChannel;
  fallback_active: boolean;
  fallback_reason: string | null;
  webhook_enabled: boolean;
  webhook_masked_url: string | null;
  webhook_has_secret: boolean;
  channels: NotificationChannelsMap;
};

export type WebhookTestResult = {
  ok: boolean;
  status_code: number | null;
  reason: string | null;
};

export type InAppNotificationItem = {
  id: number;
  title: string;
  content: string;
  is_read: boolean;
  meta_data: Record<string, unknown>;
  created_at: string;
};

export type AuthUser = {
  id: number;
  username: string;
  email?: string | null;
  display_name: string;
  is_admin: boolean;
};

export type AuthStatusResponse = {
  initialized: boolean;
  authenticated: boolean;
  user: AuthUser | null;
  ai_text_enabled: boolean;
  ai_vision_enabled: boolean;
  smtp_enabled: boolean;
  telegram_enabled: boolean;
};

export type ApiTokenView = {
  id: number;
  name: string;
  token_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

export type ApiTokenCreatedResponse = ApiTokenView & {
  token: string;
};
