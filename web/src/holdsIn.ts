/**
 * TEXT SIZE in ORIGINAL and BRIDGE: a card has the largest letters that cut nothing more than NORMAL does. At NORMAL, nothing is measured
 * nor changed. `use:holdsIn={$textScale}` on what holds the card's content, inside the card.
 */

/** From the largest letters to NORMAL's, a step at a time. */
export function steps(scale: number): number[] {
  const found = [1];
  while (found[found.length - 1] * 0.95 > 1 / scale) found.push(found[found.length - 1] * 0.95);
  return scale > 1 ? [...found, 1 / scale] : found;
}

/** The first step at which no more is cut than at NORMAL's size, the last one. */
export function largest(all: readonly number[], cutAt: (step: number) => number): number {
  const usual = cutAt(all[all.length - 1]);
  return all.find((step) => cutAt(step) <= usual) ?? all[all.length - 1];
}

export function holdsIn(node: HTMLElement, scale: number) {
  const card = node.parentElement!;
  let now = 1,
    room = "",
    later = 0,
    gone = false;

  const zoomTo = (step: number) => node.style.setProperty("zoom", step === 1 ? "" : String(step));
  /** How many of its parts have more in them than they show. */
  function counter(): (step: number) => number {
    const parts = [node, ...node.querySelectorAll<HTMLElement>("*:not(svg, svg *)")].filter((one) => {
      const { overflowX, overflowY } = getComputedStyle(one);
      return overflowX !== "visible" || overflowY !== "visible";
    });
    return (step) => {
      zoomTo(step);
      return parts.filter((one) => one.scrollHeight > one.clientHeight + 1 || one.scrollWidth > one.clientWidth + 1).length;
    };
  }
  /** `anew`: from the largest; otherwise only smaller than now, so that a line that comes and goes does not make the letters breathe. */
  function measure(anew: boolean): void {
    if (gone || !card.clientWidth) return;
    if (scale > 1) now = largest(steps(scale).filter((step) => anew || step <= now), counter());
    else now = 1;
    zoomTo(now);
  }
  /** Its width, and its height where the card does not follow its content (FIT TO WINDOW). */
  const size = () => `${card.clientWidth} ${getComputedStyle(card).contain.includes("size") ? card.clientHeight : ""}`;
  function soon(anew: boolean): void {
    clearTimeout(later);
    later = window.setTimeout(() => {
      const fresh = anew || size() !== room;
      room = size();
      measure(fresh);
    }, 150);
  }

  const resized = new ResizeObserver(() => scale > 1 && size() !== room && soon(true));
  const filled = new MutationObserver(() => soon(false));
  function watch(): void {
    resized.disconnect();
    filled.disconnect();
    if (scale === 1) return;
    resized.observe(card);
    filled.observe(node, { childList: true, subtree: true });
  }
  void document.fonts.ready.then(() => measure(true));
  watch();
  return {
    update(next: number) {
      scale = next;
      watch();
      room = size();
      measure(true);
    },
    destroy() {
      gone = true;
      clearTimeout(later);
      resized.disconnect();
      filled.disconnect();
    }
  };
}
