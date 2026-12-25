"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, Input, Tooltip } from "antd";
import { GlobalOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import { useCommerceTheme } from "@/components/commerce-theme";
import { originFromEvent } from "@/components/motion/theme-reveal";
import { SubHubMark } from "@/components/services/SubHubMark";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n/I18nProvider";
import type { AuthUser } from "@/lib/notification-preferences-model";
import { safeHubErrorText } from "@/lib/subscription-hub";
import styles from "./auth.module.css";

export function AuthGate({
  mode,
  onAuthenticated,
}: {
  mode: "setup" | "login";
  onAuthenticated: (user: AuthUser) => void;
}) {
  const { dark, toggleTheme } = useCommerceTheme();
  const { locale, toggleLocale } = useI18n();
  const isEn = locale === "en";

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError(isEn ? "Enter a username." : "请填写用户名");
      return;
    }
    if (mode === "setup") {
      if (password.length < 8) {
        setError(isEn ? "Password must be at least 8 characters." : "密码至少需要 8 位字符");
        return;
      }
      if (password !== confirmPassword) {
        setError(isEn ? "Passwords do not match." : "两次输入的密码不一致");
        return;
      }
    } else if (!password) {
      setError(isEn ? "Enter your password." : "请填写登录密码");
      return;
    }

    setBusy(true);
    try {
      const endpoint = mode === "setup" ? "/auth/setup" : "/auth/login";
      const body =
        mode === "setup"
          ? { username: cleanUser, display_name: displayName.trim() || cleanUser, password }
          : { username: cleanUser, password };
      const res = await apiFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        let payload: unknown = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }
        throw new Error(safeHubErrorText(payload, isEn ? "Authentication failed." : "认证失败，请重试"));
      }
      const user = (await res.json()) as AuthUser;
      onAuthenticated(user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : isEn ? "Request failed." : "请求失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.topControls}>
        <Tooltip title={isEn ? "切换为简体中文" : "Switch to English"}>
          <Button size="small" icon={<GlobalOutlined />} onClick={toggleLocale}>
            {isEn ? "中文" : "EN"}
          </Button>
        </Tooltip>
        <Tooltip title={dark ? (isEn ? "Light mode" : "切换浅色") : (isEn ? "Dark mode" : "切换深色")}>
          <Button
            size="small"
            aria-label={dark ? (isEn ? "Switch to light mode" : "切换浅色主题") : (isEn ? "Switch to dark mode" : "切换深色主题")}
            icon={dark ? <SunOutlined /> : <MoonOutlined />}
            onClick={(event) => toggleTheme(originFromEvent(event))}
          />
        </Tooltip>
      </div>

      <main className={styles.card}>
        <div className={styles.brandRow}>
          <SubHubMark size={38} />
          <div className={styles.brandMeta}>
            <h1 className={styles.title}>
              {mode === "setup"
                ? isEn
                  ? "Set up SubHub"
                  : "初始化 SubHub 账本"
                : isEn
                  ? "Sign in to SubHub"
                  : "登录 SubHub 账本"}
            </h1>
            <p className={styles.subtitle}>
              {mode === "setup"
                ? isEn
                  ? "Create your local admin account. No default passwords."
                  : "首次使用请创建本地管理员账号（无默认密码）。"
                : isEn
                  ? "Self-hosted personal subscription ledger."
                  : "本地自托管的个人订阅账本。"}
            </p>
          </div>
        </div>

        {error ? <Alert type="error" showIcon title={error} /> : null}

        <form onSubmit={(e) => void handleSubmit(e)} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="subhub-username" className={styles.label}>
              {isEn ? "Username" : "管理员账号"}
            </label>
            <Input
              id="subhub-username"
              autoComplete="username"
              autoFocus
              maxLength={64}
              placeholder={isEn ? "e.g., owner" : "如 owner 或 admin"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={busy}
            />
          </div>

          {mode === "setup" ? (
            <div className={styles.field}>
              <label htmlFor="subhub-display-name" className={styles.label}>
                {isEn ? "Display name (optional)" : "显示名称（选填）"}
              </label>
              <Input
                id="subhub-display-name"
                maxLength={64}
                placeholder={isEn ? "Owner" : "Owner"}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={busy}
              />
            </div>
          ) : null}

          <div className={styles.field}>
            <label htmlFor="subhub-password" className={styles.label}>
              {isEn ? "Password" : "密码"}
            </label>
            <Input.Password
              id="subhub-password"
              autoComplete={mode === "setup" ? "new-password" : "current-password"}
              maxLength={128}
              placeholder={mode === "setup" ? (isEn ? "At least 8 characters" : "至少 8 位字符") : isEn ? "Enter password" : "请输入密码"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
          </div>

          {mode === "setup" ? (
            <div className={styles.field}>
              <label htmlFor="subhub-confirm-password" className={styles.label}>
                {isEn ? "Confirm password" : "确认密码"}
              </label>
              <Input.Password
                id="subhub-confirm-password"
                autoComplete="new-password"
                maxLength={128}
                placeholder={isEn ? "Repeat password" : "再次输入密码"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={busy}
              />
            </div>
          ) : null}

          <Button type="primary" htmlType="submit" loading={busy} block style={{ marginTop: 4, height: 34 }}>
            {mode === "setup"
              ? isEn
                ? "Create Admin & Enter"
                : "创建管理员并进入"
              : isEn
                ? "Sign in"
                : "登录"}
          </Button>
        </form>

        <p className={styles.footnote}>
          {isEn
            ? "Data stays in your local SQLite database · Argon2id · MIT Open Source"
            : "所有数据保存在本地 SQLite · Argon2id 哈希 · MIT 开源"}
        </p>
      </main>
    </div>
  );
}
