import { nowMoment } from "../now";
import { RULES, type Auto, type Page, type When } from "./pages";

/** The moments of now.ts that turn a screen. */
const MOMENT: Readonly<Record<string, When>> = { combat: "fire", fault: "fault", jump: "jump", aligning: "jump", landing: "land" };
const rank = (when: When | null) => (when ? RULES.findIndex((rule) => rule.when === when) : RULES.length);

/** The context a dashboard gives its screens. */
export const FOLLOW = Symbol("follow");
export type FollowContext = { readonly it: Follow | null };

/**
 * SCREENS THAT CHANGE BY THEMSELVES: when something happens, one screen turns to the page that helps, then goes back to
 * the player's. Only what the app shows changes: no key is sent to the game.
 */
export class Follow {
  when = $state<When | null>(null);
  /** The player chose a page meanwhile: theirs stays until something else happens. */
  held = $state(false);
  /** The page the player left each screen on. */
  own = $state<Record<string, Page>>({});
  /** The dashboard's screens; the first is the one that turns. */
  screens = $state.raw<string[]>([]);
  page = $derived(this.held || !this.when ? null : RULES[rank(this.when)].page);
  /** No screen turns when one shows the page already. */
  target = $derived(this.page && !this.screens.some((id) => this.own[id] === this.page) ? (this.screens[0] ?? null) : null);
  #latest: When | null = null;
  #timer = 0;

  see(values: Record<string, unknown>, auto: Auto | null): void {
    const seen = auto?.on ? (MOMENT[nowMoment(values)] ?? null) : null;
    this.#latest = seen && !auto?.not.includes(seen) ? seen : null;
    if (!auto?.on) {
      this.#turn(null);
    } else if (this.#latest === this.when) {
      clearTimeout(this.#timer);
      this.#timer = 0;
    } else if (rank(this.#latest) < rank(this.when)) {
      this.#turn(this.#latest);
    } else if (!this.#timer) {
      this.#timer = window.setTimeout(() => this.#turn(this.#latest), RULES[rank(this.when)].stay);
    }
  }

  #turn(when: When | null): void {
    clearTimeout(this.#timer);
    this.#timer = 0;
    if (when === this.when) return;
    this.when = when;
    this.held = false;
  }

  /** The player pressed another page on a screen that shows the page of the moment, by itself or not: theirs wins. */
  pressed(shown: string): void {
    if (this.page && shown === this.page) this.held = true;
  }

  stop(): void {
    this.#turn(null);
  }
}
