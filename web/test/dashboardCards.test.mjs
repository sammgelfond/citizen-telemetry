import assert from "node:assert/strict";
import test from "node:test";

import { cardProblem, worst } from "../src/cardProblems.ts";
import { CARD_CATALOG, PRESETS, addedSize, cardsFor, cleanCard, LAYOUT_FORMAT, presetLayout, presetsFor, presetShown, readLayoutFile, sameLayout, shapeCard } from "../src/dashboardCards.ts";
import { FOOT_CARDS } from "../src/dashboardViews.ts";
import { clampItem, findFreeSpot, hasOverlap, isGridItem, placeItem, portraitGrid } from "../src/gridLayout.ts";
import * as server from "./server.mjs";

test("the cards and their looks are the server's", () => {
  assert.deepEqual(Object.keys(CARD_CATALOG).sort(), server.list("settings", "CARDS").sort());
  assert.deepEqual([...FOOT_CARDS], server.list("settings", "FOOT_CARDS"));
  const looks = Object.entries(CARD_CATALOG).flatMap(([id, card]) => (card.looks ?? []).slice(1).map((look) => `${id}:${look.id}`));
  assert.deepEqual(looks.sort(), server.list("settings", "LOOKS").sort());
  for (const card of Object.values(CARD_CATALOG)) assert.equal(card.looks?.[0].id ?? null, null, "the usual look is not saved");
});

test("the ready-made layouts hold: no overlap, no card too small, nothing out of its view", () => {
  for (const [style, view] of ["original", "bridge"].flatMap((style) => ["ship", "foot"].map((view) => [style, view]))) {
    for (const [name, { grid }] of Object.entries(presetsFor(style)[view])) {
      assert.equal(hasOverlap(grid), false, name);
      for (const item of grid) {
        assert.ok(isGridItem(item) && cardsFor(view).includes(item.id), `${name} ${item.id}`);
        assert.deepEqual(cleanCard(clampItem(item, CARD_CATALOG)), item, `${name} ${item.id}`);
      }
    }
  }
});

test("a preset is recognized until the player changes something", () => {
  const combat = presetLayout("ship", "COMBAT");
  combat.grid.reverse();
  assert.equal(presetShown("ship", combat, null), "COMBAT");
  assert.equal(presetShown("ship", { ...combat, fit: false }, null), null);
  const [first, ...rest] = combat.grid;
  const own = { grid: [shapeCard(first, { title: false }), ...rest], fit: true };
  assert.equal(presetShown("ship", own, null), null);
  assert.equal(presetShown("ship", own, own), "MINE");
  assert.ok(sameLayout(presetLayout("ship", "COMBAT"), combat), "a preset is a copy");
});

test("looks and titles: only what differs from the usual is kept, and moving a card keeps it", () => {
  const fuel = { id: "fuel", x: 0, y: 0, w: 3, h: 6 };
  const bars = shapeCard(shapeCard(fuel, { look: "bars" }), { title: false });
  assert.deepEqual(bars, { ...fuel, look: "bars", title: false });
  assert.deepEqual(shapeCard(shapeCard(bars, { look: null }), { title: true }), fuel);
  assert.deepEqual(cleanCard({ ...fuel, look: "number", title: true, other: 1 }), fuel);
  const [moved, pushed] = placeItem([bars, { ...bars, id: "vitals", y: 6 }], { ...bars, y: 3 }, CARD_CATALOG);
  assert.equal(`${moved.look} ${moved.title} ${pushed.look} ${pushed.title}`, "bars false bars false");
  assert.equal(portraitGrid([bars])[0].look, "bars");
});

test("every card can be added", () => {
  for (const view of ["ship", "foot"]) {
    for (const id of cardsFor(view)) {
      const { w, h } = addedSize(id, view);
      const item = findFreeSpot(PRESETS[view].STANDARD.grid.filter((other) => other.id !== id), id, w, h);
      assert.deepEqual(clampItem(item, CARD_CATALOG), item, id);
    }
  }
  assert.deepEqual({ ...addedSize("speed", "ship") }, { w: 2, h: 4 });
  assert.equal(addedSize("missions", "foot").w, 6);
});

