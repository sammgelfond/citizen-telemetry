import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { blueprintIndex } from "../src/blueprints.ts";
import { amountText, bagOf, craftTimeText, effectAt, hasChoice, ownedRecipes, parseCrafting, planImport, qualityNote, readScmdbFile, recipeGroups, recipeText, spotsOf, tripFor } from "../src/crafting.ts";

// The answer the Rust tests expect of a made-up game (tools/crafting_cases.py).
const { recipes, places, lagrange } = JSON.parse(readFileSync(new URL("../../src-tauri/tests/data/crafting.json", import.meta.url), "utf8"));
const answer = { branch: "LIVE", reading: false, list: { craft: ["Test Drive", 4], have: ["Made-up Tin"] }, crafting: { recipes, places, lagrange } };
const data = parseCrafting(answer);
const recipe = (key) => data.recipes.get(key);
const index = blueprintIndex({ blueprints: [{ name: "Test Drive", kind: "Ship component", missions: true }, { name: "Test Legs", kind: "Armor", missions: true }], sources: [] });

test("the answer of the server is checked before use", () => {
  assert.deepEqual([...data.recipes.keys()], ["test drive", "test gun", "test legs"]);
  assert.deepEqual([data.list, data.places.length, data.lagrange.size], [{ craft: ["Test Drive"], have: ["Made-up Tin"] }, 3, 2]);
  assert.deepEqual([recipe("test legs").parts.length, recipe("test legs").parts[0].materials.length], [3, 2]);
  for (const nothing of [null, 3, {}, { crafting: null, list: 4 }, { crafting: { recipes: [{ name: "A" }, { parts: [] }, 3], places: [{ name: "B" }] } }]) {
    const empty = parseCrafting(nothing);
    assert.deepEqual([empty.recipes.size, empty.places.length, empty.list], [0, 0, { craft: [], have: [] }]);
  }
  const bad = parseCrafting({ crafting: { recipes: [{ name: "A", parts: [{ materials: [{ amount: 1 }], effects: [{ stat: "S", ranges: [] }, { stat: "S", ranges: [[1, 2]] }] }] }] } });
  assert.deepEqual([bad.recipes.get("a").parts[0].name, bad.recipes.get("a").parts[0].materials[0].name, bad.recipes.get("a").parts[0].effects], ["Part", "Unnamed material", []]);
});

test("one can craft what was received, imported, or is everyone's", () => {
  assert.deepEqual([...ownedRecipes(data, [])], ["test legs"]);
  assert.deepEqual([...ownedRecipes(data, ["TEST  drive", "Unheard of"])], ["test drive", "test legs"]);
});

test("recipes are found by name, kind and material", () => {
  const found = (words) => recipeGroups(data.recipes.values(), index, words).map(({ kind, recipes }) => [kind, recipes.map((one) => one.name)]);
  assert.deepEqual(found(""), [["Armor", ["Test Legs"]], ["Ship component", ["Test Drive"]], ["Other", ["Test Gun"]]]);
  assert.deepEqual(found("x2 ICE").flatMap(([, names]) => names), ["Test Legs", "Test Gun"]);
  assert.deepEqual(found("quantum"), [["Ship component", ["Test Drive"]]]);
  assert.deepEqual(found("nothing of it"), []);
});

test("the materials of the list are added up", () => {
  const bag = bagOf([recipe("test drive"), recipe("test legs"), recipe("test gun")]);
  assert.deepEqual(bag.map((line) => [line.name, amountText(line)]), [["X2 Ice", "1.04 SCU"], ["Made-up Tin", "0.37 SCU"], ["Test Gem", "× 5"]]);
  assert.deepEqual(bagOf([]), []);
  assert.deepEqual([hasChoice(recipe("test drive")), hasChoice(recipe("test legs"))], [false, true]);
  // Two parts of three are enough: the first two are counted.
  assert.deepEqual(bagOf([{ ...recipe("test legs"), pick: 1 }]).map((line) => line.name), ["Made-up Tin"]);
});

