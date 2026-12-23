import assert from "node:assert/strict";
import test from "node:test";

import { parseLogbook } from "../src/logbook.ts";
import { logbookStats, STATS_WEEKS } from "../src/logbookStats.ts";

// Made-up sessions. Wednesday 23 December 2026, local time.
const NOW = new Date(2026, 11, 23, 12).getTime();
const session = (day, hours, more = {}) => {
  const start = new Date(2026, 11, day, 10);
  return { id: `LIVE/${day}`, branch: "LIVE", started: start.toISOString(), ended: new Date(start.getTime() + hours * 3_600_000).toISOString(), quit: true, universe: true, ...more };
};
const mission = (title, state) => ({ title, state });
const read = (sessions) => parseLogbook({ sessions }).sessions;

test("hours go to their own week, from Monday", () => {
  const { weeks, averageMs } = logbookStats(read([session(21, 2), session(20, 1), session(14, 3), session(-120, 9)]), NOW);
  assert.equal(weeks.length, STATS_WEEKS);
  assert.deepEqual(weeks.slice(-2).map((week) => [week.start.getDate(), week.ms / 3_600_000, week.sessions]), [[14, 4, 2], [21, 2, 1]]);
  assert.ok(weeks.every((week) => week.start.getDay() === 1 && week.start.getHours() === 0));
  assert.equal(averageMs / 3_600_000, 4, "since the first week played, without this one, not over yet");
  assert.equal(logbookStats(read([session(21, 2)]), NOW).averageMs / 3_600_000, 2, "the first week of all");
});

test("ships, missions and records", () => {
  const stats = logbookStats(
    read([
      session(22, 1, { ships: ["A", "B"], quantum: 2, missions: [mission("Run", "completed"), mission("Run", "failed"), mission("Now", "active")] }),
      session(20, 4, { ships: ["B"], quantum: 2, missions: [mission("Run", "interrupted"), mission(null, "completed"), mission("Raid", "abandoned")] })
    ]),
    NOW
  );
  assert.deepEqual(stats.ships, [{ ship: "B", sessions: 2 }, { ship: "A", sessions: 1 }]);
  assert.deepEqual(stats.results, { done: 2, failed: 1, dropped: 2 });
  assert.equal(stats.success, 0.5, "a mission cut short is neither done nor failed");
  assert.deepEqual(stats.missions, [{ title: "Run", times: 3, done: 1 }, { title: "Raid", times: 1, done: 0 }]);
  assert.deepEqual(stats.records.map(({ id, value, session: { id: where } }) => [id, value, where]), [["time", 14_400_000, "LIVE/20"], ["missions", 1, "LIVE/22"], ["jumps", 2, "LIVE/22"]]);
});

test("nothing to add up", () => {
  const stats = logbookStats([], NOW);
  assert.deepEqual([stats.success, stats.averageMs, stats.records, stats.ships], [null, 0, [], []]);
});
