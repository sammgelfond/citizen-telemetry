import { missionCounts, type LogbookSession } from "./logbook.ts";

/** LOGBOOK → STATS: what the sessions add up to. Data only. */

export type StatsWeek = { start: Date; ms: number; sessions: number };
export type StatsMission = { title: string; done: number; times: number };
export type StatsRecord = { id: "time" | "missions" | "jumps" | "gain"; value: number; session: LogbookSession };
export type LogbookStats = {
  /** The last ones, oldest first; this week is the last. */
  weeks: StatsWeek[];
  /** Hours a week since the first one played. This week is not over: it only counts when it is alone. */
  averageMs: number;
  /** The log does not say how long each ship was flown: the sessions it was in. */
  ships: { ship: string; sessions: number }[];
  /** `dropped`: abandoned, or cut short by the end of the game. */
  results: { done: number; failed: number; dropped: number };
  /** Of the missions done, failed or abandoned; null without any. */
  success: number | null;
  missions: StatsMission[];
  records: StatsRecord[];
};

export const STATS_WEEKS = 12;
const STATS_LINES = 6;

/** The Monday it is in, local time. `ago`: that many weeks before. */
function monday(at: Date, ago = 0): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() - ((at.getDay() + 6) % 7) - 7 * ago);
}

function weeksOf(sessions: readonly LogbookSession[], now: number): StatsWeek[] {
  const weeks = Array.from({ length: STATS_WEEKS }, (_, index) => ({ start: monday(new Date(now), STATS_WEEKS - 1 - index), ms: 0, sessions: 0 }));
  const byStart = new Map(weeks.map((week) => [week.start.getTime(), week]));
  for (const session of sessions) {
    const week = byStart.get(monday(new Date(session.started)).getTime());
    if (!week) continue;
    week.ms += session.playedMs;
    week.sessions += 1;
  }
  return weeks;
}

function counted(names: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

/** The best session for a number; nothing when it is never above 0. The newest of two equals. */
function best(id: StatsRecord["id"], sessions: readonly LogbookSession[], read: (session: LogbookSession) => number): StatsRecord[] {
  let found: StatsRecord | null = null;
  for (const session of sessions) {
    const value = read(session);
    if (value > (found?.value ?? 0)) found = { id, value, session };
  }
  return found ? [found] : [];
}

/** `sessions`: those shown, newest first. */
export function logbookStats(sessions: readonly LogbookSession[], now: number): LogbookStats {
  const weeks = weeksOf(sessions, now);
  const since = weeks.slice(Math.max(0, weeks.findIndex((week) => week.sessions > 0)));
  const played = since.length > 1 ? since.slice(0, -1) : since;
  const missions = sessions.flatMap((session) => session.missions);
  const counts = missionCounts(missions);
  const ended = counts.completed + counts.failed + counts.abandoned;
  const named = missions.filter((mission) => mission.title !== null && mission.state !== "active");
  const done = counted(named.filter((mission) => mission.state === "completed").map((mission) => mission.title as string));
  return {
    weeks,
    averageMs: played.reduce((sum, week) => sum + week.ms, 0) / played.length,
    ships: [...counted(sessions.flatMap((session) => [...new Set(session.ships)]))]
      .map(([ship, count]) => ({ ship, sessions: count }))
      .sort((a, b) => b.sessions - a.sessions || a.ship.localeCompare(b.ship))
      .slice(0, STATS_LINES),
    results: { done: counts.completed, failed: counts.failed, dropped: counts.abandoned + counts.interrupted },
    success: ended ? counts.completed / ended : null,
    missions: [...counted(named.map((mission) => mission.title as string))]
      .map(([title, times]) => ({ title, times, done: done.get(title) ?? 0 }))
      .sort((a, b) => b.times - a.times || a.title.localeCompare(b.title))
      .slice(0, STATS_LINES),
    records: [
      ...best("time", sessions, (session) => session.playedMs),
      ...best("missions", sessions, (session) => missionCounts(session.missions).completed),
      ...best("jumps", sessions, (session) => session.quantum),
      ...best("gain", sessions, (session) => session.gain ?? 0)
    ]
  };
}
