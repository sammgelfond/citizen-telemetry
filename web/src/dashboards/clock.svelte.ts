import { createSubscriber } from "svelte/reactivity";

/** The time, each second, for what shows it: nothing runs while nothing does. */
class Clock {
  #ticking = createSubscriber((update) => {
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  });

  get now(): number {
    this.#ticking();
    return Date.now();
  }

  /** "21:47", the player's own time. */
  get text(): string {
    return new Date(this.now).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
}

export const clock = new Clock();
