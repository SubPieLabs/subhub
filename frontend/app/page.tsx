"use client";

import { useState } from "react";
import useSWR from "swr";
import { Alert, Button, Skeleton } from "antd";
import { ConsumerShell } from "@/components/layout/ConsumerShell";
import { AuthGate } from "@/components/shell/AuthGate";
import { SettingsDialog, type SettingsTab } from "@/components/shell/SettingsDialog";
import { SubHubSidebar } from "@/components/shell/SubHubSidebar";
import { SubHubTopBar } from "@/components/shell/SubHubTopBar";
import { SubscriptionHub } from "@/components/subscription-hub/SubscriptionHub";
import { apiFetch } from "@/lib/api";
import type { AuthStatusResponse, AuthUser } from "@/lib/notification-preferences-model";

async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await apiFetch("/auth/status", { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as AuthStatusResponse;
}

export default function HomePage() {
  const { data, error, isLoading, mutate } = useSWR(["auth-status"], fetchAuthStatus, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const [settingsState, setSettingsState] = useState<{ open: boolean; tab: SettingsTab }>({
    open: false,
    tab: "channels",
  });
  const [loggingOut, setLoggingOut] = useState(false);

  const openSettings = (tab: SettingsTab) => setSettingsState({ open: true, tab });

  async function handleAuthenticated(user: AuthUser) {
    await mutate(
      (prev) => ({
        initialized: true,
        authenticated: true,
        user,
        ai_text_enabled: prev?.ai_text_enabled ?? false,
        ai_vision_enabled: prev?.ai_vision_enabled ?? false,
        smtp_enabled: prev?.smtp_enabled ?? false,
        telegram_enabled: prev?.telegram_enabled ?? false,
      }),
      { revalidate: true },
    );
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } finally {
      setLoggingOut(false);
      setSettingsState((prev) => ({ ...prev, open: false }));
      await mutate();
    }
  }

  if (isLoading) {
    return (
      <main style={{ display: "grid", placeItems: "center", minHeight: "100dvh", padding: 24, background: "var(--color-bg)" }}>
        <div style={{ width: "min(360px, 100%)" }}>
          <Skeleton active paragraph={{ rows: 3 }} />
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main style={{ display: "grid", placeItems: "center", minHeight: "100dvh", padding: 24, background: "var(--color-bg)" }}>
        <Alert
          type="error"
          showIcon
          title="Unable to reach SubHub backend"
          description="Check that the SubHub API server is running and reload."
          action={<Button size="small" onClick={() => void mutate()}>Retry</Button>}
        />
      </main>
    );
  }

  if (!data.initialized) {
    return <AuthGate mode="setup" onAuthenticated={(user) => void handleAuthenticated(user)} />;
  }

  if (!data.authenticated || !data.user) {
    return <AuthGate mode="login" onAuthenticated={(user) => void handleAuthenticated(user)} />;
  }

  return (
    <>
      <ConsumerShell
        mainId="subhub-main"
        mainTabIndex={-1}
        navigation={
          <SubHubSidebar
            user={data.user}
            onOpenSettings={openSettings}
            onLogout={() => void handleLogout()}
            loggingOut={loggingOut}
          />
        }
        header={<SubHubTopBar onOpenSettings={openSettings} />}
        contentVariant="workspace"
      >
        <SubscriptionHub user={data.user} onOpenSettings={openSettings} />
      </ConsumerShell>

      <SettingsDialog
        open={settingsState.open}
        initialTab={settingsState.tab}
        authStatus={data}
        onClose={() => setSettingsState((prev) => ({ ...prev, open: false }))}
        onLogout={() => void handleLogout()}
        loggingOut={loggingOut}
      />
    </>
  );
}
