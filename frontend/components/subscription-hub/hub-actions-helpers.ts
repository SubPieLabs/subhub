import { resolveEntryReminderDaysList, type HubEntry } from "@/lib/subscription-hub";
import type { AppLocale } from "@/lib/i18n/types";

export type HubBrandTone = "emerald" | "violet" | "sky" | "amber" | "rose" | "slate";
export type HubStatusTone = "active" | "due" | "expired" | "muted";

export function readStoredHubOrder(storageKey: string): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((id): id is number => typeof id === "number" && Number.isInteger(id)) : [];
  } catch (error) {
    if (error instanceof Error) return [];
    throw error;
  }
}

export function isHighCostRecurringEntry(entry: HubEntry): boolean {
  if (entry.effective_status !== "active" || entry.cadence === "one_off" || entry.amount_cents === null) return false;
  const monthlyCents = entry.cadence === "yearly" ? entry.amount_cents / 12 : entry.cadence === "quarterly" ? entry.amount_cents / 3 : entry.amount_cents;
  if (entry.currency === "JPY" || entry.currency === "KRW" || entry.currency === "INR") return monthlyCents >= 100000;
  if (entry.currency === "CNY" || entry.currency === "HKD" || entry.currency === "TWD") return monthlyCents >= 3000;
  return monthlyCents >= 1000;
}

export function advanceRenewalDate(expiresOn: string | null, cadence: HubEntry["cadence"]): string | null {
  if (cadence === "one_off") return expiresOn;
  const base = expiresOn && /^\d{4}-\d{2}-\d{2}$/.test(expiresOn)
    ? new Date(`${expiresOn}T00:00:00Z`)
    : new Date();
  const next = new Date(base.getTime());
  if (cadence === "yearly") next.setUTCFullYear(next.getUTCFullYear() + 1);
  else if (cadence === "quarterly") next.setUTCMonth(next.getUTCMonth() + 3);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next.toISOString().slice(0, 10);
}

export function buildEntryPutPayload(
  entry: HubEntry,
  patch: { status?: HubEntry["status"]; expires_on?: string | null; payment_method?: string },
) {
  const reminderDaysList = resolveEntryReminderDaysList(entry);
  return {
    title: entry.title,
    plan: entry.plan,
    currency: entry.currency,
    amount_cents: entry.amount_cents,
    cadence: entry.cadence,
    starts_on: entry.starts_on,
    expires_on: patch.expires_on !== undefined ? patch.expires_on : entry.expires_on,
    auto_renew: entry.auto_renew,
    reminder_days: reminderDaysList.length > 0 ? Math.max(...reminderDaysList) : 0,
    reminder_days_list: reminderDaysList,
    category: entry.category,
    status: patch.status ?? entry.status,
    website: entry.website,
    manage_url: entry.manage_url ?? "",
    cancel_url: entry.cancel_url ?? "",
    payment_method: patch.payment_method !== undefined ? patch.payment_method : entry.payment_method,
    billing_account: entry.billing_account ?? "",
    notes: entry.notes,
    remove_screenshot: false,
    version: entry.version,
  };
}

export function resolveHubBrandMeta(entry: Pick<HubEntry, "title" | "category">): { monogram: string; tone: HubBrandTone } {
  const title = entry.title.trim();
  const firstChar = Array.from(title).find((ch) => /[A-Za-z0-9\u4e00-\u9fff]/.test(ch)) || "订";
  const monogram = /^[a-z]$/.test(firstChar) ? firstChar.toUpperCase() : firstChar;
  const lower = title.toLowerCase();
  if (/chatgpt|openai|gpt|codex|spotify|qq音乐|网易云/.test(lower)) return { monogram, tone: "emerald" };
  if (/claude|anthropic|cursor|github|copilot/.test(lower)) return { monogram, tone: "amber" };
  if (/netflix|奈飞|youtube|disney|hbo|bilibili|爱奇艺|腾讯视频/.test(lower)) return { monogram, tone: "rose" };
  if (/icloud|google|onedrive|dropbox|notion|figma|adobe|hetzner|vultr|digitalocean|linode|bandwagon|dmit|aws|aliyun/.test(lower)) return { monogram, tone: "sky" };
  if (/cloudflare|namecheap|porkbun|godaddy|namesilo/.test(lower)) return { monogram, tone: "violet" };
  if (entry.category === "ai") return { monogram, tone: "violet" };
  if (entry.category === "video") return { monogram, tone: "rose" };
  if (entry.category === "music") return { monogram, tone: "emerald" };
  if (entry.category === "tools" || entry.category === "vps") return { monogram, tone: "sky" };
  if (entry.category === "storage") return { monogram, tone: "amber" };
  if (entry.category === "domain") return { monogram, tone: "violet" };
  return { monogram, tone: "slate" };
}

