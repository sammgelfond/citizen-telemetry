import assert from "node:assert/strict";
import test from "node:test";

import { areaLines, blueprintIndex, blueprintKey, blueprintView, missionsText, needTexts, oddsText, ownedOn, parseGameBlueprints, parseWanted, sourceNote, systemsOf } from "../src/blueprints.ts";

// Made-up blueprints, shaped like GET /api/blueprints.
const game = parseGameBlueprints({
  branches: ["LIVE", "PTU", 4],
  branch: "LIVE",
  version: "9.9.1",
  reading: false,
  blueprints: [
    { name: "Test Helmet \"Rust\"", kind: "Armor", missions: true },
    { name: "Test Legs", kind: "Armor", missions: true },
    { name: "Test Rifle", kind: "Personal weapon", missions: true },
    { name: "Test Cooler", kind: "Ship component", missions: true },
    { name: "Test Gift", kind: "Clothing", missions: false },
    { name: "Test Odd", kind: "Unheard of", missions: true },
    { name: "  ", kind: "Armor", missions: true },
    { kind: "Armor" }
  ]
});

const session = (branch, blueprints) => ({ branch, blueprints });
const sessions = [
  session("LIVE", [
    { name: "Test Helmet “Rust”", at: "2026-12-10T20:00:00Z", mission: "Patrol" },
    { name: "Test Gift", at: "2026-12-11T20:00:00Z", mission: null }
  ]),
  session("LIVE", [{ name: "test helmet \"rust\"", at: "2026-12-12T20:00:00Z", mission: "Again" }]),
  session("PTU", [{ name: "Test Rifle", at: "2026-12-13T20:00:00Z", mission: null }])
];

test("the game's blueprints are checked before use", () => {
  assert.deepEqual(game.branches, ["LIVE", "PTU"]);
  assert.equal(game.blueprints.length, 6);
  assert.deepEqual(parseGameBlueprints(null), { branches: [], branch: null, version: null, reading: false, blueprints: [], sources: [], imported: [] });
  assert.equal(blueprintKey("  Test  Helmet “Rust” "), blueprintKey("test helmet \"rust\""));
});

test("each blueprint received is shown once, on its own branch", () => {
  const live = ownedOn(sessions, "LIVE");
  assert.deepEqual(live.map((blueprint) => [blueprint.name, blueprint.mission]), [["Test Gift", null], ["Test Helmet “Rust”", "Patrol"]], "the first time, the newest first");
  assert.deepEqual(ownedOn(sessions, "PTU").map((blueprint) => blueprint.name), ["Test Rifle"]);
  assert.equal(ownedOn(sessions, null).length, 3);
});

test("still to get: what missions give and was not received, by kind", () => {
  // The missions could not be read: all those kept for them are to get.
  const plain = blueprintIndex(game);
  const view = blueprintView(ownedOn(sessions, "LIVE"), game, plain);
  const names = (groups) => groups.map((group) => ({ kind: group.kind, names: group.blueprints.map((blueprint) => blueprint.name) }));
  assert.deepEqual(view.owned.map((blueprint) => blueprint.kind), ["Clothing", "Armor"]);
  assert.deepEqual(names(view.missing), [
    { kind: "Armor", names: ["Test Legs"] },
    { kind: "Personal weapon", names: ["Test Rifle"] },
    { kind: "Ship component", names: ["Test Cooler"] },
    { kind: "Unheard of", names: ["Test Odd"] }
  ]);
  assert.deepEqual([view.missingCount, view.fromMissions, view.ownedFromMissions], [4, 5, 1], "a gift no mission gives is not counted");
  const found = blueprintView(ownedOn(sessions, "LIVE"), game, plain, { words: "armor" });
  assert.deepEqual([found.owned.length, found.missing.map((group) => group.kind), found.missingCount], [1, ["Armor"], 4], "the search leaves the counts");
  assert.deepEqual(blueprintView([], { blueprints: [], sources: [] }, new Map()).missing, []);
});

// Made-up missions, shaped like `sources`.
const need = (who, rank, from, more = {}) => ({ with: who, kind: null, rank, from, to: null, ...more });
const mission = (title, more = {}, needs = []) => ({ title, needs, elsewhere: false, varies: false, ...more });
const source = (client, areas, blueprints, missions, more = {}) => ({
  client,
  areas: areas.map(([systems, places]) => ({ systems, places })),
  blueprints,
  missions,
  chance: 100,
  event: false,
  terminal: false,
  ...more
});
const rocky = source("Test Guards", [[["Pyro"], ["Rocky", "Icy"]]], ["Test Legs", "Test Rifle"], [mission("Patrol", { elsewhere: true }), mission("Guard Duty", {}, [need("Test Guards", "Beginner", 1), need("Test Guild", "Veteran", 2600)])]);
const anywhere = source("Other Company", [[["Stanton"], []], [["Nyx"], []], [["Pyro"], ["Rocky"]]], ["Test Cooler"], [mission(null), mission("Delivery")]);
const known = parseGameBlueprints({ ...game, sources: [rocky, anywhere, { blueprints: ["Test Legs"], missions: [] }, 4] });
const index = blueprintIndex(known);

