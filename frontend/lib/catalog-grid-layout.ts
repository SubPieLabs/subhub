export const CATALOG_GRID_GAP = 8;
export const CATALOG_GRID_ROW_GAP = 6;
export const CATALOG_CARD_MIN_WIDTH = 260;
export const CATALOG_CARD_MIN_HEIGHT = 152;
export const CATALOG_CARD_DEFAULT_HEIGHT = CATALOG_CARD_MIN_HEIGHT;
// Matches the catalog's phone touch targets and scrolling rules, not the 900px shell breakpoint.
export const CATALOG_PHONE_MAX_WIDTH = 600;

/** Pagination follows the rendered cards, but still reserves capacity in the full stage. */
export function getCatalogAvailableHeight(height: number, paginationHeight = 0, paginationGap = 0): number {
  return Math.max(0, height - paginationHeight - paginationGap);
}

export function getCatalogPageLayout(width: number, height: number, cardHeight: number, gap: number, phone: boolean, itemCount = 0, mobileContinuous = false) {
  return phone
    ? { columns: 1, rows: mobileContinuous ? Math.max(1, itemCount) : 3 }
    : { columns: getCatalogColumns(width), rows: getCatalogRows(height, cardHeight, gap) };
}

export type CatalogHeightObservation = { scope: string; height: number };

/** Paging must not forget a rich card merely because it moved onto another page. */
export function observeCatalogHeight(previous: CatalogHeightObservation, scope: string, height: number): CatalogHeightObservation {
  return { scope, height: previous.scope === scope ? Math.max(previous.height, height) : height };
}

/** React must commit the new columns and shared height before intrinsic measurements are usable. */
export function getCatalogRenderedHeight(target: number, columns: number, renderedColumns: number, heights: number[], settled = true): number {
  return settled && columns === renderedColumns ? Math.max(target, ...heights) : target;
}

export function getCatalogPageForAnchor(anchor: number, itemCount: number, pageSize: number): number {
  return Math.min(Math.max(1, Math.ceil(itemCount / pageSize)), Math.floor(Math.max(0, anchor) / pageSize) + 1);
}

/** Capacity uses the content box, including space consumed by the navigation. */
export function getCatalogColumns(width: number): number {
  return Math.max(1, Math.floor((width + CATALOG_GRID_GAP) / (CATALOG_CARD_MIN_WIDTH + CATALOG_GRID_GAP)));
}

/** Keep content compact; viewport height controls pagination, never stretches cards. */
export function getCatalogCardHeight(_height: number, minimum = CATALOG_CARD_MIN_HEIGHT, _gap = CATALOG_GRID_GAP): number {
  void _gap;
  return minimum;
}

export function getCatalogRows(height: number, cardHeight = CATALOG_CARD_DEFAULT_HEIGHT, gap = CATALOG_GRID_ROW_GAP): number {
  return Math.max(1, Math.floor((height + gap + 0.5) / (cardHeight + gap)));
}
