"use client";

import { useState, type ClipboardEvent } from "react";
import { Alert, Button, Input } from "antd";
import { CreditCard, Plus, Trash2 } from "lucide-react";
import { AppDialog } from "@/components/ui/app-dialog";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import { apiFetch, type ApiFetch } from "@/lib/api";
import { hubMoney, type HubEntry } from "@/lib/subscription-hub";
import { buildEntryPutPayload } from "./hub-actions-helpers";
import {
  containsFullCardNumber,
  formatMaskedCardLabel,
  formatMaskedDigits,
  HUB_CARD_BRANDS,
  isWalletBrand,
  parseMaskedCardLabel,
  resolveCardBrandBadge,
  resolveCardBrandLabel,
  sanitizeCardDigits,
  validateMaskedCardDraft,
  type HubCardBrand,
  type HubManagedCardItem,
  type HubMaskedCardDraft,
} from "./hub-card-helpers";
import { hubApiError } from "./HubEntryEditor";
import { useLocale } from "@/lib/i18n/I18nProvider";
import styles from "./hub.module.css";

const EMPTY_CARD_DRAFT: HubMaskedCardDraft = {
  brand: "Visa",
  alias: "",
  binPrefix: "",
  last4: "",
};

type HubCardManagerDialogProps = {
  cards: HubManagedCardItem[];
  entries: HubEntry[];
  initialEditLabel?: string | null;
  onClose: () => void;
  onSaveLocalCards: (updater: (prev: string[]) => string[]) => void;
  onEntriesUpdated: () => Promise<unknown>;
  onSelectCardFilter?: (label: string) => void;
  transport?: ApiFetch;
};

