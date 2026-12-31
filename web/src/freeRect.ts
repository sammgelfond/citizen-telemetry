/** Room for a new widget among the others, for the COCKPIT and the HUDS. Data only (Node tests load this file). */

export type Rect = { x: number; y: number; w: number; h: number };
type Cells = { w: number; h: number };
type Point = { x: number; y: number };

export const covers = (rect: Rect, at: Point) => at.x >= rect.x && at.x < rect.x + rect.w && at.y >= rect.y && at.y < rect.y + rect.h;

/**
 * Room on a page of `grid` for a widget that wants `want` cells: the biggest free rectangle up to
 * that size (and at least `min`), so a widget shrinks to fit rather than being refused. With `at`
 * (the pointer, in cells) it is one that covers that point if any, else the biggest, the closest to it
 * first; without it, the top left first. `taken` are the other widgets (decorations excepted: they
 * cover nothing). Null when not even `min` fits anywhere.
 */
export function freeRect(taken: readonly Rect[], grid: { columns: number; rows: number }, want: Cells, min: Cells, at: Point | null = null): Rect | null {
  const { columns, rows } = grid;
  const used = Array.from({ length: rows }, () => Array<boolean>(columns).fill(false));
  for (const { x, y, w, h } of taken) {
    for (let row = Math.max(0, y); row < Math.min(rows, y + h); row++) {
      for (let column = Math.max(0, x); column < Math.min(columns, x + w); column++) used[row][column] = true;
    }
  }
  const wantW = Math.min(columns, Math.max(1, want.w));
  const wantH = Math.min(rows, Math.max(1, want.h));
  const minW = Math.min(wantW, Math.max(1, min.w));
  const minH = Math.min(wantH, Math.max(1, min.h));
  // Free cells to the right of each cell, on its row.
  const run = used.map((line) => {
    const out = Array<number>(columns).fill(0);
    for (let column = columns - 1; column >= 0; column--) out[column] = line[column] ? 0 : 1 + (out[column + 1] ?? 0);
    return out;
  });
  const distance = (rect: Rect) => (at ? Math.hypot(rect.x + rect.w / 2 - at.x, rect.y + rect.h / 2 - at.y) : rect.y * columns + rect.x);
  let best: Rect | null = null;
  const better = (rect: Rect, than: Rect) => {
    if (at && covers(rect, at) !== covers(than, at)) return covers(rect, at);
    const area = rect.w * rect.h;
    const other = than.w * than.h;
    if (area !== other) return area > other;
    return distance(rect) < distance(than);
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      let width = wantW;
      for (let h = 1; h <= wantH && y + h <= rows; h++) {
        width = Math.min(width, run[y + h - 1][x]);
        if (width < minW) break;
        if (h < minH) continue;
        const rect = { x, y, w: width, h };
        if (!best || better(rect, best)) best = rect;
      }
    }
  }
  return best;
}
