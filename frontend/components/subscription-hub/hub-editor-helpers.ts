import dayjs from "dayjs";
import customParseFormat from "dayjs/plugin/customParseFormat";
import {
  HUB_CADENCES,
  HUB_CATEGORIES,
  HUB_CATEGORIES_EN,
  hubMoney,
  safeHubErrorText,
  type HubEntry,
} from "@/lib/subscription-hub";
import { ENTRY_STATUS_OPTIONS, HUB_CADENCES_EN } from "./HubEntryStages";

dayjs.extend(customParseFormat);

export const MAX_VISION_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_RECEIPT_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function parseHubDayjs(value?: string | null) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const parsed = dayjs(trimmed, "YYYY-MM-DD", true);
  return parsed.isValid() && parsed.format("YYYY-MM-DD") === trimmed ? parsed : null;
}

export async function hubApiError(response: Response, locale: "zh-CN" | "en" = "zh-CN") {
  if (response.status >= 500) {
    return locale === "en" ? "Service temporarily unavailable. Please retry later." : "服务暂时不可用，请稍后重试";
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError) && !(error instanceof TypeError)) throw error;
  }
  return safeHubErrorText(body, locale === "en" ? "Failed to save. Please try again." : "操作失败，请重试");
}

export function readFileAsDataUrl(file: File, isEn: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(isEn ? "Failed to read image." : "图片读取失败"));
    reader.readAsDataURL(file);
  });
}

export function formatEditorStageSummaries(input: {
  isEn: boolean;
  title: string;
  plan: string;
  amountNum: number | null;
  currency: string;
  cadence: HubEntry["cadence"];
  category: HubEntry["category"];
  paymentMethod: string;
  billingAccount: string;
  expires: string;
  reminderDaysList: number[];
  website: string;
  manageUrl: string;
  cancelUrl: string;
  activeShotName: string;
  notes: string;
  startsOn: string;
  status: HubEntry["status"];
}) {
  const { isEn } = input;
  const activeStatusOption = ENTRY_STATUS_OPTIONS.find((item) => item.value === input.status);
  const activeStatusLabel = activeStatusOption
    ? (isEn ? activeStatusOption.labelEn : activeStatusOption.label)
    : (isEn ? "Active" : "使用中");
  const amountPreview = input.amountNum != null && Number.isFinite(input.amountNum)
    ? `${hubMoney(Math.round(input.amountNum * 100), input.currency)}/${isEn ? HUB_CADENCES_EN[input.cadence] : HUB_CADENCES[input.cadence]}`
    : null;
  const step1Summary = [
    [input.title.trim(), input.plan.trim()].filter(Boolean).join(" ") || (isEn ? "Name & billing cycle" : "填写名称与周期"),
    amountPreview,
    isEn ? HUB_CATEGORIES_EN[input.category] : HUB_CATEGORIES[input.category],
  ].filter(Boolean).join(" · ");
  const reminderSummary = input.reminderDaysList.length > 0
    ? (isEn ? `${input.reminderDaysList.join("/")}d before` : `提前 ${input.reminderDaysList.join("/")} 天`)
    : (isEn ? "No alert" : "不提醒");
  const step2Summary = [
    input.paymentMethod.trim() || (isEn ? "No card set" : "未设扣款卡"),
    input.billingAccount.trim() || null,
    input.expires.trim() ? (isEn ? `Due ${input.expires.trim()}` : `到期 ${input.expires.trim()}`) : null,
    reminderSummary,
  ].filter(Boolean).join(" · ");
  const step3Summary = [
    input.manageUrl.trim() || input.cancelUrl.trim() || input.website.trim() ? (isEn ? "Links set" : "已填直达链接") : null,
    input.activeShotName ? (isEn ? "Receipt attached" : "已附截图") : null,
    input.notes.trim() ? (isEn ? "Notes added" : "已填备注") : null,
    input.startsOn.trim() ? (isEn ? `Starts ${input.startsOn.trim()}` : `起算 ${input.startsOn.trim()}`) : null,
    activeStatusLabel,
  ].filter(Boolean).join(" · ");
  return { step1Summary, step2Summary, step3Summary };
}
