import type { HUB_CADENCES } from "@/lib/subscription-hub";

export const HUB_CADENCES_EN: Record<keyof typeof HUB_CADENCES, string> = {
  monthly: "mo",
  quarterly: "qtr",
  yearly: "yr",
  one_off: "once",
};

export const HUB_CADENCE_LABELS_EN: Record<keyof typeof HUB_CADENCES, string> = {
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
  one_off: "One-time",
};
