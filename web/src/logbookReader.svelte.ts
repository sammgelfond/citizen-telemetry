import { onDestroy } from "svelte";
import { parseLogbook, type Logbook, type LogbookStatus } from "./logbook";

/** Fetched again when the revision changes, at most this often (the live session changes a lot). */
const REFETCH_MS = 5000;

/** The sessions, for the tab that shows them (LOGBOOK, BLUEPRINTS): make it while the component starts. */
export class LogbookReader {
  logbook = $state.raw<Logbook | null>(null);
  error = $state("");
  // A state, so the effect below runs again after each fetch and catches a change made meanwhile.
  #fetched = $state(-1);
  #last = 0;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #loading = false;
  readonly #status: () => LogbookStatus | null;

  constructor(status: () => LogbookStatus | null) {
    this.#status = status;
    $effect(() => {
      if ((status()?.revision ?? 0) === this.#fetched || this.#timer) return;
      const wait = Math.max(0, this.#last + REFETCH_MS - Date.now());
      this.#timer = setTimeout(() => {
        this.#timer = null;
        void this.load();
      }, this.#fetched < 0 ? 0 : wait);
    });
    onDestroy(() => {
      if (this.#timer) clearTimeout(this.#timer);
    });
  }

  async load(): Promise<void> {
    if (this.#loading) return;
    this.#loading = true;
    this.#last = Date.now();
    const revision = this.#status()?.revision ?? 0;
    try {
      const response = await fetch("/api/logbook");
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
      this.logbook = parseLogbook(data);
      this.#fetched = revision;
      this.error = "";
    } catch (problem) {
      this.error = problem instanceof Error ? problem.message : String(problem);
    } finally {
      this.#loading = false;
    }
  }
}
