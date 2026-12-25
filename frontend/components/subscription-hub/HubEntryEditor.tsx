"use client";

import { useEffect, useRef, useState, type ClipboardEvent } from "react";
import { Button } from "antd";
import { AppDialog } from "@/components/ui/app-dialog";
import { apiFetch, type ApiFetch } from "@/lib/api";
import { useLocale } from "@/lib/i18n/I18nProvider";
import {
  HUB_CATEGORIES,
  hubCents,
  hubWebsite,
  normalizeReminderDaysList,
  resolveEntryReminderDaysList,
  validateSafeBillingAccount,
  type HubEntry,
  type HubQuickParseResult,
} from "@/lib/subscription-hub";
import {
  containsFullCardNumber,
  formatMaskedCardLabel,
  HUB_BANK_CARD_BRANDS,
  HUB_WALLET_BRANDS,
  parseMaskedCardLabel,
  validateMaskedCardDraft,
  type HubCardBrand,
  type HubMaskedCardDraft,
} from "./hub-card-helpers";
import {
  ALLOWED_IMAGE_TYPES,
  formatEditorStageSummaries,
  hubApiError,
  MAX_RECEIPT_IMAGE_BYTES,
  MAX_VISION_IMAGE_BYTES,
  parseHubDayjs,
  readFileAsDataUrl,
} from "./hub-editor-helpers";
import { HubEntryStages, type CascadeStage } from "./HubEntryStages";
import { HubQuickParseStrip } from "./HubQuickParseStrip";
import styles from "./hub.module.css";

export { hubApiError, parseHubDayjs };

