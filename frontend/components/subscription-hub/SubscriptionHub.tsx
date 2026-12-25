"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { Alert, Button, Empty, Image, Skeleton, type MenuProps } from "antd";
import { Check, Pause, Plus, Trash2 } from "lucide-react";

import {
  applyCustomOrder,
  MotionDragHandle,
  MotionSortableCollection,
  MotionSortableItem,
  moveOrderedIds,
  type SortableId,
} from "@/components/motion/MotionSortableCollection";
import { SubMateSurfaceScope } from "@/components/services/SubMateSurfaceScope";
import { UserPageWrapper } from "@/components/shell/UserPageWrapper";
import { WorkspaceBottomPager } from "@/components/shell/WorkspaceBottomPager";
import { AppDialog } from "@/components/ui/app-dialog";
import { apiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import type { AuthUser } from "@/lib/notification-preferences-model";
import { filterHubEntries, hubMoney, type HubEntry, type HubReport } from "@/lib/subscription-hub";
import { useCatalogGrid } from "@/lib/use-catalog-grid";
import { HubCardManagerDialog } from "./HubCardManagerDialog";
import { HubEntryEditor } from "./HubEntryEditor";
import { HubImportDialog } from "./HubImportDialog";
import { HubLedgerCard } from "./HubLedgerCard";
import { HubLedgerToolbar } from "./HubLedgerToolbar";
import { HubReminderCenterDialog } from "./HubReminderCenterDialog";
import { HubShareDialog } from "./HubShareDialog";
import { advanceRenewalDate, buildEntryPutPayload, readStoredHubOrder } from "./hub-actions-helpers";
import { buildManagedHubCards, readStoredHubCards, writeStoredHubCards } from "./hub-card-helpers";
import { hubApiError } from "./hub-editor-helpers";
import { downloadHubExport } from "./hub-io-helpers";
import styles from "./hub.module.css";

const subscribeNoop = () => () => {};

async function fetchHub(): Promise<HubReport> {
  const response = await apiFetch("/subscription-hub", { cache: "no-store" });
  if (!response.ok) throw new Error(await hubApiError(response));
  return (await response.json()) as HubReport;
}

export function SubscriptionHub({
  user,
  onOpenSettings,
}: {
  user: AuthUser;
  onOpenSettings: (tab: "channels" | "mcp" | "security") => void;
}) {
  const locale = useLocale();
  const isEn = locale === "en";
  const formatHubAmount = (amount: number | null, curr: string) =>
    amount === null ? (isEn ? "Unset" : "金额未填") : hubMoney(amount, curr);

  const orderStorageKey = `subhub.order.${user.id}`;
  const cardsStorageKey = `subhub.cards.${user.id}`;
  const { data, error, isLoading, isValidating, mutate } = useSWR(["subscription-hub", user.id], fetchHub, {
    revalidateOnFocus: false,
    refreshWhenHidden: false,
  });

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [category, setCategory] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [currency, setCurrency] = useState("CNY");
  const [page, setPage] = useState(1);
  const [batchMode, setBatchMode] = useState(false);
  const [orderOverrides, setOrderOverrides] = useState<Record<string, number[]>>({});
  const [cardOverrides, setCardOverrides] = useState<Record<string, string[]>>({});
  const [editor, setEditor] = useState<{ entry: HubEntry | null } | null>(null);
  const [cardManager, setCardManager] = useState<{ editLabel: string | null } | null>(null);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [shareEntry, setShareEntry] = useState<HubEntry | null>(null);
  const [image, setImage] = useState<{ title: string; url: string } | null>(null);
  const [actionError, setActionError] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<HubEntry | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const imageRef = useRef("");
  const imageRequest = useRef(0);

  useEffect(() => () => {
    imageRequest.current += 1;
    if (imageRef.current) URL.revokeObjectURL(imageRef.current);
  }, []);

  const hydrated = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const customOrderIds = orderStorageKey in orderOverrides ? orderOverrides[orderStorageKey] : (!hydrated ? [] : readStoredHubOrder(orderStorageKey));
  const storedCards = cardsStorageKey in cardOverrides ? cardOverrides[cardsStorageKey] : (!hydrated ? [] : readStoredHubCards(cardsStorageKey));
  const orderedSource = applyCustomOrder(data?.entries ?? [], (item) => item.id, customOrderIds);
  const managedCards = buildManagedHubCards(orderedSource, storedCards, locale);
  const savedPaymentMethods = managedCards.map((item) => item.label);
  const activePaymentFilter =
    paymentFilter === "all" || paymentFilter === "__unset__" || savedPaymentMethods.includes(paymentFilter)
      ? paymentFilter
      : "all";
  const entries = filterHubEntries(orderedSource, search, filter, category, activePaymentFilter);

  function updateStoredCards(updater: (prev: string[]) => string[]) {
    setCardOverrides((prev) => {
      const current = cardsStorageKey in prev ? prev[cardsStorageKey] : readStoredHubCards(cardsStorageKey);
      const next = updater(current);
      writeStoredHubCards(cardsStorageKey, next);
      return { ...prev, [cardsStorageKey]: next };
    });
  }

  function rememberCard(label: string) {
    const clean = label.trim();
    if (!clean) return;
    updateStoredCards((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  }

  const isFiltered = search.trim().length > 0 || filter !== "all" || category !== "all" || activePaymentFilter !== "all";
  const canReorder = !isFiltered && entries.length > 1;

  const collection = `${search}:${filter}:${category}:${activePaymentFilter}`;
  const { containerRef, columns, pageSize, ready } = useCatalogGrid(page, setPage, entries.length, !!data, collection);
  const effectivePageSize = Math.max(2, pageSize);
  const totalPages = Math.max(1, Math.ceil(entries.length / effectivePageSize));
  const safePage = Math.min(page, totalPages);
  const pageEntries = entries.slice((safePage - 1) * effectivePageSize, safePage * effectivePageSize);
  const validSelectedIds = selectedIds.filter((id) => entries.some((e) => e.id === id));
  const allPageSelected = pageEntries.length > 0 && pageEntries.every((e) => validSelectedIds.includes(e.id));
  const budgets = data?.budgets ?? [];
  const selectedCurrency = budgets.some((b) => b.currency === currency) ? currency : budgets[0]?.currency ?? "CNY";
  const budget = budgets.find((b) => b.currency === selectedCurrency);

  function handleReorder(activeId: SortableId, overId: SortableId) {
    const nextIds = moveOrderedIds(orderedSource.map((item) => item.id), activeId, overId).map((id) => Number(id));
    setOrderOverrides((prev) => ({ ...prev, [orderStorageKey]: nextIds }));
    try {
      window.localStorage.setItem(orderStorageKey, JSON.stringify(nextIds));
    } catch {
      // Ordering remains active in memory.
    }
  }

  function resetCustomOrder() {
    setOrderOverrides((prev) => ({ ...prev, [orderStorageKey]: [] }));
    try {
      window.localStorage.removeItem(orderStorageKey);
    } catch {
      // Ignore storage failures.
    }
  }

  function toggleSelect(id: number) {
    setConfirmBatchDelete(false);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  function toggleSelectAllPage() {
    setConfirmBatchDelete(false);
    const pageSet = new Set(pageEntries.map((e) => e.id));
    setSelectedIds((prev) => (allPageSelected ? prev.filter((id) => !pageSet.has(id)) : Array.from(new Set([...validSelectedIds, ...pageSet]))));
  }

  async function runEntryUpdate(entry: HubEntry, patch: { status?: HubEntry["status"]; expires_on?: string | null }) {
    if (busyId !== null || batchBusy) return;
    setBusyId(entry.id);
    setActionError("");
    try {
      const response = await apiFetch(`/subscription-hub/${entry.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildEntryPutPayload(entry, patch)),
      });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      await mutate();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : isEn ? "Action failed. Please try again." : "操作失败，请重试");
    } finally {
      setBusyId(null);
    }
  }

  async function executeEntryDelete(entry: HubEntry) {
    if (busyId !== null || batchBusy) return;
    setBusyId(entry.id);
    setActionError("");
    try {
      const response = await apiFetch(`/subscription-hub/${entry.id}?version=${entry.version}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      setSelectedIds((prev) => prev.filter((id) => id !== entry.id));
      setConfirmDeleteEntry(null);
      await mutate();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : isEn ? "Failed to delete entry. Please try again." : "删除失败，请重试");
    } finally {
      setBusyId(null);
    }
  }

  async function runBatch(action: "renew" | "pause" | "delete") {
    const targets = entries.filter((e) => validSelectedIds.includes(e.id));
    if (!targets.length || batchBusy) return;
    if (action === "delete" && !confirmBatchDelete) {
      setConfirmBatchDelete(true);
      return;
    }
    setBatchBusy(true);
    setConfirmBatchDelete(false);
    setActionError("");
    try {
      const results = await Promise.all(
        targets.map(async (entry) => {
          if (action === "delete") return apiFetch(`/subscription-hub/${entry.id}?version=${entry.version}`, { method: "DELETE" });
          const patch =
            action === "renew"
              ? { status: "active" as const, expires_on: advanceRenewalDate(entry.expires_on, entry.cadence) }
              : { status: "paused" as const };
          return apiFetch(`/subscription-hub/${entry.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildEntryPutPayload(entry, patch)),
          });
        }),
      );
      const failed = results.find((res) => !res.ok);
      if (failed) throw new Error(await hubApiError(failed, isEn ? "en" : "zh-CN"));
      setSelectedIds([]);
      setBatchMode(false);
      await mutate();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : isEn ? "Some bulk updates failed." : "批量操作未全部完成，请刷新确认");
    } finally {
      setBatchBusy(false);
    }
  }

  async function openImage(entry: HubEntry) {
    const request = ++imageRequest.current;
    setActionError("");
    try {
      const response = await apiFetch(`/subscription-hub/${entry.id}/screenshot`);
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      const blob = await response.blob();
      if (request !== imageRequest.current) return;
      if (imageRef.current) URL.revokeObjectURL(imageRef.current);
      imageRef.current = URL.createObjectURL(blob);
      setImage({ title: entry.title, url: imageRef.current });
    } catch (reason) {
      if (request === imageRequest.current) {
        setActionError(reason instanceof Error ? reason.message : isEn ? "Failed to load receipt screenshot." : "截图读取失败");
      }
    }
  }

  function closeImage() {
    if (imageRef.current) URL.revokeObjectURL(imageRef.current);
    imageRef.current = "";
    setImage(null);
  }

  async function handleExport(format: "json" | "csv") {
    if (exporting) return;
    setExporting(true);
    setActionError("");
    try {
      await downloadHubExport(apiFetch, format, isEn ? "en" : "zh-CN");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : isEn ? "Export failed. Please retry." : "导出失败，请重试");
    } finally {
      setExporting(false);
    }
  }

  function renderLedgerCard(entry: HubEntry, handleNode?: React.ReactNode) {
    return (
      <HubLedgerCard
        entry={entry}
        locale={locale}
        today={data?.today}
        batchMode={batchMode}
        isSelected={validSelectedIds.includes(entry.id)}
        busyId={busyId}
        batchBusy={batchBusy}
        handleNode={handleNode}
        formatHubAmount={formatHubAmount}
        onToggleSelect={toggleSelect}
        onEdit={(target) => setEditor({ entry: target })}
        onShare={setShareEntry}
        onEditCard={(label) => setCardManager({ editLabel: label })}
        onOpenImage={(target) => void openImage(target)}
        onUpdateEntry={(target, patch) => void runEntryUpdate(target, patch)}
        onRequestDelete={setConfirmDeleteEntry}
      />
    );
  }

  const toolbarMenuItems: MenuProps["items"] = [
    { key: "reminders-center", label: isEn ? "Reminders & delivery logs" : "提醒设置与发送日志", onClick: () => setRemindersOpen(true) },
    { key: "manage-cards", label: isEn ? "Cards & payment methods" : "银行卡与扣款方式", onClick: () => setCardManager({ editLabel: null }) },
    { type: "divider" as const },
    { key: "batch-import", label: isEn ? "Batch import (Wallos / CSV)" : "批量导入（Wallos / CSV）", onClick: () => setImportOpen(true) },
    { key: "export-json", label: isEn ? "Export JSON" : "导出 JSON", disabled: exporting, onClick: () => void handleExport("json") },
    { key: "export-csv", label: isEn ? "Export CSV" : "导出 CSV", disabled: exporting, onClick: () => void handleExport("csv") },
    { type: "divider" as const },
    { key: "mcp-tokens", label: isEn ? "MCP Access Tokens" : "MCP 接入令牌", onClick: () => onOpenSettings("mcp") },
    ...(entries.length > 0
      ? [{
          key: "batch-mode",
          label: batchMode ? (isEn ? "Exit multi-select" : "退出批量选择") : isEn ? "Bulk select" : "批量选择",
          onClick: () =>
            setBatchMode((prev) => {
              if (prev) {
                setSelectedIds([]);
                setConfirmBatchDelete(false);
              }
              return !prev;
            }),
        }]
      : []),
    { key: "reset-order", label: isEn ? "Reset order" : "重置排序", disabled: customOrderIds.length === 0 || isFiltered, onClick: resetCustomOrder },
    { key: "refresh", label: isValidating ? (isEn ? "Refreshing..." : "刷新中…") : isEn ? "Refresh ledger" : "刷新账本", onClick: () => void mutate() },
  ];

  const segmentedFilter = ["all", "active", "reminders", "expired"].includes(filter) ? filter : "all";

  return (
    <UserPageWrapper stage="wide" style={{ height: "100%", minHeight: 0 }} contentStyle={{ height: "100%", minHeight: 0 }}>
      <SubMateSurfaceScope fullHeight>
        <div className={styles.shell}>
          <div className={styles.page}>
            <HubLedgerToolbar
              isEn={isEn}
              data={data}
              segmentedFilter={segmentedFilter}
              search={search}
              category={category}
              activePaymentFilter={activePaymentFilter}
              savedPaymentMethods={savedPaymentMethods}
              managedCardCount={managedCards.length}
              selectedCurrency={selectedCurrency}
              budgets={budgets}
              budget={budget}
              batchMode={batchMode}
              hasEntries={entries.length > 0}
              toolbarMenuItems={toolbarMenuItems}
              onChangeFilter={(value) => { setFilter(value); setPage(1); }}
              onChangeSearch={(value) => { setSearch(value); setPage(1); }}
              onChangeCategory={(value) => { setCategory(value); setPage(1); }}
              onChangePaymentFilter={(value) => { setPaymentFilter(value); setPage(1); }}
              onChangeCurrency={setCurrency}
              onOpenCards={() => setCardManager({ editLabel: null })}
              onOpenReminders={() => setRemindersOpen(true)}
              onOpenMcpSettings={() => onOpenSettings("mcp")}
              onOpenNewEntry={() => setEditor({ entry: null })}
              onToggleBatchMode={() =>
                setBatchMode((prev) => {
                  if (prev) {
                    setSelectedIds([]);
                    setConfirmBatchDelete(false);
                  }
                  return !prev;
                })
              }
            />

            {batchMode ? (
              <div className={styles.batchBar} role="region" aria-label={isEn ? "Bulk manage subscriptions" : "批量订阅管理"}>
                <label className={styles.selectAllLabel}>
                  <input
                    type="checkbox"
                    className={styles.rowCheck}
                    checked={allPageSelected}
                    onChange={toggleSelectAllPage}
                    aria-label={isEn ? "Select all on page" : "全选当前页订阅"}
                  />
                  <span>
                    {isEn ? "Select page · " : "全选本页 · 已选 "}
                    <strong>{validSelectedIds.length}</strong>
                    {isEn ? " selected" : " 项"}
                  </span>
                </label>
                <div className={styles.batchActions}>
                  <Button size="small" type="primary" className={styles.renewBtn} icon={<Check size={12} />} disabled={!validSelectedIds.length} loading={batchBusy} onClick={() => void runBatch("renew")}>
                    {isEn ? "Renew" : "批量续期"}
                  </Button>
                  <Button size="small" icon={<Pause size={12} />} disabled={!validSelectedIds.length || batchBusy} onClick={() => void runBatch("pause")}>
                    {isEn ? "Pause" : "批量暂停"}
                  </Button>
                  <Button size="small" danger icon={<Trash2 size={12} />} disabled={!validSelectedIds.length} loading={batchBusy} onClick={() => void runBatch("delete")}>
                    {confirmBatchDelete ? (isEn ? `Confirm delete (${validSelectedIds.length})` : `确认删除 ${validSelectedIds.length} 项`) : isEn ? "Delete" : "批量删除"}
                  </Button>
                  <Button size="small" type="text" disabled={batchBusy} onClick={() => { setBatchMode(false); setSelectedIds([]); setConfirmBatchDelete(false); }}>
                    {isEn ? "Cancel" : "退出"}
                  </Button>
                </div>
              </div>
            ) : null}

            {error ? (
              <Alert
                type="error"
                showIcon
                title={isEn ? "Ledger temporarily unavailable." : "订阅信息同步稍有延迟"}
                action={<Button size="small" loading={isValidating ? true : undefined} onClick={() => void mutate()}>{isEn ? "Refresh" : "立即刷新"}</Button>}
              />
            ) : null}
            {actionError ? <Alert type="error" showIcon title={actionError} closable={{ onClose: () => setActionError("") }} /> : null}

            <div ref={containerRef} className={styles.stage} data-s3-deck="true" data-domain-accent="deck">
              {isLoading ? (
                <Skeleton active paragraph={{ rows: 5 }} />
              ) : !entries.length ? (
                <div className={styles.empty}>
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      data?.total
                        ? isEn ? "No matching subscriptions" : "没有符合条件的订阅"
                        : isEn ? "No subscriptions tracked yet" : "还没有收集订阅记录"
                    }
                  >
                    {!data?.total ? (
                      <div className={styles.emptyActions}>
                        <Button type="primary" size="small" icon={<Plus size={13} />} onClick={() => setEditor({ entry: null })}>
                          {isEn ? "Add first entry" : "记一笔首个订阅"}
                        </Button>
                        <Button size="small" onClick={() => setImportOpen(true)}>
                          {isEn ? "Batch import" : "批量导入"}
                        </Button>
                      </div>
                    ) : null}
                  </Empty>
                </div>
              ) : (
                <MotionSortableCollection
                  layout="grid"
                  items={pageEntries.map((e) => e.id)}
                  disabled={!canReorder}
                  onReorder={handleReorder}
                  ariaLabel={isEn ? "Personal subscription ledger grid" : "个人订阅分拣盘"}
                  dataCatalogItems
                  dataCatalogColumns={columns}
                  className={styles.grid}
                  style={{ visibility: ready ? "visible" : "hidden" }}
                  renderOverlay={(activeId) => {
                    const activeEntry = pageEntries.find((item) => String(item.id) === String(activeId));
                    return activeEntry ? renderLedgerCard(activeEntry) : null;
                  }}
                >
                  {pageEntries.map((entry) => (
                    <MotionSortableItem key={entry.id} id={entry.id} disabled={!canReorder}>
                      {({ handleProps, disabled: handleDisabled }) =>
                        renderLedgerCard(
                          entry,
                          <MotionDragHandle
                            label={isEn ? `Drag to reorder ${entry.title}` : `拖拽调整 ${entry.title} 顺序`}
                            disabled={handleDisabled}
                            disabledMode="mute"
                            handleProps={handleProps}
                          />,
                        )
                      }
                    </MotionSortableItem>
                  ))}
                </MotionSortableCollection>
              )}
            </div>

            {entries.length > 0 ? (
              <div className={styles.pagination}>
                <WorkspaceBottomPager
                  currentIndex={Math.max(0, safePage - 1)}
                  total={totalPages}
                  onChange={(nextIdx) => setPage(nextIdx + 1)}
                  ariaLabel={isEn ? "Ledger pagination" : "订阅账本分页"}
                  itemLabel={(idx, total) => (isEn ? `Page ${idx + 1} of ${total}` : `第 ${idx + 1} 页，共 ${total} 页`)}
                />
              </div>
            ) : null}
          </div>
        </div>

        {editor ? (
          <HubEntryEditor
            key={editor.entry?.id ?? "new"}
            entry={editor.entry}
            savedPaymentMethods={savedPaymentMethods}
            onRememberCard={rememberCard}
            onClose={() => setEditor(null)}
            onSaved={mutate}
          />
        ) : null}
        {cardManager ? (
          <HubCardManagerDialog
            cards={managedCards}
            entries={orderedSource}
            initialEditLabel={cardManager.editLabel}
            onClose={() => setCardManager(null)}
            onSaveLocalCards={updateStoredCards}
            onEntriesUpdated={mutate}
            onSelectCardFilter={(label) => {
              setPaymentFilter(label);
              setPage(1);
            }}
          />
        ) : null}
        {remindersOpen ? (
          <HubReminderCenterDialog
            open
            onClose={() => setRemindersOpen(false)}
            onOpenChannelSettings={() => onOpenSettings("channels")}
          />
        ) : null}
        {importOpen ? (
          <HubImportDialog open onClose={() => setImportOpen(false)} onImported={mutate} />
        ) : null}
        {shareEntry ? <HubShareDialog entry={shareEntry} onClose={() => setShareEntry(null)} /> : null}
        {confirmDeleteEntry ? (
          <AppDialog
            title={isEn ? "Delete entry" : "删除订阅记录"}
            archetype="ticket"
            accent="deck"
            mobile="sheet"
            size="XS"
            open
            onCancel={() => { if (busyId === null) setConfirmDeleteEntry(null); }}
            onOk={() => void executeEntryDelete(confirmDeleteEntry)}
            okText={isEn ? "Delete" : "确认删除"}
            cancelText={isEn ? "Cancel" : "取消"}
            okType="danger"
            confirmLoading={busyId === confirmDeleteEntry.id}
            cancelButtonProps={{ disabled: busyId !== null }}
            closable={busyId === null}
            footerNote={isEn ? "Only removes this ledger record; does not cancel the external service." : "仅从个人账本移除，不影响原服务"}
          >
            <p className={styles.deletePrompt}>
              {isEn ? `Delete "${confirmDeleteEntry.title}"?` : `确认删除「${confirmDeleteEntry.title}」？`}
            </p>
          </AppDialog>
        ) : null}
        <AppDialog
          title={image ? `${image.title} · ${isEn ? "Receipt" : "本人截图"}` : isEn ? "Receipt Screenshot" : "订阅截图"}
          archetype="ticket"
          accent="deck"
          mobile="sheet"
          spacing="compact"
          open={!!image}
          footer={null}
          size="F"
          onCancel={closeImage}
        >
          {image ? (
            <Image
              className={styles.screenshot}
              width="100%"
              preview={false}
              src={image.url}
              alt={isEn ? `${image.title} receipt` : `${image.title}订阅截图`}
            />
          ) : null}
        </AppDialog>
      </SubMateSurfaceScope>
    </UserPageWrapper>
  );
}
