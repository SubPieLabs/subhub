import type { AppLocale } from "@/lib/i18n/types";
import type { HubEntry } from "@/lib/subscription-hub";

export const HUB_CARD_BRANDS = [
  "Visa",
  "Mastercard",
  "银联",
  "Amex",
  "JCB",
  "支付宝",
  "微信支付",
  "Apple Pay",
  "PayPal",
  "其他",
] as const;

export type HubCardBrand = (typeof HUB_CARD_BRANDS)[number];

const HUB_CARD_BRAND_LABELS_EN: Record<HubCardBrand, string> = {
  Visa: "Visa",
  Mastercard: "Mastercard",
  银联: "UnionPay",
  Amex: "Amex",
  JCB: "JCB",
  支付宝: "Alipay",
  微信支付: "WeChat Pay",
  "Apple Pay": "Apple Pay",
  PayPal: "PayPal",
  其他: "Other",
};

export function resolveCardBrandLabel(brand: HubCardBrand, locale: AppLocale = "zh-CN"): string {
  return locale === "en" ? HUB_CARD_BRAND_LABELS_EN[brand] : brand;
}

export const HUB_BANK_CARD_BRANDS: readonly HubCardBrand[] = [
  "Visa",
  "Mastercard",
  "银联",
  "Amex",
  "JCB",
  "其他",
];

export const HUB_WALLET_BRANDS: readonly HubCardBrand[] = [
  "支付宝",
  "微信支付",
  "Apple Pay",
  "PayPal",
];

export type HubMaskedCardDraft = {
  brand: HubCardBrand;
  alias: string;
  binPrefix: string;
  last4: string;
};

export type HubCardBadgeTone = "sky" | "amber" | "emerald" | "violet" | "rose" | "slate";

export type HubManagedCardItem = {
  label: string;
  parsed: HubMaskedCardDraft;
  entryCount: number;
  isWallet: boolean;
  isStoredLocal: boolean;
  monthlyByCurrency: { currency: string; monthlyCents: number }[];
};

const MAX_PAYMENT_LABEL_LEN = 40;
const IGNORED_PLACEHOLDERS = new Set<string>();

/**
 * Reject full PAN / long card digit sequences so users never accidentally store full card numbers.
 * Allows short masked prefix (<= 6 digits) + separator + last4 (<= 4 digits).
 */
export function containsFullCardNumber(raw: string): boolean {
  const text = raw.trim();
  if (!text) return false;
  // Explicit 10+ consecutive digits anywhere (e.g. 4392123456784242)
  if (/\d{10,}/.test(text)) return true;
  // Digit groups separated only by spaces/hyphens totaling >= 12 digits (e.g. 4392 1234 5678 4242)
  const groupedMatches = text.match(/(?:\d[\s-]?){12,}/g);
  if (groupedMatches?.some((seg) => seg.replace(/\D/g, "").length >= 12)) return true;
  return false;
}

export function sanitizeCardDigits(raw: string, maxLen: 4 | 6): string {
  return raw.replace(/\D/g, "").slice(0, maxLen);
}

export function isWalletBrand(brand: HubCardBrand): boolean {
  return (HUB_WALLET_BRANDS as readonly string[]).includes(brand);
}

export function formatMaskedDigits(binPrefix: string, last4: string): string {
  const prefix = sanitizeCardDigits(binPrefix, 6);
  const suffix = sanitizeCardDigits(last4, 4);
  if (prefix && suffix) return `${prefix}····${suffix}`;
  if (prefix) return `${prefix}····`;
  if (suffix) return `····${suffix}`;
  return "";
}

/**
 * Format a bank card / payment method strictly with masked prefix (4-6 digits) + last 4 digits only.
 * Never outputs full PAN; enforces backend 40-char limit.
 */
export function formatMaskedCardLabel(draft: HubMaskedCardDraft, locale: AppLocale = "zh-CN"): string {
  const alias = draft.alias.trim().replace(/\s+/g, " ").slice(0, 12);
  const digits = formatMaskedDigits(draft.binPrefix, draft.last4);
  const brandLabel = resolveCardBrandLabel(draft.brand, locale);
  const parts: string[] = [];

  if (draft.brand === "其他") {
    if (alias) parts.push(alias);
    if (digits) parts.push(digits);
    if (!parts.length) return "";
  } else if (isWalletBrand(draft.brand)) {
    parts.push(brandLabel);
    if (alias && alias.toLowerCase() !== brandLabel.toLowerCase() && alias.toLowerCase() !== draft.brand.toLowerCase()) parts.push(alias);
    if (digits) parts.push(digits);
  } else {
    if (alias && alias.toLowerCase() !== brandLabel.toLowerCase() && alias.toLowerCase() !== draft.brand.toLowerCase()) parts.push(alias);
    parts.push(brandLabel);
    if (digits) parts.push(digits);
  }

  return parts.join(" ").trim().slice(0, MAX_PAYMENT_LABEL_LEN);
}

