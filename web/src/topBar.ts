/** The bar at the top of the PC app: what it says in a few words. */

/** The server's text once frames arrive (server.rs). */
const LIVE_TEXT = "LIVE TELEMETRY";

/**
 * How long without telemetry before the strip with the address and CONNECT opens. At once when the app waits for
 * CONNECT; later while it tries again by itself: a short cut must not move the page.
 */
export function offlineDelay(waitsForConnect: boolean): number {
  return waitsForConnect ? 150 : 4000;
}

export function statusChip(text: string): string {
  return text === LIVE_TEXT ? "LIVE" : text;
}

/** Notices are "LAYOUT SAVED" or "SAVE ERROR · why": only the second kind must be seen outside EDIT LAYOUT. */
export function isProblem(notice: string): boolean {
  return notice.includes(" · ");
}
