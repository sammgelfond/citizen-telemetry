import assert from "node:assert/strict";
import test from "node:test";

import { NO_CARD_DATA } from "../src/cards.ts";
import {
  NO_MISSIONS,
  END_BANNER_MS,
  missionFocus,
  missionKind,
  missionTitle,
  parseMissions,
  recentEnd,
  words
} from "../src/missions.ts";

// Made-up missions, in the shape mission_log.py sends.
const mission = (id, extra = {}) => ({
  id,
  title: `Contract ${id}`,
  contract: `Test_Contract_${id}_0`,
  type: "WaveAttack",
  organization: "TestGuild.North",
  state: "active",
  tracked: false,
  acceptedAt: "2030-01-01T10:00:00.000Z",
  endedAt: null,
  objective: null,
  objectives: [],
  ...extra
});

test("a state message without missions, or a broken one, gives no mission", () => {
  assert.deepEqual(parseMissions(undefined), NO_MISSIONS);
  assert.deepEqual(parseMissions("nope"), NO_MISSIONS);
  const parsed = parseMissions({ available: true, missions: [null, { title: "no id" }, mission("a", { state: "weird", objectives: [{ text: "" }, { text: "Go", state: "completed" }] })] });
  assert.equal(parsed.available, true);
  assert.equal(parsed.missions.length, 1);
  assert.equal(parsed.missions[0].state, "ended");
  assert.deepEqual(parsed.missions[0].objectives, [{ text: "Go", state: "completed" }]);
});

test("a mission keeps its brief as plain text, and an empty one is no brief", () => {
  const parsed = parseMissions({ available: true, missions: [mission("a", { description: "Line one\n\nNear [Location]." }), mission("b", { description: "  " }), mission("c")] });
  assert.equal(parsed.missions[0].description, "Line one\n\nNear [Location].");
  assert.equal(parsed.missions[1].description, null);
  assert.equal(parsed.missions[2].description, null);
});

test("the cockpit's empty card data has no mission, like NO_MISSIONS", () => {
  assert.deepEqual(NO_CARD_DATA.missions, NO_MISSIONS);
});

test("game identifiers are made readable", () => {
  assert.equal(words("WaveAttack"), "Wave Attack");
  assert.equal(words("Navy.Baramsco"), "Navy · Baramsco");
  assert.equal(words("FoxwellEnforcement"), "Foxwell Enforcement");
  assert.equal(words(null), null);
  assert.equal(missionKind(mission("a")), "Wave Attack · Test Guild · North");
  assert.equal(missionKind(mission("a", { type: null, organization: null })), "");
});

test("a mission without a title shows its contract, readable", () => {
  assert.equal(missionTitle(mission("a")), "Contract a");
  assert.equal(missionTitle(mission("a", { title: null, contract: "TestGuild_DefendShip_H_0" })), "Test Guild Defend Ship H");
  assert.equal(missionTitle(mission("a", { title: null, contract: null })), "UNKNOWN CONTRACT");
});

test("the tracked mission is the big one, else the newest active one", () => {
  const state = parseMissions({
    available: true,
    missions: [
      mission("a"),
      mission("b", { tracked: true }),
      mission("c"),
      mission("d", { state: "completed", endedAt: "2030-01-01T10:05:00.000Z" }),
      mission("e", { state: "failed" }),
      mission("f", { state: "abandoned" }),
      mission("g", { state: "completed" })
    ]
  });
  const view = missionFocus(state);
  assert.equal(view.focus?.id, "b");
  assert.deepEqual(view.others.map((m) => m.id), ["a", "c"]);
  assert.deepEqual(view.recent.map((m) => m.id), ["d", "e", "f"]);
  const untracked = missionFocus(parseMissions({ missions: [mission("a"), mission("c")] }));
  assert.equal(untracked.focus?.id, "c");
  assert.equal(missionFocus(NO_MISSIONS).focus, null);
});

test("the end banner shows for a while after the newest mission ended", () => {
  const endedAt = "2030-01-01T10:05:00.000Z";
  const state = parseMissions({ missions: [mission("a"), mission("d", { state: "failed", endedAt })] });
  const at = Date.parse(endedAt);
  assert.equal(recentEnd(state, at + 1000)?.id, "d");
  assert.equal(recentEnd(state, at - 30_000)?.id, "d", "a phone clock a little behind");
  assert.equal(recentEnd(state, at + END_BANNER_MS + 1), null);
  assert.equal(recentEnd(parseMissions({ missions: [mission("a")] }), at), null);
});
