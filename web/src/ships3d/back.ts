/** The ship turned by hand comes back by itself: how long after, and how long it takes, in milliseconds. */
export const BACK_AFTER = 1000;
export const BACK_IN = 550;

/** The same turn, by the shortest way: -180 to 180. */
export function nearest(degrees: number): number {
  const turn = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return turn === 0 ? 0 : turn;
}

/** What is left of the turn, from 1 to 0, at `part` of the way: it leaves and arrives softly. */
export function backAt(part: number): number {
  const p = Math.max(0, Math.min(1, part));
  return p < 0.5 ? 1 - 4 * p ** 3 : 4 * (1 - p) ** 3;
}
