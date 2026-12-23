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
  progressText,
  recentEnd,
  rewardNames,
  rewardTitle,
  timeLeft,
  WANTED_NEWS_MS,
  wantedFrom,
  wantedNews,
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

const blueprint = (name, extra = {}) => ({ name, received: false, wanted: false, ...extra });
const reward = (blueprints, extra = {}) => ({ client: "Testers", chance: 100, blueprints, ...extra });

test("the blueprints a mission can give, null until they are known", () => {
  const read = (rewards) => parseMissions({ missions: [mission("a", { rewards })] }).missions[0].rewards;
  assert.equal(read(undefined), null);
  assert.deepEqual(read([]), []);
  assert.deepEqual(read([null, { blueprints: [] }, { chance: 500, blueprints: [{ name: "Test Legs", wanted: true }, { name: " " }, 4] }]), [
    reward([blueprint("Test Legs", { wanted: true })], { client: null })
  ]);
});

test("the wanted blueprints are named first, else one still to get", () => {
  const [legs, arms, cooler] = [blueprint("Legs", { received: true }), blueprint("Arms"), blueprint("Cooler", { wanted: true })];
  assert.deepEqual(rewardNames(reward([legs, arms, cooler])), { first: [cooler], others: [legs, arms] });
  assert.deepEqual(rewardNames(reward([legs, arms])), { first: [arms], others: [legs] });
  assert.deepEqual(rewardNames(reward([legs])), { first: [legs], others: [] });
  assert.equal(rewardTitle(reward([legs, arms])), "CAN GIVE ONE OF THESE 2 BLUEPRINTS");
  assert.equal(rewardTitle(reward([legs], { chance: 50 })), "CAN GIVE THIS BLUEPRINT · 50 %");
  assert.deepEqual(wantedFrom({ rewards: [reward([cooler]), reward([legs, cooler])] }), ["Cooler"]);
  assert.deepEqual(wantedFrom({ rewards: null }), []);
});

test("a mission just accepted that can give a wanted blueprint is told once", () => {
  const at = Date.parse("2030-01-01T10:00:00.000Z");
  const state = (missions, extra = {}) => parseMissions({ available: true, missions, ...extra });
  const wanted = [reward([blueprint("Cooler", { wanted: true }), blueprint("Arms")])];
  const checked = new Set();
  // The game's files are still being read.
  assert.deepEqual(wantedNews(state([mission("a")]), checked, at), []);
  const told = wantedNews(state([mission("a", { title: "Find it <EM4>[BP]</EM4>", rewards: wanted })]), checked, at + 20_000);
  assert.deepEqual(told, [{ id: "a", received: false, title: "Find it [BP] can give a blueprint you want: Cooler", detail: "TESTERS · ONE OF 2 BLUEPRINTS" }]);
  assert.deepEqual(wantedNews(state([mission("a", { rewards: wanted })]), checked, at + 21_000), []);

  // Ticked after it was accepted, accepted before the app opened, ended, or the game closed: nothing.
  assert.deepEqual(wantedNews(state([mission("b", { rewards: [reward([blueprint("Cooler")])] })]), checked, at), []);
  assert.deepEqual(wantedNews(state([mission("b", { rewards: wanted })]), checked, at), []);
  assert.deepEqual(wantedNews(state([mission("c", { rewards: wanted })]), checked, at + WANTED_NEWS_MS + 1), []);
  assert.deepEqual(wantedNews(state([mission("d", { rewards: wanted, acceptedAt: null })]), checked, at), []);
  assert.deepEqual(wantedNews(state([mission("e", { rewards: wanted, state: "completed" })]), checked, at), []);
  assert.deepEqual(wantedNews(state([mission("f", { rewards: wanted })], { gameClosed: true }), checked, at), []);

  const two = [reward([blueprint("Cooler", { wanted: true }), blueprint("Arms", { wanted: true })], { client: null, chance: 50 })];
  assert.deepEqual(wantedNews(state([mission("g", { rewards: two })]), checked, at)[0], {
    id: "g", received: false, title: "Contract g can give 2 blueprints you want: Cooler, Arms", detail: "ONE OF 2 BLUEPRINTS · 50 % CHANCE"
  });
});

