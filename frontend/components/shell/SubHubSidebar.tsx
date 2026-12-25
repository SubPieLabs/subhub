"use client";

import React, { useState, useSyncExternalStore } from "react";
import { Dropdown, Tooltip } from "antd";
import type { MenuProps } from "antd";
import { DownOutlined, KeyOutlined, LogoutOutlined, SettingOutlined } from "@ant-design/icons";
import { motion, useReducedMotion } from "framer-motion";
import { BookMarked, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { SubHubMark } from "@/components/services/SubHubMark";
import { MOTION_SPRING_GLIDE } from "@/components/motion/tokens";
import { useLocale } from "@/lib/i18n/I18nProvider";
import type { AuthUser } from "@/lib/notification-preferences-model";
import styles from "./WorkspaceSidebar.module.css";

const SIDEBAR_STORAGE_KEY = "subhub-oss:sidebar";
const SIDEBAR_CHANGE_EVENT = "subhub:sidebar-change";
const NARROW_QUERY = "(max-width: 1099px)";

type SidebarPreference = "auto" | "expanded" | "collapsed";

function subscribeSidebarPreference(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(SIDEBAR_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SIDEBAR_CHANGE_EVENT, callback);
  };
}

function readSidebarPreference(): SidebarPreference {
  if (typeof window === "undefined") return "auto";
  const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
  return stored === "expanded" || stored === "collapsed" ? stored : "auto";
}

function subscribeNarrow(callback: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(NARROW_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

function readNarrow(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(NARROW_QUERY).matches;
}

export function SubHubSidebar({
  user,
  onOpenSettings,
  onLogout,
  loggingOut,
}: {
  user: AuthUser;
  onOpenSettings: (tab: "channels" | "mcp" | "security") => void;
  onLogout: () => void;
  loggingOut: boolean;
}) {
  const isEn = useLocale() === "en";
  const reduced = useReducedMotion();
  const [accountOpen, setAccountOpen] = useState(false);

  const preference = useSyncExternalStore(subscribeSidebarPreference, readSidebarPreference, () => "auto" as SidebarPreference);
  const narrow = useSyncExternalStore(subscribeNarrow, readNarrow, () => false);
  const collapsed = preference === "collapsed" || (preference === "auto" && narrow);

  const toggle = () => {
    const next: SidebarPreference = collapsed ? "expanded" : "collapsed";
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next);
      window.dispatchEvent(new Event(SIDEBAR_CHANGE_EVENT));
    } catch {
      // Ignore storage failures.
    }
  };

  const displayName = user.display_name || user.username || (isEn ? "Owner" : "管理员");
  const initial = displayName.trim().slice(0, 1).toUpperCase() || "S";
  const railTip = (label: string) => (collapsed ? label : undefined);

  const dropdownItems: MenuProps["items"] = [
    {
      key: "channels",
      icon: <SettingOutlined />,
      label: isEn ? "Notification channels" : "提醒通道偏好",
      onClick: () => onOpenSettings("channels"),
    },
    {
      key: "mcp",
      icon: <KeyOutlined />,
      label: isEn ? "MCP Access Tokens" : "MCP 接入令牌",
      onClick: () => onOpenSettings("mcp"),
    },
    { type: "divider" as const },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: loggingOut ? (isEn ? "Signing out..." : "正在退出…") : (isEn ? "Sign out" : "退出登录"),
      disabled: loggingOut,
      onClick: onLogout,
    },
  ];

  return (
    <aside className={styles.sidebar} data-collapsed={collapsed ? "true" : "false"}>
      <a href="#subhub-main" className={styles.brand} title="SubHub">
        <span className={styles.brandMarkIcon} aria-hidden="true">
          <SubHubMark size={24} />
        </span>
        <span className={styles.brandText}>
          <span className={styles.brandTitle}>SubHub</span>
        </span>
      </a>

      {/* Standalone single-item workspace navigation */}
      <nav aria-label={isEn ? "Workspace navigation" : "工作台导航"} className={styles.nav}>
        <Tooltip title={railTip("SubHub")} placement="right" mouseEnterDelay={0.25}>
          <a href="#subhub-main" aria-current="page" aria-label={collapsed ? "SubHub" : undefined} className={styles.navItem}>
            <motion.span
              className={styles.activePill}
              transition={reduced ? { duration: 0 } : MOTION_SPRING_GLIDE}
            />
            <span className={styles.navIcon}>
              <BookMarked size={17} strokeWidth={2.4} />
            </span>
            <span className={styles.navLabel} title="SubHub">
              SubHub
            </span>
          </a>
        </Tooltip>
      </nav>

      <div className={styles.footer}>
        <Tooltip title={railTip(collapsed ? (isEn ? "Expand sidebar" : "展开侧栏") : (isEn ? "Collapse sidebar" : "收起侧栏"))} placement="right">
          <button
            type="button"
            className={styles.footerButton}
            onClick={toggle}
            aria-label={collapsed ? (isEn ? "Expand sidebar" : "展开侧栏") : (isEn ? "Collapse sidebar" : "收起侧栏")}
            aria-expanded={!collapsed}
          >
            <span className={styles.footerIcon}>
              {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </span>
            <span className={styles.toggleLabel}>{isEn ? "Collapse" : "收起侧栏"}</span>
          </button>
        </Tooltip>

        <Dropdown
          menu={{ items: dropdownItems }}
          placement="topLeft"
          trigger={["click"]}
          open={accountOpen}
          onOpenChange={setAccountOpen}
          autoFocus
        >
          <button
            type="button"
            className={styles.footerButton}
            aria-label={isEn ? "Account menu" : "账号菜单"}
            aria-haspopup="menu"
            aria-expanded={accountOpen}
          >
            <span className={styles.footerIcon}>
              <span
                aria-hidden="true"
                style={{
                  display: "grid",
                  placeItems: "center",
                  width: 24,
                  height: 24,
                  borderRadius: 999,
                  background: "var(--submate-surface-l2, var(--color-bg-alt))",
                  border: "1px solid var(--submate-border-l1, var(--color-border))",
                  color: "var(--color-ink)",
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {initial}
              </span>
            </span>
            <span className={styles.accountText}>
              <span className={styles.accountName}>{displayName}</span>
              <span className={styles.accountRole}>
                {user.is_admin ? (isEn ? "SubHub · Admin" : "SubHub · 管理员") : (isEn ? "SubHub · Member" : "SubHub · 成员")}
              </span>
            </span>
            <DownOutlined aria-hidden="true" className={styles.accountCaret} />
          </button>
        </Dropdown>
      </div>
    </aside>
  );
}
