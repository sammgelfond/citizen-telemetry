import assert from "node:assert/strict";
import test from "node:test";

import {
  amountText,
  branchTone,
  durationText,
  endText,
  logbookTotals,
  missionCounts,
  monthGroups,
  parseLogbook,
  parseLogbookStatus,
  placeName,
  playingNow
} from "../src/logbook.ts";

// Made-up sessions, shaped like GET /api/logbook.
const raw = {
  revision: 3,
  names: { ANVL_Gladiator: "Gladiator", bad: 4 },
  sessions: [
    {
      id: "LIVE/Build(1) 01 Nov 26 (11 00 00)",
      branch: "LIVE",
      version: "4.10.200",
      started: "2026-11-01T10:00:00.000Z",
      ended: "2026-11-01T11:35:00.000Z",
      quit: true,
      universe: true,
      ships: ["ANVL_Gladiator", "DRAK_Cutlass_Black"],
      lost: [{ ship: "ANVL_Gladiator", reason: "Combat" }],
      quantum: 3,
      missions: [
        { title: "Clear the Site", type: "Generic", organization: "Org", state: "completed" },
        { title: null, type: null, organization: null, state: "interrupted" },
        { title: "Odd", state: "made-up" }
      ],
      purchases: [{ shop: "SCShop_Test_Pharmacy", item: "vial", quantity: 3, price: 750 }],
      sales: [{ shop: "SCShop_Test_Admin", quantity: 8, amount: 12345.5 }],
      note: "Good run."
    },
    {
      id: "LIVE/Build(1) 03 Nov 26 (11 00 00)",
      branch: "LIVE",
      version: null,
      started: "2026-11-03T10:00:00.000Z",
      ended: "2026-11-03T10:04:00.000Z",
      quit: false,
      universe: false,
      live: true,
      ships: ["ANVL_Gladiator"],
      missions: [{ title: "Run", state: "failed" }]
    },
    { id: "broken", started: "not a date" },
    "not an entry"
  ]
};

test("the logbook is read newest first, and odd entries are dropped", () => {
  const { sessions, names } = parseLogbook(raw);
  assert.deepEqual(sessions.map((session) => session.id), ["LIVE/Build(1) 03 Nov 26 (11 00 00)", "LIVE/Build(1) 01 Nov 26 (11 00 00)"]);
  assert.deepEqual(names, { ANVL_Gladiator: "Gladiator" });
  const [live, first] = sessions;
  assert.equal(live.live, true);
  assert.deepEqual(live.purchases, []);
  assert.equal(live.note, "");
  assert.equal(first.missions[2].state, "ended", "an unknown state is shown as plainly ended");
  assert.deepEqual(parseLogbook(null), { sessions: [], names: {} });
});

test("totals over every session", () => {
  const totals = logbookTotals(parseLogbook(raw).sessions);
  assert.equal(totals.sessions, 2);
  assert.equal(totals.ms, 99 * 60_000);
  assert.equal(totals.universe, 1);
  assert.deepEqual([totals.missions.completed, totals.missions.failed, totals.missions.interrupted], [1, 1, 1]);
  assert.equal(totals.quantum, 3);
  assert.equal(totals.lost, 1);
  assert.equal(totals.spent, 750);
  assert.equal(totals.sold, 12345.5);
  assert.equal(totals.first, "2026-11-01T10:00:00.000Z");
  assert.equal(totals.last, "2026-11-03T10:00:00.000Z");
  assert.deepEqual(totals.ships, [{ ship: "ANVL_Gladiator", sessions: 2 }, { ship: "DRAK_Cutlass_Black", sessions: 1 }]);
  assert.equal(logbookTotals([]).first, null);
});

test("words and numbers", () => {
  assert.equal(durationText(0), "< 1 min");
  assert.equal(durationText(4 * 60_000), "4 min");
  assert.equal(durationText(95 * 60_000), "1 h 35");
  assert.equal(durationText(120 * 60_000), "2 h");
  assert.equal(amountText(750), "750");
  assert.equal(amountText(25_379), "25.4 K");
  assert.equal(amountText(11_832_048), "11.8 M");
  assert.equal(placeName("SCShop_Centermass_Area18"), "Centermass Area18");
  assert.equal(placeName(""), "Unknown shop");
  const [live, first] = parseLogbook(raw).sessions;
  assert.equal(endText(first), "QUIT NORMALLY");
  assert.equal(endText(live), "IN PROGRESS");
  assert.equal(endText({ ...live, live: false }), "END UNKNOWN");
  assert.deepEqual(missionCounts(first.missions), { active: 0, completed: 1, failed: 0, abandoned: 0, interrupted: 1, ended: 1 });
});

