/** LOGBOOK: one entry per game session, from the game's Game.log files (logbook.py). Data only. */

export type MissionEnd = "active" | "completed" | "failed" | "abandoned" | "interrupted" | "ended";

export type LogbookMission = {
  title: string | null;
  type: string | null;
  organization: string | null;
  state: MissionEnd;
};

export type LogbookSession = {
  id: string;
  branch: string;
  version: string | null;
  started: string;
  ended: string;
  /** The game wrote its quit line; else it crashed, was closed with Alt+F4 or ended unseen. */
  quit: boolean;
  /** The player joined the persistent universe (not only the menus or Arena Commander). */
  universe: boolean;
  /** The Game.log followed now (the game may still write it): complete once in logbackups. */
  live: boolean;
  /** Saved while it was being played, but no longer followed and never filed in logbackups. */
  unclosed: boolean;
  ships: string[];
  lost: { ship: string; reason: string }[];
  quantum: number;
  missions: LogbookMission[];
  purchases: { shop: string; item: string; quantity: number; price: number }[];
  sales: { shop: string; quantity: number; amount: number }[];
  note: string;
};

/** The session of the log followed now, for MY SESSION. `missions`: the completed ones. */
export type SessionSummary = { started: string; ended: string; quantum: number; missions: number };

export type LogbookStatus = {
  revision: number;
  sessions: number;
  importing: { done: number; total: number } | null;
  session: SessionSummary | null;
};

export type Logbook = {
  sessions: LogbookSession[];
  /** {ship or item class: name the game shows}, for the classes it knows. */
  names: Record<string, string>;
};

const MISSION_ENDS: readonly MissionEnd[] = ["active", "completed", "failed", "abandoned", "interrupted", "ended"];

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function parseMission(raw: unknown): LogbookMission {
  const entry = record(raw);
  const state = MISSION_ENDS.includes(entry.state as MissionEnd) ? (entry.state as MissionEnd) : "ended";
  return { title: text(entry.title), type: text(entry.type), organization: text(entry.organization), state };
}

function parseSession(raw: unknown): LogbookSession | null {
  const entry = record(raw);
  const id = text(entry.id);
  const started = text(entry.started);
  if (!id || !started || Number.isNaN(Date.parse(started))) return null;
  const ended = text(entry.ended) ?? started;
  return {
    id,
    branch: text(entry.branch) ?? "",
    version: text(entry.version),
    started,
    ended: Number.isNaN(Date.parse(ended)) ? started : ended,
    quit: entry.quit === true,
    universe: entry.universe === true,
    live: entry.live === true,
    unclosed: entry.unclosed === true && entry.live !== true,
    ships: list(entry.ships).filter((ship): ship is string => typeof ship === "string" && ship !== ""),
    lost: list(entry.lost).flatMap((item) => {
      const lost = record(item);
      const ship = text(lost.ship);
      return ship ? [{ ship, reason: text(lost.reason) ?? "" }] : [];
    }),
    quantum: count(entry.quantum),
    missions: list(entry.missions).map(parseMission),
    purchases: list(entry.purchases).flatMap((item) => {
      const buy = record(item);
      const name = text(buy.item);
      return name ? [{ shop: text(buy.shop) ?? "", item: name, quantity: count(buy.quantity), price: count(buy.price) }] : [];
    }),
    sales: list(entry.sales).map((item) => {
      const sale = record(item);
      return { shop: text(sale.shop) ?? "", quantity: count(sale.quantity), amount: count(sale.amount) };
    }),
    note: typeof entry.note === "string" ? entry.note : ""
  };
}

/** GET /api/logbook: the sessions, newest first, and the ship names the game gives. */
export function parseLogbook(raw: unknown): Logbook {
  const data = record(raw);
  const sessions = list(data.sessions)
    .map(parseSession)
    .filter((session): session is LogbookSession => session !== null)
    .sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
  const names: Record<string, string> = {};
  for (const [key, value] of Object.entries(record(data.names))) if (typeof value === "string" && value) names[key] = value;
  return { sessions, names };
}

/** The state message's `logbook`: when to fetch it again, and how far the history is read. */
export function parseLogbookStatus(raw: unknown): LogbookStatus | null {
  const data = record(raw);
  if (typeof data.revision !== "number") return null;
  const importing = record(data.importing);
  const session = record(data.session);
  const started = text(session.started);
  const ended = text(session.ended);
  return {
    revision: data.revision,
    sessions: count(data.sessions),
    importing: typeof importing.total === "number" ? { done: count(importing.done), total: count(importing.total) } : null,
    session: started && ended ? { started, ended, quantum: count(session.quantum), missions: count(session.missions) } : null
  };
}

export function sessionMs(session: Pick<LogbookSession, "started" | "ended">): number {
  return Math.max(0, Date.parse(session.ended) - Date.parse(session.started)) || 0;
}

/** 95 minutes -> "1 h 35", 4 minutes -> "4 min", 0 -> "< 1 min". */
export function durationText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, "0")}` : `${hours} h`;
}

/** 11832048 -> "11.8 M", 25379 -> "25.4 K", 750 -> "750". */
export function amountText(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)} K`;
  return Math.round(value).toLocaleString("en-US");
}

