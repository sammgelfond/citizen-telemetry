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

/** How many steps the bar can give way (data-tight in app.css). */
export const TIGHT_STEPS = 5;

/** The first step at which the bar fits, or the last one. */
export function tightStep(fits: (step: number) => boolean): number {
  for (let step = 0; step < TIGHT_STEPS; step += 1) if (fits(step)) return step;
  return TIGHT_STEPS;
}

/**
 * Keeps the whole bar in the window: its room depends on the width, the text size, the theme's font, and on counts that
 * come and go (phones, HUDs, REC), so it is measured, only when one of them changes.
 */
export function fitBar(bar: HTMLElement): { destroy(): void } {
  const wear = (step: number): void => {
    bar.dataset.tight = Array.from({ length: step }, (_, index) => index + 1).join(" ");
  };
  const fit = (): void => {
    // A tab's own window, very narrow: the bar goes on two lines (app.css), with the short labels.
    if (getComputedStyle(bar).flexWrap === "wrap") return wear(3);
    wear(tightStep((step) => {
      wear(step);
      // The last button up to the margin: scrollWidth forgets the bar's padding.
      const end = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight);
      return bar.scrollWidth <= bar.clientWidth && (bar.lastElementChild?.getBoundingClientRect().right ?? 0) <= end + 0.5;
    }));
  };
  const size = new ResizeObserver(fit);
  size.observe(bar);
  const content = new MutationObserver(fit);
  content.observe(bar, { subtree: true, childList: true, characterData: true });
  // The text size and the theme.
  const look = new MutationObserver(fit);
  look.observe(document.documentElement, { attributes: true });
  document.fonts.addEventListener("loadingdone", fit);
  return {
    destroy() {
      size.disconnect();
      content.disconnect();
      look.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    }
  };
}