export function HubCardManagerDialog({
  cards,
  entries,
  initialEditLabel = null,
  onClose,
  onSaveLocalCards,
  onEntriesUpdated,
  onSelectCardFilter,
  transport = apiFetch,
}: HubCardManagerDialogProps) {
  const locale = useLocale();
  const isEn = locale === "en";
  const initialEditing = initialEditLabel !== null ? initialEditLabel : cards.length === 0 ? "__new__" : null;
  const [editingTarget, setEditingTarget] = useState<string | null>(initialEditing);
  const [draft, setDraft] = useState<HubMaskedCardDraft>(() =>
    initialEditLabel ? parseMaskedCardLabel(initialEditLabel) : EMPTY_CARD_DRAFT,
  );
  const [confirmDeleteLabel, setConfirmDeleteLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function startNewCard() {
    setEditingTarget("__new__");
    setDraft(EMPTY_CARD_DRAFT);
    setConfirmDeleteLabel(null);
    setError("");
    setNotice("");
  }

  function startEditCard(label: string) {
    setEditingTarget(label);
    setDraft(parseMaskedCardLabel(label));
    setConfirmDeleteLabel(null);
    setError("");
    setNotice("");
  }

  function cancelEdit() {
    if (busy) return;
    setEditingTarget(null);
    setError("");
  }

  function guardFullPanPaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData.getData("text");
    if (containsFullCardNumber(pasted)) {
      event.preventDefault();
      setError(
        isEn
          ? "Full card number blocked: enter only the first 4–6 and last 4 digits."
          : "已拦截完整卡号粘贴：出于安全，仅需填写前 4–6 位与后 4 位",
      );
    }
  }

  const editingEntryCount = editingTarget && editingTarget !== "__new__"
    ? entries.filter((item) => item.payment_method.trim() === editingTarget).length
    : 0;
  const previewLabel = formatMaskedCardLabel(draft, locale);

  async function saveCard() {
    if (busy) return;
    setError("");
    setNotice("");
    const verdict = validateMaskedCardDraft(draft, locale);
    if (!verdict.ok) {
      setError(verdict.error);
      return;
    }
    const nextLabel = verdict.label;
    const oldLabel = editingTarget && editingTarget !== "__new__" ? editingTarget : null;

    setBusy(true);
    try {
      if (oldLabel && oldLabel !== nextLabel) {
        const affected = entries.filter((item) => item.payment_method.trim() === oldLabel);
        if (affected.length > 0) {
          const responses = await Promise.all(
            affected.map((entry) =>
              transport(`/subscription-hub/${entry.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(buildEntryPutPayload(entry, { payment_method: nextLabel })),
              }),
            ),
          );
          const failed = responses.find((res) => !res.ok);
          if (failed) throw new Error(await hubApiError(failed));
          await onEntriesUpdated();
        }
        onSaveLocalCards((prev) => [...prev.filter((item) => item !== oldLabel && item !== nextLabel), nextLabel]);
        setNotice(
          affected.length > 0
            ? (isEn ? `Card updated and synced to ${affected.length} entries.` : `已更新银行卡并同步 ${affected.length} 笔订阅`)
            : (isEn ? "Card updated." : "已更新银行卡"),
        );
      } else {
        onSaveLocalCards((prev) => [...prev.filter((item) => item !== nextLabel), nextLabel]);
        setNotice(
          oldLabel
            ? (isEn ? "No changes to card." : "银行卡信息无变更")
            : (isEn ? "Added to payment cards." : "已添加到扣款卡列表"),
        );
      }
      setEditingTarget(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (isEn ? "Failed to save card. Please try again." : "保存银行卡失败，请重试"));
    } finally {
      setBusy(false);
    }
  }

  async function removeCard(label: string) {
    if (busy) return;
    setError("");
    setNotice("");
    const affected = entries.filter((item) => item.payment_method.trim() === label);
    setBusy(true);
    try {
      if (affected.length > 0) {
        const responses = await Promise.all(
          affected.map((entry) =>
            transport(`/subscription-hub/${entry.id}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(buildEntryPutPayload(entry, { payment_method: "" })),
            }),
          ),
        );
        const failed = responses.find((res) => !res.ok);
        if (failed) throw new Error(await hubApiError(failed));
        await onEntriesUpdated();
      }
      onSaveLocalCards((prev) => prev.filter((item) => item !== label));
      setConfirmDeleteLabel(null);
      if (editingTarget === label) setEditingTarget(null);
      setNotice(
        affected.length > 0
          ? (isEn ? `Removed card and cleared ${affected.length} linked entries.` : `已移除该卡并清空 ${affected.length} 笔关联订阅的扣款卡`)
          : (isEn ? "Payment card removed." : "已移除该扣款卡"),
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : (isEn ? "Failed to remove card. Please try again." : "移除失败，请重试"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppDialog
      title={isEn ? "Payment Cards & Methods" : "银行卡与扣款方式"}
      archetype="form"
      accent="deck"
      mobile="sheet"
      size="F"
      open
      footer={null}
      onCancel={() => { if (!busy) onClose(); }}
      closable={!busy}
      mask={{ closable: !busy }}
    >
      <div className={styles.cardMgrStack}>
        <div className={styles.cardPrivacyBar}>
          <CreditCard size={13} aria-hidden="true" />
          <span>{isEn ? "Only first 4–6 and last 4 digits are saved for billing reference. Never enter full card numbers, expiry, or CVV." : "仅保存前 4–6 位与后 4 位核对账单，禁止填写完整卡号、有效期或 CVV"}</span>
        </div>

        {error ? <Alert type="error" showIcon title={error} /> : null}
        {notice ? <Alert type="success" showIcon title={notice} /> : null}

        {editingTarget ? (
          <section className={styles.cardEditorBox} aria-label={editingTarget === "__new__" ? (isEn ? "Add card" : "添加银行卡") : (isEn ? "Edit card" : "编辑银行卡")}>
            <div className={styles.cardEditorHead}>
              <strong>{editingTarget === "__new__" ? (isEn ? "Add card / payment method" : "添加银行卡 / 支付方式") : (isEn ? "Edit card" : "编辑银行卡")}</strong>
              {previewLabel ? <span className={styles.cardPreviewPill}>{previewLabel}</span> : null}
            </div>

            <div className={styles.editorFormGrid}>
              <span className={styles.editorRowLabel}>{isEn ? "Network" : "卡别 / 渠道"}</span>
              <div className={styles.editorRowTrack}>
                <SelectableTagGroup
                  mode="single"
                  size="sm"
                  ariaLabel={isEn ? "Select card network or method" : "选择卡组织或支付方式"}
                  value={draft.brand}
                  onChange={(val) => {
                    setDraft((prev) => ({ ...prev, brand: val as HubCardBrand }));
                    if (error) setError("");
                  }}
                  options={HUB_CARD_BRANDS.map((brand) => ({ value: brand, label: resolveCardBrandLabel(brand, locale) }))}
                  disabled={busy}
                />
              </div>

              <span className={styles.editorRowLabel}>{isEn ? "Bank / Alias" : "银行 / 别名"}</span>
              <div className={styles.editorRowTrack}>
                <Input
                  size="small"
                  data-field-w="short"
                  aria-label={isEn ? "Bank or card alias" : "发卡行或卡片别名"}
                  maxLength={12}
                  value={draft.alias}
                  onPaste={guardFullPanPaste}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (containsFullCardNumber(val)) {
                      setError(isEn ? "For security, do not enter a full card number." : "出于安全，请勿在别名中填写完整卡号");
                      return;
                    }
                    setDraft((prev) => ({ ...prev, alias: val }));
                    if (error) setError("");
                  }}
                  placeholder={isWalletBrand(draft.brand) ? (isEn ? "Optional (e.g., Personal / US)" : "选填 (如 个人 / 美区)") : (isEn ? "Optional (e.g., Chase / Wise)" : "选填 (如 招行 / Wise)")}
                  disabled={busy}
                />
              </div>

              <span className={styles.editorRowLabel}>{isEn ? "Masked digits" : "卡号前后位"}</span>
              <div className={styles.editorRowTrack}>
                <div className={styles.cardDigitsGroup} role="group" aria-label={isEn ? "First and last card digits" : "银行卡前几位与后四位"}>
                  <Input
                    size="small"
                    className={styles.cardBinInput}
                    aria-label={isEn ? "First 4-6 digits" : "卡号前几位"}
                    inputMode="numeric"
                    maxLength={6}
                    value={draft.binPrefix}
                    onPaste={guardFullPanPaste}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, binPrefix: sanitizeCardDigits(e.target.value, 6) }));
                      if (error) setError("");
                    }}
                    placeholder={isEn ? "First 4-6" : "前4-6位"}
                    disabled={busy}
                  />
                  <span className={styles.cardMaskDots} aria-hidden="true">••••</span>
                  <Input
                    size="small"
                    className={styles.cardLast4Input}
                    aria-label={isEn ? "Last 4 digits" : "卡号后四位"}
                    inputMode="numeric"
                    maxLength={4}
                    value={draft.last4}
                    onPaste={guardFullPanPaste}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, last4: sanitizeCardDigits(e.target.value, 4) }));
                      if (error) setError("");
                    }}
                    placeholder={isEn ? "Last 4" : "后4位"}
                    disabled={busy}
                  />
                </div>
                <span className={styles.fieldHint}>
                  {isWalletBrand(draft.brand) ? (isEn ? "Optional if linked to a card" : "选填（若绑定指定银行卡可填）") : (isEn ? "Middle digits are never stored" : "中间位永不采集")}
                </span>
              </div>
            </div>

            <div className={styles.cardEditorFoot}>
              <span className={styles.fieldHint}>
                {editingEntryCount > 0 ? (isEn ? `Saving syncs ${editingEntryCount} linked entries` : `保存后将自动同步更新 ${editingEntryCount} 笔关联订阅`) : (isEn ? "Quickly pick this card when adding entries" : "保存后可在「记一笔」与卡片中一键选用")}
              </span>
              <div className={styles.cardEditorActions}>
                {cards.length > 0 ? (
                  <Button size="small" disabled={busy} onClick={cancelEdit}>{isEn ? "Cancel" : "取消"}</Button>
                ) : null}
                <Button size="small" type="primary" className={styles.primaryBtn} loading={busy} onClick={() => void saveCard()}>
                  {editingEntryCount > 0 ? (isEn ? `Save & sync (${editingEntryCount})` : `保存并同步 (${editingEntryCount})`) : (isEn ? "Save card" : "保存银行卡")}
                </Button>
              </div>
            </div>
          </section>
        ) : (
          <div className={styles.cardMgrHeaderRow}>
            <span className={styles.cardMgrCount}>{isEn ? "Managing " : "已管理 "}<strong>{cards.length}</strong>{isEn ? " payment methods" : " 张扣款卡 / 方式"}</span>
            <Button size="small" type="primary" className={styles.primaryBtn} data-field-w="fit" icon={<Plus size={13} />} disabled={busy} onClick={startNewCard}>
              {isEn ? "Add card" : "添加银行卡"}
            </Button>
          </div>
        )}

        {cards.length > 0 ? (
          <div className={styles.cardList} role="list" aria-label={isEn ? "Saved payment cards" : "已保存的扣款卡列表"}>
            {cards.map((card) => {
              const badge = resolveCardBrandBadge(card.parsed.brand, locale);
              const maskedNum = formatMaskedDigits(card.parsed.binPrefix, card.parsed.last4);
              const brandLabel = resolveCardBrandLabel(card.parsed.brand, locale);
              const titleText = card.parsed.brand === "其他"
                ? (card.parsed.alias || card.label)
                : [card.parsed.alias, brandLabel].filter(Boolean).join(" ");
              const spendSummary = card.monthlyByCurrency
                .map((item) => `${isEn ? "Monthly" : "月估"} ${hubMoney(item.monthlyCents, item.currency)}`)
                .join(" · ");
              const isConfirming = confirmDeleteLabel === card.label;

              return (
                <div
                  key={card.label}
                  role="listitem"
                  className={`${styles.cardItemRow}${editingTarget === card.label ? ` ${styles.cardItemRowActive}` : ""}`}
                >
                  <span className={styles.cardBrandGlyph} data-brand-tone={badge.tone} aria-hidden="true">{badge.glyph}</span>
                  <div className={styles.cardItemMain}>
                    <div className={styles.cardItemTop}>
                      <strong className={styles.cardItemTitle}>{titleText}</strong>
                      {maskedNum ? <code className={styles.cardMaskedCode}>{maskedNum}</code> : null}
                    </div>
                    <div className={styles.cardItemMeta}>
                      <span>{card.entryCount > 0 ? (isEn ? `${card.entryCount} linked` : `关联 ${card.entryCount} 笔订阅`) : (isEn ? "Unlinked" : "暂未关联订阅")}</span>
                      {spendSummary ? <span>{spendSummary}</span> : null}
                    </div>
                  </div>
                  <div className={styles.cardItemOps}>
                    {isConfirming ? (
                      <>
                        <Button size="small" danger loading={busy} onClick={() => void removeCard(card.label)}>
                          {card.entryCount > 0 ? (isEn ? `Clear (${card.entryCount})` : `确认清空 (${card.entryCount})`) : (isEn ? "Remove" : "确认移除")}
                        </Button>
                        <Button size="small" type="text" disabled={busy} onClick={() => setConfirmDeleteLabel(null)}>{isEn ? "Cancel" : "取消"}</Button>
                      </>
                    ) : (
                      <>
                        {card.entryCount > 0 && onSelectCardFilter ? (
                          <Button
                            size="small"
                            type="text"
                            disabled={busy}
                            onClick={() => {
                              onSelectCardFilter(card.label);
                              onClose();
                            }}
                          >
                            {isEn ? "Filter" : "查看"}
                          </Button>
                        ) : null}
                        <Button size="small" disabled={busy} onClick={() => startEditCard(card.label)}>{isEn ? "Edit" : "编辑"}</Button>
                        <Button
                          size="small"
                          type="text"
                          danger
                          icon={<Trash2 size={12} />}
                          aria-label={isEn ? `Delete ${card.label}` : `删除 ${card.label}`}
                          disabled={busy}
                          onClick={() => setConfirmDeleteLabel(card.label)}
                        />
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </AppDialog>
  );
}
