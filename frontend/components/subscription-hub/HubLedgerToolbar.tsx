"use client";

import { Button, Dropdown, Input, Popover, Segmented, Select, type MenuProps } from "antd";
import { Bell, CreditCard, Info, MoreHorizontal, Plus } from "lucide-react";
import { HUB_CATEGORIES, HUB_CATEGORIES_EN, hubMoney, type HubReport } from "@/lib/subscription-hub";
import styles from "./hub.module.css";

export type HubLedgerToolbarProps = {
  isEn: boolean;
  data?: HubReport;
  segmentedFilter: string;
  search: string;
  category: string;
  activePaymentFilter: string;
  savedPaymentMethods: string[];
  managedCardCount: number;
  selectedCurrency: string;
  budgets: HubReport["budgets"];
  budget?: HubReport["budgets"][number];
  batchMode: boolean;
  hasEntries: boolean;
  toolbarMenuItems: MenuProps["items"];
  onChangeFilter: (value: string) => void;
  onChangeSearch: (value: string) => void;
  onChangeCategory: (value: string) => void;
  onChangePaymentFilter: (value: string) => void;
  onChangeCurrency: (value: string) => void;
  onOpenCards: () => void;
  onOpenReminders: () => void;
  onOpenMcpSettings: () => void;
  onOpenNewEntry: () => void;
  onToggleBatchMode: () => void;
};

