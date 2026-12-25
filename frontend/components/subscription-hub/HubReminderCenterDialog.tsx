"use client";

import { useState } from "react";
import useSWR from "swr";
import { Alert, Button, Input, Segmented, Skeleton, Switch } from "antd";
import { Bell, RefreshCw, Send, Trash2 } from "lucide-react";
import { AppDialog } from "@/components/ui/app-dialog";
import { apiFetch, type ApiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import type { NotificationPreferencesView, WebhookTestResult } from "@/lib/notification-preferences-model";
import type { HubReminderLogListResponse } from "@/lib/subscription-hub";
import { hubApiError } from "./hub-editor-helpers";
import { HubReminderLogsPane, REMINDER_CHANNEL_LABELS, type LogFilter } from "./HubReminderLogsPane";
import styles from "./hub.module.css";

type ReminderTab = "webhook" | "logs";

export function HubReminderCenterDialog({
  open,
  onClose,
  onOpenChannelSettings,
  transport = apiFetch,
}: {
  open: boolean;
  onClose: () => void;
  onOpenChannelSettings: () => void;
  transport?: ApiFetch;
}) {
  const isEn = useLocale() === "en";
  const [tab, setTab] = useState<ReminderTab>("webhook");
  const [logPage, setLogPage] = useState(1);
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [webhookEnabledDraft, setWebhookEnabledDraft] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: "info" | "success" | "error"; text: string } | null>(null);
  const [testNotice, setTestNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function resetLocalDrafts() {
    setWebhookUrl("");
    setWebhookSecret("");
    setWebhookEnabledDraft(null);
    setSaveNotice(null);
    setTestNotice(null);
  }

  const prefs = useSWR<NotificationPreferencesView>(
    open ? ["subhub-notif-prefs"] : null,
    async () => {
      const res = await transport("/notifications/preferences", { cache: "no-store" });
      if (!res.ok) throw new Error(await hubApiError(res, isEn ? "en" : "zh-CN"));
      return (await res.json()) as NotificationPreferencesView;
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );

  const logs = useSWR<HubReminderLogListResponse>(
    open && tab === "logs" ? ["subhub-reminder-logs", logPage] : null,
    async () => {
      const res = await transport(`/subscription-hub/reminder-logs?page=${logPage}&page_size=20`, { cache: "no-store" });
      if (!res.ok) throw new Error(await hubApiError(res, isEn ? "en" : "zh-CN"));
      return (await res.json()) as HubReminderLogListResponse;
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );

  const prefData = prefs.data;
  const effectiveEnabled = webhookEnabledDraft ?? prefData?.webhook_enabled ?? false;
  const maskedUrl = prefData?.webhook_masked_url || prefData?.channels.webhook.masked_target || null;
  const hasSavedWebhook = Boolean(maskedUrl);

  async function saveWebhook(clear = false) {
    if (!prefData || saving || testing) return;
    const cleanUrl = webhookUrl.trim();
    const cleanSecret = webhookSecret.trim();
    if (!clear && cleanUrl && !/^https:\/\//i.test(cleanUrl)) {
      setSaveNotice({
        type: "error",
        text: isEn ? "Webhook URL must start with https://" : "仅支持公网 HTTPS（https://）通用 Webhook 地址",
      });
      return;
    }
    setSaving(true);
    setSaveNotice(null);
    try {
      const payload = {
        primary_channel: prefData.primary_channel,
        fallback_channel: prefData.fallback_channel,
        reminders_enabled: prefData.reminders_enabled,
        expected_version: prefData.version,
        webhook_enabled: clear ? false : effectiveEnabled,
        ...(clear
          ? { clear_webhook: true }
          : {
              ...(cleanUrl ? { webhook_url: cleanUrl } : {}),
              ...(cleanSecret ? { webhook_secret: cleanSecret } : {}),
            }),
      };
      const res = await transport("/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        if (res.status === 409) void prefs.mutate();
        throw new Error(await hubApiError(res, isEn ? "en" : "zh-CN"));
      }
      const next = (await res.json()) as NotificationPreferencesView;
      await prefs.mutate(next, { revalidate: false });
      setWebhookUrl("");
      setWebhookSecret("");
      setWebhookEnabledDraft(null);
      setSaveNotice(
        clear
          ? { type: "success", text: isEn ? "Webhook cleared." : "已清除 Webhook 配置" }
          : !next.webhook_enabled && next.webhook_masked_url
            ? {
                type: "info",
                text: isEn
                  ? "Webhook saved, but disabled — switch on the toggle above to activate."
                  : "Webhook 已保存，当前开关未开启（打开右上角开关即生效）。",
              }
            : { type: "success", text: isEn ? "Webhook settings saved." : "Webhook 配置已保存" },
      );
    } catch (reason) {
      setSaveNotice({
        type: "error",
        text: reason instanceof Error ? reason.message : isEn ? "Failed to save Webhook." : "Webhook 保存失败",
      });
    } finally {
      setSaving(false);
    }
  }

  async function testWebhook() {
    if (testing || saving) return;
    const cleanUrl = webhookUrl.trim();
    const cleanSecret = webhookSecret.trim();
    if (!cleanUrl && !hasSavedWebhook) {
      setTestNotice({
        type: "error",
        text: isEn ? "Enter or save an HTTPS Webhook URL first." : "请先填写或保存有效的 HTTPS Webhook 地址",
      });
      return;
    }
    if (cleanUrl && !/^https:\/\//i.test(cleanUrl)) {
      setTestNotice({
        type: "error",
        text: isEn ? "Webhook URL must start with https://" : "仅支持 https:// 开头的公网 Webhook 地址",
      });
      return;
    }
    setTesting(true);
    setTestNotice(null);
    try {
      const res = await transport("/notifications/preferences/webhook/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(cleanUrl ? { webhook_url: cleanUrl } : {}),
          ...(cleanSecret ? { webhook_secret: cleanSecret } : {}),
        }),
      });
      if (!res.ok) throw new Error(await hubApiError(res, isEn ? "en" : "zh-CN"));
      const result = (await res.json()) as WebhookTestResult;
      if (result.ok) {
        setTestNotice({
          type: "success",
          text: isEn
            ? `Webhook test delivered${result.status_code ? ` (HTTP ${result.status_code})` : ""}.`
            : `测试推送成功${result.status_code ? `（HTTP ${result.status_code}）` : ""}`,
        });
      } else {
        setTestNotice({
          type: "error",
          text: result.reason || (isEn ? "Webhook endpoint rejected test payload." : "目标 Webhook 未返回成功状态"),
        });
      }
    } catch (reason) {
      setTestNotice({
        type: "error",
        text: reason instanceof Error ? reason.message : isEn ? "Webhook test failed." : "Webhook 连通测试失败",
      });
    } finally {
      setTesting(false);
    }
  }

  async function runScanNow() {
    if (scanning) return;
    setScanning(true);
    try {
      const res = await transport("/subscription-hub/reminders/run-now", { method: "POST" });
      if (res.ok) void logs.mutate();
    } finally {
      setScanning(false);
    }
  }

  return (
    <AppDialog
      title={isEn ? "Renewal Reminders & Logs" : "到期提醒与发送日志"}
      archetype="ledger"
      accent="deck"
      mobile="sheet"
      size="M"
      open={open}
      footer={null}
      onCancel={() => {
        if (!saving && !testing) {
          resetLocalDrafts();
          onClose();
        }
      }}
      destroyOnHidden
    >
      <div className={styles.reminderStack}>
        <div className={styles.reminderHeadBar}>
          <Segmented
            size="small"
            value={tab}
            onChange={(val) => setTab(val as ReminderTab)}
            options={[
              { value: "webhook", label: isEn ? "Channels & Webhook" : "通道与 Webhook" },
              { value: "logs", label: isEn ? "Delivery Logs" : "发送日志" },
            ]}
          />
          {tab === "logs" ? (
            <div style={{ display: "inline-flex", gap: 4 }}>
              <Button size="small" type="text" loading={scanning} onClick={() => void runScanNow()}>
                {isEn ? "Scan now" : "立即巡检"}
              </Button>
              <Button
                size="small"
                type="text"
                icon={<RefreshCw size={12} aria-hidden="true" />}
                loading={logs.isValidating}
                onClick={() => void logs.mutate()}
              >
                {isEn ? "Refresh" : "刷新"}
              </Button>
            </div>
          ) : null}
        </div>

        {tab === "webhook" ? (
          prefs.isLoading && !prefData ? (
            <Skeleton active paragraph={{ rows: 3 }} />
          ) : prefs.error || !prefData ? (
            <Alert
              type="error"
              showIcon
              title={prefs.error instanceof Error ? prefs.error.message : isEn ? "Unable to load preferences." : "无法读取提醒设置"}
              action={<Button size="small" onClick={() => void prefs.mutate()}>{isEn ? "Retry" : "重试"}</Button>}
            />
          ) : (
            <div className={styles.webhookPane}>
              <div className={styles.channelSummaryRow}>
                <span className={styles.channelSummaryLead}>
                  <Bell size={13} aria-hidden="true" />
                  <span>
                    {isEn ? "Site / Email / Telegram: " : "站内 / 邮件 / TG："}
                    <strong>{REMINDER_CHANNEL_LABELS[prefData.effective_primary_channel]?.[isEn ? "en" : "zh"] ?? prefData.effective_primary_channel}</strong>
                    {prefData.channels.telegram.available ? (isEn ? " · TG ready" : " · TG 可用") : ""}
                    {prefData.channels.email.available ? (isEn ? " · Email ready" : " · 邮件可用") : ""}
                  </span>
                </span>
                <button
                  type="button"
                  className={styles.summaryLinkBtn}
                  onClick={() => {
                    onClose();
                    onOpenChannelSettings();
                  }}
                >
                  {isEn ? "Channel settings →" : "调整通道偏好 →"}
                </button>
              </div>

              <div className={styles.webhookCard}>
                <div className={styles.webhookHeader}>
                  <div>
                    <strong>{isEn ? "Generic HTTPS Webhook" : "通用 HTTPS Webhook 推送"}</strong>
                    <p className={styles.fieldHint}>
                      {isEn
                        ? "Receives JSON payloads on multi-level renewal days (e.g. 7/3/1d). Public HTTPS (port 443) only."
                        : "在单笔订阅设定的多级提醒日（如 7/3/1 天）自动推送 JSON 通知，仅支持公网 HTTPS (443)。"}
                    </p>
                  </div>
                  <Switch
                    size="small"
                    checked={effectiveEnabled}
                    disabled={saving || testing}
                    aria-label={isEn ? "Enable Webhook notifications" : "启用 Webhook 推送"}
                    onChange={(checked) => {
                      setWebhookEnabledDraft(checked);
                      setSaveNotice(null);
                    }}
                  />
                </div>

                {maskedUrl ? (
                  <div className={styles.webhookBoundRow}>
                    <span className={styles.fieldHint}>
                      {isEn ? "Bound: " : "已绑定："}
                      <code className={styles.cardMaskedCode}>{maskedUrl}</code>
                      {prefData.webhook_has_secret ? (isEn ? " · HMAC signed" : " · 已设签名密钥") : ""}
                    </span>
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<Trash2 size={12} aria-hidden="true" />}
                      disabled={saving || testing}
                      onClick={() => void saveWebhook(true)}
                    >
                      {isEn ? "Clear" : "解绑"}
                    </Button>
                  </div>
                ) : null}

                <div className={styles.editorFormGrid}>
                  <span className={styles.editorRowLabel}>{isEn ? "Endpoint" : "接收地址"}</span>
                  <Input
                    size="small"
                    maxLength={512}
                    aria-label={isEn ? "Webhook HTTPS URL" : "Webhook HTTPS 地址"}
                    placeholder={
                      maskedUrl
                        ? isEn ? `Leave blank to keep ${maskedUrl}` : `留空保留当前地址（${maskedUrl}）`
                        : "https://hooks.example.com/subhub"
                    }
                    value={webhookUrl}
                    onChange={(e) => {
                      setWebhookUrl(e.target.value);
                      setSaveNotice(null);
                      setTestNotice(null);
                    }}
                    disabled={saving || testing}
                  />

                  <span className={styles.editorRowLabel}>{isEn ? "Secret" : "签名密钥"}</span>
                  <Input.Password
                    size="small"
                    maxLength={256}
                    autoComplete="new-password"
                    aria-label={isEn ? "Webhook HMAC secret" : "Webhook 签名密钥"}
                    placeholder={
                      prefData.webhook_has_secret
                        ? isEn ? "Saved (leave blank to keep)" : "已配置密钥（留空保留原密钥）"
                        : isEn ? "Optional HMAC-SHA256 signing secret" : "选填：用于校验请求头 HMAC-SHA256 签名"
                    }
                    value={webhookSecret}
                    onChange={(e) => {
                      setWebhookSecret(e.target.value);
                      setSaveNotice(null);
                      setTestNotice(null);
                    }}
                    disabled={saving || testing}
                  />
                </div>

                <div className={styles.webhookActions}>
                  <Button
                    size="small"
                    icon={<Send size={12} aria-hidden="true" />}
                    loading={testing}
                    disabled={saving}
                    onClick={() => void testWebhook()}
                  >
                    {isEn ? "Send test" : "发送测试"}
                  </Button>
                  <Button
                    size="small"
                    type="primary"
                    loading={saving}
                    disabled={testing}
                    onClick={() => void saveWebhook(false)}
                  >
                    {isEn ? "Save Webhook" : "保存配置"}
                  </Button>
                </div>

                {testNotice ? <Alert type={testNotice.type} showIcon title={testNotice.text} /> : null}
                {saveNotice ? <Alert type={saveNotice.type} showIcon title={saveNotice.text} /> : null}
              </div>
            </div>
          )
        ) : (
          <HubReminderLogsPane
            isEn={isEn}
            data={logs.data}
            error={logs.error}
            isLoading={logs.isLoading}
            logFilter={logFilter}
            logPage={logPage}
            onChangeFilter={setLogFilter}
            onChangePage={setLogPage}
            onRetry={() => void logs.mutate()}
          />
        )}
      </div>
    </AppDialog>
  );
}
