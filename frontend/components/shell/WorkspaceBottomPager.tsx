"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "@/lib/i18n/I18nProvider";
import styles from "./WorkspaceBottomPager.module.css";

export type WorkspaceBottomPagerProps = {
  /** 0-based active index */
  currentIndex: number;
  /** Total pages/slides (>= 1) */
  total: number;
  /** Called with next 0-based index */
  onChange: (nextIndex: number) => void;
  ariaLabel?: string;
  itemLabel?: (index: number, total: number) => string;
  disabled?: boolean;
  className?: string;
  dataAttribute?: string;
  /** `dots` for draggable dot scrubbers; `buttons` for explicit Prev/Next store pagination; `minimal` for frameless `< 1 / N >` service card paging. */
  variant?: "dots" | "buttons" | "minimal";
};

const MAX_DOT_ITEMS = 12;

/**
 * Unified workspace bottom pager shared by Store catalog pagination and Services carousel.
 * - `variant="buttons"`: explicit `上一页` / page numbers / `下一页` controls for store catalogs.
 * - `variant="dots"`: subtle arrows + draggable/clickable pill-dot scrubber for card carousels.
 */
export function WorkspaceBottomPager({
  currentIndex,
  total,
  onChange,
  ariaLabel,
  itemLabel,
  disabled = false,
  className,
  variant = "dots",
}: WorkspaceBottomPagerProps) {
  const isEn = useLocale() === "en";
  const resolvedAriaLabel = ariaLabel ?? (isEn ? "Pagination" : "分页切换");
  const dotsRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const startXRef = useRef(0);

  if (total < 1) return null;

  const safeIndex = Math.min(Math.max(0, currentIndex), total - 1);
  const showDots = total <= MAX_DOT_ITEMS;
  const compactDots = total > 7;
  const progressPercent = total > 1 ? (safeIndex / (total - 1)) * 100 : 0;

  if (variant === "minimal") {
    return (
      <nav
        aria-label={resolvedAriaLabel}
        data-workspace-bottom-pager
        data-pager-variant="minimal"
        className={`${styles.pager} ${styles.pagerMinimal}${className ? ` ${className}` : ""}`}
      >
        <button
          type="button"
          className={styles.arrowBtn}
          aria-label={isEn ? "Previous" : "上一页"}
          title={isEn ? "Previous" : "上一页"}
          disabled={disabled || safeIndex <= 0}
          onClick={() => onChange(safeIndex - 1)}
        >
          <ChevronLeft size={16} aria-hidden="true" />
        </button>

        <span aria-live="polite" className={styles.counter}>
          {safeIndex + 1} / {total}
        </span>

        <button
          type="button"
          className={styles.arrowBtn}
          aria-label={isEn ? "Next" : "下一页"}
          title={isEn ? "Next" : "下一页"}
          disabled={disabled || safeIndex >= total - 1}
          onClick={() => onChange(safeIndex + 1)}
        >
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </nav>
    );
  }

  if (variant === "buttons") {
    const showPageNums = total > 1 && total <= 5;
    return (
      <nav
        aria-label={resolvedAriaLabel}
        data-workspace-bottom-pager
        data-pager-variant="buttons"
        className={`${styles.pager} ${styles.pagerButtons}${className ? ` ${className}` : ""}`}
      >
        <button
          type="button"
          className={styles.pageTextBtn}
          aria-label={isEn ? "Previous page" : "上一页"}
          disabled={disabled || safeIndex <= 0}
          onClick={() => onChange(safeIndex - 1)}
        >
          <ChevronLeft size={14} aria-hidden="true" />
          <span>{isEn ? "Prev" : "上一页"}</span>
        </button>

        {showPageNums ? (
          <div className={styles.pageNumbers} role="group" aria-label={isEn ? "Page numbers" : "页码选择"}>
            {Array.from({ length: total }, (_, idx) => {
              const active = idx === safeIndex;
              const label = itemLabel ? itemLabel(idx, total) : isEn ? `Page ${idx + 1} of ${total}` : `第 ${idx + 1} 页，共 ${total} 页`;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  aria-label={label}
                  disabled={disabled}
                  className={`${styles.pageNumBtn}${active ? ` ${styles.pageNumBtnActive}` : ""}`}
                  onClick={() => onChange(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        ) : (
          <span aria-live="polite" className={styles.counter}>
            {isEn ? `Page ${safeIndex + 1} / ${total}` : `第 ${safeIndex + 1} / ${total} 页`}
          </span>
        )}

        <button
          type="button"
          className={styles.pageTextBtn}
          aria-label={isEn ? "Next page" : "下一页"}
          disabled={disabled || safeIndex >= total - 1}
          onClick={() => onChange(safeIndex + 1)}
        >
          <span>{isEn ? "Next" : "下一页"}</span>
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </nav>
    );
  }

  function resolveIndexFromClientX(clientX: number): number | null {
    const el = dotsRef.current;
    if (!el || total <= 1) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.min(total - 1, Math.floor(ratio * total));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (disabled || total <= 1) return;
    draggingRef.current = true;
    movedRef.current = false;
    startXRef.current = event.clientX;
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current || disabled) return;
    if (Math.abs(event.clientX - startXRef.current) >= 6) {
      if (!movedRef.current) {
        movedRef.current = true;
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
      const next = resolveIndexFromClientX(event.clientX);
      if (next !== null && next !== safeIndex) {
        onChange(next);
      }
    }
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <nav
      aria-label={resolvedAriaLabel}
      data-workspace-bottom-pager
      className={`${styles.pager}${className ? ` ${className}` : ""}`}
    >
      <button
        type="button"
        className={styles.arrowBtn}
        aria-label={isEn ? "Previous item" : "上一项"}
        disabled={disabled || safeIndex <= 0}
        onClick={() => onChange(safeIndex - 1)}
      >
        <ChevronLeft size={16} aria-hidden="true" />
      </button>

      {showDots ? (
        <div
          ref={dotsRef}
          className={`${styles.dots}${compactDots ? ` ${styles.dotsCompact}` : ""}`}
          role="tablist"
          aria-label={isEn ? `${resolvedAriaLabel}, click or drag to switch` : `${resolvedAriaLabel}，可点击或左右拖动切换`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onClickCapture={(event) => {
            if (!movedRef.current) return;
            movedRef.current = false;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {Array.from({ length: total }, (_, idx) => {
            const active = idx === safeIndex;
            const label = itemLabel ? itemLabel(idx, total) : isEn ? `Item ${idx + 1} of ${total}` : `第 ${idx + 1} 项，共 ${total} 项`;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={label}
                title={label}
                disabled={disabled}
                className={`${styles.dotBtn}${compactDots ? ` ${styles.dotBtnCompact}` : ""}`}
                onClick={() => onChange(idx)}
              >
                <span aria-hidden="true" className={`${styles.dot} ${active ? styles.dotActive : ""}`} />
              </button>
            );
          })}
        </div>
      ) : (
        <div
          ref={dotsRef}
          className={styles.scrubber}
          role="slider"
          aria-label={isEn ? `${resolvedAriaLabel}, click or drag to switch` : `${resolvedAriaLabel}，可点击或左右拖动切换`}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={safeIndex + 1}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onClick={(event) => {
            if (movedRef.current) {
              movedRef.current = false;
              return;
            }
            const next = resolveIndexFromClientX(event.clientX);
            if (next !== null && next !== safeIndex) onChange(next);
          }}
        >
          <span className={styles.scrubberTrack} aria-hidden="true">
            <span className={styles.scrubberThumb} style={{ left: `${progressPercent}%` }} />
          </span>
        </div>
      )}

      <span aria-live="polite" className={styles.counter}>
        {safeIndex + 1} / {total}
      </span>

      <button
        type="button"
        className={styles.arrowBtn}
        aria-label={isEn ? "Next item" : "下一项"}
        disabled={disabled || safeIndex >= total - 1}
        onClick={() => onChange(safeIndex + 1)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
