/** The connection to scmdb.net (scmdb.rs): the site, open in the player's browser, follows their missions. */

export const SCMDB_URL = "https://scmdb.net";

const STATUSES = ["off", "waiting", "connected", "port"] as const;

export type ScmdbStatus = (typeof STATUSES)[number];

const SYNC_STATUSES = ["off", "waiting", "synced", "port", "unknown"] as const;
/** What came last: a whole list, or one blueprint ticked or unticked. `at`: in milliseconds. */
export type ScmdbNews = { at: number; count: number } | { at: number; name: string; has: boolean };
/** KEEP IN STEP (scmdb_sync.rs): the blueprints ticked on the site, as they are ticked. */
export type ScmdbSync = { enabled: boolean; status: (typeof SYNC_STATUSES)[number]; port: number; at: number | null; news: ScmdbNews[] };

export type ScmdbState = {
  enabled: boolean;
  status: ScmdbStatus;
  port: number;
  sync: ScmdbSync | null;
};

const record = (raw: unknown) => (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;

export function parseScmdbSync(raw: unknown): ScmdbSync | null {
  const data = record(raw);
  const status = SYNC_STATUSES.find((known) => known === data.status);
  if (!status || typeof data.port !== "number") return null;
  const news = (Array.isArray(data.news) ? data.news : []).flatMap((one): ScmdbNews[] => {
    const { at, count, name, has } = record(one);
    if (typeof at !== "number") return [];
    if (typeof count === "number") return [{ at, count }];
    return typeof name === "string" && typeof has === "boolean" ? [{ at, name, has }] : [];
  });
  return { enabled: data.enabled === true, status, port: data.port, at: typeof data.at === "number" ? data.at : null, news };
}

/** "21:42" today, else "26 Dec, 21:42". */
export function newsTime(at: number, now = Date.now()): string {
  const [then, today] = [new Date(at), new Date(now)];
  const time = then.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return then.toDateString() === today.toDateString() ? time : `${then.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${time}`;
}

export function parseScmdb(raw: unknown): ScmdbState | null {
  const data = record(raw);
  const status = STATUSES.find((known) => known === data.status);
  if (!status || typeof data.port !== "number") return null;
  return { enabled: data.enabled === true, status, port: data.port, sync: parseScmdbSync(data.sync) };
}

export const SCMDB_LABELS: Record<ScmdbStatus, string> = {
  off: "OFF",
  waiting: "WAITING FOR SCMDB.NET",
  connected: "CONNECTED",
  port: "PORT ALREADY USED"
};

export type ScmdbExport = { file: string; missions: number; blueprints: number };

const counted = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;

/** Where the file is, and what to do with it on the site. */
export function exportText(done: ScmdbExport): string {
  return `${counted(done.missions, "mission")} and ${counted(done.blueprints, "blueprint")} saved. On scmdb.net: Watcher, then "Import past session history…", and drop the file there.`;
}

/** What it does, or what to do next. */
export function scmdbHint(state: ScmdbState): string {
  switch (state.status) {
    case "off":
      return "Your missions followed live on scmdb.net, and each blueprint you receive ticked off there. No Log Watcher to run.";
    case "waiting":
      return "Open scmdb.net on this PC, sign in, and turn on Enable Watcher there. Not detected? Reload the page.";
    case "connected":
      return "scmdb.net follows your missions and adds your blueprints. Your player name is never sent.";
    case "port":
      return `Another program uses port ${state.port}, most likely the SCMDB Log Watcher. Close it: this app takes over by itself.`;
  }
}
