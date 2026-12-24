import assert from "node:assert/strict";
import test from "node:test";

import {
  amountText,
  blueprintsOf,
  branchTone,
  durationText,
  endText,
  gainText,
  logbookTotals,
  isEmpty,
  missionCounts,
  monthGroups,
  noteChanges,
  parseLogbook,
  parseLogbookStatus,
  placeName,
  playingNow,
  sessionText,
  worthTelling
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
      universe: true,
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
  assert.equal(totals.universe, 2);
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
  assert.equal(endText(first), "QUIT");
  assert.equal(endText(live), "IN PROGRESS");
  assert.equal(endText({ ...live, live: false }), "CRASHED OR KILLED");
  assert.equal(endText({ ...live, end: "closed" }), "WINDOW CLOSED", "the game is gone, its log still followed");
  assert.deepEqual(missionCounts(first.missions), { active: 0, completed: 1, failed: 0, abandoned: 0, interrupted: 1, ended: 1 });
});

test("aUEC won or spent: in the copied text, and added up over restarts", () => {
  assert.deepEqual([125000, -4000, 0].map(gainText), ["+125,000", "−4,000", "0"]);
  const at = (minute) => new Date(Date.UTC(2026, 10, 1, 10, minute)).toISOString();
  const start = (id, from, to, more) => ({ id, branch: "LIVE", started: at(from), ended: at(to), universe: true, ...more });
  const read = (...sessions) => parseLogbook({ sessions }).sessions[0];
  const gains = (first, second) => read(start("a", 0, 10, first), start("b", 12, 30, second)).gain;
  assert.equal(gains({ gain: 1000 }, { gain: -300 }), 700);
  assert.equal(gains({}, { gain: 5 }), 5);
  assert.equal(gains({ gain: 5 }, { gain: "x" }), 5);
  assert.equal(gains({}, {}), null);
  assert.match(sessionText(read(start("a", 0, 10, { gain: 1000 })), "discord"), /\*\*Balance:\*\* \+1,000 aUEC/);
  assert.doesNotMatch(sessionText(read(start("a", 0, 10, {})), "discord"), /Balance/);
});

test("the summary when the game quits: not for a short visit where nothing happened", () => {
  const at = (minute) => new Date(Date.UTC(2026, 10, 1, 10, minute)).toISOString();
  const session = (minutes, more = {}) => parseLogbook({ sessions: [{ id: "a", started: at(0), ended: at(minutes), universe: true, live: true, quit: true, ...more }] }).sessions[0];
  assert.ok(!worthTelling(session(4)));
  assert.ok(worthTelling(session(4, { quantum: 1 })));
  assert.ok(worthTelling(session(25)));
  assert.ok(!worthTelling({ ...session(25), universe: false }));
});

test("the state's logbook status", () => {
  assert.deepEqual(parseLogbookStatus({ revision: 4, trades: 7, sessions: 410, importing: { done: 3, total: 10 } }), {
    revision: 4,
    trades: 7,
    sessions: 410,
    importing: { done: 3, total: 10 },
    session: null
  });
  const session = { started: "2026-11-01T10:00:00.000Z", ended: "2026-11-01T11:24:00.000Z", quantum: 6, missions: 2 };
  assert.deepEqual(parseLogbookStatus({ revision: 1, sessions: 2, importing: null, session }), { revision: 1, trades: 0, sessions: 2, importing: null, session: { ...session, gain: null } });
  assert.equal(parseLogbookStatus({ revision: 1, session: { ...session, gain: -4000 } }).session.gain, -4000);
  assert.equal(parseLogbookStatus(undefined), null);
});

