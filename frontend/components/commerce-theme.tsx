"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { ConfigProvider, theme, type ThemeConfig } from "antd";
import { MotionConfig } from "framer-motion";
import { MOTION_TRANSITION_BASE, PRISM_ANTD_MOTION_TOKENS } from "@/components/motion/tokens";
import { revealThemeChange, type RevealOrigin } from "@/components/motion/theme-reveal";
import { SUBHUB_THEME_STORAGE_KEY, resolveCommerceDark } from "@/lib/commerce-theme-policy";
import {
  antdThemeColors,
  getCommercePalette,
  submateSignalTokens,
  submateThemeVariables,
} from "@/components/themes/commerce-palettes";

const ThemeContext = createContext({
  dark: false,
  themeEnabled: true,
  toggleTheme: (_origin?: RevealOrigin) => {},
});

export const useCommerceTheme = () => useContext(ThemeContext);

function readDark(): boolean {
  if (typeof window === "undefined") return false;
  const query = new URLSearchParams(window.location.search).get("theme");
  const systemDark =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false;
  try {
    return resolveCommerceDark(query, window.localStorage.getItem(SUBHUB_THEME_STORAGE_KEY), systemDark);
  } catch {
    return resolveCommerceDark(query, null, systemDark);
  }
}

function subscribeTheme(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("subhub-theme-change", listener);
  const mql = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  mql?.addEventListener?.("change", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("subhub-theme-change", listener);
    mql?.removeEventListener?.("change", listener);
  };
}

export function commerceTheme(dark: boolean): ThemeConfig {
  const palette = getCommercePalette("subscription_store", dark);
  const { text, surface, soft, muted } = palette;
  const colors = dark ? antdThemeColors.submate.dark : antdThemeColors.submate.light;
  const signal = dark ? submateSignalTokens.dark : submateSignalTokens.light;
  const ctaBg = signal.signal;
  const ctaHover = signal.hover;
  const ctaActive = signal.active;
  const ctaInk = signal.ink;
  const ctaShadow = dark
    ? "inset 0 1px 0 rgba(255, 255, 255, 0.22), 0 2px 10px -2px rgba(16, 185, 129, 0.36)"
    : "inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 2px rgba(15, 23, 42, 0.14)";
  const defaultCtrlBg = dark ? "#14171c" : "#ffffff";
  const defaultCtrlBorder = dark ? "rgba(255, 255, 255, 0.13)" : "#dcdedf";
  const defaultCtrlShadow = dark ? "none" : "0 1px 2px rgba(15, 23, 42, 0.04)";

  return {
    inherit: false,
    algorithm: (seed) => ({
      ...(dark ? theme.darkAlgorithm(seed) : theme.defaultAlgorithm(seed)),
      colorPrimary: ctaBg,
      colorPrimaryHover: ctaHover,
      colorPrimaryActive: ctaActive,
    }),
    cssVar: { key: dark ? "submate-antd-dark" : "submate-antd-light" },
    token: {
      colorPrimary: ctaBg,
      colorPrimaryBg: colors.selectedBg,
      colorPrimaryBgHover: soft,
      colorPrimaryBorder: colors.border,
      colorPrimaryBorderHover: muted,
      colorPrimaryHover: ctaHover,
      colorPrimaryActive: ctaActive,
      colorPrimaryText: text,
      colorPrimaryTextHover: colors.hover,
      colorPrimaryTextActive: colors.active,
      colorInfo: text,
      colorInfoBg: soft,
      colorInfoBgHover: colors.selectedBg,
      colorInfoBorder: colors.border,
      colorInfoBorderHover: muted,
      colorInfoHover: colors.hover,
      colorInfoActive: colors.active,
      colorInfoText: text,
      colorInfoTextHover: colors.hover,
      colorInfoTextActive: colors.active,
      colorLink: colors.link,
      colorLinkHover: colors.linkHover,
      colorLinkActive: colors.linkActive,
      controlOutline: signal.ring,
      colorText: text,
      colorTextHeading: text,
      colorTextSecondary: muted,
      colorTextDescription: muted,
      colorTextPlaceholder: colors.placeholder,
      colorTextDisabled: colors.disabled,
      colorBgContainerDisabled: soft,
      colorTextLightSolid: ctaInk,
      colorBgContainer: surface,
      colorBgElevated: colors.elevated,
      colorBgLayout: colors.background,
      colorBorder: colors.border,
      colorBorderSecondary: colors.borderSecondary,
      borderRadius: 8,
      fontFamily: '"PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif',
      ...PRISM_ANTD_MOTION_TOKENS,
    },
    components: {
      Button: {
        colorPrimary: ctaBg,
        colorPrimaryHover: ctaHover,
        colorPrimaryActive: ctaActive,
        primaryColor: ctaInk,
        defaultBg: defaultCtrlBg,
        defaultColor: text,
        defaultBorderColor: defaultCtrlBorder,
        defaultHoverBg: colors.selectedBg,
        defaultHoverColor: text,
        defaultHoverBorderColor: colors.border,
        defaultActiveBg: colors.selectedBg,
        defaultActiveColor: text,
        defaultActiveBorderColor: colors.border,
        primaryShadow: ctaShadow,
        defaultShadow: defaultCtrlShadow,
        controlHeightSM: 28,
        contentFontSizeSM: 13,
        paddingInlineSM: 10,
      },
      Form: { itemMarginBottom: 8, verticalLabelPadding: "0 0 2px", labelHeight: 30, labelFontSize: 13 },
      Input: {
        activeBorderColor: ctaBg,
        hoverBorderColor: muted,
        controlHeight: 30,
        controlHeightSM: 28,
        inputFontSize: 13,
        inputFontSizeSM: 12,
        paddingInline: 10,
        paddingInlineSM: 8,
      },
      InputNumber: {
        activeBorderColor: ctaBg,
        hoverBorderColor: muted,
        controlHeight: 30,
        controlHeightSM: 28,
        inputFontSize: 13,
        inputFontSizeSM: 12,
      },
      DatePicker: { activeBorderColor: ctaBg, hoverBorderColor: muted, controlHeight: 30, controlHeightSM: 28, fontSize: 13 },
      Select: {
        optionSelectedBg: colors.selectedBg,
        optionSelectedColor: text,
        activeBorderColor: ctaBg,
        hoverBorderColor: muted,
        controlHeight: 30,
        controlHeightSM: 28,
        fontSize: 13,
        optionFontSize: 13,
      },
      Segmented: {
        trackBg: dark ? "#141414" : "#f1f2f4",
        itemColor: muted,
        itemHoverColor: text,
        itemSelectedBg: colors.selected,
        itemSelectedColor: text,
        controlHeight: 30,
        controlHeightSM: 28,
        fontSize: 13,
        trackPadding: 2,
      },
      Layout: { headerBg: surface, bodyBg: surface },
      Table: { headerBg: surface, rowHoverBg: soft },
      Card: { bodyPadding: 12, bodyPaddingSM: 10, headerHeight: 36, headerFontSize: 13 },
      Modal: { borderRadiusLG: 12, contentBg: colors.elevated, headerBg: colors.elevated },
      Drawer: { colorBgElevated: colors.elevated },
      Tooltip: { colorBgSpotlight: colors.tooltip, colorTextLightSolid: colors.tooltipText },
      Tabs: { inkBarColor: ctaBg, itemColor: muted, itemHoverColor: text, itemSelectedColor: text, itemActiveColor: text },
      Pagination: { itemActiveBg: defaultCtrlBg, itemActiveColorHover: text, colorPrimary: ctaBg, colorPrimaryHover: ctaHover },
      Switch: { colorPrimary: ctaBg, colorPrimaryHover: ctaHover },
      Checkbox: { colorPrimary: ctaBg, colorPrimaryHover: ctaHover, colorWhite: ctaInk },
      Radio: { colorPrimary: ctaBg, colorPrimaryHover: ctaHover, colorWhite: ctaInk },
      Alert: { colorInfoBg: soft, colorInfoBorder: colors.border },
      Tag: { defaultBg: soft, defaultColor: text },
    },
  };
}

