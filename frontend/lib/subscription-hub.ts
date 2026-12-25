export const HUB_CURRENCIES = ["CNY", "USD", "INR", "EUR", "GBP", "JPY", "HKD", "CAD", "AUD", "SGD", "TWD", "KRW", "CHF"];
export const HUB_CADENCES = { monthly: "月", quarterly: "季", yearly: "年", one_off: "次" };
export const HUB_CATEGORIES = {
  ai: "AI",
  video: "影音",
  music: "音乐",
  tools: "工具",
  storage: "存储",
  vps: "VPS",
  domain: "域名",
  other: "其他",
};
export const HUB_CATEGORIES_EN: Record<keyof typeof HUB_CATEGORIES, string> = {
  ai: "AI",
  video: "Video",
  music: "Music",
  tools: "Tools",
  storage: "Storage",
  vps: "VPS",
  domain: "Domain",
  other: "Other",
};
export const HUB_STATUSES = {
  active: "使用中",
  upcoming: "待开始",
  expired: "已到期",
  paused: "已暂停",
  cancelled: "已取消",
  archived: "已归档",
};

export type HubReminderChannel = "site" | "email" | "telegram" | "webhook";
export type HubReminderLogStatus = "sent" | "failed" | "skipped";

export type HubReminderLogItem = {
  id: number;
  subscription_id: number;
  subscription_title: string;
  expires_on: string;
  reminder_day: number;
  channel: HubReminderChannel;
  status: HubReminderLogStatus;
  failure_reason: string | null;
  created_at: string;
};

export type HubReminderLogListResponse = {
  items: HubReminderLogItem[];
  total: number;
  page: number;
  page_size: number;
};

export type HubImportFormat = "wallos_json" | "csv";

export type HubImportItemPreview = {
  row_index: number;
  title: string;
  plan: string;
  category: keyof typeof HUB_CATEGORIES;
  currency: string;
  amount_cents: number | null;
  cadence: keyof typeof HUB_CADENCES;
  expires_on: string | null;
  action: "create" | "skip_duplicate";
};

export type HubImportError = {
  row_index: number;
  title: string;
  reason: string;
};

export type HubImportResult = {
  format: HubImportFormat;
  dry_run: boolean;
  total_rows: number;
  created_count: number;
  skipped_duplicate_count: number;
  error_count: number;
  items: HubImportItemPreview[];
  errors: HubImportError[];
};

export type HubEntry = {
  id: number;
  title: string;
  plan: string;
  category: keyof typeof HUB_CATEGORIES;
  currency: string;
  amount_cents: number | null;
  cadence: keyof typeof HUB_CADENCES;
  starts_on: string | null;
  expires_on: string | null;
  auto_renew: boolean;
  reminder_days: number;
  reminder_days_list?: number[];
  status: "active" | "paused" | "cancelled" | "archived";
  payment_method: string;
  billing_account?: string;
  website: string;
  manage_url?: string;
  cancel_url?: string;
  notes: string;
  screenshot_name: string | null;
  screenshot_size: number | null;
  version: number;
  updated_at: string;
  effective_status: keyof typeof HUB_STATUSES;
  days_remaining: number | null;
  reminder_due: boolean;
};

export type HubReport = {
  today: string;
  total: number;
  active: number;
  upcoming: number;
  expiring: number;
  expired: number;
  reminders: number;
  budgets: {
    currency: string;
    monthly_cents: number;
    yearly_cents: number;
    recurring_count: number;
    missing_amount_count: number;
  }[];
  entries: HubEntry[];
};

export type HubCanonicalService = {
  key: string;
  display_name: string;
  category: HubEntry["category"];
  default_cadence: HubEntry["cadence"];
  website: string;
  aliases: string[];
  is_active: boolean;
};

export type HubQuickParseResult = {
  redacted_snippet: string;
  matched_canonical_key: string | null;
  matched_service_name: string | null;
  title: string;
  plan: string;
  category: HubEntry["category"];
  currency: HubEntry["currency"];
  amount_cents: number | null;
  cadence: HubEntry["cadence"];
  expires_on: string | null;
  website: string;
  manage_url?: string;
  billing_account?: string;
  ai_enhanced?: boolean;
  confidence: {
    title: "high" | "medium" | "low";
    amount: "high" | "medium" | "low";
    cadence: "high" | "medium" | "low";
    expires_on: "high" | "medium" | "low";
  };
};

export type HubShareSelection = { title: boolean; plan: boolean; amount: boolean };

export function hubCents(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) throw new Error("金额最多两位小数");
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > 100000000) throw new Error("金额不能超过 1,000,000");
  return cents;
}