test("filters: branch, and sessions with nothing to tell", async () => {
  const { filterSessions, logbookBranches, DEFAULT_LOGBOOK_FILTER } = await import("../src/logbook.ts");
  const base = parseLogbook(raw).sessions;
  const sessions = [
    ...base,
    { ...base[1], id: "PTU/a", branch: "PTU", live: false, universe: true },
    { ...base[1], id: "EPTU/b", branch: "EPTU", live: false, ships: [], lost: [], quantum: 0, missions: [], purchases: [], sales: [], note: "" }
  ];
  assert.deepEqual(logbookBranches(sessions), ["LIVE", "EPTU", "PTU"]);
  const ids = (filter) => filterSessions(sessions, { ...DEFAULT_LOGBOOK_FILTER, ...filter }).map((session) => session.id);
  assert.deepEqual(ids(DEFAULT_LOGBOOK_FILTER), ["LIVE/Build(1) 03 Nov 26 (11 00 00)", "LIVE/Build(1) 01 Nov 26 (11 00 00)", "PTU/a"]);
  assert.deepEqual(ids({ branch: null, empty: true }).length, 4);
  assert.deepEqual(ids({ branch: "PTU", empty: false }), ["PTU/a"]);
  assert.deepEqual(ids({ branch: "EPTU", empty: false }), []);
  assert.deepEqual(ids({ branch: "EPTU", empty: true }), ["EPTU/b"]);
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
      { id: "PTU/a", branch: "PTU", started: "2026-12-18T14:00:00.000Z", universe: true, ended: "2026-12-18T15:00:00.000Z", live: true },
      { id: "PTU/b", branch: "PTU", started: "2026-12-17T14:00:00.000Z", universe: true, ended: "2026-12-17T15:00:00.000Z", live: true, quit: true },
      { id: "LIVE/c", branch: "LIVE", started: "2026-12-16T14:00:00.000Z", universe: true, ended: "2026-12-16T15:00:00.000Z", unclosed: true }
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
      { id: "LIVE/a", branch: "LIVE", started: "2026-12-15T12:00:00.000Z", universe: true },
      { id: "LIVE/b", branch: "LIVE", started: "2026-12-10T12:00:00.000Z", universe: true },
      { id: "PTU/c", branch: "PTU", started: "2026-11-15T12:00:00.000Z", universe: true }
    ]
  });
  const groups = monthGroups(sessions);
  assert.deepEqual(groups.map((group) => group.key), ["2026-12", "2026-11"]);
  assert.deepEqual(groups.map((group) => group.sessions.map((session) => session.id)), [["LIVE/a", "LIVE/b"], ["PTU/c"]]);
  assert.deepEqual(monthGroups([]), []);
});

test("a session on foot where nothing happened is empty", () => {
  const onFoot = { id: "LIVE/a", branch: "LIVE", started: "2026-12-15T12:00:00.000Z", ended: "2026-12-15T12:04:00.000Z", universe: true };
  const empty = (more) => isEmpty(parseLogbook({ sessions: [{ ...onFoot, ...more }] }).sessions[0]);
  assert.equal(empty({}), true);
  assert.equal(empty({ live: true }), false, "being played");
  assert.equal(empty({ note: "Met friends." }), false);
  for (const more of [
    { ships: ["ANVL_Gladiator"] },
    { quantum: 1 },
    { lost: [{ ship: "ANVL_Gladiator", reason: "Combat" }] },
    { missions: [{ title: "Run", state: "abandoned" }] },
    { blueprints: [{ name: "Test Rifle", at: "2026-12-15T12:01:00.000Z" }] },
    { purchases: [{ shop: "x", item: "vial", quantity: 1, price: 5 }] },
    { sales: [{ shop: "x", quantity: 1, amount: 5 }] }
  ]) assert.equal(empty(more), false, JSON.stringify(more));
});

