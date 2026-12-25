"use client";

import { Alert, Button, Empty, Pagination, Skeleton, Tag } from "antd";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import type {
  HubReminderChannel,
  HubReminderLogListResponse,
  HubReminderLogStatus,
} from "@/lib/subscription-hub";
import styles from "./hub.module.css";

export type LogFilter = "all" | HubReminderLogStatus;

export const REMINDER_CHANNEL_LABELS: Record<HubReminderChannel, { zh: string; en: string }> = {
  site: { zh: "站内信", en: "In-App" },
  email: { zh: "邮件", en: "Email" },
  telegram: { zh: "Telegram", en: "Telegram" },
  webhook: { zh: "Webhook", en: "Webhook" },
};

const STATUS_META: Record<HubReminderLogStatus, { zh: string; en: string; color: string }> = {
  sent: { zh: "已送达", en: "Sent", color: "success" },
  failed: { zh: "失败", en: "Failed", color: "error" },
  skipped: { zh: "已跳过", en: "Skipped", color: "default" },
};

function formatLogTime(iso: string, isEn: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Intl.DateTimeFormat(isEn ? "en-US" : "zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ts));
}

export function HubReminderLogsPane({
  isEn,
  data,
  error,
  isLoading,
  logFilter,
  logPage,
  onChangeFilter,
  onChangePage,
  onRetry,
}: {
  isEn: boolean;
  data?: HubReminderLogListResponse;
  error: unknown;
  isLoading: boolean;
  logFilter: LogFilter;
  logPage: number;
  onChangeFilter: (next: LogFilter) => void;
  onChangePage: (page: number) => void;
  onRetry: () => void;
}) {
  const visibleLogs = (data?.items ?? []).filter((item) => logFilter === "all" || item.status === logFilter);

  return (
    <div className={styles.logsPane}>
      <div className={styles.logsFilterRow}>
        <SelectableTagGroup
          mode="single"
          size="sm"
          ariaLabel={isEn ? "Filter logs by status" : "按投递状态筛选日志"}
          value={logFilter}
          onChange={(val) => onChangeFilter(val as LogFilter)}
          options={[
            { value: "all", label: isEn ? `All (${data?.total ?? 0})` : `全部 (${data?.total ?? 0})` },
            { value: "sent", label: isEn ? "Sent" : "已送达" },
            { value: "failed", label: isEn ? "Failed" : "失败" },
            { value: "skipped", label: isEn ? "Skipped" : "已跳过" },
          ]}
        />
      </div>

      {isLoading && !data ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : error ? (
        <Alert
          type="error"
          showIcon
          title={error instanceof Error ? error.message : isEn ? "Failed to load logs." : "发送日志读取失败"}
          action={<Button size="small" onClick={onRetry}>{isEn ? "Retry" : "重试"}</Button>}
        />
      ) : visibleLogs.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={isEn ? "No reminder delivery records yet." : "暂无到期提醒发送记录"}
        />
      ) : (
        <ul className={styles.logList} aria-label={isEn ? "Reminder delivery logs" : "到期提醒发送日志列表"}>
          {visibleLogs.map((item) => {
            const statusMeta = STATUS_META[item.status];
            const channelLabel = REMINDER_CHANNEL_LABELS[item.channel]?.[isEn ? "en" : "zh"] ?? item.channel;
            return (
              <li key={item.id} className={styles.logRow}>
                <span className={styles.logTime}>{formatLogTime(item.created_at, isEn)}</span>
                <span className={styles.logTitleGroup}>
                  <strong>{item.subscription_title}</strong>
                  <span className={styles.fieldHint}>
                    {isEn ? `${item.reminder_day}d before ${item.expires_on}` : `到期 ${item.expires_on} · 提前 ${item.reminder_day} 天`}
                  </span>
                </span>
                <span className={styles.logBadges}>
                  <Tag style={{ margin: 0 }}>{channelLabel}</Tag>
                  <Tag color={statusMeta.color} style={{ margin: 0 }}>{isEn ? statusMeta.en : statusMeta.zh}</Tag>
                </span>
                {item.failure_reason ? (
                  <span className={styles.logReason} title={item.failure_reason}>{item.failure_reason}</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {(data?.total ?? 0) > 20 ? (
        <div className={styles.pagination}>
          <Pagination
            size="small"
            current={logPage}
            pageSize={20}
            total={data?.total ?? 0}
            showSizeChanger={false}
            onChange={onChangePage}
          />
        </div>
      ) : null}
    </div>
  );
}
