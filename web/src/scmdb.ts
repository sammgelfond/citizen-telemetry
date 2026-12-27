/**
 * LINK WITH SCMDB (scmdb.rs, scmdb_sync.rs): scmdb.net, open in the player's browser, follows their missions, and tells the
 * app the blueprints ticked there. Data and rules only.
 */

export const SCMDB_URL = "https://scmdb.net";

const STATUSES = ["off", "waiting", "connected", "port"] as const;

export type ScmdbStatus = (typeof STATUSES)[number];

const SYNC_STATUSES = ["off", "waiting", "synced", "port", "unknown"] as const;
/** What came last: a whole list, or one blueprint ticked or unticked. `at`: in milliseconds. */
export type ScmdbNews = { at: number; count: number } | { at: number; name: string; has: boolean };
/** What the site brings (scmdb_sync.rs): the blueprints ticked on the site, as they are ticked. */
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

export type ScmdbExport = { file: string; missions: number; blueprints: number };

const counted = (count: number, name: string) => `${count} ${name}${count === 1 ? "" : "s"}`;

/** Where the file is, and what to do with it on the site. */
export function exportText(done: ScmdbExport): string {
  return `${counted(done.missions, "mission")} and ${counted(done.blueprints, "blueprint")} saved. On scmdb.net: Watcher, then "Import past session history…", and drop the file there.`;
}

// --- the guide ------------------------------------------------------------------------------------------------------

/** 1: open the site; 2: its Enable Watcher; 3: its Sync Sinks; "file": without a link; null: how the link goes. */
export type LinkStep = 1 | 2 | 3 | "done" | "file" | null;

const synced = (scmdb: ScmdbState) => scmdb.sync?.enabled === true && scmdb.sync.status === "synced";

/** Where the window opens. `kept`: the step it was closed on. */
export function linkStart(scmdb: ScmdbState, kept: LinkStep): LinkStep {
  if (!scmdb.enabled && !scmdb.sync?.enabled) return 1;
  if (kept === 2 || kept === 3) return nextStep(kept, scmdb);
  return scmdb.sync?.enabled && scmdb.sync.status === "waiting" ? 3 : null;
}

/** The guide goes on by itself once the site answers. */
export function nextStep(step: LinkStep, scmdb: ScmdbState): LinkStep {
  if (step === 2 && scmdb.enabled && scmdb.status === "connected") return synced(scmdb) ? "done" : 3;
  if (step === 3 && synced(scmdb)) return "done";
  return step;
}

/** What keeps a way from working, that waiting will not mend; null when there is nothing. */
export function linkProblem(scmdb: ScmdbState, way: "send" | "bring"): string | null {
  if (way === "send") return scmdb.enabled && scmdb.status === "port" ? `Another program uses port ${scmdb.port}, most likely the SCMDB Log Watcher. Close it: this app takes over by itself.` : null;
  if (!scmdb.sync?.enabled) return null;
  if (scmdb.sync.status === "port") return `Another program, or another copy of this app, uses port ${scmdb.sync.port}. Close it: this app tries again by itself.`;
  return scmdb.sync.status === "unknown" ? "This version of the app cannot read what scmdb.net sends: look for an update." : null;
}

export type LinkTone = "off" | "idle" | "wait" | "good" | "bad";

/** The button above BLUEPRINTS, and the mark on its tab. */
export function linkButton(scmdb: ScmdbState, kept: LinkStep): { text: string; tone: LinkTone; title: string } {
  if (!scmdb.enabled && !scmdb.sync?.enabled) return { text: "LINK WITH SCMDB", tone: "off", title: "The same blueprints here and on scmdb.net" };
  const problem = linkProblem(scmdb, "send") ?? linkProblem(scmdb, "bring");
  if (problem) return { text: "SCMDB", tone: "bad", title: problem };
  const step = linkStart(scmdb, kept);
  if (step === 2 || step === 3) return { text: `SCMDB · STEP ${step} OF 3`, tone: "wait", title: "Not linked yet: click to go on" };
  if (scmdb.enabled && scmdb.status !== "connected") return { text: "SCMDB", tone: "idle", title: "scmdb.net is not open in your browser" };
  return { text: "SCMDB", tone: "good", title: "Linked with scmdb.net" };
}

/** "last news 21:42, + Test Legs". */
export function lastNews(sync: ScmdbSync): string {
  const [one] = sync.news;
  if (!one) return sync.at === null ? "" : `last news ${newsTime(sync.at)}`;
  return `last news ${newsTime(one.at)}${"name" in one ? `, ${one.has ? "+" : "−"} ${one.name}` : ""}`;
}
