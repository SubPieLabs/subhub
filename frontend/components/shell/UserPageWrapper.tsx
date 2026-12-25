"use client";

import React, { useLayoutEffect } from "react";
import { useLocale } from "@/lib/i18n/I18nProvider";
import styles from "./UserPageWrapper.module.css";

export function UserPageWrapper({
  children,
  style,
  contentStyle,
  stage = "wide",
  gap,
}: {
  children?: React.ReactNode;
  style?: React.CSSProperties;
  contentStyle?: React.CSSProperties;
  stage?: "compact" | "form" | "default" | "wide" | "full";
  gap?: number;
}) {
  const isEn = useLocale() === "en";
  useLayoutEffect(() => {
    document.title = isEn ? "SubHub — Personal Subscription Ledger" : "SubHub — 个人订阅账本";
  }, [isEn]);

  return (
    <div className={styles.wrapper} data-workspace-page data-stage={stage} style={style}>
      <div className={styles.stage} data-workspace-page-stage data-stage={stage} style={{ gap: gap ?? "var(--golden-content-gap)" }}>
        <div style={{ minWidth: 0, minHeight: 0, flex: 1, ...contentStyle }}>{children}</div>
      </div>
    </div>
  );
}