test("the frame of a card: orange, red, or nothing", () => {
  const I = "vehicle.state.flight.instruments.";
  assert.equal(worst(null, "warn", "bad"), "bad");
  for (const card of Object.keys(CARD_CATALOG)) assert.equal(cardProblem(card, {}), null, `${card}: no value, no problem`);
  assert.equal(cardProblem("fuel", { [`${I}hydrogen_fuel`]: 0.2, [`${I}quantum_fuel`]: 0.9 }), "warn");
  assert.equal(cardProblem("fuel", { [`${I}hydrogen_fuel`]: 0.05 }), "bad");
  assert.equal(cardProblem("flight", { [`${I}g_meter.current`]: -10 }), "warn");
  assert.equal(cardProblem("flight", { [`${I}boost.critical`]: true }), "bad");
  assert.equal(cardProblem("systems", { "vehicle.state.annunciators.prox": "ANNUNCIATOR_STATE_MINOR_ON" }), "warn");
  assert.equal(cardProblem("ship", { "vehicle.state.annunciators.misl": "ANNUNCIATOR_STATE_MAJOR_FLASHING" }), "bad");
  assert.equal(cardProblem("vitals", { "actor.vitals.oxygen.current": 20, "actor.vitals.oxygen.max": 100 }), "warn");
  assert.equal(cardProblem("weapons", {}, "warn"), "warn");

  const shields = { "vehicle.state.shields.faces.0": 0.9, "vehicle.state.shields.faces.1": 0.1 };
  assert.equal(cardProblem("ship_shields", shields), "bad");
  assert.equal(cardProblem("ship_shields", { ...shields, "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION" }), null);
  assert.equal(cardProblem("ship_shields", { ...shields, "vehicle.state.shields.level": 0.5 }, null, "ship"), "warn", "the ring is not shown");
  assert.equal(cardProblem("shields", { ...shields, "vehicle.state.power.shield_generators": false }), null);
  assert.equal(cardProblem("ship_shields", { "vehicle.state.health": 0 }), null, "0 is what the game sends when it does not say");
  assert.equal(cardProblem("ship_shields", { "vehicle.state.health": 0.5 }), "warn");
});

test("a layout file gives its layout back, for its own view only", () => {
  assert.equal(server.text("settings", "LAYOUT_FORMAT"), LAYOUT_FORMAT);
  for (const view of ["ship", "foot"]) {
    for (const [name, { grid, fit }] of Object.entries(PRESETS[view])) {
      const file = JSON.stringify({ format: LAYOUT_FORMAT, version: 1, view, fit, cards: grid });
      const read = readLayoutFile(file, view);
      assert.ok("layout" in read && sameLayout(read.layout, PRESETS[view][name]), name);
      assert.match(readLayoutFile(file, view === "ship" ? "foot" : "ship").error, view === "ship" ? /FOR SHIP/ : /FOR ON FOOT/);
    }
  }
});

test("a file that is not a sound layout is refused, and says why", () => {
  const card = { id: "flight", x: 0, y: 0, w: 6, h: 10 };
  const error = (change) => readLayoutFile(JSON.stringify({ format: LAYOUT_FORMAT, version: 1, view: "ship", fit: true, cards: [card], ...change }), "ship").error;
  assert.equal(error({}), undefined);
  for (const text of ["", "null", "[]", "{", '"x"']) assert.match(readLayoutFile(text, "ship").error, /NOT A DASHBOARD LAYOUT/);
  assert.match(error({ format: "citizen-telemetry-cockpit-panel" }), /COCKPIT PANEL/);
  assert.match(error({ format: "citizen-telemetry-hud" }), /IS A HUD/);
  assert.match(error({ version: 2 }), /NEWER/);
  assert.match(error({ cards: [{ ...card, id: "from_later" }] }), /NEWER/);
  for (const cards of [undefined, [], [null], [{ ...card, x: 9 }], [card, card], [card, { ...card, id: "fuel" }]]) {
    assert.match(error({ cards }), /DAMAGED/, JSON.stringify(cards));
  }
  assert.match(error({ view: "sea" }), /DAMAGED/);
});
