"use client";

import type { CSSProperties, ReactNode } from "react";
import { SubMateThemeScope, useCommerceTheme } from "@/components/commerce-theme";
import { submateThemeVariables } from "@/components/themes/commerce-palettes";
import styles from "./SubMateSurfaceScope.module.css";

export function SubMateSurfaceScope({
  children,
  fullHeight = false,
  className,
}: {
  children: ReactNode;
  fullHeight?: boolean;
  className?: string;
}) {
  const { dark } = useCommerceTheme();
  return (
    <SubMateThemeScope>
      <div
        style={submateThemeVariables(dark) as CSSProperties}
        data-commerce-skin="subscription_store"
        className={[styles.surface, fullHeight ? styles.fullHeight : "", className].filter(Boolean).join(" ")}
      >
        {children}
      </div>
    </SubMateThemeScope>
  );
}
