/** Free-placement dashboard grid: cards have a position and size in grid cells. */

export const GRID_COLUMNS = 12;
export const GRID_MAX_ROWS = 400;
export const GRID_MAX_HEIGHT = 60;

export interface GridItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Another way to draw the card (dashboardCards.ts); nothing for its usual look. */
  look?: string;
  /** false: the card has no title bar, except while editing. */
  title?: false;
}

export interface GridLimits {
  minW: number;
  minH: number;
}

export type GridLimitsById = Readonly<Record<string, GridLimits>>;

const FALLBACK_LIMITS: GridLimits = { minW: 2, minH: 3 };

export function limitsFor(id: string, limits: GridLimitsById): GridLimits {
  return limits[id] ?? FALLBACK_LIMITS;
}

export function overlaps(a: GridItem, b: GridItem): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Keep an item inside the grid and above its minimum size. */
export function clampItem(item: GridItem, limits: GridLimitsById): GridItem {
  const { minW, minH } = limitsFor(item.id, limits);
  const w = Math.max(Math.min(minW, GRID_COLUMNS), Math.min(GRID_COLUMNS, Math.round(item.w)));
  const h = Math.max(minH, Math.min(GRID_MAX_HEIGHT, Math.round(item.h)));
  const x = Math.max(0, Math.min(GRID_COLUMNS - w, Math.round(item.x)));
  const y = Math.max(0, Math.min(GRID_MAX_ROWS - h, Math.round(item.y)));
  return { ...item, x, y, w, h };
}

/**
 * Place `moved` exactly where requested and push any card it would overlap
 * further down. Cards that don't collide keep their position, so empty space
 * the user leaves on purpose stays empty.
 */
export function placeItem(items: readonly GridItem[], moved: GridItem, limits: GridLimitsById): GridItem[] {
  const fixed = clampItem(moved, limits);
  const placed: GridItem[] = [fixed];
  const others = items
    .filter((item) => item.id !== fixed.id)
    .slice()
    .sort((left, right) => left.y - right.y || left.x - right.x);
  for (const item of others) {
    const candidate = { ...item };
    let collision = placed.find((other) => overlaps(candidate, other));
    while (collision) {
      candidate.y = collision.y + collision.h;
      collision = placed.find((other) => overlaps(candidate, other));
    }
    placed.push(candidate);
  }
  const order = new Map(items.map((item, index) => [item.id, index]));
  return placed.sort(
    (left, right) => (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(right.id) ?? Number.MAX_SAFE_INTEGER)
  );
}

/** First free spot scanning top-to-bottom, left-to-right. */
export function findFreeSpot(items: readonly GridItem[], id: string, w: number, h: number): GridItem {
  const width = Math.max(1, Math.min(GRID_COLUMNS, w));
  for (let y = 0; y < GRID_MAX_ROWS; y += 1) {
    for (let x = 0; x + width <= GRID_COLUMNS; x += 1) {
      const candidate = { id, x, y, w: width, h };
      if (!items.some((item) => overlaps(candidate, item))) return candidate;
    }
  }
  return { id, x: 0, y: bottomRow(items), w: width, h };
}

/**
 * The layout shown on a tablet held upright: half the width of a landscape screen, so each card
 * takes half the row (narrower than half before) or the whole row, keeping its height. Cards keep
 * their reading order: each goes in the first free spot at or below the previous one's row.
 * Shown only; the saved layout never changes.
 */
export function portraitGrid(items: readonly GridItem[]): GridItem[] {
  const half = GRID_COLUMNS / 2;
  const ordered = items.slice().sort((left, right) => left.y - right.y || left.x - right.x);
  const placed: GridItem[] = [];
  let top = 0;
  for (const item of ordered) {
    const w = item.w < half ? half : GRID_COLUMNS;
    let spot: GridItem | null = null;
    for (let y = top; spot === null; y += 1) {
      for (let x = 0; x + w <= GRID_COLUMNS; x += half) {
        const candidate = { ...item, x, y, w };
        if (!placed.some((other) => overlaps(candidate, other))) {
          spot = candidate;
          break;
        }
      }
    }
    placed.push(spot);
    top = spot.y;
  }
  return placed;
}

export function bottomRow(items: readonly GridItem[]): number {
  return items.reduce((bottom, item) => Math.max(bottom, item.y + item.h), 0);
}

/** Build a grid from an ordered list of card ids (older saved layouts). */
export function gridFromOrder(
  order: readonly string[],
  defaults: readonly GridItem[],
  limits: GridLimitsById
): GridItem[] {
  const defaultsById = new Map(defaults.map((item) => [item.id, item]));
  const result: GridItem[] = [];
  for (const id of order) {
    const preferred = defaultsById.get(id);
    const { minW, minH } = limitsFor(id, limits);
    result.push(findFreeSpot(result, id, preferred?.w ?? Math.max(minW, 4), preferred?.h ?? Math.max(minH, 8)));
  }
  return result;
}

/** Rows as tall as the window allows (FIT TO WINDOW) are never lower than this, in pixels. */
export const FIT_ROW_HEIGHT = 22;

export function hasOverlap(items: readonly GridItem[]): boolean {
  return items.some((item, index) => items.slice(index + 1).some((other) => overlaps(item, other)));
}

export function isGridItem(value: unknown): value is GridItem {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    [record.x, record.y, record.w, record.h].every((part) => typeof part === "number" && Number.isInteger(part)) &&
    (record.x as number) >= 0 &&
    (record.y as number) >= 0 &&
    (record.w as number) >= 1 &&
    (record.h as number) >= 1 &&
    (record.x as number) + (record.w as number) <= GRID_COLUMNS
  );
}