export function hubWebsite(value: string): string {
  const text = value.trim();
  if (!text) return "";
  try {
    if (!/^https?:\/\//i.test(text) || /[\s\\]/.test(text) || /^https?:\/\/[^/?#]*@/i.test(text)) throw new Error();
    const url = new URL(text);
    if (!url.hostname || url.username || url.password) throw new Error();
    return text;
  } catch {
    throw new Error("请输入完整的 http 或 https 链接，不要在链接中填写账号或密码");
  }
}

export function hubMoney(amount: number | null, currency: string) {
  if (amount === null) return "金额未填";
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

export function personalShareBlockedReason(
  entry: Pick<HubEntry, "title" | "plan">,
  selection: HubShareSelection,
) {
  const selected = [selection.title ? entry.title : "", selection.plan ? entry.plan : ""]
    .join(" ")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u3002\uFF0E\uFF61]/g, ".");
  const link =
    /(?:\b(?:https?|ftp)(?::|%3a)(?:\/\/|%2f%2f)|\b(?:mailto|tg|telegram|weixin|whatsapp):|\bwww\.|\b(?:\d{1,3}\.){3}\d{1,3}\b|\blocalhost(?::\d+)?\b|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})\b)/i;
  const invitation =
    /(?:邀请码|邀请链接|邀请地址|推荐码|推广码|返佣|\b(?:invite|invitation|referral|affiliate)\b|(?:^|[?&#\s])(?:aff(?:iliate)?|ref(?:erral)?|invite|invitation)(?:[_-]?(?:id|code|token|key))?\s*[:=]|(?:^|[?&#\s])(?:promo_code|utm_[a-z]+)\s*[:=])/i;
  return link.test(selected) || invitation.test(selected)
    ? "选中的名称或套餐包含链接、邀请或推广信息。请取消该项，或先编辑账本再分享。"
    : null;
}

export function personalSubscriptionShare(
  entry: Pick<HubEntry, "title" | "plan" | "amount_cents" | "currency" | "cadence">,
  selection: HubShareSelection,
) {
  if (personalShareBlockedReason(entry, selection)) return "";
  const lines: string[] = [];
  if (selection.title && entry.title.trim()) lines.push(`订阅：${entry.title.trim()}`);
  if (selection.plan && entry.plan.trim()) lines.push(`套餐：${entry.plan.trim()}`);
  if (selection.amount && entry.amount_cents !== null) {
    lines.push(`自填金额：${hubMoney(entry.amount_cents, entry.currency)} / ${HUB_CADENCES[entry.cadence]}`);
  }
  return lines.join("\n");
}

export function filterHubEntries(
  entries: HubEntry[],
  search: string,
  filter: string,
  category: string,
  paymentMethod = "all",
) {
  const needle = search.trim().toLocaleLowerCase();
  return entries.filter(
    (entry) =>
      (!needle ||
        `${entry.title} ${entry.plan} ${entry.payment_method} ${entry.billing_account ?? ""} ${entry.notes}`
          .toLocaleLowerCase()
          .includes(needle)) &&
      (category === "all" || entry.category === category) &&
      (paymentMethod === "all" ||
        (paymentMethod === "__unset__"
          ? !entry.payment_method.trim()
          : entry.payment_method.trim() === paymentMethod)) &&
      (filter === "all" ||
        (filter === "reminders"
          ? entry.reminder_due
          : filter === "expiring"
            ? entry.effective_status === "active" &&
              entry.days_remaining !== null &&
              entry.days_remaining >= 0 &&
              entry.days_remaining <= 30
            : entry.effective_status === filter)),
  );
}

export function safeHubErrorText(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const rec = payload as Record<string, unknown>;
    const firstDetail =
      Array.isArray(rec.detail) &&
      rec.detail[0] &&
      typeof rec.detail[0] === "object" &&
      typeof (rec.detail[0] as Record<string, unknown>).msg === "string"
        ? String((rec.detail[0] as Record<string, unknown>).msg)
        : "";
    const candidate =
      typeof rec.message === "string"
        ? rec.message
        : typeof rec.detail === "string"
          ? rec.detail
          : firstDetail;
    const trimmed = candidate.trim();
    if (trimmed && trimmed.length <= 160 && !/traceback|sqlalchemy|select\s|exception/i.test(trimmed)) {
      return trimmed;
    }
  }
  return fallback;
}

const BILLING_ACCOUNT_FORBIDDEN_RE =
  /https?:\/\/|\b(?:password|passwd|pwd|passcode|secret|token|api[_\s-]?key|access[_\s-]?key|cookie|session|bearer|totp|seed|private[_\s-]?key)\b|\bsk-[A-Za-z0-9_-]{8,}\b|(?:密码|口令|密钥|私钥|令牌|验证码|恢复码)\s*[:：=是为]?|\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/i;

export function validateSafeBillingAccount(value: string, locale: "zh-CN" | "en" = "zh-CN"): string {
  const cleaned = value.trim();
  if (!cleaned) return "";
  if (cleaned.length > 120) {
    throw new Error(locale === "en" ? "Billing account note must be 120 characters or fewer." : "账单账号备注不能超过 120 个字符");
  }
  for (let i = 0; i < cleaned.length; i += 1) {
    if (cleaned.charCodeAt(i) < 32) {
      throw new Error(locale === "en" ? "Billing account note contains invalid control characters." : "账单账号备注包含无效控制字符");
    }
  }
  if (BILLING_ACCOUNT_FORBIDDEN_RE.test(cleaned)) {
    throw new Error(
      locale === "en"
        ? "Account note accepts email/handle only—never passwords, tokens, cookies, card numbers, or URLs."
        : "账单账号备注仅可填写邮箱或账号名，严禁包含密码、令牌、Cookie、卡号或验证链接",
    );
  }
  return cleaned;
}

export function normalizeReminderDaysList(days: readonly number[] | null | undefined): number[] {
  if (!Array.isArray(days)) return [];
  const unique = new Set<number>();
  for (const item of days) {
    if (typeof item === "number" && Number.isInteger(item) && item >= 1 && item <= 60) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort((a, b) => b - a).slice(0, 6);
}

export function resolveEntryReminderDaysList(
  entry?: Pick<HubEntry, "reminder_days" | "reminder_days_list"> | null,
): number[] {
  if (!entry) return [7];
  if (Array.isArray(entry.reminder_days_list)) {
    return normalizeReminderDaysList(entry.reminder_days_list);
  }
  return typeof entry.reminder_days === "number" && entry.reminder_days >= 1 && entry.reminder_days <= 60
    ? [Math.trunc(entry.reminder_days)]
    : [];
}

export function safeExternalHttpHref(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || /[\s\\]/.test(trimmed) || !/^https?:\/\//i.test(trimmed) || /^https?:\/\/[^/?#]*@/i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === "https:" || parsed.protocol === "http:") && parsed.hostname && !parsed.username && !parsed.password) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}