test("the trip has the fewest stops, without the traces", () => {
  const trip = (materials, system) => tripFor(data.places, data.lagrange, materials, system);
  const both = trip(["X2 Ice", "Made-up Tin"]);
  assert.deepEqual(both.stops.map((stop) => [stop.place, stop.rocks.map((rock) => `${rock.material} ${rock.how} ${rock.share}`)]), [
    ["Test Moon", ["Made-up Tin hand 100", "Made-up Tin ship 75", "X2 Ice ship 25"]]
  ]);
  assert.deepEqual(trip(["X2 Ice"]).stops.map((stop) => stop.place), ["Keeger Belt"]);
  const nyx = trip(["Made-up Tin", "X2 Ice", "Test Gem"], "Nyx");
  assert.deepEqual([nyx.stops.length, nyx.lagrange, nyx.left], [1, ["Made-up Tin"], ["Test Gem"]]);
  assert.deepEqual(trip([]), { stops: [], lagrange: [], left: [] });
  assert.deepEqual(spotsOf(data.places, "X2 Ice").map((spot) => [spot.place, spot.share]), [["Keeger Belt", 100], ["Test Moon", 25], ["Test Moon", 0], ["Test Moon's belt", 0]]);
});

test("the quality's effects are read between two ends", () => {
  const [solid] = recipe("test drive").parts[0].effects;
  assert.deepEqual([0, 250, 500, 750, 1000].map((quality) => effectAt(solid, quality).text), ["−20 %", "−10 %", "±0 %", "+10 %", "+20 %"]);
  assert.deepEqual([0, 500, 1000].map((quality) => effectAt(solid, quality).good), [false, null, true]);
  const [pips] = recipe("test drive").parts[1].effects;
  assert.deepEqual([0, 500, 1000].map((quality) => effectAt(pips, quality).text), ["−1", "±0", "+1"]);
  // A stat that is better when lower.
  const recoil = { stat: "Recoil Kick", adds: false, ranges: [[0, 1000, 1.2, 0.8]] };
  assert.deepEqual([effectAt(recoil, 0), effectAt(recoil, 1000)], [{ text: "+20 %", good: false }, { text: "−20 %", good: true }]);
  assert.deepEqual([qualityNote(recipe("test drive")).refused, qualityNote(recipe("test legs")).refused, qualityNote(recipe("test gun"))], [true, false, null]);
});

test("times and sizes in words", () => {
  assert.deepEqual([10, 60, 870, 3720, 7200, 0].map(craftTimeText), ["10 s", "1 min", "14 min 30 s", "1 h 02", "2 h", "0 s"]);
  assert.deepEqual([recipeText(recipe("test drive")), recipeText(recipe("test legs"))], ["Quantum drive · SIZE 2", ""]);
});

test("a file of scmdb.net says what is owned", () => {
  const csv = '\ufeffName,In-game Name,Materials,Default,Owned,Favorite\r\nTest Drive,,"Case: Tin, 1 SCU",no,yes,no\r\n"Test ""Site"" Legs",Test Legs,"two\nlines",yes,yes,no\r\nTest Gun,,,no,no,no\r\nGone Thing,,,no,yes,no\r\n';
  const owned = readScmdbFile("scmdb-fabricator-5.0.0-live-2026-12-27.csv", csv);
  assert.deepEqual(owned, [["Test Drive"], ["Test Legs", 'Test "Site" Legs'], ["Gone Thing"]]);
  const names = [...data.recipes.values()].map((one) => one.name);
  assert.deepEqual(planImport(owned, names, new Set(["test drive"])), { owned: 3, added: ["Test Legs"], known: 1, unknown: ["Gone Thing"] });

  const json = JSON.stringify({ version: 5, blueprints: [{ tag: "a", name: "test gun", completed: true }, { name: "Test Gun", completed: true }, { name: "Test Drive", completed: false }, { completed: true }] });
  assert.deepEqual(planImport(readScmdbFile("scmdb.json", json), names, new Set()), { owned: 1, added: ["Test Gun"], known: 0, unknown: [] });

  for (const [name, content, says] of [["a-ptu-1.csv", csv, /LIVE/], ["a.json", "{", /damaged/], ["a.json", '{"missions": []}', /no blueprint/], ["a.csv", "a,b\n1,2", /not a file/], ["a.csv", "", /not a file/]]) {
    assert.throws(() => readScmdbFile(name, content), says);
  }
});
