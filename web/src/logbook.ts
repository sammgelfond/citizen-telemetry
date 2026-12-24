/** LOGBOOK: the game sessions, from the game's Game.log files (logbook.rs). Data only. */

export type MissionEnd = "active" | "completed" | "failed" | "abandoned" | "interrupted" | "ended";

export type LogbookMission = {
  title: string | null;
  type: string | null;
  organization: string | null;
  state: MissionEnd;
};

/** `mission`: the one that gave it, when the log lets it be told. */
export type LogbookBlueprint = { name: string; at: string; mission: string | null };

/** How the game's log ends. "quit" too when an older reader saw a quit line without its reason. */
export type LogEnd = "quit" | "closed" | "none";

/** One start of the game: its own Game.log. `started` and `ended`: in the universe, when the log says it. */
export type GameStart = { id: string; started: string; ended: string; playedMs: number; end: LogEnd; note: string };

export type LogbookSession = {
  /** The first start's. */
  id: string;
  branch: string;
  version: string | null;
  /** In the universe, when the log says it; else the log's own times. */
  started: string;
  ended: string;
  /** The log's own times, menus and Arena Commander included: how long the game was off between two starts. */
  log: { from: string; to: string };
  end: LogEnd;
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
  /** Received, in order. None for a session read by an older version whose log is gone. */
  blueprints: LogbookBlueprint[];
  purchases: { shop: string; item: string; quantity: number; price: number }[];
  sales: { shop: string; quantity: number; amount: number }[];
  note: string;
  /** aUEC won or spent, from the telemetry; null when the app did not receive it. */
  gain: number | null;
  /** Time in the universe, without the gaps between two starts. */
  playedMs: number;
  /** Oldest first: several when the player came straight back after a crash or Alt+F4. */
  starts: GameStart[];
};

/** The session of the log followed now, for MY SESSION. `missions`: the completed ones. */
export type SessionSummary = { started: string; ended: string; quantum: number; missions: number; gain: number | null };

