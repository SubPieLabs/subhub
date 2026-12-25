"use client";

import type { ReactNode } from "react";
import { Button, Dropdown, type MenuProps } from "antd";
import { CreditCard, MoreHorizontal } from "lucide-react";

import type { AppLocale } from "@/lib/i18n/types";
import {
  HUB_CADENCES,
  HUB_CATEGORIES,
  HUB_CATEGORIES_EN,
  safeExternalHttpHref,
  type HubEntry,
} from "@/lib/subscription-hub";
import {
  advanceRenewalDate,
  resolveHubBrandMeta,
  resolveHubCycleProgress,
  resolveHubMonthlyEquivText,
  resolveHubStatusMeta,
} from "./hub-actions-helpers";
import { HUB_CADENCE_LABELS_EN, HUB_CADENCES_EN } from "./hub-cadence-labels";
import styles from "./hub.module.css";

export type HubLedgerCardProps = {
  entry: HubEntry;
  locale: AppLocale;
  today?: string;
  batchMode: boolean;
  isSelected: boolean;
  busyId: number | null;
  batchBusy: boolean;
  handleNode?: ReactNode;
  formatHubAmount: (amount: number | null, currency: string) => string;
  onToggleSelect: (id: number) => void;
  onEdit: (entry: HubEntry) => void;
  onShare: (entry: HubEntry) => void;
  onEditCard: (label: string) => void;
  onOpenImage: (entry: HubEntry) => void;
  onUpdateEntry: (entry: HubEntry, patch: { status?: HubEntry["status"]; expires_on?: string | null }) => void;
  onRequestDelete: (entry: HubEntry) => void;
};