test("a wanted blueprint just received is told once, even with the game closed", () => {
  const at = "2030-01-01T10:00:00.000Z";
  const now = Date.parse(at) + 2000;
  const got = (name, extra = {}) => ({ name, at, mission: "Kill Order", wanted: true, ...extra });
  const state = (received, extra = {}) => parseMissions({ available: true, missions: [], received, ...extra });
  assert.deepEqual(state([null, { name: "no time" }, got("Cooler", { mission: " " })], { wantedLeft: -1 }), {
    ...NO_MISSIONS, available: true, received: [got("Cooler", { mission: null })]
  });
  const checked = new Set();
  const [first, ...more] = wantedNews(state([got("Arms", { wanted: false }), got("Cooler")], { wantedLeft: 2, gameClosed: true }), checked, now);
  assert.deepEqual([first.received, first.title, first.detail], [true, "Blueprint received: Cooler", "FROM KILL ORDER · NO LONGER IN WANTED · 2 STILL WANTED"]);
  assert.deepEqual(more, []);
  assert.deepEqual(wantedNews(state([got("Arms"), got("Cooler")]), checked, now), []);
  assert.equal(wantedNews(state([got("Legs", { mission: null })]), checked, now)[0].detail, "NO LONGER IN WANTED · NONE LEFT TO GET");
  assert.deepEqual(wantedNews(state([got("Rifle")]), checked, now + WANTED_NEWS_MS), []);
});

test("game identifiers are made readable", () => {
  assert.equal(words("WaveAttack"), "Wave Attack");
  assert.equal(words("Navy.Baramsco"), "Navy · Baramsco");
  assert.equal(words("FoxwellEnforcement"), "Foxwell Enforcement");
  assert.equal(words(null), null);
  assert.equal(missionKind(mission("a")), "Wave Attack · Test Guild · North");
  assert.equal(missionKind(mission("a", { type: null, organization: null })), "");
});

test("the game's colour marks are never shown", () => {
  const marked = { title: "Clear the Board <EM4>[175 Rep] [BP]</EM4>", objective: "Go to <EM2>Levski</EM2>", giver: "<EM4></EM4>", objectives: [{ text: "Go to <EM2>Levski</EM2>" }] };
  const [read] = parseMissions({ missions: [mission("a", marked)] }).missions;
  assert.deepEqual([read.title, read.objective, read.giver, read.objectives[0].text], ["Clear the Board [175 Rep] [BP]", "Go to Levski", null, "Go to Levski"]);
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

test("the game's tracked contract brings its giver, progress and time limit", () => {
  const state = parseMissions({
    available: true,
    trackedId: "tracked-1",
    trackedBy: "game",
    missions: [
      mission("tracked-1", {
        type: null,
        organization: null,
        tracked: true,
        giver: "Made-up Enforcement",
        progress: { done: 1, total: 4 },
        endsAt: "2030-01-01T12:00:00.000Z"
      })
    ]
  });
  assert.equal(state.trackedBy, "game");
  const [focus] = state.missions;
  assert.equal(missionKind(focus), "Made-up Enforcement");
  assert.equal(progressText(focus), "1 / 4 OBJECTIVES DONE");
  const noon = Date.parse("2030-01-01T12:00:00.000Z");
  assert.equal(timeLeft(focus.endsAt, noon - 72 * 60_000), "ENDS IN 1 H 12 MIN");
  assert.equal(timeLeft(focus.endsAt, noon - 4.5 * 60_000), "ENDS IN 4 MIN");
  assert.equal(timeLeft(focus.endsAt, noon - (53 * 60 + 30) * 60_000), "ENDS IN 2 D 5 H");
  assert.equal(timeLeft(focus.endsAt, noon - 20_000), "ENDS IN UNDER A MINUTE");
  assert.equal(timeLeft(focus.endsAt, noon), null);
  assert.equal(timeLeft(null, noon), null);
});

test("LIVE (no tracked contract) shows exactly as before", () => {
  const state = parseMissions({ available: true, trackedId: null, missions: [mission("a")] });
  assert.equal(state.trackedBy, "log");
  const [only] = state.missions;
  assert.equal(only.giver, null);
  assert.equal(progressText(only), null);
  assert.equal(timeLeft(only.endsAt, Date.now()), null);
  for (const progress of [{ done: 1, total: 0 }, { done: "1", total: 4 }, { done: -1, total: 4 }, null]) {
    assert.equal(parseMissions({ available: true, missions: [mission("b", { progress })] }).missions[0].progress, null);
  }
});