export function HubLedgerToolbar({
  isEn,
  data,
  segmentedFilter,
  search,
  category,
  activePaymentFilter,
  savedPaymentMethods,
  managedCardCount,
  selectedCurrency,
  budgets,
  budget,
  batchMode,
  hasEntries,
  toolbarMenuItems,
  onChangeFilter,
  onChangeSearch,
  onChangeCategory,
  onChangePaymentFilter,
  onChangeCurrency,
  onOpenCards,
  onOpenReminders,
  onOpenMcpSettings,
  onOpenNewEntry,
  onToggleBatchMode,
}: HubLedgerToolbarProps) {
  return (
    <header className={styles.toolbarScope} aria-label={isEn ? "Subscription ledger overview" : "订阅账本概览"}>
      <div className={styles.toolbar} data-hub-toolbar="true">
        <Segmented
          size="small"
          data-field-w="fit"
          aria-label={isEn ? "Filter by status" : "账本状态筛选"}
          value={segmentedFilter}
          onChange={(val) => onChangeFilter(String(val))}
          options={[
            { value: "all", label: isEn ? `All ${data?.total ?? 0}` : `全部 ${data?.total ?? 0}` },
            { value: "active", label: isEn ? `Active ${data?.active ?? 0}` : `使用中 ${data?.active ?? 0}` },
            { value: "reminders", label: isEn ? `Due soon ${data?.reminders ?? 0}` : `临期提醒 ${data?.reminders ?? 0}` },
            { value: "expired", label: isEn ? `Expired ${data?.expired ?? 0}` : `已到期 ${data?.expired ?? 0}` },
          ]}
        />
        <div className={styles.toolbarRight}>
          <Input
            className={styles.search}
            size="small"
            maxLength={40}
            aria-label={isEn ? "Search subscriptions" : "搜索收集的订阅"}
            placeholder={isEn ? "Search name, account or card" : "搜索订阅、账号或卡尾号"}
            value={search}
            allowClear
            onChange={(e) => onChangeSearch(e.target.value)}
          />
          <Dropdown trigger={["click"]} placement="bottomRight" menu={{ items: toolbarMenuItems }}>
            <Button size="small" className={styles.moreBtn} icon={<MoreHorizontal size={14} />} aria-label={isEn ? "More ledger actions" : "更多账本操作"} />
          </Dropdown>
          <Button type="primary" size="small" data-field-w="fit" icon={<Plus size={13} />} onClick={onOpenNewEntry}>
            {isEn ? "Add entry" : "记一笔"}
          </Button>
        </div>
      </div>

      <div className={styles.kpiGrid} aria-label={isEn ? "Monthly spend summary" : "月度支出汇总"}>
        <div className={styles.kpiCell}>
          <span className={styles.kpiLabelRow}>
            <span className={styles.kpiLabel}>{isEn ? "Est. / mo" : "月估"}</span>
            <Popover
              trigger="click"
              content={
                <div style={{ maxWidth: 260, display: "grid", gap: 6, fontSize: 12, color: "var(--color-ink-muted)" }}>
                  <span>
                    {isEn
                      ? `Estimated from your entries (not actual charges)${budget?.missing_amount_count ? ` · ${budget.missing_amount_count} missing amount` : ""} · Yearly ${hubMoney(budget?.yearly_cents ?? 0, selectedCurrency)}`
                      : `按自填金额折算，非实际扣款${budget?.missing_amount_count ? ` · ${budget.missing_amount_count} 项未填金额` : ""} · 年估 ${hubMoney(budget?.yearly_cents ?? 0, selectedCurrency)}`}
                  </span>
                  <button
                    type="button"
                    className={styles.summaryLinkBtn}
                    style={{ justifySelf: "start" }}
                    onClick={onOpenMcpSettings}
                  >
                    {isEn ? "Connect SubHub MCP →" : "配置 SubHub MCP 接入 →"}
                  </button>
                </div>
              }
            >
              <Button type="text" size="small" className={styles.quietInfoBtn} icon={<Info size={12} />} aria-label={isEn ? "Budget estimation & alert info" : "预算折算与到期提示说明"} />
            </Popover>
          </span>
          <span className={styles.kpiValue}>
            {data ? hubMoney(budget?.monthly_cents ?? 0, selectedCurrency) : "—"}
            <span className={styles.kpiUnit}>{isEn ? `${budget?.recurring_count ?? 0} recurring` : `${budget?.recurring_count ?? 0} 周期项`}</span>
          </span>
        </div>

        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{isEn ? "Est. / yr" : "年估"}</span>
          <span className={styles.kpiValue}>
            {data ? hubMoney(budget?.yearly_cents ?? 0, selectedCurrency) : "—"}
            {budget?.missing_amount_count ? <span className={styles.kpiUnit}>{isEn ? `${budget.missing_amount_count} unset` : `${budget.missing_amount_count} 未填`}</span> : null}
          </span>
        </div>

        <div className={styles.kpiCell}>
          <span className={styles.kpiLabel}>{isEn ? "Due / Expired" : "临期 / 到期"}</span>
          <span className={`${styles.kpiValue}${(data?.expired ?? 0) > 0 ? ` ${styles.kpiDanger}` : (data?.reminders ?? 0) > 0 ? ` ${styles.kpiWarn}` : ""}`}>
            {data ? (data.reminders ?? 0) : "—"}
            <span className={styles.kpiUnit}>
              {(data?.expired ?? 0) > 0
                ? (isEn ? `${data?.expired} expired` : `已到期 ${data?.expired}`)
                : (data?.reminders ?? 0) > 0
                  ? (isEn ? "due soon" : "项临期")
                  : (isEn ? "all clear" : "全部正常")}
            </span>
          </span>
        </div>
      </div>

      <div className={styles.summaryStrip}>
        <div className={styles.summaryFilters}>
          <Select size="small" data-field-w="fit" popupMatchSelectWidth={false} aria-label={isEn ? "Filter by category" : "账本分类筛选"} value={category} onChange={onChangeCategory} options={[{ value: "all", label: isEn ? "All categories" : "全部分类" }, ...Object.entries(isEn ? HUB_CATEGORIES_EN : HUB_CATEGORIES).map(([value, label]) => ({ value, label }))]} />
          {savedPaymentMethods.length > 0 ? (
            <Select size="small" data-field-w="fit" popupMatchSelectWidth={false} aria-label={isEn ? "Filter by payment card" : "按扣款卡筛选"} value={activePaymentFilter} onChange={onChangePaymentFilter} options={[{ value: "all", label: isEn ? "All cards" : "全部扣款卡" }, ...savedPaymentMethods.map((value) => ({ value, label: value })), { value: "__unset__", label: isEn ? "Unassigned" : "未设扣款卡" }]} />
          ) : null}
          <Button size="small" className={styles.secondaryBtn} data-field-w="fit" icon={<CreditCard size={13} />} onClick={onOpenCards}>
            {isEn ? "Cards" : "银行卡"}{managedCardCount > 0 ? ` ${managedCardCount}` : ""}
          </Button>
          <Button size="small" className={styles.secondaryBtn} data-field-w="fit" icon={<Bell size={13} />} onClick={onOpenReminders}>
            {isEn ? "Reminders" : "提醒与日志"}
          </Button>
          <Select size="small" data-field-w="fit" popupMatchSelectWidth={false} aria-label={isEn ? "Budget currency" : "预算币种"} value={selectedCurrency} onChange={onChangeCurrency} options={(budgets.length ? budgets.map((b) => b.currency) : ["CNY"]).map((value) => ({ value, label: value }))} />
        </div>
        <div className={styles.summaryRight}>
          {hasEntries ? (
            <button type="button" className={styles.summaryLinkBtn} onClick={onToggleBatchMode}>
              {batchMode ? (isEn ? "Done" : "完成多选") : (isEn ? "Bulk edit" : "批量管理")}
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