export function validateMaskedCardDraft(
  draft: HubMaskedCardDraft,
  locale: AppLocale = "zh-CN",
): { ok: true; label: string } | { ok: false; error: string } {
  const isEn = locale === "en";
  const alias = draft.alias.trim();
  const rawBin = draft.binPrefix.trim();
  const rawLast4 = draft.last4.trim();

  if (containsFullCardNumber(alias) || containsFullCardNumber(rawBin) || containsFullCardNumber(rawLast4)) {
    return {
      ok: false,
      error: isEn
        ? "For security, do not enter a full card number. Keep only the first 4–6 and last 4 digits."
        : "出于安全，请勿输入完整卡号，仅保留前 4–6 位与后 4 位",
    };
  }
  if (rawBin && !/^\d{2,6}$/.test(rawBin)) {
    return {
      ok: false,
      error: isEn
        ? "First digits must be 2–6 numbers (4 or 6 recommended)."
        : "卡号前几位需为 2–6 位纯数字（建议前 4 或 6 位）",
    };
  }
  if (rawLast4 && !/^\d{2,4}$/.test(rawLast4)) {
    return {
      ok: false,
      error: isEn
        ? "Last digits must be 2–4 numbers (last 4 recommended)."
        : "卡号后几位需为 2–4 位纯数字（建议后 4 位）",
    };
  }
  if (!isWalletBrand(draft.brand) && !rawBin && !rawLast4 && !alias) {
    return {
      ok: false,
      error: isEn
        ? "Enter the first digits, last 4 digits, or a card alias."
        : "请至少填写卡号前几位或后 4 位（或填写卡片别名）",
    };
  }

  const label = formatMaskedCardLabel({
    brand: draft.brand,
    alias,
    binPrefix: rawBin,
    last4: rawLast4,
  }, locale);
  if (!label) {
    return { ok: false, error: isEn ? "Enter valid card or payment method details." : "请填写有效的银行卡或支付方式信息" };
  }
  if (label.length > MAX_PAYMENT_LABEL_LEN) {
    return {
      ok: false,
      error: isEn ? `Label cannot exceed ${MAX_PAYMENT_LABEL_LEN} characters.` : `名称总长度不能超过 ${MAX_PAYMENT_LABEL_LEN} 个字符`,
    };
  }
  return { ok: true, label };
}

const BRAND_DETECTORS: { brand: HubCardBrand; pattern: RegExp }[] = [
  { brand: "Mastercard", pattern: /\bmaster\s?card\b|\bmc\b|万事达/i },
  { brand: "Visa", pattern: /\bvisa\b/i },
  { brand: "Amex", pattern: /\bamex\b|american\s+express|运通/i },
  { brand: "JCB", pattern: /\bjcb\b/i },
  { brand: "银联", pattern: /银联|\bunion\s?pay\b/i },
  { brand: "Apple Pay", pattern: /apple\s?pay/i },
  { brand: "PayPal", pattern: /\bpaypal\b/i },
  { brand: "支付宝", pattern: /支付宝|\balipay\b/i },
  { brand: "微信支付", pattern: /微信支付|微信|\bwechat(?:\s+pay)?\b/i },
];

export function parseMaskedCardLabel(rawLabel: string): HubMaskedCardDraft {
  const clean = rawLabel.trim();
  if (!clean) {
    return { brand: "Visa", alias: "", binPrefix: "", last4: "" };
  }

  let brand: HubCardBrand = "其他";
  let rest = clean;
  for (const detector of BRAND_DETECTORS) {
    if (detector.pattern.test(rest)) {
      brand = detector.brand;
      rest = rest.replace(detector.pattern, " ").trim();
      break;
    }
  }

  let binPrefix = "";
  let last4 = "";

  // Match explicit masked pattern: e.g. "4392····4242", "4392****4242", "4392••••4242", "4392 ... 4242"
  const maskedPair = rest.match(/(\d{2,6})\s*(?:[·•*]{2,}|[.]{2,})\s*(\d{2,4})/);
  if (maskedPair) {
    binPrefix = maskedPair[1];
    last4 = maskedPair[2];
    rest = rest.replace(maskedPair[0], " ").trim();
  } else {
    const prefixOnly = rest.match(/(\d{2,6})\s*(?:[·•*]{2,}|[.]{2,})(?!\d)/);
    const suffixOnly = rest.match(/(?:[·•*]{2,}|[.]{2,}|尾号\s*)\s*(\d{2,4})/);
    if (prefixOnly) {
      binPrefix = prefixOnly[1];
      rest = rest.replace(prefixOnly[0], " ").trim();
    } else if (suffixOnly) {
      last4 = suffixOnly[1];
      rest = rest.replace(suffixOnly[0], " ").trim();
    } else {
      const trailingLast4 = rest.match(/(?:^|\s)(\d{4})$/);
      if (trailingLast4) {
        last4 = trailingLast4[1];
        rest = rest.slice(0, rest.length - trailingLast4[0].length).trim();
      }
    }
  }

  const alias = rest
    .replace(/^[·•\-/\s]+|[·•\-/\s]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 12);

  return { brand, alias, binPrefix, last4 };
}

