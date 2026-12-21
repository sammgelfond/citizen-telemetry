/** The connection to scmdb.net (scmdb.rs): the site, open in the player's browser, follows their missions. */

export const SCMDB_URL = "https://scmdb.net";

const STATUSES = ["off", "waiting", "connected", "port"] as const;

export type ScmdbStatus = (typeof STATUSES)[number];

export type ScmdbState = {
  enabled: boolean;
  status: ScmdbStatus;
  port: number;
};

export function parseScmdb(raw: unknown): ScmdbState | null {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const status = STATUSES.find((known) => known === data.status);
  if (!status || typeof data.port !== "number") return null;
  return { enabled: data.enabled === true, status, port: data.port };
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
      return "Mission timers that start and stop by themselves, and each blueprint you receive ticked off on scmdb.net. No Log Watcher to run beside this app.";
    case "waiting":
      return "Open scmdb.net on this PC, sign in, and turn on Enable Watcher there. Not detected? Reload the page.";
    case "connected":
      return "scmdb.net follows your missions and adds your blueprints. Your player name is never sent.";
    case "port":
      return `Another program uses port ${state.port}, most likely the SCMDB Log Watcher. Close it: this app takes over by itself.`;
  }
}