test("the state's logbook status", () => {
  assert.deepEqual(parseLogbookStatus({ revision: 4, sessions: 410, importing: { done: 3, total: 10 } }), {
    revision: 4,
    sessions: 410,
    importing: { done: 3, total: 10 },
    session: null
  });
  const session = { started: "2026-11-01T10:00:00.000Z", ended: "2026-11-01T11:24:00.000Z", quantum: 6, missions: 2 };
  assert.deepEqual(parseLogbookStatus({ revision: 1, sessions: 2, importing: null, session }), { revision: 1, sessions: 2, importing: null, session });
  assert.equal(parseLogbookStatus(undefined), null);
});

test("filters: branch, and sessions that never joined the universe", async () => {
  const { filterSessions, logbookBranches, DEFAULT_LOGBOOK_FILTER } = await import("../src/logbook.ts");
  const base = parseLogbook(raw).sessions;
  const sessions = [
    ...base,
    { ...base[1], id: "PTU/a", branch: "PTU", live: false, universe: true },
    { ...base[1], id: "EPTU/b", branch: "EPTU", live: false, universe: false }
  ];
  assert.deepEqual(logbookBranches(sessions), ["LIVE", "EPTU", "PTU"]);
  const ids = (filter) => filterSessions(sessions, filter).map((session) => session.id);
  // The live session never joined the universe yet: still shown.
  assert.deepEqual(ids(DEFAULT_LOGBOOK_FILTER), ["LIVE/Build(1) 03 Nov 26 (11 00 00)", "LIVE/Build(1) 01 Nov 26 (11 00 00)", "PTU/a"]);
  assert.deepEqual(ids({ branch: null, menus: true }).length, 4);
  assert.deepEqual(ids({ branch: "PTU", menus: false }), ["PTU/a"]);
  assert.deepEqual(ids({ branch: "EPTU", menus: false }), []);
  assert.deepEqual(ids({ branch: "EPTU", menus: true }), ["EPTU/b"]);
});

test("each branch has its own colour family", () => {
  assert.equal(branchTone("LIVE"), "live");
  assert.equal(branchTone("PTU"), "ptu");
  assert.equal(branchTone("EPTU"), "other");
  assert.equal(branchTone("TECH-PREVIEW"), "other");
  assert.equal(branchTone(""), "other");
});

test("PLAYING NOW only while the followed log is still written", () => {
  const { sessions } = parseLogbook({
    sessions: [
      { id: "PTU/a", branch: "PTU", started: "2026-12-18T14:00:00.000Z", ended: "2026-12-18T15:00:00.000Z", live: true },
      { id: "PTU/b", branch: "PTU", started: "2026-12-17T14:00:00.000Z", ended: "2026-12-17T15:00:00.000Z", live: true, quit: true },
      { id: "LIVE/c", branch: "LIVE", started: "2026-12-16T14:00:00.000Z", ended: "2026-12-16T15:00:00.000Z", unclosed: true }
    ]
  });
  const [current, quit, unclosed] = sessions;
  const at = (iso) => Date.parse(iso);
  assert.equal(playingNow(current, at("2026-12-18T15:10:00.000Z")), true);
  assert.equal(playingNow(current, at("2026-12-18T15:20:00.000Z")), false, "no line for over 15 minutes: the game is gone");
  assert.equal(playingNow(quit, at("2026-12-17T15:01:00.000Z")), false, "the game wrote its quit line");
  assert.equal(playingNow(unclosed, at("2026-12-16T15:01:00.000Z")), false);
  assert.equal(unclosed.unclosed, true);
  assert.equal(current.unclosed, false);
  assert.equal(endText(unclosed), "LOG NOT CLOSED");
});

test("sessions grouped by month, in the order given", () => {
  const { sessions } = parseLogbook({
    sessions: [
      { id: "LIVE/a", branch: "LIVE", started: "2026-12-15T12:00:00.000Z" },
      { id: "LIVE/b", branch: "LIVE", started: "2026-12-10T12:00:00.000Z" },
      { id: "PTU/c", branch: "PTU", started: "2026-11-15T12:00:00.000Z" }
    ]
  });
  const groups = monthGroups(sessions);
  assert.deepEqual(groups.map((group) => group.key), ["2026-12", "2026-11"]);
  assert.deepEqual(groups.map((group) => group.sessions.map((session) => session.id)), [["LIVE/a", "LIVE/b"], ["PTU/c"]]);
  assert.deepEqual(monthGroups([]), []);
});
