"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  CATALOG_CARD_MIN_HEIGHT,
  CATALOG_GRID_ROW_GAP,
  CATALOG_PHONE_MAX_WIDTH,
  getCatalogAvailableHeight,
  getCatalogColumns,
  getCatalogPageForAnchor,
  getCatalogRows,
} from "./catalog-grid-layout";
export { CATALOG_GRID_GAP, CATALOG_CARD_MIN_WIDTH, getCatalogColumns, getCatalogRows } from "./catalog-grid-layout";

/** Reserves space for WorkspaceBottomPager (36px) + 8px top gap without reading child DOM. */
const PAGINATION_RESERVE_HEIGHT = 44;
/** Minimum catalog grid width (px) to keep 3-column desktop grid across 960px half-screen & 125% DPI viewports. */
export const CATALOG_DESKTOP_THREE_COL_MIN_WIDTH = 720;

export type PreferredCatalogGrid = {
  columns: number;
  rows: number;
};

export function useCatalogGrid(
  page: number,
  setPage: (page: number) => void,
  itemCount: number,
  enabled = true,
  collectionKey = String(itemCount),
  mobileContinuous = false,
  preferredDesktopGrid?: PreferredCatalogGrid,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const previousSize = useRef(1);
  const location = useRef({ page, anchor: 0, collectionKey });
  const [layout, setLayout] = useState({ columns: 1, rows: 1, cardHeight: CATALOG_CARD_MIN_HEIGHT, continuous: false, ready: false });

  useLayoutEffect(() => {
    if (containerRef.current) containerRef.current.scrollTop = 0;
  }, [page, collectionKey]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;
    let frame = 0;
    const measure = () => {
      const bounds = container.getBoundingClientRect();
      const style = getComputedStyle(container);
      const gap = Number.parseFloat(style.getPropertyValue("--catalog-row-gap")) || CATALOG_GRID_ROW_GAP;
      const minimum = Number.parseFloat(style.getPropertyValue("--catalog-card-min-height")) || CATALOG_CARD_MIN_HEIGHT;
      const isMobileMatch =
        typeof window !== "undefined" && typeof window.matchMedia === "function"
          ? window.matchMedia("(max-width: 767px)").matches
          : false;
      const phone = isMobileMatch || bounds.width <= CATALOG_PHONE_MAX_WIDTH;
      const tablet = !phone && bounds.width < CATALOG_DESKTOP_THREE_COL_MIN_WIDTH;
      const continuous = phone && mobileContinuous;
      const height = getCatalogAvailableHeight(bounds.height, continuous ? 0 : PAGINATION_RESERVE_HEIGHT);
      const preferredCols = preferredDesktopGrid?.columns;
      const dynamicCols = getCatalogColumns(bounds.width);
      const columns = phone
        ? 1
        : tablet
          ? Math.min(2, dynamicCols)
          : preferredCols
            ? Math.max(dynamicCols, bounds.width >= CATALOG_DESKTOP_THREE_COL_MIN_WIDTH ? preferredCols : dynamicCols)
            : dynamicCols;
      const rows = phone
        ? continuous
          ? Math.max(1, itemCount)
          : 3
        : tablet
          ? getCatalogRows(height, minimum, gap)
          : preferredDesktopGrid && columns <= preferredDesktopGrid.columns
            ? preferredDesktopGrid.rows
            : getCatalogRows(height, minimum, gap);
      const cardHeight = !phone && !tablet && preferredDesktopGrid && height > 0
        ? Math.max(124, Math.min(168, Math.floor((height - Math.max(0, rows - 1) * gap) / rows)))
        : minimum;
      const nextSize = columns * rows;
      if (location.current.collectionKey !== collectionKey) {
        location.current = { page, anchor: 0, collectionKey };
      } else if (location.current.page !== page) {
        location.current.anchor = (page - 1) * previousSize.current;
      }
      const nextPage = getCatalogPageForAnchor(location.current.anchor, itemCount, nextSize);
      location.current.page = nextPage;
      previousSize.current = nextSize;
      setLayout((previous) =>
        previous.ready &&
        previous.columns === columns &&
        previous.rows === rows &&
        previous.cardHeight === cardHeight &&
        previous.continuous === continuous
          ? previous
          : { columns, rows, cardHeight, continuous, ready: true },
      );
      if (nextPage !== page) setPage(nextPage);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(container);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [enabled, itemCount, page, setPage, collectionKey, mobileContinuous, preferredDesktopGrid]);

  return { containerRef, ...layout, pageSize: layout.columns * layout.rows };
}
