/** Detached windows: which tab a window shows, and which saves came from another window. */

export const TABS = ["dashboard", "alerts", "cockpit", "huds", "logbook", "blueprints", "trade", "social"] as const;
export type Tab = (typeof TABS)[number];
export type RevisionKey = "grid" | "sounds" | "controls" | "huds" | "crafting" | "dashboards";
export type Revisions = Record<RevisionKey, { n: number; by: string | null }>;

/** The GALLERY is a tab of the main window only: what it adds goes to the other tabs. */
export type MainTab = Tab | "gallery";
export function mainTabs(gallery: boolean): readonly MainTab[] {
  return gallery ? TABS.flatMap((tab): MainTab[] => (tab === "huds" ? [tab, "gallery"] : [tab])) : TABS;
}

export const TAB_NAMES: Record<MainTab, string> = {
  dashboard: "DASHBOARD",
  alerts: "ALERTS & SOUNDS",
  cockpit: "COCKPIT",
  huds: "HUDS",
  gallery: "GALLERY",
  logbook: "LOGBOOK",
  blueprints: "BLUEPRINTS",
  trade: "TRADE",
  social: "SOCIAL"
};

export function isTab(value: unknown): value is Tab {
  return typeof value === "string" && (TABS as readonly string[]).includes(value);
}

/** `?window=cockpit` means this window is the detached Cockpit; anything else is the main window. */
export function parseDetachedView(search: string): Tab | null {
  const value = new URLSearchParams(search).get("window");
  return isTab(value) ? value : null;
}

export function newClientId(): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `win-${random}`.slice(0, 64);
}

export function parseRevisions(raw: unknown): Partial<Revisions> {
  if (typeof raw !== "object" || raw === null) return {};
  const result: Partial<Revisions> = {};
  for (const key of ["grid", "sounds", "controls", "huds", "crafting", "dashboards"] as const) {
    const entry = (raw as Record<string, unknown>)[key];
    if (typeof entry !== "object" || entry === null) continue;
    const { n, by } = entry as { n?: unknown; by?: unknown };
    if (typeof n === "number") result[key] = { n, by: typeof by === "string" ? by : null };
  }
  return result;
}

/**
 * Keys saved by another window since the last call. The first state a window receives only
 * sets the baseline (its own initial load is already current).
 */
export function changedElsewhere(
  known: Partial<Record<RevisionKey, number>>,
  incoming: Partial<Revisions>,
  clientId: string
): { changed: RevisionKey[]; known: Partial<Record<RevisionKey, number>> } {
  const next = { ...known };
  const changed: RevisionKey[] = [];
  for (const [key, revision] of Object.entries(incoming) as [RevisionKey, { n: number; by: string | null }][]) {
    const previous = known[key];
    next[key] = revision.n;
    if (previous !== undefined && revision.n > previous && revision.by !== clientId) changed.push(key);
  }
  return { changed, known: next };
}

export function parseTabs(raw: unknown): Tab[] {
  return Array.isArray(raw) ? raw.filter(isTab) : [];
}

/** The server's name for this window: "main", or the tab a detached window shows. */
export function windowId(view: Tab | null): string {
  return view ?? "main";
}

/** Whether the state's `fullscreenWindows` lists this window (the real Windows full screen). */
export function isWindowFullscreen(raw: unknown, view: Tab | null): boolean {
  return Array.isArray(raw) && raw.includes(windowId(view));
}

/**
 * What a key does to the window's full screen: F11 switches it, Esc leaves it when nothing
 * else used that Esc (a menu, a picker, a full view). Null: leave the full screen as it is.
 */
export function fullscreenKey(key: string, usedElsewhere: boolean, fullscreen: boolean): boolean | null {
  if (usedElsewhere) return null;
  if (key === "F11") return !fullscreen;
  if (key === "Escape" && fullscreen) return false;
  return null;
}
