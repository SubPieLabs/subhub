"use client";

import { useState, type ClipboardEvent } from "react";
import { Button, Checkbox, DatePicker, Form, Image, Input, InputNumber, Select, Upload } from "antd";
import type { Dayjs } from "dayjs";
import { MotionDisclosure } from "@/components/motion";
import { SelectableTagGroup } from "@/components/ui/selectable-tag-group";
import {
  HUB_CADENCES,
  HUB_CATEGORIES,
  HUB_CATEGORIES_EN,
  HUB_CURRENCIES,
  normalizeReminderDaysList,
  type HubEntry,
} from "@/lib/subscription-hub";
import {
  containsFullCardNumber,
  HUB_BANK_CARD_BRANDS,
  sanitizeCardDigits,
  type HubCardBrand,
  type HubMaskedCardDraft,
} from "./hub-card-helpers";
import styles from "./hub.module.css";

export type CascadeStage = 1 | 2 | 3;

const PRESET_REMINDER_DAYS = [30, 14, 7, 3, 1] as const;

export const ENTRY_STATUS_OPTIONS = [
  { value: "active", label: "使用中", labelEn: "Active" },
  { value: "paused", label: "已暂停", labelEn: "Paused" },
  { value: "cancelled", label: "已取消", labelEn: "Cancelled" },
  { value: "archived", label: "已归档", labelEn: "Archived" },
] as const;

export const HUB_CADENCES_EN: Record<keyof typeof HUB_CADENCES, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  one_off: "One-time",
};

export type HubEntryStagesProps = {
  isEn: boolean;
  busy: boolean;
  activeStage: CascadeStage;
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  step1Summary: string;
  step2Summary: string;
  step3Summary: string;
  title: string;
  plan: string;
  currency: string;
  amountNum: number | null;
  cadence: HubEntry["cadence"];
  category: HubEntry["category"];
  paymentMethod: string;
  billingAccount: string;
  paymentSuggestions: string[];
  showCardBuilder: boolean;
  cardDraft: HubMaskedCardDraft;
  expires: string;
  autoRenew: boolean;
  reminderDaysList: number[];
  website: string;
  manageUrl: string;
  cancelUrl: string;
  notes: string;
  startsOn: string;
  status: HubEntry["status"];
  preview: string;
  activeShotName: string;
  parseDate: (value?: string | null) => Dayjs | null;
  onGoStage: (next: CascadeStage) => void;
  onTitleChange: (value: string) => void;
  onPlanChange: (value: string) => void;
  onCurrencyChange: (value: string) => void;
  onAmountChange: (value: number | null) => void;
  onCadenceChange: (value: HubEntry["cadence"]) => void;
  onCategoryChange: (value: HubEntry["category"]) => void;
  onSelectPaymentMethod: (value: string) => void;
  onClearPaymentMethod: () => void;
  onToggleCardBuilder: () => void;
  onGuardCardPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
  onUpdateCardDraft: (patch: Partial<HubMaskedCardDraft>) => void;
  onCardAliasForbidden: () => void;
  onBillingAccountChange: (value: string) => void;
  onExpiresChange: (value: string) => void;
  onAutoRenewChange: (value: boolean) => void;
  onReminderDaysListChange: (next: number[]) => void;
  onWebsiteChange: (value: string) => void;
  onManageUrlChange: (value: string) => void;
  onCancelUrlChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onStartsOnChange: (value: string) => void;
  onStatusChange: (value: HubEntry["status"]) => void;
  onReceiveImage: (candidate: File) => void;
  onClearImage: () => void;
};

