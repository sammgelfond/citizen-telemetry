/**
 * The DASHBOARD's two views: SHIP (every card) and ON FOOT (only what matters out of a seat).
 * Each view keeps its own layout (`/api/grid?view=ship|foot`).
 */

export type DashboardView = "ship" | "foot";

export const DASHBOARD_VIEWS: readonly DashboardView[] = ["ship", "foot"];

export const VIEW_NAMES: Readonly<Record<DashboardView, string>> = { ship: "SHIP", foot: "ON FOOT" };

/** Cards the ON FOOT view may show. Keep in step with FOOT_CARDS in settings.rs. */
export const FOOT_CARDS: readonly string[] = ["vitals", "environment", "events", "missions", "foot_status", "session", "map", "body", "trade"];

/**
 * The view that fits what the game reports: ON FOOT on foot or in EVA, SHIP when seated.
 * Nothing (no stream, unspecified) gives null: AUTO then leaves the view alone.
 */
export function viewForLocomotion(value: unknown): DashboardView | null {
  if (value === "ACTOR_LOCOMOTION_STATE_ON_FOOT" || value === "ACTOR_LOCOMOTION_STATE_EVA") return "foot";
  if (value === "ACTOR_LOCOMOTION_STATE_SEATED") return "ship";
  return null;
}

/** Smallest sideways move, in pixels, that counts as a swipe. */
export const SWIPE_DISTANCE = 60;

/**
 * A finger moved by (dx, dy): 1 for the next view (swiped left), -1 for the previous one
 * (swiped right), 0 when it was not clearly a sideways swipe (a tap, or scrolling).
 */
export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < 2 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

/** The view `step` places away from `view`, or null past either end. */
export function stepView(view: DashboardView, step: -1 | 0 | 1): DashboardView | null {
  if (step === 0) return null;
  return DASHBOARD_VIEWS[DASHBOARD_VIEWS.indexOf(view) + step] ?? null;
}