export function SubMateThemeScope({ children }: { children: ReactNode }) {
  const { dark } = useCommerceTheme();
  return (
    <ConfigProvider theme={commerceTheme(dark)} button={{ autoInsertSpace: false }}>
      {children}
    </ConfigProvider>
  );
}

export function CommerceThemeProvider({ children }: { children: ReactNode }) {
  const getSnapshot = useCallback(() => readDark(), []);
  const dark = useSyncExternalStore(subscribeTheme, getSnapshot, () => false);

  useLayoutEffect(() => {
    const vars = submateThemeVariables(dark);
    for (const [name, value] of Object.entries(vars)) {
      document.documentElement.style.setProperty(name, value);
    }
    document.documentElement.dataset.commerceTheme = dark ? "dark" : "light";
    document.documentElement.dataset.submateTheme = dark ? "dark" : "light";
    document.documentElement.dataset.commerceSkin = "subscription_store";
  }, [dark]);

  const toggleTheme = useCallback(
    (origin?: RevealOrigin) => {
      const next = dark ? "light" : "dark";
      revealThemeChange(() => {
        try {
          window.localStorage.setItem(SUBHUB_THEME_STORAGE_KEY, next);
        } catch {
          // Appearance still toggles in memory.
        }
        window.dispatchEvent(new Event("subhub-theme-change"));
      }, origin);
    },
    [dark],
  );

  return (
    <ThemeContext.Provider value={{ dark, themeEnabled: true, toggleTheme }}>
      <MotionConfig reducedMotion="user" transition={MOTION_TRANSITION_BASE}>
        <ConfigProvider theme={commerceTheme(dark)} button={{ autoInsertSpace: false }}>
          <div data-commerce-root data-site-key="subhub-oss" data-skin="subscription_store" data-theme={dark ? "dark" : "light"}>
            {children}
          </div>
        </ConfigProvider>
      </MotionConfig>
    </ThemeContext.Provider>
  );
}