export function resolveCardBrandBadge(brand: HubCardBrand, locale: AppLocale = "zh-CN"): { glyph: string; tone: HubCardBadgeTone } {
  const isEn = locale === "en";
  switch (brand) {
    case "Visa": return { glyph: "V", tone: "sky" };
    case "Mastercard": return { glyph: "M", tone: "amber" };
    case "银联": return { glyph: isEn ? "U" : "银", tone: "rose" };
    case "Amex": return { glyph: "A", tone: "violet" };
    case "JCB": return { glyph: "J", tone: "emerald" };
    case "支付宝": return { glyph: isEn ? "A" : "支", tone: "sky" };
    case "微信支付": return { glyph: isEn ? "W" : "微", tone: "emerald" };
    case "Apple Pay": return { glyph: "", tone: "slate" };
    case "PayPal": return { glyph: "P", tone: "sky" };
    default: return { glyph: isEn ? "C" : "卡", tone: "slate" };
  }
}

export function readStoredHubCards(storageKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(parsed)) return [];
    const unique = new Set<string>();
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const clean = item.trim();
      if (!clean || clean.length > MAX_PAYMENT_LABEL_LEN || IGNORED_PLACEHOLDERS.has(clean) || containsFullCardNumber(clean)) continue;
      unique.add(clean);
    }
    return Array.from(unique);
  } catch (error) {
    if (error instanceof Error) return [];
    throw error;
  }
}

export function writeStoredHubCards(storageKey: string, cards: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const clean = Array.from(
      new Set(
        cards
          .map((item) => item.trim())
          .filter((item) => item.length > 0 && item.length <= MAX_PAYMENT_LABEL_LEN && !IGNORED_PLACEHOLDERS.has(item) && !containsFullCardNumber(item)),
      ),
    );
    window.localStorage.setItem(storageKey, JSON.stringify(clean));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
  }
}

export function buildManagedHubCards(entries: HubEntry[], storedCards: string[], locale: AppLocale = "zh-CN"): HubManagedCardItem[] {
  const localSet = new Set(storedCards.map((c) => c.trim()).filter(Boolean));
  const stats = new Map<string, { entryCount: number; monthly: Map<string, number> }>();

  for (const label of localSet) {
    if (!IGNORED_PLACEHOLDERS.has(label)) {
      stats.set(label, { entryCount: 0, monthly: new Map() });
    }
  }

  for (const entry of entries) {
    const label = (entry.payment_method || "").trim();
    if (!label || IGNORED_PLACEHOLDERS.has(label)) continue;
    let bucket = stats.get(label);
    if (!bucket) {
      bucket = { entryCount: 0, monthly: new Map() };
      stats.set(label, bucket);
    }
    bucket.entryCount += 1;
    if (entry.effective_status === "active" && entry.amount_cents !== null && entry.cadence !== "one_off") {
      const monthlyCents = entry.cadence === "yearly"
        ? Math.round(entry.amount_cents / 12)
        : entry.cadence === "quarterly"
          ? Math.round(entry.amount_cents / 3)
          : entry.amount_cents;
      bucket.monthly.set(entry.currency, (bucket.monthly.get(entry.currency) ?? 0) + monthlyCents);
    }
  }

  return Array.from(stats.entries())
    .map(([label, bucket]) => {
      const parsed = parseMaskedCardLabel(label);
      return {
        label,
        parsed,
        entryCount: bucket.entryCount,
        isWallet: isWalletBrand(parsed.brand) && !parsed.binPrefix && !parsed.last4,
        isStoredLocal: localSet.has(label),
        monthlyByCurrency: Array.from(bucket.monthly.entries()).map(([currency, monthlyCents]) => ({ currency, monthlyCents })),
      };
    })
    .sort((a, b) => {
      if (a.isWallet !== b.isWallet) return a.isWallet ? 1 : -1;
      if (b.entryCount !== a.entryCount) return b.entryCount - a.entryCount;
      return a.label.localeCompare(b.label, locale === "en" ? "en" : "zh-CN");
    });
}