test("the missions are checked before use", () => {
  assert.deepEqual(known.sources, [rocky, anywhere]);
  const odd = parseGameBlueprints({ sources: [{ blueprints: ["X", 3], missions: [{}], chance: 900, areas: [{ systems: "Pyro" }] }] }).sources[0];
  assert.deepEqual([odd.client, odd.chance, odd.areas, odd.blueprints], [null, 100, [{ systems: [], places: [] }], ["X"]]);
  assert.deepEqual(parseWanted(["Test Legs", 3, " "]), ["Test Legs"]);
  assert.deepEqual(parseWanted(undefined), []);
});

test("the wanted ones have a list of their own, until they are received", () => {
  const wanted = ["Test Rifle", "Gone Since", "test helmet \"rust\""];
  const view = blueprintView(ownedOn(sessions, "LIVE"), known, index, { wanted });
  assert.deepEqual(view.wanted.map((blueprint) => [blueprint.name, blueprint.sources.length]), [["Test Rifle", 1], ["Gone Since", 0]]);
  assert.deepEqual(view.missing.map((group) => [group.kind, group.blueprints.map((blueprint) => blueprint.name)]), [["Armor", ["Test Legs"]], ["Ship component", ["Test Cooler"]]]);
  assert.deepEqual(view.unknown.map((blueprint) => blueprint.name), ["Test Odd"], "kept for missions, none gives it");
  assert.deepEqual([view.wantedCount, view.missingCount, view.fromMissions, view.ownedFromMissions], [2, 2, 3, 0]);
});

test("the search and the place go through the missions", () => {
  const names = (filter) => {
    const view = blueprintView([], known, index, { wanted: ["Test Rifle"], ...filter });
    return [...view.wanted, ...view.missing.flatMap((group) => group.blueprints)].map((blueprint) => blueprint.name);
  };
  assert.deepEqual(names({ words: "guard duty" }), ["Test Rifle", "Test Legs"]);
  assert.deepEqual(names({ words: "test guild" }), ["Test Rifle", "Test Legs"]);
  assert.deepEqual(names({ words: "other company" }), ["Test Cooler"]);
  assert.deepEqual(names({ system: "Pyro" }), ["Test Rifle", "Test Legs", "Test Cooler"]);
  assert.deepEqual(names({ system: "Nyx" }), ["Test Cooler"]);
});

test("the missions in words", () => {
  assert.deepEqual(systemsOf(known.sources), ["Stanton", "Pyro", "Nyx"]);
  assert.equal(missionsText([rocky]), "2 MISSIONS · PYRO");
  assert.equal(missionsText([]), "NO KNOWN MISSION");
  assert.deepEqual(areaLines(anywhere.areas), [{ systems: "STANTON · NYX", text: "Anywhere" }, { systems: "PYRO", text: "Around Rocky" }]);
  assert.deepEqual(areaLines(rocky.areas), [{ systems: "PYRO", text: "Around Rocky and Icy" }]);
  assert.deepEqual(areaLines([]), [{ systems: "", text: "The game does not say where" }]);
  assert.deepEqual([oddsText(rocky), oddsText(anywhere), oddsText({ blueprints: ["a", "b"], chance: 25 })], ["GIVES 1 OF 2", "GIVES THIS ONE", "25 % · GIVES 1 OF 2"]);
  assert.match(sourceNote(rocky), /^Marked ◆/);
  assert.match(sourceNote({ missions: [mission("Patrol", { elsewhere: true })] }), /take them here/);
  assert.equal(sourceNote(anywhere), null);
  assert.deepEqual(needTexts(rocky.missions[1], "Test Guards"), ["Beginner · 1", "Test Guild: Veteran · 2,600"]);
  const others = [need("Test Guards", "Applicant", 0), need("Test Guards", "Junior", 350, { to: "Senior", kind: "Hauling" }), need(null, "Senior", 750, { to: "Senior" })];
  assert.deepEqual(needTexts({ needs: others }, "Test Guards"), ["Applicant", "Hauling: Junior to Senior · 350", "Senior only · 750"]);
});

test("those of scmdb.net are no longer to get, and stay apart from the received ones", () => {
  const raw = { branch: "LIVE", blueprints: [{ name: "Test Legs", kind: "Armor", missions: true }, { name: "Test Rifle", kind: "Personal weapon", missions: true }], imported: ["test legs", "Test Gone", "Test Rifle", 4] };
  const read = parseGameBlueprints(raw);
  assert.deepEqual(read.imported, ["test legs", "Test Gone", "Test Rifle"]);
  assert.deepEqual(parseGameBlueprints({ ...raw, branch: "PTU" }).imported, [], "SCMDB only knows LIVE");
  const owned = [{ name: "Test Rifle", at: "2026-12-13T20:00:00Z", mission: null }];
  const view = (words) => blueprintView(owned, read, blueprintIndex(read), { imported: read.imported, wanted: ["Test Legs"], words });
  assert.deepEqual(view("").imported, [{ name: "Test Gone", kind: null }, { name: "test legs", kind: "Armor" }]);
  assert.deepEqual([view("").missingCount, view("").wantedCount, view("").ownedFromMissions, view("").owned.length], [0, 0, 2, 1]);
  assert.deepEqual(view("armor").imported.map((one) => one.name), ["test legs"]);
});
