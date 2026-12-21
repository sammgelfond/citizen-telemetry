import assert from "node:assert/strict";
import test from "node:test";

import { checked } from "../src/card.mjs";
import { MAX_TEAMS, MAX_TEAM_NAME, arrived, changed, departed, leaderOf, noTeams } from "../src/teams.mjs";

const id = (number) => number.toString(16).padStart(12, "0");
const [A, B, C] = [id(1), id(2), id(3)];
const here = [A, B, C];
const start = () => here.reduce((teams, one) => arrived(teams, one, here), noTeams());
/** One change after the other, all by the leader. */
const after = (teams, ...changes) => changes.reduce((now, change) => changed(now, change, A, here), teams);
const alpha = { do: "add", name: "Alpha 1" };
const bravo = { do: "add", name: "Bravo 1" };

test("the first one there leads, then the next, and leads again when back", () => {
  assert.equal(leaderOf(start(), here), A);
  assert.equal(leaderOf(start(), [C, B]), B);
  assert.equal(arrived(start(), A, here).order[0], A);
  const left = arrived(departed(start(), A), A, here);
  assert.deepEqual(left.order, [B, C, A], "who pressed LEAVE comes back last");
  assert.equal(leaderOf(noTeams(), []), null);
});

test("the leader makes, names, fills and removes the teams", () => {
  const teams = after(start(), alpha, bravo, { do: "move", who: B, team: 1 }, { do: "rename", team: 1, name: " Miners\n" });
  assert.deepEqual([teams.list, teams.places], [[{ id: 0, name: "Alpha 1" }, { id: 1, name: "Miners" }], { [B]: 1 }]);
  const gone = after(teams, { do: "remove", team: 1 });
  assert.deepEqual([gone.list, gone.places], [[{ id: 0, name: "Alpha 1" }], {}]);
  assert.deepEqual(after(gone, bravo).list[1], { id: 1, name: "Bravo 1" }, "its number is free again");
  assert.deepEqual(after(teams, { do: "move", who: B, team: null }).places, {});
});

test("everyone picks their own team, and changes nothing else", () => {
  const teams = after(start(), alpha, bravo);
  assert.deepEqual(changed(changed(teams, { do: "pick", team: 0 }, B, here), { do: "pick", team: 1 }, B, here).places, { [B]: 1 });
  assert.deepEqual(changed(changed(teams, { do: "pick", team: 0 }, B, here), { do: "pick", team: null }, B, here).places, {});
  for (const change of [alpha, { do: "rename", team: 0, name: "X" }, { do: "remove", team: 0 }, { do: "move", who: C, team: 0 }]) {
    assert.equal(changed(teams, change, B, here), null, change.do);
  }
});

test("what means nothing changes nothing", () => {
  const teams = after(start(), alpha);
  const wrong = [
    { do: "pick", team: 5 }, { do: "pick" }, { do: "move", who: "x", team: 0 }, { do: "move", who: id(9), team: 0 }, { do: "add", name: " \u202e" }, { do: "add" },
    { do: "rename", team: 5, name: "X" }, { do: "rename", team: 0, name: 5 }, { do: "remove", team: "0" }, { do: "restore", teams }, { do: "toString" }, {}
  ];
  for (const change of wrong) assert.equal(changed(teams, change, A, here), null, JSON.stringify(change));
  const full = after(start(), ...Array(MAX_TEAMS).fill(alpha));
  assert.equal(new Set(full.list.map((team) => team.id)).size, MAX_TEAMS);
  assert.equal(changed(full, alpha, A, here), null);
  assert.equal([...after(start(), { do: "add", name: "é".repeat(50) }).list[0].name].length, MAX_TEAM_NAME);
});

test("a party started again takes what a member remembers, checked", () => {
  const before = after(start(), alpha, { do: "move", who: B, team: 0 });
  const reborn = { ...arrived(noTeams(), B, [B]), reborn: true };
  assert.deepEqual(changed(reborn, { do: "restore", teams: before }, B, [B]), before);
  const bad = { list: [null, { id: 9, name: "X" }, { id: 1, name: "One" }, { id: 1, name: "Two" }], order: ["x", 5, C], places: { [C]: 1, [B]: 7, x: 1 } };
  assert.deepEqual(changed(reborn, { do: "restore", teams: bad }, B, [B]), { list: [{ id: 1, name: "One" }], order: [C, B], places: { [C]: 1 } });
  for (const nothing of [undefined, null, 5, {}, { list: 5, order: [] }]) assert.equal(changed(reborn, { do: "restore", teams: nothing }, B, [B]), null);
});

test("those cut off are remembered, within limits, and all of it fits beside a connection", () => {
  let teams = after(start(), ...Array(MAX_TEAMS).fill({ do: "add", name: "🚀".repeat(30) }));
  teams = after(teams, { do: "move", who: B, team: 0 });
  for (let number = 10; number < 100; number += 1) teams = arrived(teams, id(number), [A, id(number)]);
  assert.deepEqual([teams.order.length, teams.order[0], teams.places], [32, A, {}]);
  const wide = "🚀".repeat(200);
  const card = checked({ name: wide, mode: wide, ship: { class: wide, name: wide }, place: Array(6).fill(wide), jump: { phase: "aligning", to: wide }, mission: { title: wide } });
  const places = Object.fromEntries(teams.order.map((one) => [one, 7]));
  assert.ok(new TextEncoder().encode(JSON.stringify({ card, teams: { ...teams, places } })).length < 15_000);
});