export function HubEntryStages(props: HubEntryStagesProps) {
  const { isEn, busy, activeStage } = props;
  const [customDay, setCustomDay] = useState<number | null>(null);

  const customReminderDays = props.reminderDaysList.filter(
    (d) => !(PRESET_REMINDER_DAYS as readonly number[]).includes(d),
  );
  const presetSelected = props.reminderDaysList
    .filter((d) => (PRESET_REMINDER_DAYS as readonly number[]).includes(d))
    .map(String);

  function handlePresetReminderChange(selectedStrings: string[]) {
    const presetNums = selectedStrings.map((s) => Number(s)).filter((n) => Number.isInteger(n));
    props.onReminderDaysListChange(normalizeReminderDaysList([...presetNums, ...customReminderDays]));
  }

  function addCustomReminderDay() {
    if (customDay == null || !Number.isInteger(customDay) || customDay < 1 || customDay > 60) return;
    if (props.reminderDaysList.length >= 6 && !props.reminderDaysList.includes(customDay)) return;
    props.onReminderDaysListChange(normalizeReminderDaysList([...props.reminderDaysList, customDay]));
    setCustomDay(null);
  }

  return (
    <Form component={false}>
      <div className={styles.cascadeSteps} aria-label={isEn ? "Subscription entry steps" : "订阅引导编辑步骤"}>
        {/* Stage 1: Subscription & Billing */}
        <section
          className={styles.cascadeCard}
          data-active={activeStage === 1 ? "true" : "false"}
          data-complete={props.step1Done ? "true" : "false"}
        >
          <button type="button" className={styles.cascadeHead} aria-expanded={activeStage === 1} onClick={() => props.onGoStage(1)}>
            <span className={styles.cascadeBadge} aria-hidden="true">{props.step1Done && activeStage !== 1 ? "✓" : "1"}</span>
            <span className={styles.cascadeTitleGroup}>
              <strong>{isEn ? "Subscription & Billing" : "订阅与计费"}</strong>
              {activeStage !== 1 ? <span className={styles.cascadeSummary}>{props.step1Summary}</span> : null}
            </span>
            <span className={styles.cascadeAction}>{activeStage === 1 ? (isEn ? "Editing" : "编辑中") : (isEn ? "Edit" : "修改")}</span>
          </button>
          <MotionDisclosure open={activeStage === 1}>
            <div className={styles.cascadeBody}>
              <div className={`${styles.editorFormGrid} ${styles.cascadeRows}`}>
                <span className={styles.editorRowLabel}>{isEn ? "Service" : "订阅信息"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" data-field-w="short" aria-label={isEn ? "Subscription name" : "订阅名称"} maxLength={100} value={props.title} onChange={(e) => props.onTitleChange(e.target.value)} placeholder={isEn ? "Name (e.g., ChatGPT)" : "名称 (如 ChatGPT)"} disabled={busy} />
                  </Form.Item>
                  <Form.Item noStyle>
                    <Input size="small" data-field-w="short" aria-label={isEn ? "Plan tier" : "套餐规格"} maxLength={100} value={props.plan} onChange={(e) => props.onPlanChange(e.target.value)} placeholder={isEn ? "Plan (e.g., Plus / 4K)" : "规格 (如 Plus / 4K)"} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Billing" : "每期计费"}</span>
                <div className={styles.editorRowTrack}>
                  <Select size="small" data-field-w="fit" popupMatchSelectWidth={false} aria-label={isEn ? "Currency" : "订阅币种"} value={props.currency} onChange={props.onCurrencyChange} options={HUB_CURRENCIES.map((value) => ({ value, label: value }))} disabled={busy} />
                  <Form.Item noStyle>
                    <InputNumber size="small" data-field-w="amount" min={0} max={999999} precision={2} controls={false} aria-label={isEn ? "Amount" : "每期金额"} value={props.amountNum} onChange={(val) => props.onAmountChange(typeof val === "number" ? val : null)} placeholder="0.00" disabled={busy} />
                  </Form.Item>
                  <Form.Item noStyle>
                    <SelectableTagGroup mode="single" size="sm" ariaLabel={isEn ? "Billing cycle" : "付款周期"} value={props.cadence} onChange={(val) => props.onCadenceChange(val as HubEntry["cadence"])} options={Object.entries(isEn ? HUB_CADENCES_EN : HUB_CADENCES).map(([value, label]) => ({ value, label: !isEn && value === "one_off" ? "单次" : label }))} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Category" : "订阅分类"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <SelectableTagGroup mode="single" size="sm" ariaLabel={isEn ? "Category" : "订阅分类"} value={props.category} onChange={(val) => props.onCategoryChange(val as HubEntry["category"])} options={Object.entries(isEn ? HUB_CATEGORIES_EN : HUB_CATEGORIES).map(([value, label]) => ({ value, label }))} disabled={busy} />
                  </Form.Item>
                </div>
              </div>
              <div className={styles.cascadeNav}>
                <span className={styles.fieldHint}>{isEn ? "Only name is required—save now or add details" : "必填仅名称，可直接保存或继续完善"}</span>
                <Button size="small" type="text" className={styles.cascadeNextBtn} onClick={() => props.onGoStage(2)}>{isEn ? "Next: Card & Renewal →" : "下一步：扣款卡与到期 →"}</Button>
              </div>
            </div>
          </MotionDisclosure>
        </section>

        {/* Stage 2: Card, Account Note & Multi-Level Renewal Reminders */}
        <section
          className={styles.cascadeCard}
          data-active={activeStage === 2 ? "true" : "false"}
          data-complete={props.step2Done ? "true" : "false"}
        >
          <button type="button" className={styles.cascadeHead} aria-expanded={activeStage === 2} onClick={() => props.onGoStage(2)}>
            <span className={styles.cascadeBadge} aria-hidden="true">{props.step2Done && activeStage !== 2 ? "✓" : "2"}</span>
            <span className={styles.cascadeTitleGroup}>
              <strong>{isEn ? "Card, Account & Renewal" : "扣款卡、账号与提醒"}</strong>
              {activeStage !== 2 ? <span className={styles.cascadeSummary}>{props.step2Summary}</span> : null}
            </span>
            <span className={styles.cascadeAction}>{activeStage === 2 ? (isEn ? "Editing" : "编辑中") : (isEn ? "Set" : "设置")}</span>
          </button>
          <MotionDisclosure open={activeStage === 2}>
            <div className={styles.cascadeBody}>
              <div className={`${styles.editorFormGrid} ${styles.cascadeRows}`}>
                <span className={styles.editorRowLabel}>{isEn ? "Card / Method" : "扣款卡/方式"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <SelectableTagGroup
                      mode="single"
                      size="sm"
                      ariaLabel={isEn ? "Saved cards and methods" : "常用扣款卡与方式"}
                      value={props.paymentSuggestions.includes(props.paymentMethod.trim()) ? props.paymentMethod.trim() : undefined}
                      onChange={(val) => {
                        const next = props.paymentMethod.trim() === val ? "" : val;
                        props.onSelectPaymentMethod(next);
                      }}
                      options={props.paymentSuggestions.map((value) => ({ value, label: value }))}
                      disabled={busy}
                    />
                  </Form.Item>
                  <Button size="small" data-field-w="fit" disabled={busy} onClick={props.onToggleCardBuilder}>
                    {props.showCardBuilder ? (isEn ? "Hide digits" : "收起卡号") : props.paymentMethod.trim() ? (isEn ? "Edit digits" : "编辑前后位") : (isEn ? "+ Card" : "+ 银行卡")}
                  </Button>
                  {props.paymentMethod.trim() && !props.showCardBuilder ? (
                    <Button size="small" type="text" disabled={busy} onClick={props.onClearPaymentMethod}>{isEn ? "Clear" : "清空"}</Button>
                  ) : null}
                  <MotionDisclosure open={props.showCardBuilder} className={styles.inlineCardDisclosure}>
                    <div className={styles.inlineCardBuilder} role="group" aria-label={isEn ? "Masked card digits" : "编辑银行卡前几位与后四位"}>
                      <SelectableTagGroup mode="single" size="sm" ariaLabel={isEn ? "Card network" : "银行卡组织"} value={props.cardDraft.brand} onChange={(val) => props.onUpdateCardDraft({ brand: val as HubCardBrand })} options={HUB_BANK_CARD_BRANDS.map((brand) => ({ value: brand, label: brand }))} disabled={busy} />
                      <div className={styles.inlineCardInputs}>
                        <Input size="small" data-field-w="xs" aria-label={isEn ? "Bank or alias" : "发卡行或卡片别名"} maxLength={12} value={props.cardDraft.alias} onPaste={props.onGuardCardPaste} onChange={(e) => { if (containsFullCardNumber(e.target.value)) { props.onCardAliasForbidden(); return; } props.onUpdateCardDraft({ alias: e.target.value }); }} placeholder={isEn ? "Bank/alias" : "银行/别名"} disabled={busy} />
                        <div className={styles.cardDigitsGroup}>
                          <Input size="small" className={styles.cardBinInput} aria-label={isEn ? "First 4-6 digits" : "卡号前几位"} inputMode="numeric" maxLength={6} value={props.cardDraft.binPrefix} onPaste={props.onGuardCardPaste} onChange={(e) => props.onUpdateCardDraft({ binPrefix: sanitizeCardDigits(e.target.value, 6) })} placeholder={isEn ? "First 4-6" : "前4-6位"} disabled={busy} />
                          <span className={styles.cardMaskDots} aria-hidden="true">••••</span>
                          <Input size="small" className={styles.cardLast4Input} aria-label={isEn ? "Last 4 digits" : "卡号后四位"} inputMode="numeric" maxLength={4} value={props.cardDraft.last4} onPaste={props.onGuardCardPaste} onChange={(e) => props.onUpdateCardDraft({ last4: sanitizeCardDigits(e.target.value, 4) })} placeholder={isEn ? "Last 4" : "后4位"} disabled={busy} />
                        </div>
                        {props.paymentMethod.trim() ? <span className={styles.cardPreviewPill}>{props.paymentMethod.trim()}</span> : null}
                      </div>
                    </div>
                  </MotionDisclosure>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Account Note" : "账单账号"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" className={styles.supplementInput} aria-label={isEn ? "Billing account note" : "账单账号备注"} maxLength={120} value={props.billingAccount} onChange={(e) => props.onBillingAccountChange(e.target.value)} placeholder={isEn ? "Email or login handle (no passwords/tokens)" : "注册邮箱或账号名，方便对账（严禁填密码/令牌）"} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Renewal" : "到期日期"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <DatePicker size="small" data-field-w="date" aria-label={isEn ? "Renewal date" : "到期续费日期"} placeholder={isEn ? "Due YYYY-MM-DD" : "到期日 YYYY-MM-DD"} format="YYYY-MM-DD" value={props.parseDate(props.expires)} onChange={(_, value) => props.onExpiresChange(typeof value === "string" ? value : "")} disabled={busy} />
                  </Form.Item>
                  <Form.Item noStyle>
                    <Checkbox checked={props.autoRenew} onChange={(e) => props.onAutoRenewChange(e.target.checked)} disabled={busy}>{isEn ? "Auto-renews" : "外部自动续费"}</Checkbox>
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Alerts" : "多级提醒"}</span>
                <div className={styles.editorRowTrack}>
                  <SelectableTagGroup
                    mode="multiple"
                    size="sm"
                    ariaLabel={isEn ? "Alert lead days (multi-select)" : "多级提前提醒天数"}
                    value={presetSelected}
                    onChange={handlePresetReminderChange}
                    options={PRESET_REMINDER_DAYS.map((d) => ({ value: String(d), label: isEn ? `${d}d` : `${d}天` }))}
                    disabled={busy}
                  />
                  {customReminderDays.map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={styles.customDayChip}
                      disabled={busy}
                      onClick={() => props.onReminderDaysListChange(props.reminderDaysList.filter((x) => x !== d))}
                      title={isEn ? "Remove custom day" : "点击移除该提醒档位"}
                    >
                      {isEn ? `${d}d ×` : `${d}天 ×`}
                    </button>
                  ))}
                  {props.reminderDaysList.length < 6 ? (
                    <span className={styles.customDayAdder}>
                      <InputNumber size="small" data-field-w="xs" min={1} max={60} precision={0} controls={false} aria-label={isEn ? "Custom alert day" : "自定义提醒天数"} placeholder={isEn ? "1-60d" : "自定义"} value={customDay} onChange={(v) => setCustomDay(typeof v === "number" ? v : null)} onPressEnter={addCustomReminderDay} disabled={busy} />
                      <Button size="small" data-field-w="fit" disabled={busy || customDay == null} onClick={addCustomReminderDay}>+</Button>
                    </span>
                  ) : null}
                  {props.reminderDaysList.length > 0 ? (
                    <Button size="small" type="text" disabled={busy} onClick={() => props.onReminderDaysListChange([])}>{isEn ? "Mute" : "不提醒"}</Button>
                  ) : (
                    <span className={styles.fieldHint}>{isEn ? "Muted" : "当前不提醒"}</span>
                  )}
                </div>
              </div>
              <div className={styles.cascadeNav}>
                <Button size="small" type="text" onClick={() => props.onGoStage(1)}>{isEn ? "← Billing" : "← 订阅与计费"}</Button>
                <Button size="small" type="text" className={styles.cascadeNextBtn} onClick={() => props.onGoStage(3)}>{isEn ? "Next: Links & Receipt →" : "下一步：直达链接与凭证 →"}</Button>
              </div>
            </div>
          </MotionDisclosure>
        </section>

        {/* Stage 3: Links (Website / Manage / Cancel), Evidence, Start Date & Status */}
        <section
          className={styles.cascadeCard}
          data-active={activeStage === 3 ? "true" : "false"}
          data-complete={props.step3Done ? "true" : "false"}
        >
          <button type="button" className={styles.cascadeHead} aria-expanded={activeStage === 3} onClick={() => props.onGoStage(3)}>
            <span className={styles.cascadeBadge} aria-hidden="true">{props.step3Done && activeStage !== 3 ? "✓" : "3"}</span>
            <span className={styles.cascadeTitleGroup}>
              <strong>{isEn ? "Links, Receipt & More" : "直达链接、凭证与状态"}</strong>
              {activeStage !== 3 ? <span className={styles.cascadeSummary}>{props.step3Summary}</span> : null}
            </span>
            <span className={styles.cascadeAction}>{activeStage === 3 ? (isEn ? "Editing" : "编辑中") : (isEn ? "Expand" : "展开")}</span>
          </button>
          <MotionDisclosure open={activeStage === 3}>
            <div className={styles.cascadeBody}>
              <div className={`${styles.editorFormGrid} ${styles.cascadeRows}`}>
                <span className={styles.editorRowLabel}>{isEn ? "Manage URL" : "续费/管理"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" className={styles.supplementInput} aria-label={isEn ? "Manage or renewal URL" : "续费或管理直达链接"} maxLength={500} value={props.manageUrl} onChange={(e) => props.onManageUrlChange(e.target.value)} placeholder={isEn ? "https:// billing or renewal page (optional)" : "https:// 续费或账单管理直达链接（选填）"} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Cancel URL" : "取消直达"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" className={styles.supplementInput} aria-label={isEn ? "Cancel subscription URL" : "取消订阅直达链接"} maxLength={500} value={props.cancelUrl} onChange={(e) => props.onCancelUrlChange(e.target.value)} placeholder={isEn ? "https:// direct cancellation page (optional)" : "https:// 取消订阅直达入口（选填）"} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Site & Receipt" : "官网与凭证"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" className={styles.supplementInput} aria-label={isEn ? "Service URL" : "服务管理链接"} maxLength={500} value={props.website} onChange={(e) => props.onWebsiteChange(e.target.value)} placeholder={isEn ? "https:// service homepage (optional)" : "https:// 服务官网链接（选填）"} disabled={busy} />
                  </Form.Item>
                  <div className={styles.uploadInline} role="group" aria-label={isEn ? "Upload or paste screenshot" : "截图上传与粘贴"}>
                    {props.preview ? <Image src={props.preview} alt={isEn ? "Receipt preview" : "待上传的订阅截图"} width={20} height={20} preview={false} style={{ objectFit: "cover", borderRadius: 4 }} /> : null}
                    <Upload accept="image/png,image/jpeg,image/webp" showUploadList={false} disabled={busy} beforeUpload={(candidate) => { props.onReceiveImage(candidate); return false; }}>
                      <Button size="small" data-field-w="fit" disabled={busy} title={props.activeShotName || undefined}>
                        {props.activeShotName ? (isEn ? `File: ${props.activeShotName.slice(0, 8)}` : `已附: ${props.activeShotName.slice(0, 8)}`) : (isEn ? "Attach receipt" : "附上截图")}
                      </Button>
                    </Upload>
                    {props.activeShotName ? <Button type="text" size="small" disabled={busy} onClick={props.onClearImage}>{isEn ? "Clear" : "清除"}</Button> : null}
                  </div>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Notes" : "备注说明"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <Input size="small" className={styles.supplementInput} aria-label={isEn ? "Notes" : "订阅备注"} maxLength={1000} value={props.notes} onChange={(e) => props.onNotesChange(e.target.value)} placeholder={isEn ? "Region, renewal reminder, or cancel note (optional)" : "账号地区、共享说明或退订提醒（选填）"} disabled={busy} />
                  </Form.Item>
                </div>

                <span className={styles.editorRowLabel}>{isEn ? "Start & Status" : "起算与状态"}</span>
                <div className={styles.editorRowTrack}>
                  <Form.Item noStyle>
                    <DatePicker size="small" data-field-w="date" aria-label={isEn ? "Start date" : "起算日期"} placeholder={isEn ? "Start YYYY-MM-DD" : "起算日 YYYY-MM-DD"} format="YYYY-MM-DD" value={props.parseDate(props.startsOn)} onChange={(_, value) => props.onStartsOnChange(typeof value === "string" ? value : "")} disabled={busy} />
                  </Form.Item>
                  <Form.Item noStyle>
                    <SelectableTagGroup mode="single" size="sm" ariaLabel={isEn ? "Entry status" : "记录状态"} value={props.status} onChange={(val) => props.onStatusChange(val as HubEntry["status"])} options={ENTRY_STATUS_OPTIONS.map((opt) => ({ value: opt.value, label: isEn ? opt.labelEn : opt.label }))} disabled={busy} />
                  </Form.Item>
                </div>
              </div>
              <div className={styles.cascadeNav}>
                <Button size="small" type="text" onClick={() => props.onGoStage(2)}>{isEn ? "← Card & Renewal" : "← 扣款卡、账号与提醒"}</Button>
                <span className={styles.fieldHint}>{isEn ? "Start date powers the cycle progress bar" : "起算日用于计算卡片周期进度条"}</span>
              </div>
            </div>
          </MotionDisclosure>
        </section>
      </div>
    </Form>
  );
}
