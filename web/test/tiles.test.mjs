import assert from "node:assert/strict";
import test from "node:test";
import { isHudCard } from "../src/cards.ts";

import { newButton, withControl, withType } from "../src/cockpit.ts";
import { TEMPLATES } from "../src/templates.ts";
import { canBeTile, guessTile, iconPaths, TILE_ICONS, tileDetail, withTiles } from "../src/tiles.ts";

const GEAR = "vehicle.state.flight.state.gear";
const LANDED = "vehicle.state.flight.state.is_landed";
const key = (code, label = code) => ({ code, label, ctrl: false, shift: false, alt: false });
const format = (value) => String(value);

test("tiles: a new button is a classic one, as the app's own defaults", () => {
  assert.equal(newButton([]).tile ?? null, null);
});

test("tiles: every template that presses, and every card, is one, with an icon this version draws", () => {
  for (const { id, widget } of TEMPLATES) {
    const type = widget.type ?? "button";
    // The HUDs' own cards draw their strip themselves.
    assert.equal(!!widget.tile, canBeTile({ type }) && !isHudCard(widget.card), id);
    if (widget.tile?.icon) assert.ok(iconPaths(widget.tile.icon).length > 0, `${id}: ${widget.tile.icon}`);
  }
});

test("tiles: icons have names the app accepts, and only numbers and commands in their paths", () => {
  for (const [name, paths] of Object.entries(TILE_ICONS)) {
    assert.match(name, /^[a-z0-9-]{1,24}$/);
    for (const path of paths) assert.match(path, /^[Mm][0-9a-zA-Z .\-]+$/, name);
  }
  assert.deepEqual(iconPaths("not-drawn-yet"), []);
  assert.deepEqual(iconPaths("constructor"), []);
  assert.deepEqual(iconPaths(null), []);
});

test("tiles: the second reading", () => {
  const detail = (field, values) => tileDetail({ icon: null, detail: field }, values, format);
  assert.equal(detail(LANDED, { [LANDED]: true }), "ON GROUND");
  assert.equal(detail(LANDED, { [LANDED]: false }), "IN FLIGHT");
  assert.equal(detail("vehicle.state.flight.instruments.radar_altitude", { "vehicle.state.flight.instruments.radar_altitude": 46.4 }), "GROUND 46 m");
  // In space the game sends its "no value" number: nothing is shown.
  assert.equal(detail("vehicle.state.flight.instruments.radar_altitude", { "vehicle.state.flight.instruments.radar_altitude": 3.4e38 }), "");
  assert.equal(detail("vehicle.state.flight.instruments.quantum_fuel", { "vehicle.state.flight.instruments.quantum_fuel": 0.934 }), "QT FUEL 93%");
  const counters = { "weapons.countermeasures.0.type": "COUNTERMEASURE_TYPE_NOISE", "weapons.countermeasures.0.amount": 5, "weapons.countermeasures.1.type": "COUNTERMEASURE_TYPE_DECOY", "weapons.countermeasures.1.amount": 48 };
  assert.equal(detail("decoys", counters), "48 LEFT");
  assert.equal(detail("noise", counters), "5 LEFT");
  assert.equal(detail("any.field", { "any.field": 3 }), "3");
  for (const field of [LANDED, "decoys", "any.field", null]) assert.equal(detail(field, {}), "");
  assert.equal(tileDetail(null, {}, format), "");
});

test("tiles: a classic button becomes the tile of the template with its state, key or name", () => {
  const button = (changes) => ({ ...newButton([]), ...changes });
  const guess = (changes) => guessTile(button(changes), TEMPLATES);
  assert.deepEqual(guess({ label: "TRAIN", state: { field: GEAR, activeValue: null } }), { icon: "gear", detail: LANDED });
  assert.equal(guess({ label: "LUMIERES", key: key("KeyL") }).icon, "lights");
  // Alt changes the action: Alt+N asks for a landing, N lowers the gear.
  assert.equal(guess({ label: "X", key: { ...key("KeyN"), alt: true } }).icon, "landing");
  assert.equal(guess({ label: "star map" }).icon, "map");
  assert.deepEqual(guess({ label: "MY OWN", key: key("F11") }), { icon: null, detail: null });
});

test("tiles: MAKE TILES changes only the classic buttons, and nothing but their look", () => {
  const gear = { ...newButton([]), id: "a", label: "LANDING GEAR", key: key("KeyN") };
  const own = { ...gear, id: "b", tile: { icon: "star", detail: null } };
  const plate = withType({ ...gear, id: "c" }, "decor");
  const made = withTiles([gear, own, plate], TEMPLATES);
  const { tile, ...rest } = made[0];
  const { tile: _none, ...before } = gear;
  assert.equal(tile.icon, "gear");
  assert.deepEqual(rest, before);
  assert.equal(made[1], own);
  assert.equal(made[2], plate);
  assert.equal(gear.tile ?? null, null, "the panel given is left as it was");
});

test("tiles: what no longer presses is no longer a tile; another control stays one", () => {
  const tile = { icon: "gear", detail: null };
  const button = { ...newButton([]), tile };
  for (const type of ["display", "decor"]) assert.equal(withType(button, type).tile, null, type);
  assert.deepEqual(withType(button, "toggle").tile, tile);
  assert.deepEqual(withControl(button, "rocker").tile, tile);
});