export type MissionCounts = Record<MissionEnd, number>;

export function missionCounts(missions: readonly LogbookMission[]): MissionCounts {
  const counts: MissionCounts = { active: 0, completed: 0, failed: 0, abandoned: 0, interrupted: 0, ended: 0 };
  for (const mission of missions) counts[mission.state] += 1;
  return counts;
}

export type LogbookTotals = {
  sessions: number;
  ms: number;
  universe: number;
  missions: MissionCounts;
  quantum: number;
  lost: number;
  spent: number;
  sold: number;
  first: string | null;
  last: string | null;
  /** Ships by sessions flown, most first. */
  ships: { ship: string; sessions: number }[];
};

export function logbookTotals(sessions: readonly LogbookSession[]): LogbookTotals {
  const ships = new Map<string, number>();
  const totals: LogbookTotals = {
    sessions: sessions.length,
    ms: 0,
    universe: 0,
    missions: missionCounts(sessions.flatMap((session) => session.missions)),
    quantum: 0,
    lost: 0,
    spent: 0,
    sold: 0,
    first: null,
    last: null,
    ships: []
  };
  for (const session of sessions) {
    totals.ms += sessionMs(session);
    totals.universe += session.universe ? 1 : 0;
    totals.quantum += session.quantum;
    totals.lost += session.lost.length;
    totals.spent += session.purchases.reduce((sum, buy) => sum + buy.price, 0);
    totals.sold += session.sales.reduce((sum, sale) => sum + sale.amount, 0);
    if (totals.first === null || session.started < totals.first) totals.first = session.started;
    if (totals.last === null || session.started > totals.last) totals.last = session.started;
    for (const ship of new Set(session.ships)) ships.set(ship, (ships.get(ship) ?? 0) + 1);
  }
  totals.ships = [...ships].map(([ship, count]) => ({ ship, sessions: count })).sort((a, b) => b.sessions - a.sessions || a.ship.localeCompare(b.ship));
  return totals;
}

/** "SCShop_Centermass_Area18" -> "Centermass Area18": the shop's technical name, made readable. */
export function placeName(shop: string): string {
  const name = shop.replace(/^SCShop_/i, "").replace(/_/g, " ").trim();
  return name || "Unknown shop";
}

/** How a session ended: the quit line, else nobody knows (crash, Alt+F4 or a close not logged). */
export function endText(session: LogbookSession): string {
  if (session.live) return "IN PROGRESS";
  if (session.unclosed) return "LOG NOT CLOSED";
  return session.quit ? "QUIT NORMALLY" : "END UNKNOWN";
}

export const MISSION_END_NAMES: Record<MissionEnd, string> = {
  active: "IN PROGRESS",
  completed: "COMPLETED",
  failed: "FAILED",
  abandoned: "ABANDONED",
  interrupted: "INTERRUPTED",
  ended: "ENDED"
};

/** Shown sessions in pages, so a long logbook opens at once. */
export const LOGBOOK_PAGE = 40;

export type LogbookFilter = {
  /** One branch (LIVE, PTU…) or null for all. */
  branch: string | null;
  /** Show the sessions that never joined the universe (menus, Arena Commander, a quick restart). */
  menus: boolean;
};

export const DEFAULT_LOGBOOK_FILTER: LogbookFilter = { branch: null, menus: false };

/** The branches in the logbook, LIVE first, then by name. */
export function logbookBranches(sessions: readonly LogbookSession[]): string[] {
  const branches = [...new Set(sessions.map((session) => session.branch).filter(Boolean))];
  return branches.sort((a, b) => (a === "LIVE" ? -1 : b === "LIVE" ? 1 : a.localeCompare(b)));
}

/** The sessions shown; the one being played always is, even before it joins the universe. */
export function filterSessions(sessions: readonly LogbookSession[], filter: LogbookFilter): LogbookSession[] {
  return sessions.filter(
    (session) =>
      (filter.branch === null || session.branch === filter.branch) && (filter.menus || session.universe || session.live)
  );
}

/** The colour family of a branch's chip and stripe. */
export function branchTone(branch: string): "live" | "ptu" | "other" {
  return branch === "LIVE" ? "live" : branch === "PTU" ? "ptu" : "other";
}

/** With no new log line for this long, the game is no longer running (crash, Alt+F4). */
export const PLAYING_GAP_MS = 15 * 60 * 1000;

/** PLAYING NOW: the log followed now, not quit, with a line written lately. */
export function playingNow(session: LogbookSession, now: number): boolean {
  return session.live && !session.quit && now - Date.parse(session.ended) < PLAYING_GAP_MS;
}

export type MonthGroup = { key: string; sessions: LogbookSession[] };

/** The sessions under one heading per month (local time), in the order given. */
export function monthGroups(sessions: readonly LogbookSession[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const session of sessions) {
    const date = new Date(session.started);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const last = groups[groups.length - 1];
    if (last?.key === key) last.sessions.push(session);
    else groups.push({ key, sessions: [session] });
  }
  return groups;
}
