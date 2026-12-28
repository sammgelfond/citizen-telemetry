import { toStore, writable } from "svelte/store";
import { newId } from "../cockpit";
import {
  DASHBOARD_PACK_FORMAT,
  DEFAULT_BACK,
  MAX_DASHBOARDS,
  NO_DASHBOARDS,
  freshName,
  parseDashboards,
  type Dashboard,
  type Dashboards
} from "../dashboards";
import type { DashboardView } from "../dashboardViews";
import type { Auto } from "../mfd/pages";

const OWN = "own-dashboards";

function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Only for this time.
  }
}

/** What this device shows by itself: a phone or a tablet may show another one than the PC. Nothing for a view: the PC's. */
function storedOwn(): Partial<Record<DashboardView, string | null>> {
  try {
    const { ship, foot } = JSON.parse(localStorage.getItem(OWN) ?? "{}") as Record<string, unknown>;
    const known = (id: unknown) => (typeof id === "string" || id === null ? id : undefined);
    return { ship: known(ship), foot: known(foot) };
  } catch {
    return {};
  }
}

/** Where the one tried comes from: `keep` makes it the player's and gives its identifier. */
export type Tried = { back: () => void; keep: (dashboard: Dashboard) => Promise<string> };

/**
 * The player's dashboards as this page knows them (dashboards.rs keeps them), and what the DASHBOARD tab does with them:
 * its top bar, its menu and its page share this.
 */
class Desk {
  all = $state.raw<Dashboards>(NO_DASHBOARDS);
  /** The DASHBOARD tab's view. */
  view = $state<DashboardView>("ship");
  /** It shows one, or edits it. */
  page = $state<"show" | "edit">("show");
  /** One of the gallery, tried before it is taken. */
  trying = $state.raw<Dashboard | null>(null);
  /** The editor holds changes not saved. */
  dirty = $state(false);
  menu = $state(false);
  busy = $state(false);
  message = $state<{ text: string; bad: boolean } | null>(null);
  /** A phone reads and shows: nothing is changed from it. */
  phone = $state(false);
  clientId = "";
  /** Turns the DASHBOARD tab to a view; the app sets it. */
  turnTo: (view: DashboardView) => void = () => {};

  /** A phone shows one screen and its keys, alone: the app's own bar makes room. */
  bare = $state(false);

  #own = $state.raw(storedOwn());
  /** Opens the GALLERY of the players' dashboards, or SHARE MINE on one of these; null when this window has none. */
  gallery = $state.raw<((share: string | null) => void) | null>(null);
  /** The view to come back to after a trial. */
  #before: DashboardView | null = null;
  /** The one tried comes from the GALLERY. */
  #from: Tried | null = null;
  #asked = 0;
  #clear = 0;

  /** The one of a view; null: ORIGINAL or BRIDGE. */
  of(view: DashboardView): Dashboard | null {
    const own = this.phone ? this.#own[view] : undefined;
    const id = own === undefined ? this.all.shown[view] : own;
    return this.all.dashboards.find((one) => one.id === id && one.view === view) ?? null;
  }

  mine = $derived(this.of(this.view));
  shown = $derived(this.trying ?? this.mine);
  /** The tab shows one of these rather than its cards. */
  open = $derived(this.shown !== null);
  /** Its view must not turn by itself now. */
  held = $derived(this.page !== "show" || this.trying !== null);
  full = $derived(this.all.dashboards.length >= MAX_DASHBOARDS);