test("coming straight back after a crash is the same session", () => {
  const start = (id, from, to, more = {}) => ({
    id: `LIVE/${id}`, branch: "LIVE", started: `2026-12-15T${from}:00.000Z`, ended: `2026-12-15T${to}:00.000Z`, universe: true, ...more
  });
  const mission = (title, state) => ({ title, state });
  const { sessions } = parseLogbook({
    sessions: [
      start("later", "14:00", "15:00"),
      start("b", "12:31", "12:33", { note: "Two." }),
      start("a", "12:00", "12:30", {
        ships: ["ANVL_Gladiator"], quantum: 2, note: "One.",
        missions: [mission("Run", "completed"), mission("Hunt", "interrupted"), mission("Hunt", "interrupted"), mission("Lost", "interrupted"), mission(null, "interrupted")]
      }),
      start("c", "12:43", "13:00", {
        live: true, ships: ["DRAK_Cutlass_Black", "ANVL_Gladiator"], quantum: 1, missions: [mission("Hunt", "active"), mission("Run", "completed")]
      }),
      { ...start("ptu", "13:01", "13:02"), branch: "PTU" },
      start("other", "13:03", "13:04")
    ]
  });
  assert.deepEqual(sessions.map((session) => session.id), ["LIVE/later", "LIVE/other", "LIVE/ptu", "LIVE/a"]);
  const joined = sessions[3];
  assert.deepEqual(joined.starts.map((one) => one.id), ["LIVE/a", "LIVE/b", "LIVE/c"], "10 minutes apart at most, each from the one before");
  assert.equal(joined.started, "2026-12-15T12:00:00.000Z");
  assert.equal(joined.ended, "2026-12-15T13:00:00.000Z");
  assert.equal(joined.playedMs, 49 * 60_000, "without the gaps");
  assert.equal(logbookTotals([joined]).ms, 49 * 60_000);
  assert.deepEqual([joined.live, joined.universe, joined.quantum], [true, true, 3]);
  assert.deepEqual(joined.ships, ["ANVL_Gladiator", "DRAK_Cutlass_Black"]);
  assert.deepEqual(
    joined.missions.map((one) => [one.title, one.state]),
    [["Run", "completed"], ["Hunt", "interrupted"], ["Lost", "interrupted"], [null, "interrupted"], ["Hunt", "active"], ["Run", "completed"]],
    "a mission taken up again counts once, two of the same name are two"
  );
  assert.equal(joined.note, "One.\n\nTwo.");
  assert.deepEqual(noteChanges(joined, "Both."), [{ id: "LIVE/a", text: "Both." }, { id: "LIVE/b", text: "" }]);
  assert.deepEqual(noteChanges(sessions[0], "x"), [{ id: "LIVE/later", text: "x" }]);
});

test("Arena Commander and the menus are left out", () => {
  const start = (id, from, to, more) => ({ id, branch: "LIVE", started: `2026-12-15T${from}:00.000Z`, ended: `2026-12-15T${to}:00.000Z`, ...more });
  const { sessions } = parseLogbook({
    sessions: [
      start("pu", "12:00", "12:30", { universe: true, quantum: 1 }),
      start("arena", "12:31", "13:30", { ships: ["ANVL_Gladiator"], live: true }),
      start("noted", "15:00", "15:30", { note: "Won the race." })
    ]
  });
  assert.deepEqual(sessions.map((session) => session.id), ["noted", "pu"], "a note is never out of reach");
  assert.deepEqual([sessions[1].playedMs, sessions[1].ships, sessions[1].starts.length], [30 * 60_000, [], 1]);
});

test("only the time in the universe counts, when the log says it", () => {
  const at = (time) => `2026-12-15T${time}:00.000Z`;
  const start = (id, from, to, visits, more) => ({
    id, branch: "LIVE", universe: true, quit: true, started: at(from), ended: at(to), visits: visits.map((visit) => visit.map(at)), ...more
  });
  const { sessions } = parseLogbook({
    sessions: [
      start("a", "12:00", "14:00", [["12:54", "13:10"], ["13:30", "14:00"]], { closed: true }),
      // Started at once, but a long time in the menus: still the same session.
      start("b", "14:01", "15:00", [["14:40", "15:00"]]),
      { ...start("old", "08:00", "09:00", []), visits: undefined }
    ]
  });
  const [joined, old] = sessions;
  assert.deepEqual([joined.started, joined.ended, joined.playedMs], [at("12:54"), at("15:00"), 66 * 60_000]);
  assert.deepEqual(joined.starts.map((one) => [one.playedMs, one.end]), [[46 * 60_000, "closed"], [20 * 60_000, "quit"]]);
  assert.equal(old.playedMs, 60 * 60_000, "read before, its log gone: as it was");
});

