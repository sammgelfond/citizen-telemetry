import assert from "node:assert/strict";
import test from "node:test";

import { blueprintKey, blueprintView, ownedOn, parseGameBlueprints } from "../src/blueprints.ts";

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
  assert.deepEqual(parseGameBlueprints(null), { branches: [], branch: null, version: null, reading: false, blueprints: [] });
  assert.equal(blueprintKey("  Test  Helmet “Rust” "), blueprintKey("test helmet \"rust\""));
});

test("each blueprint received is shown once, on its own branch", () => {
  const live = ownedOn(sessions, "LIVE");
  assert.deepEqual(live.map((blueprint) => [blueprint.name, blueprint.mission]), [["Test Gift", null], ["Test Helmet “Rust”", "Patrol"]], "the first time, the newest first");
  assert.deepEqual(ownedOn(sessions, "PTU").map((blueprint) => blueprint.name), ["Test Rifle"]);
  assert.equal(ownedOn(sessions, null).length, 3);
});

test("still to get: what missions give and was not received, by kind", () => {
  const view = blueprintView(ownedOn(sessions, "LIVE"), game.blueprints);
  assert.deepEqual(view.owned.map((blueprint) => blueprint.kind), ["Clothing", "Armor"]);
  assert.deepEqual(view.missing, [
    { kind: "Armor", names: ["Test Legs"] },
    { kind: "Personal weapon", names: ["Test Rifle"] },
    { kind: "Ship component", names: ["Test Cooler"] },
    { kind: "Unheard of", names: ["Test Odd"] }
  ]);
  assert.deepEqual([view.missingCount, view.fromMissions, view.ownedFromMissions], [4, 5, 1], "a gift no mission gives is not counted");
  const found = blueprintView(ownedOn(sessions, "LIVE"), game.blueprints, "armor");
  assert.deepEqual([found.owned.length, found.missing.map((group) => group.kind), found.missingCount], [1, ["Armor"], 4], "the search leaves the counts");
  assert.deepEqual(blueprintView([], []).missing, []);
});