  say(text: string, bad = false): void {
    this.message = { text, bad };
    clearTimeout(this.#clear);
    this.#clear = window.setTimeout(() => (this.message = null), bad ? 9000 : 5000);
  }

  async #ask(path: string, body?: unknown): Promise<Record<string, unknown>> {
    const options = { method: "POST", headers: { "Content-Type": "application/json", "X-Client-Id": this.clientId }, body: JSON.stringify(body) };
    const response = await fetch(`/api/dashboards${path}`, body === undefined ? { cache: "no-store" } : options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status}).`);
    return data;
  }

  async load(): Promise<void> {
    const asked = ++this.#asked;
    try {
      const data = await this.#ask("");
      if (asked === this.#asked) this.all = parseDashboards(data);
    } catch {
      // The tab keeps its cards.
    }
  }

  /** Asks the PC; only the last answer counts. On a problem, what it has is read again. */
  async #change(path: string, body: unknown): Promise<Record<string, unknown> | null> {
    const asked = ++this.#asked;
    this.busy = true;
    try {
      const data = await this.#ask(path, body);
      if (asked === this.#asked) this.all = parseDashboards(data);
      return data;
    } catch (problem) {
      this.say(String(problem instanceof Error ? problem.message : problem), true);
      void this.load();
      return null;
    } finally {
      if (asked === this.#asked) this.busy = false;
    }
  }

  /** `quiet`: shown at once, saved behind. */
  #save(dashboards: Dashboard[], quiet = false): Promise<Record<string, unknown> | null> {
    const all = { ...this.all, dashboards };
    if (quiet) this.all = all;
    return this.#change("", all);
  }

  /** One of the GALLERY, over the player's own until it is taken or put back. */
  try(dashboard: Dashboard, from: Tried): void {
    this.leave();
    this.menu = false;
    this.#from = from;
    this.#before = this.view;
    this.trying = dashboard;
    this.page = "show";
    this.turnTo(dashboard.view);
  }

  /** Back to where it was found. */
  putBack(): void {
    const from = this.#from;
    this.trying = null;
    this.#from = null;
    if (this.#before) this.turnTo(this.#before);
    from?.back();
  }

  /** The one tried is the player's now. */
  async take(): Promise<void> {
    const [one, from] = [this.trying, this.#from];
    if (!one || !from || this.busy) return;
    this.busy = true;
    try {
      const id = await from.keep(one);
      await this.load();
      const mine = this.all.dashboards.find((found) => found.id === id);
      if (mine && (await this.show(mine))) this.say(`${mine.name} IS YOURS · ✎ EDIT to change anything`);
    } catch (problem) {
      this.say(String(problem instanceof Error ? problem.message : problem), true);
    } finally {
      this.busy = false;
    }
  }

  /** Added from the GALLERY: shown. */
  async see(id: string): Promise<void> {
    await this.load();
    const one = this.all.dashboards.find((found) => found.id === id);
    if (one) await this.show(one);
  }

  /** The player turns the tab to a view: the gallery and a trial end there. */
  leave(): void {
    this.trying = null;
    this.#from = null;
    this.page = "show";
    this.message = null;
  }

  /** Shows one, or ORIGINAL and BRIDGE again (null) in this view. */
  async show(dashboard: Dashboard | null, view: DashboardView = dashboard?.view ?? this.view): Promise<boolean> {
    this.leave();
    this.menu = false;
    const id = dashboard?.id ?? null;
    this.turnTo(view);
    if (this.phone) {
      this.#own = { ...this.#own, [view]: id };
      store(OWN, this.#own);
      return true;
    }
    if (this.all.shown[view] === id) return true;
    this.all = { ...this.all, shown: { ...this.all.shown, [view]: id } };
    return (await this.#change("/shown", { view, id })) !== null;
  }

  /** A copy with an identifier and a name of its own. */
  #fresh(dashboard: Dashboard): Dashboard {
    const { name, view, theme, back, auto, buttons } = dashboard;
    const { dashboards } = this.all;
    return { id: newId("dash", dashboards.map((one) => one.id)), name: freshName(name, dashboards), view, theme, back, auto, buttons };
  }

  async add(dashboard: Dashboard, then: "show" | "edit" | "stay" = "show"): Promise<void> {
    if (this.full) return this.say(`You can keep at most ${MAX_DASHBOARDS} dashboards: delete one first.`, true);
    const one = this.#fresh(dashboard);
    if (!(await this.#save([...this.all.dashboards, one]))) return;
    if (then === "stay") return this.say(`${one.name} ADDED`);
    if (!(await this.show(one))) return;
    if (then === "edit") this.page = "edit";
    else this.say(`${one.name} IS YOURS · ✎ EDIT to change anything`);
  }

  blank(): Promise<void> {
    return this.add({ id: "", name: "MY DASHBOARD", view: this.view, theme: null, back: { ...DEFAULT_BACK }, auto: { on: false, not: [] }, buttons: [] }, "edit");
  }

  async edit(dashboard: Dashboard): Promise<void> {
    if (await this.show(dashboard)) this.page = "edit";
  }

  /** From the editor. Its view may have changed: the tab goes with it. */
  async keep(dashboard: Dashboard): Promise<boolean> {
    const { dashboards } = this.all;
    const name = freshName(dashboard.name, dashboards.filter((one) => one.id !== dashboard.id));
    const kept = { ...dashboard, name };
    if (!(await this.#save(dashboards.map((one) => (one.id === dashboard.id ? kept : one))))) return false;
    this.dirty = false;
    await this.show(kept);
    this.say(`${name} SAVED`);
    return true;
  }

  async remove(dashboard: Dashboard): Promise<void> {
    if (await this.#save(this.all.dashboards.filter((one) => one.id !== dashboard.id))) this.say(`${dashboard.name} DELETED`);
  }

  /** A change made while it shows: its option. */
  #alter(change: (dashboard: Dashboard) => Dashboard): void {
    if (this.trying) {
      this.trying = change(this.trying);
      return;
    }
    const id = this.mine?.id;
    if (!id || this.phone) return;
    void this.#save(this.all.dashboards.map((one) => (one.id === id ? change(one) : one)), true);
  }

  setAuto = (auto: Auto): void => this.#alter((one) => ({ ...one, auto }));

  async exportFile(dashboard: Dashboard): Promise<boolean> {
    this.busy = true;
    try {
      const { file } = await this.#ask("/export", { id: dashboard.id });
      this.say(`SAVED AS ${file}`);
      return true;
    } catch (problem) {
      this.say(String(problem instanceof Error ? problem.message : problem), true);
      return false;
    } finally {
      this.busy = false;
    }
  }

  async showFile(): Promise<void> {
    await this.#ask("/show", {}).catch((problem) => this.say(String(problem instanceof Error ? problem.message : problem), true));
  }

  async importFile(file: File): Promise<void> {
    if (this.full) return this.say(`You can keep at most ${MAX_DASHBOARDS} dashboards: delete one first.`, true);
    let pack: unknown;
    try {
      pack = JSON.parse(await file.text());
    } catch {
      return this.say("This file is not a Citizen Telemetry dashboard.", true);
    }
    const format = (pack as { format?: unknown } | null)?.format;
    if (format === "citizen-telemetry-dashboard") return this.say("This is a layout of ORIGINAL or BRIDGE: import it in ✎ EDIT LAYOUT.", true);
    if (format !== DASHBOARD_PACK_FORMAT) return this.say("This file is not a Citizen Telemetry dashboard.", true);
    const data = await this.#change("/import", { pack });
    const added = this.all.dashboards.find((one) => one.id === data?.added);
    if (!added) return;
    await this.show(added);
    this.say(`${added.name} IMPORTED`);
  }
}

export const desk = new Desk();
/** For the app's own page: written in Svelte's older way, it follows stores, never the fields of `desk`. */
export const deskPage = toStore(() => desk.page);
export const deskOpen = toStore(() => desk.open);
export const deskHeld = toStore(() => desk.held);
export const deskDirty = toStore(() => desk.dirty);
export const deskBare = toStore(() => desk.bare);
/** The theme of the dashboard shown, as `applyAppTheme` takes it; null: the app's own. */
export const dashboardTheme = writable<string | null>(null);