test("blueprints: joined over restarts, found, copied, and each one once in the list", async () => {
  const { filterSessions, DEFAULT_LOGBOOK_FILTER } = await import("../src/logbook.ts");
  const at = (time) => `2026-12-15T${time}:00.000Z`;
  const blueprint = (name, time, mission = null) => ({ name, at: at(time), mission });
  const start = (id, from, to, blueprints) => ({ id, branch: "LIVE", started: at(from), ended: at(to), universe: true, blueprints });
  const { sessions } = parseLogbook({
    sessions: [
      start("c", "18:00", "19:00", [blueprint("Test Rifle", "18:10", "Again"), blueprint("Old_Vest", "18:20")]),
      start("b", "12:35", "13:00", [blueprint("Helmet", "12:40"), { name: "No time" }, { at: at("12:41") }, "odd"]),
      start("a", "12:00", "12:30", [blueprint("Test Rifle", "12:10", "Find Mason")]),
      start("before", "08:00", "09:00", undefined)
    ]
  });
  assert.deepEqual(sessions.map((session) => session.blueprints.map((one) => one.name)), [["Test Rifle", "Old_Vest"], ["Test Rifle", "Helmet"], []]);
  assert.deepEqual(blueprintsOf(sessions), [blueprint("Old_Vest", "18:20"), blueprint("Helmet", "12:40"), blueprint("Test Rifle", "12:10", "Find Mason")]);
  assert.deepEqual(filterSessions(sessions, { ...DEFAULT_LOGBOOK_FILTER, words: "helmet" }).map((session) => session.id), ["a"]);
  assert.match(sessionText(sessions[0], "discord"), /^\*\*Blueprints:\*\* Test Rifle, Old\\_Vest$/m);
  assert.doesNotMatch(sessionText(sessions[2], "plain"), /Blueprints/);
});

test("finding a ship, a mission, an item or a note", async () => {
  const { filterSessions, DEFAULT_LOGBOOK_FILTER } = await import("../src/logbook.ts");
  const { sessions } = parseLogbook(raw);
  const found = (words) => filterSessions(sessions, { ...DEFAULT_LOGBOOK_FILTER, words }, (item) => ({ DRAK_Cutlass_Black: "Drake Cutlass Black", vial: "Médical Vial" })[item] ?? item).length;
  assert.equal(found("  "), 2);
  assert.equal(found("cutlass drake"), 1, "the name shown, in any order");
  assert.equal(found("clear site"), 1);
  assert.equal(found("medical"), 1, "without accents");
  assert.equal(found("good run"), 1, "the note");
  assert.equal(found("run"), 2);
  assert.equal(found("cutlass nothing"), 0);
});

test("a session to paste in Discord, or as plain text", () => {
  const read = (more) =>
    parseLogbook({
      sessions: [{
        id: "a", branch: "LIVE", version: "5.0.205", universe: true, started: "2026-12-15T12:00:00.000Z", ended: "2026-12-15T13:35:00.000Z",
        ships: ["DRAK_Cutlass_Black"], quantum: 2, lost: [{ ship: "DRAK_Cutlass_Black", reason: "Combat" }],
        missions: [{ title: "Bounty: A_B | *High*", state: "completed" }, { title: "Run", state: "failed" }, { title: "Run", state: "failed" }],
        purchases: [{ shop: "x", item: "vial", quantity: 1, price: 750 }], note: "Good run.\nAgain.", ...more
      }]
    }).sessions[0];
  const name = (item) => (item === "DRAK_Cutlass_Black" ? "Drake Cutlass Black" : item);
  const lines = sessionText(read(), "discord", name).split("\n");
  assert.match(lines[0], /^## Star Citizen · Tuesday,? 15 December 2026$/);
  assert.match(lines[1], /^\*\*1 h 35\*\* · \d\d:\d\d → \d\d:\d\d · LIVE 5\.0\.205$/);
  assert.deepEqual(lines.slice(2), [
    "**Ships:** Drake Cutlass Black",
    "**Missions: 3**",
    "- ✅ Bounty: A\\_B \\| \\*High\\*",
    "- ❌ Run ×2",
    "**Quantum jumps:** 2",
    "**Ships lost:** Drake Cutlass Black",
    "**Spent:** 750 aUEC",
    "> Good run.",
    "> Again."
  ]);
  const plain = sessionText(read(), "plain", name);
  assert.ok(plain.includes("- Bounty: A_B | *High* (completed)\n- Run (failed) ×2\n"));
  assert.ok(plain.endsWith("\n\nGood run.\nAgain."));
  assert.doesNotMatch(plain, /\*\*|##|^> /m);

  const many = Array.from({ length: 200 }, (_, index) => ({ title: `Made-up contract ${index}`, state: "completed" }));
  const long = sessionText(read({ missions: many }), "discord", name);
  assert.ok(long.length <= 2000 && long.length > 1900);
  assert.match(long, /- … and \d+ more\n/);
  assert.ok(long.endsWith("> Again."), "the note stays");
  assert.equal(sessionText(read({ note: "x".repeat(2000) }), "discord").length, 2000);
});
