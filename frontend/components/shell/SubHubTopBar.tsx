"use client";

import { Button, Tooltip } from "antd";
import { GlobalOutlined, MoonOutlined, SettingOutlined, SunOutlined } from "@ant-design/icons";
import layout from "@/components/layout/ConsumerShell.module.css";
import { useCommerceTheme } from "@/components/commerce-theme";
import { originFromEvent } from "@/components/motion/theme-reveal";
import { useI18n } from "@/lib/i18n/I18nProvider";
import { SubHubNotificationBell } from "./SubHubNotificationBell";

export function SubHubTopBar({ onOpenSettings }: { onOpenSettings: (tab: "channels" | "mcp" | "security") => void }) {
  const { dark, toggleTheme } = useCommerceTheme();
  const { locale, toggleLocale } = useI18n();
  const isEn = locale === "en";

  return (
    <div className={layout.workspaceTopBar} data-has-actions="false">
      <h1 className={layout.workspaceTopBarTitle}>
        {isEn ? "SubHub Ledger" : "订阅账本"}
      </h1>

      <div data-workspace-tools className={layout.workspaceTools} style={{ minWidth: "max-content" }}>
        <Tooltip title={isEn ? "切换为简体中文" : "Switch to English"}>
          <Button
            size="small"
            icon={<GlobalOutlined />}
            aria-label={isEn ? "Switch language to Chinese" : "切换语言为英文"}
            onClick={toggleLocale}
          >
            {isEn ? "中文" : "EN"}
          </Button>
        </Tooltip>

        <Tooltip title={dark ? (isEn ? "Light mode" : "切换浅色") : (isEn ? "Dark mode" : "切换深色")}>
          <Button
            size="small"
            aria-label={dark ? (isEn ? "Switch to light mode" : "切换浅色主题") : (isEn ? "Switch to dark mode" : "切换深色主题")}
            onClick={(event) => toggleTheme(originFromEvent(event))}
            icon={dark ? <SunOutlined /> : <MoonOutlined />}
          />
        </Tooltip>

        <Tooltip title={isEn ? "Settings & MCP Tokens" : "偏好设置与 MCP 令牌"}>
          <Button
            size="small"
            aria-label={isEn ? "Open settings" : "打开设置与 MCP 令牌"}
            onClick={() => onOpenSettings("channels")}
            icon={<SettingOutlined />}
          />
        </Tooltip>

        <SubHubNotificationBell onOpenPreferences={() => onOpenSettings("channels")} />
      </div>
    </div>
  );
}
