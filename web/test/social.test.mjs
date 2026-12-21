import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MAX_MEMBERS, MAX_NAME, clockText, codeText, jumpView, levels, makerName, memberColours, onMyMission, parseSocialStatus, problemOf, seatText, silentText, togetherText } from "../src/social.ts";

const pilot = { name: "Nova_77", ship: { class: "TEST_Hauler", name: "Hauler" }, posture: "seated", role: "pilot", mode: "SCM", shields: 60, hull: 29, place: ["Stanton", "Hurston"], mission: { title: "Patrol", done: 1, total: 3 } };

test("a line of news says the time on this PC", () => {
  assert.equal(clockText(new Date(2026, 11, 21, 9, 5, 59).getTime()), "09:05");
});

test("the state says only how many, never who", () => {
  assert.deepEqual(parseSocialStatus({ revision: 4, members: 2 }), { revision: 4, members: 2 });
  assert.deepEqual(parseSocialStatus({ revision: 0, members: null }), { revision: 0, members: null });
  assert.equal(parseSocialStatus(undefined), null);
});

const shown = (card) => levels(card).map(({ label, tone }) => `${label} ${tone}`);

test("a member's card", () => {
  assert.equal(seatText(pilot), "PILOT · SCM");
  assert.deepEqual(shown(pilot), ["SHIELDS good", "HULL danger"]);
  assert.equal(makerName("DRAK_Marauder"), "Drake Interplanetary");
  assert.equal(makerName("TEST_Hauler"), "");
  // Only the name is shared.
  const hidden = { name: "Moth" };
  assert.deepEqual([seatText(hidden), levels(hidden), jumpView(hidden, 0, 0), problemOf(hidden)], ["", [], null, null]);
});

test("food and water show on foot, and in a ship once they are low", () => {
  const needs = { health: 90, food: 64, water: 23 };
  assert.deepEqual(shown({ name: "Moth", posture: "foot", ...needs }), ["HEALTH good", "FOOD good", "WATER caution"]);
  assert.deepEqual(shown({ name: "Moth", posture: "seated", ...needs }), ["HEALTH good", "WATER caution"]);
});

test("the most serious problem comes first", () => {
  const first = (card) => problemOf({ name: "Tom", ...card })?.label;
  assert.equal(first({ hull: 41, health: 90 }), "HULL");
  assert.equal(first({ hull: 41, health: 20 }), "HEALTH");
  assert.equal(first({ shields: 45 }), undefined, "shields come back");
  assert.deepEqual([first({ shields: 0, mode: "SCM" }), first({ shields: 0, mode: "NAV" })], ["SHIELDS", undefined]);
});

test("a jump counts down between two cards", () => {
  const card = { ...pilot, jump: { phase: "traveling", to: "Seraphim Station", eta: 102 } };
  assert.deepEqual(jumpView(card, 1000, 3000), { text: "Jumping to Seraphim Station", left: "1 min 40 s" });
  assert.equal(jumpView(card, 0, 500_000).left, "0 s");
  assert.equal(jumpView({ ...pilot, jump: { phase: "cooldown", to: null, eta: null } }, 0, 0), null);
});

test("who is on the same mission", () => {
  const members = [{ id: "a", seen: 0, card: pilot }, { id: "b", seen: 0, card: { name: "Moth" } }];
  assert.equal(onMyMission({ name: "Kestrel", mission: { title: "Patrol", done: 0, total: 3 } }, members), 1);
  assert.equal(onMyMission({ name: "Kestrel" }, members), 0);
});

test("times and the code", () => {
  assert.equal(codeText("K7QM4RXW2P"), "K7QM 4RXW 2P");
  assert.equal(silentText(0, 59_000), null);
  assert.equal(silentText(0, 125_000), "NO NEWS FOR 2 MIN");
  assert.equal(togetherText(0, 14 * 60_000), "14 min");
  assert.equal(togetherText(0, 65 * 60_000), "1 h 05");
});

test("every member has a colour of their own, and keeps it", () => {
  const ids = Array.from({ length: MAX_MEMBERS - 1 }, (_, index) => `member${index}`);
  const colours = memberColours(ids);
  assert.equal(new Set(Object.values(colours)).size, ids.length);
  assert.equal(memberColours(ids.slice(0, 1))[ids[0]], colours[ids[0]]);
});

test("the limits are the app's", () => {
  const rust = readFileSync(new URL("../../src-tauri/src/party.rs", import.meta.url), "utf8");
  assert.ok(rust.includes(`const MAX_NAME: usize = ${MAX_NAME};`) && rust.includes(`const MAX_MEMBERS: usize = ${MAX_MEMBERS};`));
});
