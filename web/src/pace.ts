/**
 * How a phone or a tablet takes what the PC sends, 20 times a second: always the newest message, never those it was too busy
 * to show. One that keeps up shows them all. One that does not shows 10 a second, without halos ("light"), and tries again
 * later.
 */

/** What a message may cost, in milliseconds, before the page gets lighter; and under which it may take them all again. */
export const TOO_MUCH = 22;
export const EASY = 11;
/** Between two messages shown, while light: a bit under 100 ms, for the frame that follows. */
export const LIGHT_EVERY = 92;
/** It stays light for this long, twice as long each time it comes back to it. */
export const FIRST_STAY = 10_000;
export const LONGEST_STAY = 320_000;
/** Judged on a second of messages at least: the first ones build the page. */
const ENOUGH = 20;
/** One long wait (a page that opens, another app in front) says nothing of the others. */
const MOST = 100;

export class Pace {
  light = false;
  #cost = 0;
  #count = 0;
  #since = 0;
  #stay = FIRST_STAY;

  /** A message was shown, at this cost. True when the page must change. */
  took(cost: number, now: number): boolean {
    this.#count += 1;
    const one = Math.min(MOST, cost);
    this.#cost = this.#count === 1 ? one : this.#cost * 0.9 + one * 0.1;
    if (this.#count < ENOUGH) return false;
    if (this.light ? this.#cost >= EASY || now - this.#since < this.#stay : this.#cost <= TOO_MUCH) return false;
    if (this.light) this.#stay = Math.min(LONGEST_STAY, this.#stay * 2);
    this.light = !this.light;
    this.#since = now;
    this.#count = 0;
    return true;
  }
}

/** The page's clock and frames; the tests have their own. */
export type Beat = {
  now: () => number;
  frame: (then: () => void) => void;
  later: (then: () => void, ms: number) => void;
  /** Once what was just changed is drawn. */ drawn: (then: () => void) => void;
};

function browserBeat(): Beat {
  const { port1, port2 } = new MessageChannel();
  const waiting: (() => void)[] = [];
  port1.onmessage = () => waiting.shift()?.();
  return {
    now: () => performance.now(),
    frame: (then) => void requestAnimationFrame(then),
    later: (then, ms) => void setTimeout(then, ms),
    drawn: (then) => {
      waiting.push(then);
      port2.postMessage(0);
    }
  };
}

/** A frame of a 60 Hz screen: waiting for the next one costs nothing. */
const FRAME = 17;

export function newestOnly<T>(show: (one: T) => void, onlight: (light: boolean) => void, beat: Beat = browserBeat()): { give: (one: T) => void; forget: () => void } {
  const pace = new Pace();
  let newest: { one: T } | null = null;
  let asked = false;
  let last = -Infinity;

  function run(): void {
    asked = false;
    if (!newest) return;
    const { one } = newest;
    newest = null;
    const start = (last = beat.now());
    show(one);
    let work = 0;
    beat.drawn(() => (work = beat.now() - start));
    beat.frame(() => {
      const now = beat.now();
      if (pace.took(Math.max(work, now - start - FRAME), now)) onlight(pace.light);
    });
  }

  return {
    give(one) {
      newest = { one };
      if (asked) return;
      asked = true;
      const wait = pace.light ? LIGHT_EVERY - (beat.now() - last) : 0;
      if (wait > 0) beat.later(() => beat.frame(run), wait);
      else beat.frame(run);
    },
    /** The PC is gone: what it said last is no longer true. */
    forget() {
      newest = null;
    }
  };
}