export function resolveHubStatusMeta(entry: Pick<HubEntry, "effective_status" | "reminder_due">, locale: AppLocale = "zh-CN"): { label: string; tone: HubStatusTone } {
  const isEn = locale === "en";
  if (entry.effective_status === "expired") return { label: isEn ? "Expired" : "已到期", tone: "expired" };
  if (entry.reminder_due) return { label: isEn ? "Due soon" : "即将扣费", tone: "due" };
  if (entry.effective_status === "paused") return { label: isEn ? "Paused" : "已暂停", tone: "muted" };
  if (entry.effective_status === "cancelled") return { label: isEn ? "Cancelled" : "已取消", tone: "muted" };
  if (entry.effective_status === "upcoming") return { label: isEn ? "Upcoming" : "待开始", tone: "due" };
  return { label: isEn ? "Active" : "使用中", tone: "active" };
}

export function resolveHubCycleProgress(
  entry: Pick<HubEntry, "cadence" | "starts_on" | "expires_on" | "days_remaining" | "effective_status" | "reminder_due">,
  todayIso?: string,
  locale: AppLocale = "zh-CN",
): { percent: number | null; countdownLabel: string; dateLabel: string; tone: HubStatusTone } {
  const isEn = locale === "en";
  const statusMeta = resolveHubStatusMeta(entry, locale);
  let remaining = entry.days_remaining;
  if (remaining === null && entry.expires_on && todayIso && /^\d{4}-\d{2}-\d{2}$/.test(entry.expires_on) && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    remaining = Math.round((Date.parse(`${entry.expires_on}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000);
  }
  const dateLabel = entry.expires_on ? (isEn ? `Due ${entry.expires_on}` : `到期 ${entry.expires_on}`) : (isEn ? "No due date" : "未设到期日");
  if (remaining === null) {
    return { percent: null, countdownLabel: entry.expires_on ? (isEn ? "Date saved" : "已记录日期") : (isEn ? "Manual tracking" : "长期 / 手动跟踪"), dateLabel, tone: statusMeta.tone };
  }
  if (remaining < 0) {
    return { percent: 100, countdownLabel: isEn ? `Overdue ${Math.abs(remaining)}d` : `已逾期 ${Math.abs(remaining)} 天`, dateLabel, tone: "expired" };
  }
  if (remaining === 0) {
    return { percent: 100, countdownLabel: isEn ? "Due today" : "今日到期", dateLabel, tone: statusMeta.tone === "expired" ? "expired" : "due" };
  }
  const cadenceDays = entry.cadence === "yearly" ? 365 : entry.cadence === "quarterly" ? 90 : 30;
  let totalDays = cadenceDays;
  if (entry.starts_on && entry.expires_on && /^\d{4}-\d{2}-\d{2}$/.test(entry.starts_on) && /^\d{4}-\d{2}-\d{2}$/.test(entry.expires_on)) {
    const span = Math.round((Date.parse(`${entry.expires_on}T00:00:00Z`) - Date.parse(`${entry.starts_on}T00:00:00Z`)) / 86_400_000);
    if (span > 0) totalDays = span;
  }
  const ratio = Math.min(1, Math.max(0.08, (totalDays - Math.min(totalDays, remaining)) / totalDays));
  const tone: HubStatusTone = statusMeta.tone === "muted" ? "muted" : remaining <= 7 || entry.reminder_due ? "due" : "active";
  return {
    percent: Math.round(ratio * 100),
    countdownLabel: isEn ? `${remaining}d left` : `剩 ${remaining} 天`,
    dateLabel,
    tone,
  };
}

export function resolveHubMonthlyEquivText(
  entry: Pick<HubEntry, "amount_cents" | "currency" | "cadence">,
  formatMoney: (amount: number | null, currency: string) => string,
  locale: AppLocale = "zh-CN",
): string | null {
  if (entry.amount_cents === null || (entry.cadence !== "yearly" && entry.cadence !== "quarterly")) return null;
  const divisor = entry.cadence === "yearly" ? 12 : 3;
  return locale === "en"
    ? `~${formatMoney(Math.round(entry.amount_cents / divisor), entry.currency)}/mo`
    : `约 ${formatMoney(Math.round(entry.amount_cents / divisor), entry.currency)}/月`;
}
