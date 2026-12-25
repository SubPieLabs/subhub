"use client";

import { useCallback, useState } from "react";
import useSWR from "swr";
import { Badge, Button, Popover, Tooltip } from "antd";
import { BellOutlined, CheckCircleOutlined, SettingOutlined } from "@ant-design/icons";
import { formatDistanceToNow } from "date-fns";
import { enUS, zhCN } from "date-fns/locale";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import type { InAppNotificationItem } from "@/lib/notification-preferences-model";
import styles from "./WorkspaceNotificationCenter.module.css";

export function SubHubNotificationBell({ onOpenPreferences }: { onOpenPreferences: () => void }) {
  const isEn = useLocale() === "en";
  const [open, setOpen] = useState(false);

  const { data, error, mutate } = useSWR<InAppNotificationItem[]>(
    ["subhub-in-app-notifications"],
    async () => {
      const res = await apiFetch("/notifications", { cache: "no-store" });
      if (!res.ok) throw new Error("notifications_unavailable");
      return (await res.json()) as InAppNotificationItem[];
    },
    { revalidateOnFocus: false, shouldRetryOnError: false, refreshInterval: 120_000 },
  );

  const notifications = Array.isArray(data) ? data : [];
  const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
  const unreadCount = unreadIds.length;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (nextOpen) void mutate();
    },
    [mutate],
  );

  const markRead = async (ids: number[]) => {
    if (!ids.length) return;
    const res = await apiFetch("/notifications/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (res.ok) void mutate();
  };

  const clearAll = async () => {
    const res = await apiFetch("/notifications", { method: "DELETE" });
    if (res.ok) void mutate();
  };

  const content = (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <span className={styles.panelTitle}>{isEn ? "Notifications" : "站内提醒"}</span>
        <div className={styles.panelActions}>
          {!error && unreadCount > 0 ? (
            <Button type="link" size="small" onClick={() => void markRead(unreadIds)}>
              {isEn ? "Mark all read" : "标为已读"}
            </Button>
          ) : null}
          {!error && notifications.length > 0 ? (
            <Button type="text" danger size="small" onClick={() => void clearAll()}>
              {isEn ? "Clear" : "清空"}
            </Button>
          ) : null}
          <Tooltip title={isEn ? "Channel settings" : "提醒通道偏好"}>
            <Button
              type="text"
              size="small"
              icon={<SettingOutlined />}
              aria-label={isEn ? "Notification preferences" : "通知偏好设置"}
              onClick={() => {
                setOpen(false);
                onOpenPreferences();
              }}
            />
          </Tooltip>
        </div>
      </div>
      <div className={styles.panelScroll}>
        {error ? (
          <div role="alert" className={styles.emptyState}>
            {isEn ? "Notifications unavailable." : "通知暂时无法读取。"}
            <Button type="link" size="small" onClick={() => void mutate()}>
              {isEn ? "Retry" : "重试"}
            </Button>
          </div>
        ) : !data ? (
          <div role="status" className={styles.emptyState}>
            {isEn ? "Loading..." : "正在加载…"}
          </div>
        ) : notifications.length === 0 ? (
          <div className={styles.emptyState}>{isEn ? "No reminders yet" : "暂无站内提醒"}</div>
        ) : (
          <div className={styles.list}>
            {notifications.map((item) => (
              <div
                key={item.id}
                role={!item.is_read ? "button" : undefined}
                tabIndex={!item.is_read ? 0 : undefined}
                className={[
                  styles.item,
                  !item.is_read && styles.itemUnread,
                  !item.is_read && styles.itemInteractive,
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => {
                  if (!item.is_read) void markRead([item.id]);
                }}
                onKeyDown={(e) => {
                  if (!item.is_read && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    void markRead([item.id]);
                  }
                }}
              >
                <div className={styles.itemIconWrap}>
                  {item.is_read ? (
                    <CheckCircleOutlined style={{ color: "var(--color-ink-muted)" }} />
                  ) : (
                    <Badge dot color="var(--color-primary)" offset={[0, 4]}>
                      <BellOutlined style={{ color: "var(--color-primary)" }} />
                    </Badge>
                  )}
                </div>
                <div className={styles.itemBody}>
                  <div className={styles.itemHead}>
                    <span className={[styles.itemTitle, item.is_read && styles.itemTitleRead].filter(Boolean).join(" ")}>
                      {item.title}
                    </span>
                    <span className={styles.itemTime}>
                      {formatDistanceToNow(new Date(item.created_at), {
                        addSuffix: true,
                        locale: isEn ? enUS : zhCN,
                      })}
                    </span>
                  </div>
                  <div className={styles.itemContent}>{item.content}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      open={open}
      onOpenChange={handleOpenChange}
      placement="bottomRight"
      styles={{ root: { maxWidth: "calc(100vw - 24px)" } }}
    >
      <span className={styles.bellHost}>
        <button
          type="button"
          aria-label={isEn ? `Notifications, ${unreadCount} unread` : `站内提醒，当前 ${unreadCount} 条未读`}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={styles.bellBtn}
        >
          <BellOutlined className={styles.bellIcon} />
        </button>
        {unreadCount > 0 ? (
          <span className={styles.unreadBadge} aria-hidden="true">
            {unreadCount > 99 ? "99+" : String(unreadCount)}
          </span>
        ) : null}
      </span>
    </Popover>
  );
}