export function HubLedgerCard({
  entry,
  locale,
  today,
  batchMode,
  isSelected,
  busyId,
  batchBusy,
  handleNode,
  formatHubAmount,
  onToggleSelect,
  onEdit,
  onShare,
  onEditCard,
  onOpenImage,
  onUpdateEntry,
  onRequestDelete,
}: HubLedgerCardProps) {
  const isEn = locale === "en";
  const isPaused = entry.status === "paused";
  const isBusy = busyId === entry.id || batchBusy;
  const isDueOrExpired = entry.reminder_due || entry.effective_status === "expired";
  const brand = resolveHubBrandMeta(entry);
  const statusMeta = resolveHubStatusMeta(entry, locale);
  const progress = resolveHubCycleProgress(entry, today, locale);
  const monthlyEquiv = resolveHubMonthlyEquivText(entry, formatHubAmount, locale);
  const paymentTag = (entry.payment_method || "").trim();
  const billingAccountTag = (entry.billing_account || "").trim();
  const manageHref = safeExternalHttpHref(entry.manage_url);
  const cancelHref = safeExternalHttpHref(entry.cancel_url);
  const websiteHref = safeExternalHttpHref(entry.website);
  const primaryExternalHref = manageHref || websiteHref;

  const renewModeLabel =
    entry.cadence === "one_off"
      ? isEn ? "One-time" : "单次购买"
      : entry.auto_renew
        ? isEn ? "Auto-renew" : "自动续费"
        : isEn ? "Manual" : "手动续费";
  const cadenceLabel = isEn
    ? HUB_CADENCE_LABELS_EN[entry.cadence]
    : entry.cadence === "one_off" ? "单次" : `按${HUB_CADENCES[entry.cadence]}计费`;

  const cardMenuItems: MenuProps["items"] = [
    { key: "edit", label: isEn ? "Edit" : "编辑订阅", onClick: () => onEdit(entry) },
    { key: "share", label: isEn ? "Share" : "分享订阅", onClick: () => onShare(entry) },
    ...(manageHref
      ? [{ key: "manage-url", label: <a href={manageHref} target="_blank" rel="noopener noreferrer">{isEn ? "Manage / Renew ↗" : "续费/管理直达 ↗"}</a> }]
      : []),
    ...(cancelHref
      ? [{ key: "cancel-url", label: <a href={cancelHref} target="_blank" rel="noopener noreferrer">{isEn ? "Cancel subscription ↗" : "取消订阅直达 ↗"}</a> }]
      : []),
    ...(entry.cadence !== "one_off" && !isDueOrExpired
      ? [{
          key: "renew",
          label: isEn ? "Mark renewed" : "确认续期",
          disabled: isBusy,
          onClick: () => onUpdateEntry(entry, { status: "active", expires_on: advanceRenewalDate(entry.expires_on, entry.cadence) }),
        }]
      : []),
    ...(entry.screenshot_name ? [{ key: "shot", label: isEn ? "View receipt" : "查看凭证截图", onClick: () => onOpenImage(entry) }] : []),
    {
      key: "toggle-pause",
      label: isPaused ? (isEn ? "Resume" : "恢复使用") : isEn ? "Pause" : "暂停记录",
      disabled: isBusy,
      onClick: () => onUpdateEntry(entry, { status: isPaused ? "active" : "paused" }),
    },
    { type: "divider" as const },
    { key: "delete", label: isEn ? "Delete" : "删除记录", danger: true, disabled: isBusy, onClick: () => onRequestDelete(entry) },
  ];

  return (
    <article
      className={`${styles.ledgerCard}${isSelected ? ` ${styles.entryCardSelected}` : ""}`}
      data-surface-tier="s3-translucent-deck"
      data-hub-card="true"
      data-status-tone={statusMeta.tone}
    >
      <div className={styles.cardTitleTrack}>
        <span className={styles.brandLead}>
          {batchMode ? (
            <input
              type="checkbox"
              className={styles.rowCheck}
              checked={isSelected}
              onChange={() => onToggleSelect(entry.id)}
              aria-label={isEn ? `Select ${entry.title}` : `选择 ${entry.title}`}
            />
          ) : null}
          <span className={styles.brandBadge} data-brand-tone={brand.tone} aria-hidden="true">
            {brand.monogram}
          </span>
        </span>
        <h3 className={styles.cardTitle} title={entry.title}>
          <button
            type="button"
            className={styles.cardTitleBtn}
            onClick={() => onEdit(entry)}
            title={isEn ? `Edit ${entry.title}` : `编辑 ${entry.title}`}
          >
            {entry.title}
          </button>
        </h3>
        <span className={styles.cardStatusBadge} data-tone={statusMeta.tone}>
          {statusMeta.label}
        </span>
        {handleNode}
      </div>

      <div className={styles.cardBodyTrack}>
        <div className={styles.specPills}>
          <span className={styles.specPill}>
            {entry.plan || (isEn ? HUB_CATEGORIES_EN[entry.category] : HUB_CATEGORIES[entry.category])}
          </span>
          {paymentTag ? (
            <button
              type="button"
              className={styles.paymentPill}
              onClick={() => onEditCard(paymentTag)}
              title={isEn ? `Edit masked digits for "${paymentTag}"` : `点击编辑「${paymentTag}」前几位/后四位`}
            >
              <CreditCard size={10} aria-hidden="true" />
              <span>{paymentTag}</span>
            </button>
          ) : null}
          {billingAccountTag ? (
            <span className={styles.specPill} title={billingAccountTag}>
              {billingAccountTag}
            </span>
          ) : null}
          <span className={styles.specPill}>{renewModeLabel}</span>
          <span className={styles.specPill}>{cadenceLabel}</span>
          {entry.screenshot_name ? (
            <button type="button" className={styles.evidencePill} onClick={() => onOpenImage(entry)}>
              {isEn ? "Receipt" : "凭证"}
            </button>
          ) : null}
        </div>

        {entry.notes ? (
          <p className={styles.cardNoteLine} title={entry.notes}>
            {isEn ? `Notes: ${entry.notes}` : `备注：${entry.notes}`}
          </p>
        ) : null}

        <div className={styles.cycleBlock}>
          <div className={styles.cycleMeta}>
            <span>{progress.dateLabel}</span>
            <span className={styles.cycleCountdown} data-tone={progress.tone}>
              {progress.countdownLabel}
            </span>
          </div>
          <div className={styles.cycleTrack} aria-hidden="true">
            {progress.percent !== null ? (
              <span className={styles.cycleFill} data-tone={progress.tone} style={{ width: `${progress.percent}%` }} />
            ) : null}
          </div>
        </div>
      </div>

      <div className={styles.cardFooterTrack}>
        <div className={styles.priceStack}>
          <span className={styles.cardPrice}>
            {formatHubAmount(entry.amount_cents, entry.currency)}
            <small>/{isEn ? HUB_CADENCES_EN[entry.cadence] : HUB_CADENCES[entry.cadence]}</small>
          </span>
          {monthlyEquiv ? <span className={styles.priceEquiv}>{monthlyEquiv}</span> : null}
        </div>
        <div className={styles.cardActions}>
          {isDueOrExpired && entry.cadence !== "one_off" ? (
            <Button
              size="small"
              className={styles.renewBtn}
              loading={busyId === entry.id ? true : undefined}
              disabled={isBusy}
              onClick={() => onUpdateEntry(entry, { status: "active", expires_on: advanceRenewalDate(entry.expires_on, entry.cadence) })}
            >
              {isEn ? "Mark renewed" : "确认续费"}
            </Button>
          ) : null}
          {primaryExternalHref ? (
            <a href={primaryExternalHref} target="_blank" rel="noopener noreferrer" className={styles.quietOpenLink}>
              {isEn ? "Open ↗" : "打开 ↗"}
            </a>
          ) : null}
          <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: cardMenuItems }}>
            <Button
              size="small"
              className={styles.moreBtn}
              icon={<MoreHorizontal size={14} />}
              aria-label={isEn ? `More actions for ${entry.title}` : `${entry.title}更多操作`}
            />
          </Dropdown>
        </div>
      </div>
    </article>
  );
}
