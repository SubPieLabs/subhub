export type ServiceState = "active" | "warning" | "danger" | "neutral";
export type ServiceAction = "primary" | "secondary" | "success" | "danger" | "ghost" | "shadowrocket" | "mihomo" | "utility" | "tutorial";
export type ServicePill = "primary" | "neutral" | "success" | "warning" | "danger";
type StateColors = { border: string; wash: string; badgeBg: string; badgeText: string; text: string };
type ActionColors = { bg: string; color: string; border: string; shadow?: string };
type PillColors = { bg: string; color: string };

export const brandSeeds = {
  prism: { primary: "#4f46e5", gradientEnd: "#9333ea", navigationEnd: "#7c3aed", action: "#1677ff" },
  submate: { light: "#111215", dark: "#0ddd8d", signalLight: "#111215", signalDark: "#0ddd8d" },
  admin: { primary: "#1f63d8" },
} as const;

export type CommercePalette = {
  name: "prism" | "submate-light" | "submate-dark";
  primary: string;
  text: string;
  surface: string;
  soft: string;
  muted: string;
  states: Record<ServiceState, StateColors>;
  actions: Record<ServiceAction, ActionColors>;
  pills: Record<ServicePill, PillColors>;
  platforms: Record<"node" | "subscription" | "credential", string>;
};

/** Service roles extracted from 14ac2d17; Prism's brand indigo is not its Ant Design purchase blue. */
export const prismPalette: CommercePalette = {
  name: "prism", primary: brandSeeds.prism.action, text: "#0f172a", surface: "#ffffff", soft: "#f5f7fa", muted: "#475569",
  states: {
    active: { border: "rgba(16,185,129,0.2)", wash: "rgba(16,185,129,0.04)", badgeBg: "rgba(16,185,129,0.1)", badgeText: "#15803d", text: "#15803d" },
    warning: { border: "rgba(217,119,6,0.24)", wash: "rgba(245,158,11,0.05)", badgeBg: "rgba(245,158,11,0.12)", badgeText: "#b45309", text: "#b45309" },
    danger: { border: "rgba(239,68,68,0.3)", wash: "rgba(239,68,68,0.06)", badgeBg: "rgba(239,68,68,0.1)", badgeText: "#b91c1c", text: "#b91c1c" },
    neutral: { border: "rgba(148,163,184,0.24)", wash: "rgba(148,163,184,0.06)", badgeBg: "rgba(148,163,184,0.12)", badgeText: "#475569", text: "#475569" },
  },
  actions: {
    // Legacy --color-primary resolved to the neutral --primary, independently of brand indigo.
    primary: { bg: "oklch(0.205 0 0)", color: "#ffffff", border: "none" },
    secondary: { bg: "rgba(2,132,199,0.08)", color: "#0284c7", border: "none" },
    success: { bg: "rgba(15,118,110,0.08)", color: "#0f766e", border: "none" },
    danger: { bg: "rgba(239,68,68,0.1)", color: "#ef4444", border: "none" },
    ghost: { bg: "rgba(0,0,0,0.04)", color: "var(--color-ink)", border: "none" },
    shadowrocket: { bg: "#eff6ff", color: "#0f5fd7", border: "1px solid rgba(37,99,235,0.18)" },
    mihomo: { bg: "#ecfdf5", color: "#047857", border: "1px solid rgba(5,150,105,0.16)" },
    utility: { bg: "#0f172a", color: "#ffffff", border: "1px solid rgba(15,23,42,0.9)" },
    tutorial: { bg: "linear-gradient(135deg, #2563eb 0%, #4f46e5 100%)", color: "#ffffff", border: "none", shadow: "0 8px 18px rgba(37,99,235,0.18)" },
  },
  pills: {
    primary: { bg: "rgba(99,102,241,0.1)", color: brandSeeds.prism.primary },
    neutral: { bg: "rgba(0,0,0,0.04)", color: "var(--color-ink-muted)" },
    success: { bg: "rgba(16,185,129,0.08)", color: "#10b981" },
    warning: { bg: "rgba(245,158,11,0.08)", color: "#d97706" },
    danger: { bg: "rgba(239,68,68,0.08)", color: "#ef4444" },
  },
  platforms: { node: "transparent", subscription: "transparent", credential: "transparent" },
};

