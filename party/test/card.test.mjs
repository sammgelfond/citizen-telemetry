import assert from "node:assert/strict";
import test from "node:test";

import { MAX_MESSAGE, MAX_NAME, checked } from "../src/card.mjs";

const CARD = {
  name: "Kestrel", ship: { class: "TEST_Hauler", name: "Hauler" }, posture: "seated", role: "pilot", mode: "SCM",
  shields: 84, hull: 98, health: 100, food: 64, water: 23, faces: [92, null, 77, 86], place: ["Stanton", "Hurston"], pos: { x: 12850457, y: -5, z: 0, at: 1797876858087 },
  injuries: [{ part: "left-arm", tier: 3 }, { part: "right-leg", tier: 1 }],
  jump: { phase: "traveling", to: "Seraphim Station", eta: 102 }, mission: { title: "Made-up Patrol", done: 1, total: 3 }
};

test("a whole card goes through as it is", () => {
  assert.deepEqual(checked(CARD), CARD);
  assert.deepEqual(checked({ name: "Kestrel" }), { name: "Kestrel" }, "nothing shared but the name");
});

test("a player who is not playing says so", () => {
  assert.deepEqual(checked({ name: "Kestrel", game: "menu" }), { name: "Kestrel", game: "menu" });
  assert.deepEqual(checked({ name: "Kestrel", game: "chess" }), { name: "Kestrel" });
});

test("what is not known or not right is left out", () => {
  const card = checked({ ...CARD, uec: 5, ship: { name: "No class" }, posture: "flying", hull: 101, health: -1, food: "64", water: 1.5, faces: Array(9).fill(1), place: [5, " "], pos: { x: 1, y: 2, z: 3, at: 4 }, injuries: [{ part: "tail", tier: 1 }, { part: "head", tier: 4 }, null], jump: { phase: "off" }, mission: { done: 1 }, mode: {} });
  assert.deepEqual(card, { name: "Kestrel", role: "pilot", shields: 84 });
  for (const wrong of [null, [], "x", 5, {}, { name: " " }, { name: 5 }, { name: "\u202e\u200b" }]) assert.equal(checked(wrong), null);
});

test("a position is whole kilometres, in a system", () => {
  const pos = { x: 1, y: 2, z: 3, at: 4 };
  const kept = (change) => checked({ name: "A", place: ["Nyx"], pos: { ...pos, ...change } }).pos;
  assert.deepEqual(kept({ secret: 5 }), pos);
  for (const wrong of [{ x: 1.5 }, { y: "2" }, { z: 1e12 }, { at: null }]) assert.equal(kept(wrong), undefined);
});

test("one injury for each part of the body", () => {
  const injuries = [{ part: "torso", tier: 2, at: "now" }, { part: "torso", tier: 1 }, { part: "head", tier: 3 }];
  assert.deepEqual(checked({ name: "A", injuries }).injuries, [{ part: "head", tier: 3 }, { part: "torso", tier: 2 }]);
});

test("texts are one short line", () => {
  const card = checked({ name: `A\nB\u202e${"é".repeat(50)}`, place: Array(20).fill("x".repeat(500)) });
  assert.equal([...card.name].length, MAX_NAME);
  assert.ok(card.name.startsWith("ABé"));
  assert.equal(card.place.length, 6);
  assert.ok(card.place.every((step) => step.length === 120));
});

test("a card kept beside its connection fits in Cloudflare's 16 KB", () => {
  const wide = "🚀".repeat(200);
  const card = checked({ ...CARD, name: wide, mode: wide, ship: { class: wide, name: wide }, place: Array(6).fill(wide), jump: { phase: "aligning", to: wide }, mission: { title: wide } });
  assert.ok(new TextEncoder().encode(JSON.stringify(card)).length < 15_000);
  assert.ok(JSON.stringify(CARD).length < MAX_MESSAGE / 4);
});

test("the distance left in a jump is passed on, when there is one", () => {
  const jump = (distance) => checked({ name: "A", jump: { phase: "traveling", to: "ArcCorp", eta: 40, distance } }).jump;
  assert.equal(jump(12401).distance, 12401);
  for (const wrong of [undefined, null, -1, 0.5, "9", 1e12]) assert.ok(!("distance" in jump(wrong)), String(wrong));
});
