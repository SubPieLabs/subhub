"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./compact-metric-table.module.css";

export type CompactMetricTone = "default" | "active" | "warning" | "danger" | "muted";

export type CompactMetricSection = "summary" | "kv" | "banner";

export type CompactMetricCell = {
  key?: string;
  label: string;
  value: ReactNode;
  tone?: CompactMetricTone;
  emphasis?: boolean;
  title?: string;
  active?: boolean;
  span?: 2 | 3;
  section?: CompactMetricSection;
  onClick?: () => void;
  href?: string;
};

/**
 * Canonical hairline metric table (Doc 17 · 表格联动化).
 * Supports `grid`, `rows`, `inline`, `divided` (centered single-row hairline-divided strip),
 * and user-drawer-style `banded` (top compact summary strip + full-width key-value rows + bottom semantic banners).
 */
export function CompactMetricTable({
  items,
  columns = 3,
  variant = "grid",
  ariaLabel,
  className,
}: {
  items: readonly CompactMetricCell[];
  columns?: 2 | 3 | 4;
  variant?: "grid" | "rows" | "inline" | "divided" | "banded";
  ariaLabel?: string;
  className?: string;
}) {
  if (items.length === 0) return null;

  if (variant === "banded") {
    const summaryCap = columns === 2 ? 2 : columns === 3 ? 3 : 4;
    const summaryItems: CompactMetricCell[] = [];
    const kvItems: CompactMetricCell[] = [];
    const bannerItems: CompactMetricCell[] = [];

    for (const item of items) {
      if (item.section === "banner" || (!item.section && item.key === "reason")) {
        bannerItems.push(item);
        continue;
      }
      if (item.section === "summary") {
        summaryItems.push(item);
        continue;
      }
      if (item.section === "kv") {
        kvItems.push(item);
        continue;
      }
      const isScalar = typeof item.value === "string" || typeof item.value === "number";
      const isShortScalar = isScalar && String(item.value).trim().length <= 16;
      if (!item.span && isShortScalar && summaryItems.length < summaryCap) {
        summaryItems.push(item);
      } else {
        kvItems.push(item);
      }
    }

    const summaryCols = Math.max(1, Math.min(4, summaryItems.length || 1));
    return (
      <div className={[styles.bandedRoot, className].filter(Boolean).join(" ")} role="region" aria-label={ariaLabel}>
        {summaryItems.length > 0 ? (
          <div className={styles.root}>
            <dl
              className={styles.bandedSummaryGrid}
              style={{ "--cmt-cols": String(summaryCols) } as CSSProperties}
            >
              {summaryItems.map((item, idx) => {
                const k = item.key ?? `${item.label}-${idx}`;
                return (
                  <div key={k} title={item.title} className={styles.bandedSummaryCell}>
                    <dt className={styles.label}>{item.label}</dt>
                    <dd
                      className={styles.bandedSummaryValue}
                      data-tone={item.tone || "default"}
                      data-emphasis={item.emphasis ? "true" : undefined}
                    >
                      {item.value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}

        {kvItems.length > 0 ? (
          <div className={styles.root}>
            <dl className={styles.rows}>
              {kvItems.map((item, idx) => {
                const k = item.key ?? `${item.label}-${idx}`;
                return (
                  <div key={k} title={item.title} className={styles.bandedKvRow}>
                    <dt className={styles.bandedKvLabel}>{item.label}</dt>
                    <dd className={styles.bandedKvValue} data-tone={item.tone || "default"}>
                      {item.value}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        ) : null}

        {bannerItems.map((item, idx) => {
          const k = item.key ?? `${item.label}-${idx}`;
          return (
            <div key={k} title={item.title} className={styles.bandedBanner} data-tone={item.tone || "default"}>
              <span className={styles.bandedBannerLabel}>{item.label}</span>
              <span className={styles.bandedBannerValue}>{item.value}</span>
            </div>
          );
        })}
      </div>
    );
  }

  if (variant === "divided") {
    return (
      <div className={[styles.inlineRoot, className].filter(Boolean).join(" ")}>
        <dl
          className={styles.dividedStrip}
          aria-label={ariaLabel}
          style={{ "--cmt-cols": String(items.length) } as CSSProperties}
        >
          {items.map((item, idx) => {
            const k = item.key ?? `${item.label}-${idx}`;
            return (
              <div key={k} title={item.title ?? (typeof item.value === "string" ? item.value : undefined)} className={styles.dividedCell}>
                <dt className={styles.dividedLabel}>{item.label}</dt>
                <dd
                  className={styles.dividedValue}
                  data-tone={item.tone || "default"}
                  data-emphasis={item.emphasis ? "true" : undefined}
                >
                  {item.value}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    );
  }

  if (variant === "inline") {
    return (
      <div className={[styles.inlineRoot, className].filter(Boolean).join(" ")}>
        <dl className={styles.inlineStrip} aria-label={ariaLabel}>
          {items.map((item, idx) => {
            const k = item.key ?? `${item.label}-${idx}`;
            return (
              <div key={k} title={item.title} className={styles.inlineChip} data-tone={item.tone || "default"}>
                <dt className={styles.inlineLabel}>{item.label}</dt>
                <dd
                  className={styles.inlineValue}
                  data-tone={item.tone || "default"}
                  data-emphasis={item.emphasis ? "true" : undefined}
                >
                  {item.value}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    );
  }

  if (variant === "rows") {
    return (
      <div className={[styles.root, className].filter(Boolean).join(" ")} role="region" aria-label={ariaLabel}>
        <dl className={styles.rows} aria-label={ariaLabel}>
          {items.map((item, idx) => {
            const k = item.key ?? `${item.label}-${idx}`;
            const inner = (
              <>
                <dt className={styles.label}>{item.label}</dt>
                <dd className={styles.rowValue} data-tone={item.tone || "default"}>
                  {item.value}
                </dd>
              </>
            );
            if (item.onClick) {
              return (
                <button
                  key={k}
                  type="button"
                  title={item.title}
                  data-active={item.active ? "true" : undefined}
                  className={`${styles.row} ${styles.rowInteractive}`}
                  onClick={item.onClick}
                >
                  {inner}
                </button>
              );
            }
            if (item.href) {
              return (
                <a
                  key={k}
                  href={item.href}
                  title={item.title}
                  data-active={item.active ? "true" : undefined}
                  className={`${styles.row} ${styles.rowInteractive}`}
                >
                  {inner}
                </a>
              );
            }
            return (
              <div key={k} title={item.title} className={styles.row}>
                {inner}
              </div>
            );
          })}
        </dl>
      </div>
    );
  }

  return (
    <div className={[styles.root, className].filter(Boolean).join(" ")}>
      <dl
        className={styles.grid}
        style={{ "--cmt-cols": String(columns) } as CSSProperties}
        aria-label={ariaLabel}
      >
        {items.map((item, idx) => {
          const k = item.key ?? `${item.label}-${idx}`;
          const spanStyle = item.span ? { gridColumn: `span ${item.span}` } : undefined;
          const inner = (
            <>
              <dt className={styles.label}>{item.label}</dt>
              <dd
                className={styles.value}
                data-tone={item.tone || "default"}
                data-emphasis={item.emphasis ? "true" : undefined}
              >
                {item.value}
              </dd>
            </>
          );
          if (item.onClick) {
            return (
              <button
                key={k}
                type="button"
                title={item.title}
                style={spanStyle}
                data-active={item.active ? "true" : undefined}
                aria-pressed={item.active}
                className={`${styles.cell} ${styles.cellInteractive}`}
                onClick={item.onClick}
              >
                {inner}
              </button>
            );
          }
          if (item.href) {
            return (
              <a
                key={k}
                href={item.href}
                title={item.title}
                style={spanStyle}
                data-active={item.active ? "true" : undefined}
                className={`${styles.cell} ${styles.cellInteractive}`}
              >
                {inner}
              </a>
            );
          }
          return (
            <div key={k} title={item.title} style={spanStyle} className={styles.cell}>
              {inner}
            </div>
          );
        })}
      </dl>
    </div>
  );
}