export const submateLightPalette: CommercePalette = {
  name: "submate-light", primary: brandSeeds.submate.light, text: "#0f172a", surface: "#ffffff", soft: "#f1f5f9", muted: "#475569",
  states: {
    active: { border: "rgba(16,185,129,0.24)", wash: "rgba(16,185,129,0.04)", badgeBg: "#ecfdf5", badgeText: "#047857", text: "#047857" },
    warning: { border: "rgba(217,119,6,0.24)", wash: "rgba(245,158,11,0.04)", badgeBg: "#fef3c7", badgeText: "#b45309", text: "#b45309" },
    danger: { border: "rgba(239,68,68,0.28)", wash: "rgba(239,68,68,0.05)", badgeBg: "rgba(239,68,68,0.1)", badgeText: "#dc2626", text: "#dc2626" },
    neutral: { border: "#e2e8f0", wash: "transparent", badgeBg: "#f1f5f9", badgeText: "#475569", text: "#475569" },
  },
  actions: {
    primary: { bg: "#141518", color: "#ffffff", border: "1px solid #141518" },
    secondary: { bg: "#ffffff", color: "#0f172a", border: "1px solid #e2e8f0" },
    success: { bg: "#ecfdf5", color: "#047857", border: "1px solid #a7f3d0" },
    danger: { bg: "rgba(239,68,68,0.09)", color: "#dc2626", border: "1px solid rgba(239,68,68,0.22)" },
    ghost: { bg: "rgba(15,23,42,0.035)", color: "#0f172a", border: "1px solid #e2e8f0" },
    shadowrocket: { bg: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" },
    mihomo: { bg: "#fff7ed", color: "#c2410c", border: "1px solid #fed7aa" },
    utility: { bg: "#ffffff", color: "#0f172a", border: "1px solid #e2e8f0" },
    tutorial: { bg: "#f8fafc", color: "#0f172a", border: "1px solid #e2e8f0" },
  },
  pills: {
    primary: { bg: "#ecfdf5", color: "#047857" }, neutral: { bg: "#f1f5f9", color: "#475569" },
    success: { bg: "#ecfdf5", color: "#047857" }, warning: { bg: "#fef3c7", color: "#b45309" }, danger: { bg: "rgba(239,68,68,0.1)", color: "#dc2626" },
  },
  platforms: { node: "rgba(59,130,246,0.014)", subscription: "rgba(16,185,129,0.012)", credential: "rgba(245,158,11,0.014)" },
};

export const submateDarkPalette: CommercePalette = {
  name: "submate-dark", primary: brandSeeds.submate.dark, text: "#fafafa", surface: "#151516", soft: "#1d1d1f", muted: "#a1a1a1",
  states: {
    active: { border: "rgba(49,212,149,0.22)", wash: "transparent", badgeBg: "rgba(0,195,123,0.102)", badgeText: "#31d495", text: "#31d495" },
    warning: { border: "rgba(255,159,10,0.24)", wash: "transparent", badgeBg: "rgba(255,159,10,0.10)", badgeText: "#ff9f0a", text: "#ff9f0a" },
    danger: { border: "rgba(248,113,113,0.26)", wash: "transparent", badgeBg: "rgba(248,113,113,0.12)", badgeText: "#f87171", text: "#f87171" },
    neutral: { border: "rgba(255,255,255,0.08)", wash: "transparent", badgeBg: "#1e1e20", badgeText: "#d4d4d8", text: "#a1a1a1" },
  },
  actions: {
    primary: { bg: "#0ddd8d", color: "#101011", border: "1px solid #0ddd8d", shadow: "none" },
    secondary: { bg: "rgba(255,255,255,0.05)", color: "#fafafa", border: "1px solid rgba(255,255,255,0.08)" },
    success: { bg: "rgba(0,195,123,0.102)", color: "#31d495", border: "1px solid transparent" },
    danger: { bg: "rgba(248,113,113,0.12)", color: "#f87171", border: "1px solid rgba(248,113,113,0.26)" },
    ghost: { bg: "transparent", color: "#fafafa", border: "1px solid rgba(255,255,255,0.08)" },
    shadowrocket: { bg: "rgba(56,189,248,0.10)", color: "#7dd3fc", border: "1px solid rgba(56,189,248,0.24)" },
    mihomo: { bg: "rgba(255,159,10,0.10)", color: "#ff9f0a", border: "1px solid rgba(255,159,10,0.24)" },
    utility: { bg: "#1d1d1f", color: "#fafafa", border: "1px solid rgba(255,255,255,0.08)" },
    tutorial: { bg: "#1d1d1f", color: "#fafafa", border: "1px solid rgba(255,255,255,0.10)" },
  },
  pills: {
    primary: { bg: "rgba(0,195,123,0.102)", color: "#31d495" }, neutral: { bg: "#1e1e20", color: "#d4d4d8" },
    success: { bg: "rgba(0,195,123,0.102)", color: "#31d495" }, warning: { bg: "rgba(255,159,10,0.10)", color: "#ff9f0a" }, danger: { bg: "rgba(248,113,113,0.12)", color: "#f87171" },
  },
  platforms: { node: "rgba(56,189,248,0.012)", subscription: "rgba(0,195,123,0.014)", credential: "rgba(255,159,10,0.012)" },
};

export const submateSurfaceHierarchy = {
  light: {
    l0: "#f7f9fc",
    l1: "#ffffff",
    l2: "#f1f5f9",
    l3: "#ffffff",
    borderL1: "#e2e8f0",
    borderL2: "#edf2f7",
    borderL3: "#e2e8f0",
    shadowL3: "0 14px 34px -10px rgba(15, 23, 42, 0.12)",
    success: "#047857",
    warning: "#b45309",
    danger: "#dc2626",
  },
  dark: {
    l0: "#0a0a0b",
    l1: "#101011",
    l2: "#151516",
    l3: "#1d1d1f",
    borderL1: "rgba(255, 255, 255, 0.08)",
    borderL2: "rgba(255, 255, 255, 0.065)",
    borderL3: "rgba(255, 255, 255, 0.12)",
    shadowL3: "0 0 0 1px rgba(255, 255, 255, 0.08), 0 24px 60px -18px rgba(0, 0, 0, 0.85)",
    success: "#31d495",
    warning: "#ff9f0a",
    danger: "#f87171",
  },
} as const;

/** SubMate's single "Signal" accent: Light mode uses Obsidian Black (#111215); Dark mode uses Watcher Guru Mint Emerald (#0ddd8d) with #101011 ink and borderless #00c37b1a wash. */
export const submateSignalTokens = {
  light: {
    signal: brandSeeds.submate.signalLight, hover: "#3c4043", active: "#101114", ink: "#ffffff",
    soft: "rgba(32,33,36,0.08)", ring: "rgba(32,33,36,0.38)", l1Highlight: "none",
    tier1: "#8b94a3", tier2: "#c28a12",
  },
  dark: {
    signal: brandSeeds.submate.signalDark, hover: "#31e39e", active: "#00c37b", ink: "#101011",
    soft: "rgba(0,195,123,0.102)", ring: "rgba(13,221,141,0.34)", l1Highlight: "none",
    tier1: "#d4d4d8", tier2: "#ff9f0a",
  },
} as const;

/** CSS variables for the signal accent, L1 highlight, motion curve and credit-tier orbit rings. */
export function submateSignalVariables(dark: boolean): Record<`--${string}`, string> {
  const t = dark ? submateSignalTokens.dark : submateSignalTokens.light;
  return {
    "--submate-signal": t.signal,
    "--submate-signal-hover": t.hover,
    "--submate-signal-active": t.active,
    "--submate-signal-ink": t.ink,
    "--submate-signal-soft": t.soft,
    "--submate-signal-ring": t.ring,
    "--submate-l1-highlight": t.l1Highlight,
    "--submate-ease": "cubic-bezier(0.22, 1, 0.36, 1)",
    "--motion-ease-out": "cubic-bezier(0.22, 1, 0.36, 1)",
    "--motion-fast": "140ms",
    "--motion-base": "200ms",
    "--motion-slow": "280ms",
    "--submate-tier-1": t.tier1,
    "--submate-tier-2": t.tier2,
    "--submate-tier-3": `linear-gradient(135deg, ${t.tier2} 0%, ${t.signal} 100%)`,
  };
}

/** Ant Design colors share the same central theme source as service palettes. */
export const antdThemeColors = {
  prism: {
    primary: prismPalette.primary,
    background: prismPalette.soft,
    surface: prismPalette.surface,
    text: prismPalette.text,
    muted: prismPalette.muted,
    tableHeader: "#f0f7ff",
    tableHeaderText: "#1e3a8a",
    tableBorder: "#dbeafe",
    tableHover: "#f8fbff",
  },
  admin: {
    primary: brandSeeds.admin.primary,
    background: "#f8fafc",
    surface: "#ffffff",
    elevated: "#ffffff",
    sidebar: "#f8fafc",
    text: "#0f172a",
    muted: "#475569",
    subtle: "#64748b",
    border: "#cbd5e1",
    borderSecondary: "#e6ebf2",
    tableHeader: "#fafbfd",
    tableHeaderText: "#64748b",
    tableHover: "#f5f8fc",
    selected: "#eff6ff",
  },
  submate: {
    light: {
      placeholder: "#64748b", disabled: "#94a3b8",
      elevated: "#ffffff", background: "#f7f9fc", border: "#e2e8f0", borderSecondary: "#edf2f7",
      tooltip: "#0f172a", tooltipText: "#ffffff", selected: "#ffffff",
      hover: "#334155", active: "#0f172a", controlOutline: "rgba(15, 23, 42, 0.12)",
      link: "#0f172a", linkHover: "#334155", linkActive: "#0f172a", selectedBg: "#eef2f7",
    },
    dark: {
      placeholder: "#6e6e73", disabled: "#525257",
      elevated: "#1d1d1f", background: "#0a0a0b", border: "rgba(255, 255, 255, 0.12)", borderSecondary: "rgba(255, 255, 255, 0.078)",
      tooltip: "#1d1d1f", tooltipText: "#fafafa", selected: "rgba(0, 195, 123, 0.102)",
      hover: "#31e39e", active: "#00c37b", controlOutline: "rgba(13, 221, 141, 0.22)",
      link: "#31d495", linkHover: "#0ddd8d", linkActive: "#00c37b", selectedBg: "rgba(0, 195, 123, 0.102)",
    },
  },
} as const;

export const adminCrmDarkColors = {
  primary: "#ededee",
  background: "#161616",
  surface: "#161616",
  elevated: "#1b1d20",
  sidebar: "#171717",
  mutedBg: "#242424",
  text: "#f9fbff",
  muted: "#a4a4a4",
  subtle: "#676767",
  border: "#393939",
  borderSecondary: "#232323",
  tableHeader: "#161616",
  tableHeaderText: "#7f7f7f",
  tableHover: "#1b1d20",
  selected: "#1b1d20",
} as const;

export const adminThemeTokens = {
  brandMark: {
    light: { gradAStart: "#4f46e5", gradAEnd: "#1f63d8", gradBStart: "#818cf8", gradBEnd: "#60a5fa", line: "#a5b4fc" },
    dark: { gradAStart: "#f9fbff", gradAEnd: "#a4a4a4", gradBStart: "#d4d4d8", gradBEnd: "#737373", line: "#d4d4d8" },
  },
  light: {
    headerBg: "#ffffff",
    headerTitle: "#0f172a",
    headerActionText: "#475569",
    headerActionHoverBg: "#f1f5f9",
    pageBg: "#ffffff",
    siderBg: "#f8fafc",
    siderDivider: "#e6ebf2",
    menuHoverBg: "#eef2f7",
    menuSelectedBg: "#eaf2ff",
    menuText: "#334155",
    menuSubText: "#64748b",
    menuSelectedText: "#1f63d8",
    menuTitleText: "#0f172a",
    collapsedBg: "#ffffff",
    collapsedText: "#64748b",
    avatarBg: "#4124fb",
    avatarText: "#ffffff",
  },
  dark: {
    colorInfo: "#8b7cff",
    link: "#b8adff",
    linkHover: "#ddd6fe",
    linkActive: "#9e8fff",
    buttonPrimaryText: "#f9fbff",
    buttonPrimary: "#4124fb",
    buttonPrimaryHover: "#5238ff",
    buttonPrimaryActive: "#361be0",
    buttonDefaultBg: "#1e1e1e",
    buttonDefaultBorder: "#333333",
    buttonDefaultText: "#f9fbff",
    checkboxBorder: "#393939",
    checkboxPrimary: "#ffdb4b",
    checkboxPrimaryHover: "#ffe169",
    checkboxCheckmark: "#161616",
    menuSelectedBg: "#2a2a2a",
    menuSelectedText: "#f9fbff",
    menuHoverBg: "#202020",
    menuText: "#8e8e93",
    tabsInkBar: "#ffdb4b",
    tabsSelectedText: "#f9fbff",
    tabsHoverText: "#a4a4a4",
    tabsText: "#676767",
    segmentedTrackBg: "#1e1e1e",
    segmentedItemColor: "#a4a4a4",
    segmentedItemHoverColor: "#f9fbff",
    segmentedItemHoverBg: "#262626",
    segmentedItemSelectedBg: "#2c2c30",
    segmentedItemSelectedColor: "#f9fbff",
    switchPrimary: "#4124fb",
    switchPrimaryHover: "#5238ff",
    radioPrimary: "#4124fb",
    radioPrimaryHover: "#5238ff",
    focusRing: "#8f7dff",
    headerActionHoverBg: "#232323",
    menuTitleText: "#f9fbff",
    collapsedBg: "#1e1e1e",
    collapsedText: "#a4a4a4",
    collapsedHoverText: "#f9fbff",
    avatarBg: "#4124fb",
    avatarText: "#ffffff",
  },
} as const;

export const consumerShellPalettes = {
  light: {
    bg: submateSurfaceHierarchy.light.l0, panel: submateLightPalette.surface, rail: submateSurfaceHierarchy.light.l2,
    text: "#0f172a", muted: "#475569", border: "#e2e8f0",
    accent: brandSeeds.submate.light, accentSoft: "#eef2f7",
  },
  dark: {
    bg: "#0a0a0b", panel: "#151516", rail: "#101011",
    text: "#fafafa", muted: "#a1a1a1", border: "rgba(255, 255, 255, 0.078)",
    accent: "#31d495", accentSoft: "rgba(0, 195, 123, 0.102)",
  },
  prism: {
    bg: "var(--color-bg)", panel: "var(--color-surface)", rail: prismPalette.soft,
    text: prismPalette.text, muted: prismPalette.muted, border: "#e0e7ff",
    accent: brandSeeds.prism.primary, accentSoft: "#eef2ff",
  },
} as const;

const lightTimelineColors = {
  green: "#10b981", blue: "#3b82f6", purple: "#8b5cf6", red: "#ef4444", gray: "#64748b",
} as const;

/** Timeline event colors are visual categories, not shared business states. */
export const profileTimelinePalettes = {
  prism: lightTimelineColors,
  "submate-light": lightTimelineColors,
  "submate-dark": {
    green: "#6ee7b7", blue: "#93c5fd", purple: "#c4b5fd", red: "#fca5a5", gray: "#cbd5e1",
  },
} as const;

export function getCommercePalette(siteStyle?: string, dark = false): CommercePalette {
  return siteStyle === "subscription_store" ? dark ? submateDarkPalette : submateLightPalette : prismPalette;
}

export function servicePaletteVariables(palette: CommercePalette): Record<`--${string}`, string> {
  const surfaceTokens = palette.name === "submate-dark" ? submateSurfaceHierarchy.dark : submateSurfaceHierarchy.light;
  const variables: Record<`--${string}`, string> = {
    "--brand-prism-primary": brandSeeds.prism.primary,
    "--brand-prism-gradient-end": brandSeeds.prism.gradientEnd,
    "--brand-prism-navigation-end": brandSeeds.prism.navigationEnd,
    "--brand-prism-action": brandSeeds.prism.action,
    "--brand-submate-light": brandSeeds.submate.light,
    "--brand-submate-dark": brandSeeds.submate.dark,
    "--submate-surface-l0": surfaceTokens.l0,
    "--submate-surface-l1": surfaceTokens.l1,
    "--submate-surface-l2": surfaceTokens.l2,
    "--submate-surface-l3": surfaceTokens.l3,
    "--submate-border-l1": surfaceTokens.borderL1,
    "--submate-border-l2": surfaceTokens.borderL2,
    "--submate-border-l3": surfaceTokens.borderL3,
    "--submate-shadow-l3": surfaceTokens.shadowL3,
    "--color-success": surfaceTokens.success,
    "--color-warning": surfaceTokens.warning,
    "--color-danger": surfaceTokens.danger,
    "--service-primary-bg": palette.pills.primary.bg,
    "--service-primary-text": palette.pills.primary.color,
    "--consumer-shell-card-shadow": "rgba(0,0,0,0.1372549)",
    "--consumer-shell-frame-shadow": "rgba(15,23,42,0.18)",
    "--profile-timeline-shadow": palette.name === "submate-dark" ? "rgba(0,0,0,0.4)" : "rgba(15,23,42,0.35)",
    "--profile-timeline-shadow-hover": palette.name === "submate-dark" ? "rgba(0,0,0,0.55)" : "rgba(15,23,42,0.45)",
    "--service-divider-color": palette.name === "prism" ? "rgba(0,0,0,0.06)" : palette.states.neutral.border,
    ...submateSignalVariables(palette.name === "submate-dark"),
  };
  for (const [theme, colors] of Object.entries(consumerShellPalettes)) {
    for (const [key, value] of Object.entries(colors)) {
      variables[`--consumer-shell-${theme}-${key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`] = value;
    }
  }
  for (const [name, color] of Object.entries(profileTimelinePalettes[palette.name])) {
    variables[`--profile-timeline-${name}`] = color;
  }
  for (const [name, colors] of Object.entries(palette.states)) {
    for (const [key, value] of Object.entries(colors)) variables[`--service-${name}-${key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`] = value;
  }
  for (const [name, colors] of Object.entries(palette.actions)) {
    for (const [key, value] of Object.entries({ ...colors, shadow: colors.shadow ?? "none" })) variables[`--service-action-${name}-${key}`] = value;
  }
  for (const [name, colors] of Object.entries(palette.pills)) {
    for (const [key, value] of Object.entries(colors)) variables[`--service-pill-${name}-${key}`] = value;
  }
  for (const [name, value] of Object.entries(palette.platforms)) variables[`--service-platform-${name}-wash`] = value;
  return variables;
}


/** Shared CSS/AntD surface and interaction values, also used by nested SubMate scopes. */
export function submateThemeVariables(dark: boolean): Record<`--${string}`, string> {
  const palette = dark ? submateDarkPalette : submateLightPalette;
  const colors = dark ? antdThemeColors.submate.dark : antdThemeColors.submate.light;
  const signal = dark ? submateSignalTokens.dark : submateSignalTokens.light;
  return {
    ...servicePaletteVariables(palette),
    "--color-ink": palette.text, "--color-ink-muted": palette.muted,
    "--color-ink-subtle": colors.placeholder, "--color-surface": palette.surface,
    "--color-bg": colors.background, "--color-bg-alt": palette.soft,
    "--color-bg-elevated": colors.elevated, "--color-border": colors.border,
    "--color-border-light": colors.borderSecondary, "--color-border-subtle": colors.borderSecondary,
    "--color-primary": signal.signal, "--color-primary-soft": signal.soft,
    "--commerce-sidebar-surface": (dark ? consumerShellPalettes.dark : consumerShellPalettes.light).rail,
    "--commerce-action-primary": signal.signal, "--commerce-action-hover": signal.hover,
    "--commerce-action-active": signal.active, "--commerce-on-accent": signal.ink,
    "--primary": signal.signal, "--primary-foreground": signal.ink,
    "--subscription-text": palette.text, "--subscription-muted": palette.muted,
    "--subscription-accent": signal.signal, "--subscription-surface": palette.surface,
    "--subscription-border": colors.border, "--subscription-soft": palette.soft,
    "--background": colors.background, "--card": palette.surface,
    "--popover": colors.elevated, "--muted": palette.soft, "--border": colors.border,
    "--foreground": palette.text, "--card-foreground": palette.text,
    "--popover-foreground": palette.text, "--muted-foreground": palette.muted,
    "--submate-surface-rail": dark ? "#08090b" : "#f8fafc",
    "--submate-surface-control": dark ? "#121417" : "#ffffff",
    "--submate-surface-active": dark ? "rgba(0, 210, 106, 0.12)" : "#eef2f7",
    "--surface-s1-bg": palette.surface,
    "--surface-s2-bg": dark ? "#101215" : "#ffffff",
    "--surface-s3-bg": dark ? "rgba(11, 12, 14, 0.84)" : "rgba(255, 255, 255, 0.78)",
    "--surface-s3-backdrop": "saturate(160%) blur(14px)",
    "--surface-s3-specular": dark ? "inset 0 1px 0 rgba(255, 255, 255, 0.06)" : "inset 0 1px 0 rgba(255, 255, 255, 0.88)",
    "--surface-s4-bg": dark ? "rgba(8, 9, 11, 0.90)" : "rgba(255, 255, 255, 0.86)",
    "--surface-s4-backdrop": "saturate(170%) blur(20px)",
    "--surface-pill-active-bg": dark ? "#181b20" : "#ffffff",
    "--surface-pill-active-border": dark ? "rgba(0, 210, 106, 0.34)" : "#27272a",
    "--field-w-xs": "calc(4ch + 20px)", "--field-w-amount": "calc(9ch + 24px)",
    "--field-w-date": "calc(13ch + 32px)", "--field-w-short": "min(100%, 17ch)",
    "--submate-card-bevel": dark ? "inset 0 1px 0 rgba(255,255,255,0.06), 0 0 0 1px rgba(255,255,255,0.08)" : "inset 0 1px 0 rgba(255,255,255,0.9), 0 1px 3px rgba(15,23,42,0.05)",
    "--submate-cta-primary-bg": signal.signal, "--submate-cta-primary-hover": signal.hover, "--submate-cta-primary-ink": signal.ink,
    "--submate-cta-primary-border": signal.signal,
    "--submate-cta-primary-shadow": dark ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 2px 10px -2px rgba(0,210,106,0.34)" : "none",
    "--submate-cta-secondary-bg": dark ? "rgba(255,255,255,0.045)" : "#ffffff", "--submate-cta-secondary-hover": dark ? "rgba(255,255,255,0.09)" : "#f8fafc",
    "--submate-cta-secondary-ink": dark ? "#e4e7ec" : "#0f172a", "--submate-cta-secondary-border": dark ? "rgba(255,255,255,0.12)" : "#e2e8f0",
    "--submate-cta-secondary-shadow": "none",
    "--submate-jewel-emerald-bg": dark ? "#102a27" : "#ecfdf5", "--submate-jewel-emerald-border": dark ? "#1e4234" : "#a7f3d0", "--submate-jewel-emerald-text": dark ? "#34d399" : "#047857",
    "--submate-jewel-gold-bg": dark ? "#33301a" : "#fefce8", "--submate-jewel-gold-border": dark ? "#5a5228" : "#fde047", "--submate-jewel-gold-text": dark ? "#ffdb4b" : "#a16207",
    "--submate-jewel-peach-bg": dark ? "#371f29" : "#fdf2f8", "--submate-jewel-peach-border": dark ? "#573241" : "#fbcfe8", "--submate-jewel-peach-text": dark ? "#fe6b98" : "#be185d",
    "--submate-jewel-sky-bg": dark ? "#1d2b3e" : "#eff6ff", "--submate-jewel-sky-border": dark ? "#283c56" : "#bfdbfe", "--submate-jewel-sky-text": dark ? "#bfdbfe" : "#1d4ed8",
    "--submate-jewel-lilac-bg": dark ? "#262338" : "#f5f3ff", "--submate-jewel-lilac-border": dark ? "#3d375c" : "#ddd6fe", "--submate-jewel-lilac-text": dark ? "#b7aee9" : "#6d28d9",
    "--submate-jewel-orange-bg": dark ? "#3e291d" : "#fff7ed", "--submate-jewel-orange-border": dark ? "#6b4630" : "#fed7aa", "--submate-jewel-orange-text": dark ? "#eeb390" : "#c2410c",
  };
}
