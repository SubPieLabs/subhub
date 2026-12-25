"use client";

import { useState } from "react";
import useSWR from "swr";
import { Alert, Button, Checkbox, Input, Segmented, Skeleton, Switch, Tag } from "antd";
import { Copy, KeyRound, LogOut, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { AppDialog } from "@/components/ui/app-dialog";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import type {
  ApiTokenCreatedResponse,
  ApiTokenView,
  AuthStatusResponse,
  FallbackNotificationChannel,
  NotificationPreferencesView,
  PrimaryNotificationChannel,
} from "@/lib/notification-preferences-model";
import { safeHubErrorText } from "@/lib/subscription-hub";

export type SettingsTab = "channels" | "mcp" | "security";

async function readApiErr(res: Response, fallback: string) {
  try {
    return safeHubErrorText(await res.json(), fallback);
  } catch {
    return fallback;
  }
}

export function SettingsDialog({
  open,
  initialTab,
  authStatus,
  onClose,
  onLogout,
  loggingOut = false,
}: {
  open: boolean;
  initialTab: SettingsTab;
  authStatus: AuthStatusResponse;
  onClose: () => void;
  onLogout: () => void;
  loggingOut?: boolean;
}) {
  const isEn = useLocale() === "en";
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // Sync tab and wipe transient sensitive state when dialog opens or closes.
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setTab(initialTab);
    }
  }

  function handleClose() {
    setCreatedToken(null);
    setTokenNotice(null);
    setCurPwd("");
    setNewPwd("");
    setConfirmPwd("");
    setPwdNotice(null);
    setPrefsNotice(null);
    onClose();
  }

  // Channel preferences state
  const prefs = useSWR<NotificationPreferencesView>(
    open && tab === "channels" ? ["settings-notif-prefs"] : null,
    async () => {
      const res = await apiFetch("/notifications/preferences", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to load preferences." : "读取通知偏好失败"));
      return (await res.json()) as NotificationPreferencesView;
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const [primaryDraft, setPrimaryDraft] = useState<PrimaryNotificationChannel | null>(null);
  const [fallbackDraft, setFallbackDraft] = useState<FallbackNotificationChannel | null>(null);
  const [remindersEnabledDraft, setRemindersEnabledDraft] = useState<boolean | null>(null);
  const [emailDraft, setEmailDraft] = useState<string | null>(null);
  const [tgChatDraft, setTgChatDraft] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsNotice, setPrefsNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // MCP Token state
  const tokens = useSWR<ApiTokenView[]>(
    open && tab === "mcp" ? ["settings-mcp-tokens"] : null,
    async () => {
      const res = await apiFetch("/auth/tokens", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to load tokens." : "读取令牌列表失败"));
      return (await res.json()) as ApiTokenView[];
    },
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const [tokenName, setTokenName] = useState("");
  const [tokenScopes, setTokenScopes] = useState<string[]>(["subhub:read", "subhub:write"]);
  const [createdToken, setCreatedToken] = useState<ApiTokenCreatedResponse | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenNotice, setTokenNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Password state
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdNotice, setPwdNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const pData = prefs.data;
  const effPrimary = primaryDraft ?? pData?.primary_channel ?? "site";
  const effFallback = fallbackDraft ?? pData?.fallback_channel ?? "none";
  const effReminders = remindersEnabledDraft ?? pData?.reminders_enabled ?? true;
  const effEmail = emailDraft ?? pData?.email_target ?? "";
  const effTg = tgChatDraft ?? pData?.telegram_chat_id ?? "";

  async function savePreferences() {
    if (!pData || savingPrefs) return;
    setSavingPrefs(true);
    setPrefsNotice(null);
    try {
      const res = await apiFetch("/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primary_channel: effPrimary,
          fallback_channel: effFallback,
          reminders_enabled: effReminders,
          email_target: effEmail.trim(),
          telegram_chat_id: effTg.trim(),
          expected_version: pData.version,
        }),
      });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to save preferences." : "保存偏好失败"));
      const next = (await res.json()) as NotificationPreferencesView;
      await prefs.mutate(next, { revalidate: false });
      setPrimaryDraft(null);
      setFallbackDraft(null);
      setRemindersEnabledDraft(null);
      setEmailDraft(null);
      setTgChatDraft(null);
      setPrefsNotice({ type: "success", text: isEn ? "Channel preferences saved." : "提醒通道偏好已保存" });
    } catch (reason) {
      setPrefsNotice({ type: "error", text: reason instanceof Error ? reason.message : "保存失败" });
    } finally {
      setSavingPrefs(false);
    }
  }

  async function createToken() {
    const name = tokenName.trim();
    if (!name || tokenScopes.length === 0 || tokenBusy) return;
    setTokenBusy(true);
    setTokenNotice(null);
    try {
      const res = await apiFetch("/auth/tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scopes: tokenScopes }),
      });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to create token." : "创建令牌失败"));
      const created = (await res.json()) as ApiTokenCreatedResponse;
      setCreatedToken(created);
      setTokenName("");
      await tokens.mutate();
      setTokenNotice({
        type: "success",
        text: isEn ? "Copy this token now—it will not be shown again." : "请立即复制下方 Token，关闭后不再展示完整明文。",
      });
    } catch (reason) {
      setTokenNotice({ type: "error", text: reason instanceof Error ? reason.message : "创建失败" });
    } finally {
      setTokenBusy(false);
    }
  }

  async function revokeToken(id: number) {
    if (tokenBusy) return;
    setTokenBusy(true);
    setTokenNotice(null);
    try {
      const res = await apiFetch(`/auth/tokens/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to revoke token." : "吊销失败"));
      await tokens.mutate();
    } catch (reason) {
      setTokenNotice({ type: "error", text: reason instanceof Error ? reason.message : "吊销失败" });
    } finally {
      setTokenBusy(false);
    }
  }

  async function changePassword() {
    if (pwdBusy) return;
    setPwdNotice(null);
    if (!curPwd || newPwd.length < 8) {
      setPwdNotice({ type: "error", text: isEn ? "New password must be at least 8 characters." : "新密码至少 8 位" });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdNotice({ type: "error", text: isEn ? "Passwords do not match." : "两次新密码不一致" });
      return;
    }
    setPwdBusy(true);
    try {
      const res = await apiFetch("/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: curPwd, new_password: newPwd }),
      });
      if (!res.ok) throw new Error(await readApiErr(res, isEn ? "Failed to update password." : "修改密码失败"));
      setCurPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setPwdNotice({ type: "success", text: isEn ? "Password updated. Other sessions revoked." : "密码已更新，其他设备会话已失效。" });
    } catch (reason) {
      setPwdNotice({ type: "error", text: reason instanceof Error ? reason.message : "修改失败" });
    } finally {
      setPwdBusy(false);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setTokenNotice({ type: "success", text: isEn ? "Copied to clipboard." : "已复制到剪贴板" });
    } catch {
      setTokenNotice({ type: "error", text: isEn ? "Clipboard unavailable. Copy manually." : "无法自动复制，请手动选择" });
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "http://127.0.0.1:8080";
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        subhub: {
          url: `${origin}/api/v1/mcp`,
          headers: { Authorization: `Bearer ${createdToken?.token || "<YOUR_SUBHUB_TOKEN>"}` },
        },
      },
    },
    null,
    2,
  );

  return (
    <AppDialog
      title={isEn ? "SubHub Settings & MCP" : "偏好设置与 MCP 接入"}
      archetype="form"
      accent="deck"
      mobile="sheet"
      size="M"
      open={open}
      footer={null}
      onCancel={handleClose}
      destroyOnHidden
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Segmented
          size="small"
          value={tab}
          onChange={(val) => setTab(val as SettingsTab)}
          options={[
            { value: "channels", label: isEn ? "Channels" : "提醒通道" },
            { value: "mcp", label: isEn ? "MCP Tokens" : "MCP 令牌" },
            { value: "security", label: isEn ? "Security & AI" : "安全与 AI" },
          ]}
        />

        {tab === "channels" ? (
          prefs.isLoading && !pData ? (
            <Skeleton active paragraph={{ rows: 3 }} />
          ) : prefs.error || !pData ? (
            <Alert type="error" showIcon title={isEn ? "Failed to load preferences." : "无法加载通知偏好"} />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {isEn ? "Enable scheduled renewal reminders" : "启用到期自动巡检提醒"}
                </span>
                <Switch size="small" checked={effReminders} onChange={(c) => setRemindersEnabledDraft(c)} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "max-content minmax(0, 1fr)", gap: "8px 12px", alignItems: "center", fontSize: 12 }}>
                <span style={{ color: "var(--color-ink-muted)" }}>{isEn ? "Primary" : "主通道"}</span>
                <SelectableTagGroup
                  mode="single"
                  size="sm"
                  value={effPrimary}
                  onChange={(v) => setPrimaryDraft(v as PrimaryNotificationChannel)}
                  options={[
                    { value: "site", label: isEn ? "In-App" : "站内信" },
                    { value: "email", label: isEn ? "Email" : "SMTP 邮件" },
                    { value: "telegram", label: "Telegram" },
                  ]}
                />

                <span style={{ color: "var(--color-ink-muted)" }}>{isEn ? "Fallback" : "兜底通道"}</span>
                <SelectableTagGroup
                  mode="single"
                  size="sm"
                  value={effFallback}
                  onChange={(v) => setFallbackDraft(v as FallbackNotificationChannel)}
                  options={[
                    { value: "none", label: isEn ? "None" : "无" },
                    { value: "site", label: isEn ? "In-App" : "站内信" },
                    { value: "email", label: isEn ? "Email" : "邮件" },
                  ]}
                />

                <span style={{ color: "var(--color-ink-muted)" }}>{isEn ? "Email" : "接收邮箱"}</span>
                <Input
                  size="small"
                  placeholder={authStatus.smtp_enabled ? "you@example.com" : isEn ? "Set SUBHUB_SMTP_HOST in .env to send" : "需在环境变量配置 SUBHUB_SMTP_HOST"}
                  value={effEmail}
                  onChange={(e) => setEmailDraft(e.target.value)}
                />

                <span style={{ color: "var(--color-ink-muted)" }}>Telegram ID</span>
                <Input
                  size="small"
                  placeholder={authStatus.telegram_enabled ? "123456789" : isEn ? "Set SUBHUB_TELEGRAM_BOT_TOKEN in .env" : "需在环境变量配置 SUBHUB_TELEGRAM_BOT_TOKEN"}
                  value={effTg}
                  onChange={(e) => setTgChatDraft(e.target.value)}
                />
              </div>

              <div style={{ fontSize: 11.5, color: "var(--color-ink-muted)" }}>
                {isEn
                  ? "Configure Generic HTTPS Webhook inside Reminders & Logs."
                  : "通用 HTTPS Webhook 请在主界面「提醒与日志」中配置与测试。"}
              </div>

              {prefsNotice ? <Alert type={prefsNotice.type} showIcon title={prefsNotice.text} /> : null}
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button size="small" type="primary" loading={savingPrefs} onClick={() => void savePreferences()}>
                  {isEn ? "Save preferences" : "保存通道偏好"}
                </Button>
              </div>
            </div>
          )
        ) : null}

        {tab === "mcp" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <Input
                size="small"
                style={{ flex: "1 1 160px" }}
                placeholder={isEn ? "Token label (e.g., Cursor / Claude Desktop)" : "令牌名称（如 Cursor / Claude Desktop）"}
                value={tokenName}
                onChange={(e) => setTokenName(e.target.value)}
                disabled={tokenBusy}
              />
              <Checkbox.Group
                value={tokenScopes}
                onChange={(vals) => setTokenScopes(vals as string[])}
                options={[
                  { label: isEn ? "Read" : "只读", value: "subhub:read" },
                  { label: isEn ? "Write" : "写入", value: "subhub:write" },
                ]}
              />
              <Button size="small" type="primary" icon={<Plus size={12} />} loading={tokenBusy} disabled={!tokenName.trim() || !tokenScopes.length} onClick={() => void createToken()}>
                {isEn ? "Create" : "生成"}
              </Button>
            </div>

            {tokenNotice ? <Alert type={tokenNotice.type} showIcon title={tokenNotice.text} /> : null}

            {createdToken ? (
              <div style={{ padding: 8, borderRadius: 8, border: "1px solid var(--submate-border-l2, var(--color-border))", background: "var(--submate-surface-l2, var(--color-bg-alt))", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <code style={{ fontSize: 11.5, wordBreak: "break-all" }}>{createdToken.token}</code>
                  <Button size="small" icon={<Copy size={12} />} onClick={() => void copyText(createdToken.token)}>
                    {isEn ? "Copy" : "复制"}
                  </Button>
                </div>
              </div>
            ) : null}

            <div style={{ display: "grid", gap: 6 }}>
              {(tokens.data ?? []).filter((t) => !t.revoked_at).length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--color-ink-muted)", padding: "6px 0" }}>
                  {isEn ? "No active MCP tokens yet." : "暂无有效 MCP 令牌"}
                </div>
              ) : (
                (tokens.data ?? [])
                  .filter((t) => !t.revoked_at)
                  .map((tok) => (
                    <div key={tok.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 9px", borderRadius: 8, border: "1px solid var(--submate-border-l2, var(--color-border))", fontSize: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap" }}>
                        <KeyRound size={12} aria-hidden="true" />
                        <strong>{tok.name}</strong>
                        <code style={{ fontSize: 11, color: "var(--color-ink-muted)" }}>{tok.token_prefix}…</code>
                        {tok.scopes.map((s) => (
                          <Tag key={s} style={{ margin: 0, fontSize: 10.5 }}>{s}</Tag>
                        ))}
                      </div>
                      <Button size="small" type="text" danger icon={<Trash2 size={12} />} onClick={() => void revokeToken(tok.id)}>
                        {isEn ? "Revoke" : "吊销"}
                      </Button>
                    </div>
                  ))
              )}
            </div>

            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5, color: "var(--color-ink-muted)" }}>
                <span>{isEn ? "Client config (Claude Desktop / Cursor / Antigravity)" : "客户端配置示例（Claude Desktop / Cursor / Antigravity）"}</span>
                <Button size="small" type="text" icon={<Copy size={11} />} onClick={() => void copyText(mcpSnippet)}>
                  {isEn ? "Copy JSON" : "复制 JSON"}
                </Button>
              </div>
              <pre style={{ margin: 0, padding: 8, borderRadius: 8, border: "1px solid var(--submate-border-l2, var(--color-border))", background: "var(--submate-surface-l2, var(--color-bg-alt))", fontSize: 11, overflowX: "auto" }}>
                {mcpSnippet}
              </pre>
            </div>
          </div>
        ) : null}

        {tab === "security" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 11.5 }}>
              <Tag color={authStatus.smtp_enabled ? "success" : "default"} style={{ margin: 0 }}>
                SMTP: {authStatus.smtp_enabled ? (isEn ? "Enabled" : "已启用") : (isEn ? "Off" : "未配置")}
              </Tag>
              <Tag color={authStatus.telegram_enabled ? "success" : "default"} style={{ margin: 0 }}>
                Telegram: {authStatus.telegram_enabled ? (isEn ? "Enabled" : "已启用") : (isEn ? "Off" : "未配置")}
              </Tag>
              <Tag color={authStatus.ai_text_enabled ? "success" : "default"} style={{ margin: 0 }}>
                {isEn ? "Text AI (BYOK/Ollama)" : "文本 AI 增强"}: {authStatus.ai_text_enabled ? (isEn ? "Enabled" : "已启用") : (isEn ? "Offline Regex" : "离线正则")}
              </Tag>
              <Tag color={authStatus.ai_vision_enabled ? "success" : "default"} style={{ margin: 0 }}>
                {isEn ? "Vision AI" : "多模态识图"}: {authStatus.ai_vision_enabled ? (isEn ? "Enabled" : "已启用") : (isEn ? "Off" : "未配置")}
              </Tag>
            </div>

            <div style={{ display: "grid", gap: 8, paddingTop: 6, borderTop: "1px solid var(--submate-border-l2, var(--color-border))" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600 }}>
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{isEn ? "Change password" : "修改登录密码"}</span>
              </div>
              <Input.Password size="small" autoComplete="current-password" placeholder={isEn ? "Current password" : "当前密码"} value={curPwd} onChange={(e) => setCurPwd(e.target.value)} />
              <Input.Password size="small" autoComplete="new-password" placeholder={isEn ? "New password (min 8 chars)" : "新密码（至少 8 位）"} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} />
              <Input.Password size="small" autoComplete="new-password" placeholder={isEn ? "Confirm new password" : "确认新密码"} value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} />
              {pwdNotice ? <Alert type={pwdNotice.type} showIcon title={pwdNotice.text} /> : null}
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button size="small" type="primary" loading={pwdBusy} onClick={() => void changePassword()}>
                  {isEn ? "Update password" : "更新密码"}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 8, borderTop: "1px solid var(--submate-border-l2, var(--color-border))", fontSize: 11.5, color: "var(--color-ink-muted)" }}>
          <span>{isEn ? `Signed in as ${authStatus.user?.display_name ?? authStatus.user?.username ?? "Owner"}` : `当前账号：${authStatus.user?.display_name ?? authStatus.user?.username ?? "Owner"}`}</span>
          <Button size="small" type="text" danger icon={<LogOut size={12} />} loading={loggingOut} onClick={onLogout}>
            {isEn ? "Sign out" : "退出登录"}
          </Button>
        </div>
      </div>
    </AppDialog>
  );
}