export function HubEntryEditor({
  entry,
  savedPaymentMethods = [],
  onRememberCard,
  onClose,
  onSaved,
  transport = apiFetch,
}: {
  entry: HubEntry | null;
  savedPaymentMethods?: string[];
  onRememberCard?: (label: string) => void;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
  transport?: ApiFetch;
}) {
  const isEn = useLocale() === "en";
  const [activeStage, setActiveStage] = useState<CascadeStage>(1);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [plan, setPlan] = useState(entry?.plan ?? "");
  const [amountNum, setAmountNum] = useState<number | null>(
    entry?.amount_cents != null ? Number((entry.amount_cents / 100).toFixed(2)) : null,
  );
  const [currency, setCurrency] = useState(entry?.currency ?? "CNY");
  const [cadence, setCadence] = useState<HubEntry["cadence"]>(entry?.cadence ?? "monthly");
  const [paymentMethod, setPaymentMethod] = useState(entry?.payment_method ?? "");
  const [billingAccount, setBillingAccount] = useState(entry?.billing_account ?? "");
  const [showCardBuilder, setShowCardBuilder] = useState(false);
  const [cardDraft, setCardDraft] = useState<HubMaskedCardDraft>(() =>
    entry?.payment_method ? parseMaskedCardLabel(entry.payment_method) : { brand: "Visa", alias: "", binPrefix: "", last4: "" },
  );
  const [startsOn, setStartsOn] = useState(entry?.starts_on ?? "");
  const [expires, setExpires] = useState(entry?.expires_on ?? "");
  const [reminderDaysList, setReminderDaysList] = useState<number[]>(() => resolveEntryReminderDaysList(entry));
  const [autoRenew, setAutoRenew] = useState(entry?.auto_renew ?? false);
  const [status, setStatus] = useState<HubEntry["status"]>(entry?.status ?? "active");
  const [category, setCategory] = useState<HubEntry["category"]>(entry?.category ?? "other");
  const [website, setWebsite] = useState(entry?.website ?? "");
  const [manageUrl, setManageUrl] = useState(entry?.manage_url ?? "");
  const [cancelUrl, setCancelUrl] = useState(entry?.cancel_url ?? "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [removeScreenshot, setRemoveScreenshot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parsingImage, setParsingImage] = useState(false);
  const [quickText, setQuickText] = useState("");
  const [parseBadge, setParseBadge] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const previewRef = useRef("");

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  function applyParsedDraft(parsed: HubQuickParseResult) {
    if (parsed.title) setTitle(parsed.title.slice(0, 100));
    if (parsed.plan) setPlan(parsed.plan.slice(0, 100));
    if (parsed.category && Object.hasOwn(HUB_CATEGORIES, parsed.category)) setCategory(parsed.category);
    if (parsed.currency) setCurrency(parsed.currency);
    if (parsed.amount_cents != null) setAmountNum(Number((parsed.amount_cents / 100).toFixed(2)));
    if (parsed.cadence) setCadence(parsed.cadence);
    if (parsed.expires_on) setExpires(parsed.expires_on);
    if (parsed.website) setWebsite(parsed.website);
    if (parsed.manage_url) setManageUrl(parsed.manage_url);
    if (parsed.billing_account) setBillingAccount(parsed.billing_account.slice(0, 120));
  }

  async function quickParse() {
    const raw = quickText.trim();
    if (raw.length < 2 || parsing || parsingImage || busy) return;
    setParsing(true);
    setError("");
    setParseBadge("");
    try {
      const response = await transport("/subscription-hub/quick-parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: raw }),
      });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      const parsed = (await response.json()) as HubQuickParseResult;
      applyParsedDraft(parsed);
      setParseBadge(
        parsed.matched_service_name
          ? isEn
            ? `Matched: ${parsed.matched_service_name}${parsed.ai_enhanced ? " (AI)" : ""}`
            : `已识别：${parsed.matched_service_name}${parsed.ai_enhanced ? "（AI 增强）" : ""}`
          : isEn
            ? parsed.ai_enhanced ? "Filled via AI" : "Filled from text"
            : parsed.ai_enhanced ? "已由 AI 增强回填" : "已按文本回填",
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : isEn ? "Quick parse failed. Fill in manually." : "快速识别失败，请手动填写");
    } finally {
      setParsing(false);
    }
  }

  function chooseFile(next: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = next ? URL.createObjectURL(next) : "";
    setFile(next);
    setPreview(previewRef.current);
  }

  function receiveImage(candidate: File): boolean {
    if (candidate.size > MAX_RECEIPT_IMAGE_BYTES || !ALLOWED_IMAGE_TYPES.has(candidate.type)) {
      setError(isEn ? "Use a PNG, JPEG, or WebP screenshot up to 5 MB." : "请使用不超过 5 MB 的 PNG、JPEG 或 WebP 截图");
      return false;
    }
    chooseFile(candidate);
    setRemoveScreenshot(false);
    setError("");
    return true;
  }

  async function quickParseImage(candidate: File) {
    if (busy || parsing || parsingImage) return;
    if (!receiveImage(candidate)) return;
    if (candidate.size > MAX_VISION_IMAGE_BYTES) {
      setParseBadge(isEn ? "Receipt kept (image > 4 MB skipped AI read)" : "已留作凭证（超 4 MB 跳过 AI 识图）");
      return;
    }
    setParsingImage(true);
    setError("");
    setParseBadge("");
    try {
      const dataUrl = await readFileAsDataUrl(candidate, isEn);
      const note = quickText.trim().slice(0, 300);
      const response = await transport("/subscription-hub/quick-parse-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(note ? { image_data_url: dataUrl, note } : { image_data_url: dataUrl }),
      });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      const parsed = (await response.json()) as HubQuickParseResult;
      applyParsedDraft(parsed);
      setParseBadge(
        parsed.matched_service_name
          ? isEn ? `AI read receipt: ${parsed.matched_service_name}` : `截图已识别：${parsed.matched_service_name}`
          : isEn ? "Filled from receipt screenshot" : "已从扣费截图自动回填",
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : isEn
            ? "Screenshot read failed. Receipt kept—fill manually."
            : "截图识别失败，原图已保留为凭证，请手动核对填写",
      );
    } finally {
      setParsingImage(false);
    }
  }

  function pasteImage(event: ClipboardEvent<HTMLDivElement>) {
    if (busy || deleting || parsingImage) return;
    const item = Array.from(event.clipboardData.items).find((it) => it.kind === "file" && it.type.startsWith("image/"));
    if (!item) return;
    event.preventDefault();
    const candidate = item.getAsFile();
    if (!candidate) {
      setError(isEn ? "Unable to read pasted image. Try uploading instead." : "无法读取粘贴的图片，请尝试上传截图");
      return;
    }
    if (!entry) void quickParseImage(candidate);
    else if (receiveImage(candidate)) setActiveStage(3);
  }

  function guardCardPaste(event: ClipboardEvent<HTMLInputElement>) {
    if (containsFullCardNumber(event.clipboardData.getData("text"))) {
      event.preventDefault();
      setError(
        isEn
          ? "Full card number blocked. Keep only the first 4–6 and last 4 digits."
          : "已拦截完整卡号粘贴：仅保留前 4–6 位与后 4 位",
      );
    }
  }

  function toggleCardBuilder() {
    if (showCardBuilder) {
      setShowCardBuilder(false);
      return;
    }
    const parsed = paymentMethod.trim()
      ? parseMaskedCardLabel(paymentMethod)
      : { brand: "Visa" as HubCardBrand, alias: "", binPrefix: "", last4: "" };
    const nextBrand: HubCardBrand = (HUB_BANK_CARD_BRANDS as readonly string[]).includes(parsed.brand) ? parsed.brand : "Visa";
    setCardDraft({ ...parsed, brand: nextBrand });
    setShowCardBuilder(true);
    if (error) setError("");
  }

  function updateCardDraft(patch: Partial<HubMaskedCardDraft>) {
    setCardDraft((prev) => {
      const next = { ...prev, ...patch };
      setPaymentMethod(formatMaskedCardLabel(next));
      return next;
    });
    if (error) setError("");
  }

  async function submit() {
    if (lock.current || parsing || parsingImage) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let succeeded = false;
    try {
      if (!title.trim()) {
        setActiveStage(1);
        throw new Error(isEn ? "Enter a subscription name." : "请填写订阅名称");
      }
      if (containsFullCardNumber(paymentMethod)) {
        setActiveStage(2);
        throw new Error(
          isEn
            ? "For security, do not enter a full card number. Keep only the first 4–6 and last 4 digits."
            : "出于安全，请勿填写完整卡号，仅保留前 4–6 位与后 4 位",
        );
      }
      if (showCardBuilder && (cardDraft.alias.trim() || cardDraft.binPrefix.trim() || cardDraft.last4.trim())) {
        const verdict = validateMaskedCardDraft(cardDraft);
        if (!verdict.ok) {
          setActiveStage(2);
          throw new Error(verdict.error);
        }
      }
      let safeBillingAccount = "";
      try {
        safeBillingAccount = validateSafeBillingAccount(billingAccount, isEn ? "en" : "zh-CN");
      } catch (accountErr) {
        setActiveStage(2);
        throw accountErr;
      }
      const amountStr = amountNum != null && Number.isFinite(amountNum) ? amountNum.toFixed(2) : "";
      const amountCents = hubCents(amountStr);
      let websiteValue = "";
      let manageUrlValue = "";
      let cancelUrlValue = "";
      try {
        websiteValue = hubWebsite(website);
        manageUrlValue = hubWebsite(manageUrl);
        cancelUrlValue = hubWebsite(cancelUrl);
      } catch (urlErr) {
        setActiveStage(3);
        throw urlErr;
      }
      const cleanStarts = startsOn.trim() || null;
      const cleanExpires = expires.trim() || null;
      if (cleanStarts && cleanExpires && cleanExpires < cleanStarts) {
        setActiveStage(3);
        throw new Error(isEn ? "Renewal date cannot be earlier than start date." : "到期日期不能早于起算日期");
      }
      let screenshot;
      if (file) {
        const dataUrl = await readFileAsDataUrl(file, isEn);
        screenshot = {
          filename: (file.name || (isEn ? "screenshot" : "截图")).slice(0, 128),
          content_base64: dataUrl.split(",")[1],
        };
      }
      const cleanPaymentMethod = paymentMethod.trim().slice(0, 40);
      const normalizedDays = normalizeReminderDaysList(reminderDaysList);
      const body = {
        title: title.trim(),
        plan: plan.trim(),
        currency,
        amount_cents: amountCents,
        cadence,
        starts_on: cleanStarts,
        expires_on: cleanExpires,
        auto_renew: autoRenew,
        reminder_days: normalizedDays.length > 0 ? normalizedDays[0] : 0,
        reminder_days_list: normalizedDays,
        category,
        status,
        website: websiteValue,
        manage_url: manageUrlValue,
        cancel_url: cancelUrlValue,
        payment_method: cleanPaymentMethod,
        billing_account: safeBillingAccount,
        notes: notes.trim(),
        screenshot,
        remove_screenshot: removeScreenshot,
        ...(entry ? { version: entry.version } : {}),
      };
      const response = await transport(`/subscription-hub${entry ? `/${entry.id}` : ""}`, {
        method: entry ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      if (cleanPaymentMethod) onRememberCard?.(cleanPaymentMethod);
      succeeded = true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : isEn ? "Failed to save." : "保存失败");
    } finally {
      lock.current = false;
      setBusy(false);
    }
    if (succeeded) {
      onClose();
      await onSaved();
    }
  }

  async function remove() {
    if (!entry || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    let succeeded = false;
    try {
      const response = await transport(`/subscription-hub/${entry.id}?version=${entry.version}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await hubApiError(response, isEn ? "en" : "zh-CN"));
      succeeded = true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : isEn ? "Failed to delete." : "删除失败");
    } finally {
      lock.current = false;
      setBusy(false);
    }
    if (succeeded) {
      onClose();
      await onSaved();
    }
  }

  const activeShotName = file?.name || (!removeScreenshot && entry?.screenshot_name) || "";
  const paymentSuggestions = Array.from(
    new Set([
      ...(!showCardBuilder && paymentMethod.trim() ? [paymentMethod.trim()] : []),
      ...(entry?.payment_method?.trim() ? [entry.payment_method.trim()] : []),
      ...savedPaymentMethods.map((item) => item.trim()).filter(Boolean),
      ...HUB_WALLET_BRANDS,
    ]),
  ).slice(0, 8);
  const step1Done = title.trim().length > 0;
  const step2Done = Boolean(paymentMethod.trim() || billingAccount.trim() || expires.trim() || autoRenew || reminderDaysList.length > 0);
  const step3Done = Boolean(website.trim() || manageUrl.trim() || cancelUrl.trim() || notes.trim() || activeShotName || startsOn.trim() || status !== "active");
  const { step1Summary, step2Summary, step3Summary } = formatEditorStageSummaries({
    isEn, title, plan, amountNum, currency, cadence, category, paymentMethod, billingAccount,
    expires, reminderDaysList, website, manageUrl, cancelUrl, activeShotName, notes, startsOn, status,
  });

  const editorNote = deleting
    ? error || (isEn ? "Removes ledger entry only; does not cancel external service." : "仅移除账本记录，不会取消外部订阅")
    : error || (entry ? (
        <Button size="small" danger type="text" disabled={busy} style={{ paddingInline: 0 }} onClick={() => setDeleting(true)}>
          {isEn ? "Delete entry" : "删除记录"}
        </Button>
      ) : (
        isEn
          ? "Offline regex quick-parse · Optional AI/vision via env"
          : "默认离线正则快录 · 银行卡仅记录前后位"
      ));

  return (
    <AppDialog
      title={deleting ? (isEn ? "Delete entry" : "删除订阅记录") : entry ? (isEn ? "Edit entry" : "编辑订阅记录") : isEn ? "Add subscription" : "记一笔订阅"}
      archetype={deleting ? "ticket" : "form"}
      accent="deck"
      mobile="sheet"
      size={deleting ? "XS" : "F"}
      open
      onCancel={() => {
        if (!busy && !parsingImage) {
          if (deleting) setDeleting(false);
          else onClose();
        }
      }}
      onOk={() => {
        if (deleting) void remove();
        else void submit();
      }}
      okText={deleting ? (isEn ? "Delete" : "确认删除") : entry ? (isEn ? "Save" : "保存修改") : isEn ? "Save entry" : "保存订阅"}
      cancelText={deleting ? (isEn ? "Back" : "返回") : isEn ? "Cancel" : "取消"}
      okType={deleting ? "danger" : "primary"}
      confirmLoading={busy}
      okButtonProps={{ disabled: parsing || parsingImage }}
      cancelButtonProps={{ disabled: busy || parsing || parsingImage }}
      closable={!busy && !parsing && !parsingImage}
      mask={{ closable: !busy && !parsing && !parsingImage }}
      footerNote={editorNote}
      footerNoteTone={error ? "error" : "muted"}
    >
      <div onPaste={pasteImage} className={styles.editorStack}>
        {deleting ? (
          <p className={styles.deletePrompt}>
            {isEn
              ? `Delete "${entry?.title}" and its receipt? This only removes the ledger entry.`
              : `删除「${entry?.title}」及其截图？仅移除账本记录，不会取消外部订阅。`}
          </p>
        ) : (
          <>
            {!entry ? (
              <HubQuickParseStrip
                isEn={isEn}
                quickText={quickText}
                parsing={parsing}
                parsingImage={parsingImage}
                busy={busy}
                parseBadge={parseBadge}
                imagePreview={preview}
                imageName={file?.name || ""}
                onChangeQuickText={setQuickText}
                onParseText={() => void quickParse()}
                onPickImageForParse={(candidate) => void quickParseImage(candidate)}
                onClearImage={() => {
                  chooseFile(null);
                  setRemoveScreenshot(true);
                }}
              />
            ) : null}
            <HubEntryStages
              isEn={isEn}
              busy={busy}
              activeStage={activeStage}
              step1Done={step1Done}
              step2Done={step2Done}
              step3Done={step3Done}
              step1Summary={step1Summary}
              step2Summary={step2Summary}
              step3Summary={step3Summary}
              title={title}
              plan={plan}
              currency={currency}
              amountNum={amountNum}
              cadence={cadence}
              category={category}
              paymentMethod={paymentMethod}
              billingAccount={billingAccount}
              paymentSuggestions={paymentSuggestions}
              showCardBuilder={showCardBuilder}
              cardDraft={cardDraft}
              expires={expires}
              autoRenew={autoRenew}
              reminderDaysList={reminderDaysList}
              website={website}
              manageUrl={manageUrl}
              cancelUrl={cancelUrl}
              notes={notes}
              startsOn={startsOn}
              status={status}
              preview={preview}
              activeShotName={activeShotName}
              parseDate={parseHubDayjs}
              onGoStage={(next) => {
                if (next !== 2) setShowCardBuilder(false);
                setActiveStage(next);
              }}
              onTitleChange={(v) => { setTitle(v); if (error) setError(""); }}
              onPlanChange={setPlan}
              onCurrencyChange={setCurrency}
              onAmountChange={setAmountNum}
              onCadenceChange={setCadence}
              onCategoryChange={setCategory}
              onSelectPaymentMethod={(next) => {
                setPaymentMethod(next);
                if (next) setCardDraft(parseMaskedCardLabel(next));
                setShowCardBuilder(false);
                if (error) setError("");
              }}
              onClearPaymentMethod={() => {
                setPaymentMethod("");
                setCardDraft({ brand: "Visa", alias: "", binPrefix: "", last4: "" });
              }}
              onToggleCardBuilder={toggleCardBuilder}
              onGuardCardPaste={guardCardPaste}
              onUpdateCardDraft={updateCardDraft}
              onCardAliasForbidden={() => setError(isEn ? "For security, never enter a full card number." : "出于安全，请勿在别名中填写完整卡号")}
              onBillingAccountChange={(v) => { setBillingAccount(v); if (error) setError(""); }}
              onExpiresChange={setExpires}
              onAutoRenewChange={setAutoRenew}
              onReminderDaysListChange={setReminderDaysList}
              onWebsiteChange={(v) => { setWebsite(v); if (error) setError(""); }}
              onManageUrlChange={(v) => { setManageUrl(v); if (error) setError(""); }}
              onCancelUrlChange={(v) => { setCancelUrl(v); if (error) setError(""); }}
              onNotesChange={setNotes}
              onStartsOnChange={setStartsOn}
              onStatusChange={setStatus}
              onReceiveImage={(candidate) => { receiveImage(candidate); }}
              onClearImage={() => {
                chooseFile(null);
                setRemoveScreenshot(true);
              }}
            />
          </>
        )}
      </div>
    </AppDialog>
  );
}