export type LogbookStatus = {
  /** Changes when something was bought or sold (runs.ts). */
  trades: number;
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
const signed = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function parseMission(raw: unknown): LogbookMission {
  const entry = record(raw);
  const state = MISSION_ENDS.includes(entry.state as MissionEnd) ? (entry.state as MissionEnd) : "ended";
  return { title: text(entry.title), type: text(entry.type), organization: text(entry.organization), state };
}

/** [[from, to], …] in the universe; none for a session read by an older version whose log is gone. */
function parseVisits(raw: unknown): { started: string; ended: string }[] {
  return list(raw).flatMap((visit) => {
    const [started, ended] = list(visit).map(text);
    return started && ended && !Number.isNaN(Date.parse(started)) && !Number.isNaN(Date.parse(ended)) ? [{ started, ended }] : [];
  });
}

function parseSession(raw: unknown): LogbookSession | null {
  const entry = record(raw);
  const id = text(entry.id);
  const started = text(entry.started);
  if (!id || !started || Number.isNaN(Date.parse(started))) return null;
  const lastLine = text(entry.ended) ?? started;
  const log = { from: started, to: Number.isNaN(Date.parse(lastLine)) ? started : lastLine };
  const visits = parseVisits(entry.visits);
  const inside = visits.length ? { started: visits[0].started, ended: visits[visits.length - 1].ended } : { started: log.from, ended: log.to };
  const playedMs = (visits.length ? visits : [inside]).reduce((sum, visit) => sum + sessionMs(visit), 0);
  const end: LogEnd = entry.closed === true ? "closed" : entry.quit === true ? "quit" : "none";
  const note = typeof entry.note === "string" ? entry.note : "";
  return {
    id,
    branch: text(entry.branch) ?? "",
    version: text(entry.version),
    ...inside,
    log,
    end,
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
    blueprints: list(entry.blueprints).flatMap((item) => {
      const blueprint = record(item);
      const name = text(blueprint.name);
      const at = text(blueprint.at);
      return name && at && !Number.isNaN(Date.parse(at)) ? [{ name, at, mission: text(blueprint.mission) }] : [];
    }),
    purchases: list(entry.purchases).flatMap((item) => {
      const buy = record(item);
      const name = text(buy.item);
      return name ? [{ shop: text(buy.shop) ?? "", item: name, quantity: count(buy.quantity), price: count(buy.price) }] : [];
    }),
    sales: list(entry.sales).map((item) => {
      const sale = record(item);
      return { shop: text(sale.shop) ?? "", quantity: count(sale.quantity), amount: count(sale.amount) };
    }),
    note,
    gain: signed(entry.gain),
    playedMs,
    starts: [{ id, ...inside, playedMs, end, note }]
  };
}

/** Back in the same branch within this long: the same session, whether the game crashed, was closed or quit. */
export const RESTART_GAP_MS = 10 * 60 * 1000;

/** The game gives the missions back after a restart: one cut short, then seen again, counts once. */
function joinMissions(before: readonly LogbookMission[], after: readonly LogbookMission[]): LogbookMission[] {
  const again = after.map((mission) => mission.title);
  const kept = before.filter((mission) => {
    const index = mission.state === "interrupted" && mission.title ? again.indexOf(mission.title) : -1;
    if (index >= 0) again.splice(index, 1);
    return index < 0;
  });
  return [...kept, ...after];
}

function joinTwo(before: LogbookSession, after: LogbookSession): LogbookSession {
  return {
    ...after,
    id: before.id,
    version: after.version ?? before.version,
    started: before.started,
    log: { from: before.log.from, to: after.log.to },
    universe: before.universe || after.universe,
    ships: [...new Set([...before.ships, ...after.ships])],
    lost: [...before.lost, ...after.lost],
    quantum: before.quantum + after.quantum,
    missions: joinMissions(before.missions, after.missions),
    blueprints: [...before.blueprints, ...after.blueprints],
    purchases: [...before.purchases, ...after.purchases],
    sales: [...before.sales, ...after.sales],
    note: [before.note, after.note].filter(Boolean).join("\n\n"),
    gain: before.gain === null ? after.gain : before.gain + (after.gain ?? 0),
    playedMs: before.playedMs + after.playedMs,
    starts: [...before.starts, ...after.starts]
  };
}

/** One session for the starts of the game that follow each other closely. Newest first, in and out. */
export function joinRestarts(sessions: readonly LogbookSession[]): LogbookSession[] {
  const joined: LogbookSession[] = [];
  // From the newest: each older start goes before the session it led to.
  for (const session of sessions) {
    const next = joined[joined.length - 1];
    if (next && next.branch === session.branch && Date.parse(next.log.from) - Date.parse(session.log.to) <= RESTART_GAP_MS) {
      joined[joined.length - 1] = joinTwo(session, next);
    } else joined.push(session);
  }
  return joined;
}

/** What to save so that a session keeps one note, on its first start: the others' go, once it is saved. */
export function noteChanges(session: LogbookSession, note: string): { id: string; text: string }[] {
  const others = session.starts.filter((start) => start.id !== session.id && start.note);
  return [{ id: session.id, text: note }, ...others.map((start) => ({ id: start.id, text: "" }))];
}

/**
 * GET /api/logbook: the sessions, newest first, and the ship names the game gives. A start that never joined the
 * universe (Arena Commander, the menus) is left out, unless it has a note.
 */
export function parseLogbook(raw: unknown): Logbook {
  const data = record(raw);
  const sessions = list(data.sessions)
    .map(parseSession)
    .filter((session): session is LogbookSession => session !== null && (session.universe || session.note !== ""))
    .sort((a, b) => Date.parse(b.started) - Date.parse(a.started));
  const names: Record<string, string> = {};
  for (const [key, value] of Object.entries(record(data.names))) if (typeof value === "string" && value) names[key] = value;
  return { sessions: joinRestarts(sessions), names };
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
    trades: count(data.trades),
    sessions: count(data.sessions),
    importing: typeof importing.total === "number" ? { done: count(importing.done), total: count(importing.total) } : null,
    session: started && ended ? { started, ended, quantum: count(session.quantum), missions: count(session.missions), gain: signed(session.gain) } : null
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

/** 125000 -> "+125,000", -4000 -> "−4,000", 0 -> "0". */
export function gainText(gain: number): string {
  return `${gain > 0 ? "+" : gain < 0 ? "−" : ""}${Math.abs(gain).toLocaleString("en-US")}`;
}

export type MissionCounts = Record<MissionEnd, number>;

export function missionCounts(missions: readonly LogbookMission[]): MissionCounts {
  const counts: MissionCounts = { active: 0, completed: 0, failed: 0, abandoned: 0, interrupted: 0, ended: 0 };
  for (const mission of missions) counts[mission.state] += 1;
  return counts;
}

/** Each blueprint received, once, with the first time it was. The newest first. */
export function blueprintsOf(sessions: readonly LogbookSession[]): LogbookBlueprint[] {
  const newest = sessions.flatMap((session) => session.blueprints).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const first = new Map(newest.map((blueprint) => [blueprint.name, blueprint]));
  return newest.filter((blueprint) => first.get(blueprint.name) === blueprint);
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
    totals.ms += session.playedMs;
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

/** No quit line: the game stopped at once. */
export const LOG_END_NAMES: Record<LogEnd, string> = { quit: "QUIT", closed: "WINDOW CLOSED", none: "CRASHED OR KILLED" };

export function endText(session: LogbookSession): string {
  if (session.live && session.end === "none") return "IN PROGRESS";
  return session.unclosed ? "LOG NOT CLOSED" : LOG_END_NAMES[session.end];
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
  /** Show the sessions with nothing to tell too: see `isEmpty()`. */
  empty: boolean;
  /** Words to find, all of them, in the ships, missions, blueprints, purchases and note. */
  words: string;
};

export const DEFAULT_LOGBOOK_FILTER: LogbookFilter = { branch: null, empty: false, words: "" };

/** Without capitals or accents: "Yéla" is found with "yela". */
const plain = (value: string): string => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function hasWords(session: LogbookSession, words: readonly string[], nameOf: (item: string) => string): boolean {
  const { ships, lost, purchases, missions, blueprints, note } = session;
  const classes = [...ships, ...lost.map((one) => one.ship), ...purchases.map((one) => one.item)];
  const all = plain([...classes.map(nameOf), ...missions.map((mission) => mission.title ?? ""), ...blueprints.map((one) => one.name), note].join("\n"));
  return words.every((word) => all.includes(word));
}

/**
 * Nothing to look back at: on foot with no mission, blueprint, jump, purchase, sale or loss. Not the session being played, nor
 * one with a note.
 */
export function isEmpty(session: LogbookSession): boolean {
  if (session.live || session.note) return false;
  const { ships, lost, missions, blueprints, purchases, sales } = session;
  return session.quantum === 0 && [ships, lost, missions, blueprints, purchases, sales].every((list) => list.length === 0);
}

/** Long enough to look back at, even with nothing in the log. */
const TOLD_MS = 10 * 60 * 1000;

/** The summary when the game quits: not for the menus, nor a short visit where nothing happened. */
export function worthTelling(session: LogbookSession): boolean {
  return session.universe && (session.playedMs >= TOLD_MS || !isEmpty({ ...session, live: false }));
}

/** The branches in the logbook, LIVE first, then by name. */
export function logbookBranches(sessions: readonly LogbookSession[]): string[] {
  const branches = [...new Set(sessions.map((session) => session.branch).filter(Boolean))];
  return branches.sort((a, b) => (a === "LIVE" ? -1 : b === "LIVE" ? 1 : a.localeCompare(b)));
}

/** The sessions shown. `nameOf`: the name shown for a ship or item class. */
export function filterSessions(
  sessions: readonly LogbookSession[],
  filter: LogbookFilter,
  nameOf: (item: string) => string = (item) => item
): LogbookSession[] {
  const words = plain(filter.words).split(/\s+/).filter(Boolean);
  return sessions.filter(
    (session) =>
      (filter.branch === null || session.branch === filter.branch) &&
      (filter.empty || !isEmpty(session)) &&
      (words.length === 0 || hasWords(session, words, nameOf))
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
  return session.live && session.end === "none" && now - Date.parse(session.ended) < PLAYING_GAP_MS;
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

export type TextStyle = "discord" | "plain";

/** Discord refuses a longer message. */
export const DISCORD_LIMIT = 2000;

const MISSION_MARKS: Record<MissionEnd, string> = {
  active: "▶️",
  completed: "✅",
  failed: "❌",
  abandoned: "🚫",
  interrupted: "⏸️",
  ended: "▫️"
};

const dayText = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const clockText = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

/** A session to paste elsewhere: in Discord's Markdown, or as plain text. */
export function sessionText(session: LogbookSession, style: TextStyle, nameOf: (item: string) => string = (item) => item): string {
  const discord = style === "discord";
  const bold = (value: string) => (discord ? `**${value}**` : value);
  const safe = (value: string) => (discord ? value.replace(/[\\*_~`|]/g, "\\$&") : value);
  const clock = (time: string) => clockText.format(new Date(time));

  const title = `Star Citizen · ${dayText.format(new Date(session.started))}`;
  const game = [session.branch, session.version].filter(Boolean).join(" ");
  const head = [
    discord ? `## ${title}` : title,
    [bold(durationText(session.playedMs)), `${clock(session.started)} → ${clock(session.ended)}`, game].filter(Boolean).join(" · ")
  ];
  if (session.ships.length) head.push(`${bold("Ships:")} ${safe(session.ships.map(nameOf).join(", "))}`);

  const tail: string[] = [];
  if (session.blueprints.length) tail.push(`${bold("Blueprints:")} ${safe(session.blueprints.map((one) => one.name).join(", "))}`);
  if (session.quantum) tail.push(`${bold("Quantum jumps:")} ${session.quantum}`);
  if (session.lost.length) tail.push(`${bold("Ships lost:")} ${safe(session.lost.map((lost) => nameOf(lost.ship)).join(", "))}`);
  const spent = session.purchases.reduce((sum, buy) => sum + buy.price, 0);
  const sold = session.sales.reduce((sum, sale) => sum + sale.amount, 0);
  if (spent) tail.push(`${bold("Spent:")} ${amountText(spent)} aUEC`);
  if (sold) tail.push(`${bold("Sold:")} ${amountText(sold)} aUEC`);
  if (session.gain) tail.push(`${bold("Balance:")} ${gainText(session.gain)} aUEC`);

  // The same contract done several times takes one line.
  const missions = new Map<string, number>();
  for (const { title: name, state } of session.missions) {
    const mission = safe(name ?? "Untitled contract");
    const line = discord ? `- ${MISSION_MARKS[state]} ${mission}` : `- ${mission} (${MISSION_END_NAMES[state].toLowerCase()})`;
    missions.set(line, (missions.get(line) ?? 0) + 1);
  }
  const lines = [...missions].map(([line, times]) => (times > 1 ? `${line} ×${times}` : line));

  const write = (shown: number, note: string) => {
    const left = lines.length - shown;
    const list = lines.length ? [bold(`Missions: ${session.missions.length}`), ...lines.slice(0, shown), ...(left ? [`- … and ${left} more`] : [])] : [];
    const quoted = note ? note.split("\n").map((line) => (discord ? `> ${line}` : line)) : [];
    return [...head, ...list, ...tail, ...(quoted.length && !discord ? [""] : []), ...quoted].join("\n");
  };
  if (!discord) return write(lines.length, session.note);
  // Too long for a message: fewer missions first, then a shorter note.
  for (let shown = lines.length; shown >= 0; shown--) {
    const message = write(shown, session.note);
    if (message.length <= DISCORD_LIMIT) return message;
  }
  return `${write(0, session.note).slice(0, DISCORD_LIMIT - 1)}…`;
}
