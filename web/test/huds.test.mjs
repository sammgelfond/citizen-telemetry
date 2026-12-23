import assert from "node:assert/strict";
import test from "node:test";

import {
  clampHudSide,
  clampOpacity,
  duplicateHud,
  formatHudValue,
  HUD_GRID,
  HUD_PRESETS,
  hudArea,
  hudFromPage,
  hudFromPreset,
  hudIdFromSearch,
  hudCellsFor,
  hudFreeRect,
  hudIds,
  hudProblem,
  hudSpot,
  newHudPlace,
  parseScreens,
  ANY_SCREEN,
  hudVisible,
  showText,
  MAX_NAME,
  NO_HUD_WINDOWS,
  parseHuds,
  parseHudWindows,
  readHudPack,
  scalePos,
  withEditedHud
} from "../src/huds.ts";
import { readFileSync } from "node:fs";
import { fromTemplate } from "../src/cockpit.ts";
import { litBlocks, stripStatus, vitalBars } from "../src/hudParts.ts";
import { TEMPLATES } from "../src/templates.ts";

const hud = {
  id: "hud-flight",
  name: "FLIGHT HUD",
  shown: true,
  width: 520,
  height: 76,
  background: "glass",
  opacity: 90,
  x: null,
  y: null,
  theme: "standard",
  show: { when: "always", field: null, equals: null },
  buttons: []
};

test("a HUD window comes from ?hud=", () => {
  assert.equal(hudIdFromSearch("?hud=hud-flight"), "hud-flight");
  assert.equal(hudIdFromSearch("?window=cockpit"), null);
  assert.equal(hudIdFromSearch("?hud=../x"), null);
  assert.equal(hudIdFromSearch(""), null);
});

test("HUDs and the windows state are read safely", () => {
  assert.deepEqual(parseHuds({ huds: [hud, { id: "bad" }, null] }), [hud]);
  assert.deepEqual(parseHuds({ huds: [{ ...hud, background: "blur" }] }), []);
  assert.deepEqual(parseHuds(null), []);
  assert.deepEqual(parseHudWindows({ available: true, open: ["a", 3], moving: true }), {
    available: true,
    open: ["a"],
    moving: true,
    off: false,
    toggleKey: null,
    toggleKeyProblem: null
  });
  const key = { code: "KeyH", label: "H", ctrl: true, shift: true, alt: false };
  const read = parseHudWindows({ off: true, toggleKey: key, toggleKeyProblem: "taken" });
  assert.deepEqual([read.off, read.toggleKey, read.toggleKeyProblem], [true, key, "taken"]);
  assert.equal(parseHudWindows({ toggleKey: { label: "x" } }).toggleKey, null);
  assert.deepEqual(parseHudWindows("x"), NO_HUD_WINDOWS);
});

test("HUD values are short", () => {
  assert.equal(formatHudValue(undefined), "—");
  assert.equal(formatHudValue(null), "—");
  assert.equal(formatHudValue(3.4e38), "—");
  assert.equal(formatHudValue(true), "ON");
  assert.equal(formatHudValue(212.3456), "212.35");
  assert.equal(formatHudValue("NAV"), "NAV");
});

test("widgets sit on the 48×27 grid", () => {
  assert.equal(hudArea({ pos: { page: 0, x: 12, y: 0, w: 12, h: 27 } }), "1 / 13 / span 27 / span 12");
  assert.equal(hudArea({ pos: null }), null);
});

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("ready-made HUDs use existing templates that show, inside the grid, without overlaps", () => {
  for (const preset of HUD_PRESETS) {
    preset.widgets.forEach((widget, index) => {
      const template = TEMPLATES.find((item) => item.id === widget.template);
      assert.ok(template, `${preset.id}: ${widget.template}`);
      assert.ok(["display", "card", "decor"].includes(template.widget.type), `${preset.id}: ${widget.template} presses a key`);
      assert.ok(widget.x >= 0 && widget.y >= 0 && widget.x + widget.w <= HUD_GRID.columns && widget.y + widget.h <= HUD_GRID.rows, `${preset.id}: ${widget.template}`);
      for (const other of preset.widgets.slice(index + 1)) assert.ok(!overlaps(widget, other), `${preset.id}: ${widget.template}`);
    });
  }
});

test("a ready-made HUD gets fresh ids and keeps its places", () => {
  const taken = new Set(["hud-a"]);
  const make = (id) => ({ id: "x", type: "display", label: id, pos: null });
  const hud = hudFromPreset(HUD_PRESETS[1], make, taken);
  assert.equal(hud.shown, false);
  assert.equal(hud.theme, "clear");
  assert.equal(hud.buttons.length, 6);
  assert.equal(new Set(hud.buttons.map((button) => button.id)).size, 6);
  assert.deepEqual(hud.buttons[1].pos, { page: 0, x: 0, y: 8, w: 11, h: 19 });
  const landing = hudFromPreset(HUD_PRESETS.find((preset) => preset.id === "landing"), make, new Set());
  assert.equal(landing.buttons[1].label, "ABOVE GROUND", "a name of its own");
  assert.ok(taken.has(hud.id));
});

test("ready-made activity HUDs come with a hint and their show rule", () => {
  const make = (id) => ({ id: "x", type: "display", label: id, pos: null });
  const ids = new Set();
  for (const preset of HUD_PRESETS) {
    assert.ok(!ids.has(preset.id), preset.id);
    ids.add(preset.id);
    assert.ok(["shape", "activity"].includes(preset.kind), preset.id);
    assert.ok(preset.name.length <= MAX_NAME, preset.id);
    const hud = hudFromPreset(preset, make, new Set());
    assert.deepEqual(hud.show, preset.show ?? { when: "always", field: null, equals: null }, preset.id);
    if (preset.kind !== "activity") continue;
    assert.ok(preset.hint, preset.id);
    assert.ok(preset.widgets.length > 0, preset.id);
  }
  const shows = Object.fromEntries(HUD_PRESETS.map((preset) => [preset.id, preset.show?.when ?? "always"]));
  assert.equal(shows["combat"], "ship");
  assert.equal(shows["flight"], "ship");
  assert.equal(shows["landing"], "value");
  assert.equal(shows["quantum"], "value");
  assert.equal(shows["on-foot"], "foot");
  assert.equal(shows["mission"], "always");
  // The HUD gets its own copy of the rule.
  const combat = HUD_PRESETS.find((preset) => preset.id === "combat");
  assert.notEqual(hudFromPreset(combat, make, new Set()).show, combat.show);
});

test("a duplicate is hidden, not placed, under new ids", () => {
  const original = { ...hud, x: 10, y: 20, buttons: [{ id: "w1", type: "display", label: "S", pos: { page: 0, x: 0, y: 0, w: 4, h: 4 } }] };
  const copy = duplicateHud(original, hudIds([original]));
  assert.equal(copy.name, "FLIGHT HUD COPY");
  assert.equal(copy.shown, false);
  assert.equal(copy.x, null);
  assert.notEqual(copy.id, original.id);
  assert.notEqual(copy.buttons[0].id, "w1");
  assert.equal(original.buttons[0].id, "w1");
  assert.equal(duplicateHud({ ...original, name: "X".repeat(40) }, new Set()).name.length, 40);
});

test("a cockpit page becomes a HUD of its readings only", () => {
  const placed = [
    { button: { id: "s", type: "display", label: "SPEED", actions: [] }, pos: { page: 0, x: 0, y: 0, w: 2, h: 1 } },
    { button: { id: "g", type: "button", label: "GEAR", actions: [] }, pos: { page: 0, x: 2, y: 0, w: 2, h: 2 } },
    { button: { id: "c", type: "card", label: "FLIGHT", actions: [{ id: "cruise" }] }, pos: { page: 0, x: 4, y: 0, w: 4, h: 5 } }
  ];
  const made = hudFromPage("FLIGHT", placed, { columns: 8, rows: 5 }, "military", new Set());
  assert.deepEqual(made.buttons.map((button) => button.label), ["SPEED", "FLIGHT"]);
  assert.deepEqual(made.buttons[1].actions, []);
  assert.deepEqual(made.buttons[1].pos, { page: 0, x: 24, y: 0, w: 24, h: 27 });
  assert.equal(made.theme, "military");
  assert.deepEqual(scalePos({ x: 1, y: 1, w: 1, h: 1 }, { columns: 8, rows: 5 }), { page: 0, x: 6, y: 5, w: 6, h: 6 });
});

test("HUD files are told apart from other files", () => {
  assert.ok("pack" in readHudPack(JSON.stringify({ format: "citizen-telemetry-hud", hud: {} })));
  assert.match(readHudPack("{").error, /not JSON/);
  assert.match(readHudPack(JSON.stringify({ format: "citizen-telemetry-cockpit-panel" })).error, /cockpit panel/);
  assert.match(readHudPack(JSON.stringify({ format: "citizen-telemetry-hud" })).error, /damaged/);
});

test("the editor keeps the window within the limits", () => {
  assert.equal(clampHudSide(10, "width"), 80);
  assert.equal(clampHudSide(10, "height"), 40);
  assert.equal(clampHudSide(99999, "width"), 3840);
  assert.equal(clampHudSide(520.4, "width"), 520);
  assert.equal(clampHudSide(Number.NaN, "height"), 40);
  assert.equal(clampOpacity(5), 30);
  assert.equal(clampOpacity(120), 100);
  assert.equal(clampOpacity(72), 72);
  assert.equal(MAX_NAME, 40);
});

test("DONE waits for a name and every widget placed on the HUD", () => {
  const speed = { id: "a", type: "display", label: "SPEED", pos: { page: 0, x: 0, y: 0, w: 12, h: 27 } };
  assert.equal(hudProblem({ name: "HUD", buttons: [speed] }), "");
  assert.match(hudProblem({ name: "  ", buttons: [speed] }), /name/);
  assert.match(hudProblem({ name: "HUD", buttons: [{ ...speed, pos: null }] }), /no place/);
  assert.match(hudProblem({ name: "HUD", buttons: [{ ...speed, pos: { ...speed.pos, page: 1 } }] }), /no place/);
  assert.match(hudProblem({ name: "HUD", buttons: [{ ...speed, pos: { ...speed.pos, x: 40 } }] }), /outside/);
  assert.match(hudProblem({ name: "HUD", buttons: [{ ...speed, type: "button" }] }), /only shows/);
});

test("an edited HUD replaces the saved one, keeping its shown state and spot", () => {
  const other = { ...hud, id: "hud-other", name: "OTHER" };
  const saved = [{ ...hud, shown: true, x: 10, y: 20 }, other];
  const edited = { ...hud, name: "RENAMED", shown: false, x: null, y: null, width: 600 };
  const list = withEditedHud(saved, edited);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0], { ...edited, shown: true, x: 10, y: 20 });
  assert.equal(list[1], other);
  // Deleted meanwhile in another window: it comes back at the end.
  assert.deepEqual(withEditedHud([other], edited).map((item) => item.id), ["hud-other", "hud-flight"]);
});

test("a new widget keeps its cockpit size in pixels on the HUD", () => {
  // 2×1 cells of a 660×300 page: 165×60 px. On 400×120, 48×27 cells are 8.3×4.4 px.
  assert.deepEqual(hudCellsFor({ w: 2, h: 1 }, { width: 400, height: 120 }), { w: 20, h: 14 });
  // Never past the grid.
  assert.deepEqual(hudCellsFor({ w: 4, h: 3 }, { width: 170, height: 300 }), { w: 48, h: 16 });
  assert.deepEqual(hudCellsFor({ w: 8, h: 5 }, { width: 200, height: 100 }), { w: 48, h: 27 });
});

test("a new widget shrinks to fit the free room of the HUD", () => {
  // Empty: its full size, top left.
  assert.deepEqual(hudFreeRect([], { w: 20, h: 14 }), { x: 0, y: 0, w: 20, h: 14 });
  // A card on the left third: the rest of the width, full height wanted.
  const card = { x: 0, y: 0, w: 16, h: 27 };
  assert.deepEqual(hudFreeRect([card], { w: 40, h: 14 }), { x: 16, y: 0, w: 32, h: 14 });
  // Dropped: under the pointer, centred when there is room around it.
  assert.deepEqual(hudFreeRect([card], { w: 10, h: 6 }, undefined, { x: 30, y: 20 }), { x: 25, y: 17, w: 10, h: 6 });
  // Full: not even the smallest fits.
  assert.equal(hudFreeRect([{ x: 0, y: 0, w: 48, h: 27 }], { w: 10, h: 10 }), null);
  assert.equal(hudFreeRect([{ x: 0, y: 0, w: 46, h: 27 }], { w: 10, h: 10 }, { w: 3, h: 3 }), null);
});

test("a HUD shows in a ship, on foot or on a value; unknown means shown", () => {
  const seated = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED" };
  const eva = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA" };
  const ship = { when: "ship", field: null, equals: null };
  const foot = { when: "foot", field: null, equals: null };
  assert.equal(hudVisible(ship, seated), true);
  assert.equal(hudVisible(ship, eva), false);
  assert.equal(hudVisible(foot, eva), true);
  assert.equal(hudVisible(foot, seated), false);
  assert.equal(hudVisible(foot, {}), true);
  const gear = { when: "value", field: "gear", equals: null };
  assert.equal(hudVisible(gear, { gear: true }), true);
  assert.equal(hudVisible(gear, { gear: false }), false);
  assert.equal(hudVisible(gear, { gear: 0 }), false);
  assert.equal(hudVisible(gear, { gear: "MODE_UNSPECIFIED" }), false);
  assert.equal(hudVisible(gear, {}), true);
  const nav = { when: "value", field: "mode", equals: "NAV" };
  assert.equal(hudVisible(nav, { mode: "NAV" }), true);
  assert.equal(hudVisible(nav, { mode: "SCM" }), false);
});

test("the show condition is read safely and said in words", () => {
  assert.deepEqual(parseHuds({ huds: [{ ...hud, show: undefined }] })[0].show, { when: "always", field: null, equals: null });
  assert.deepEqual(parseHuds({ huds: [{ ...hud, show: { when: "value", field: "" } }] })[0].show.when, "always");
  assert.equal(showText({ when: "always", field: null, equals: null }), "");
  assert.equal(showText({ when: "foot", field: null, equals: null }), "on foot");
  assert.equal(showText({ when: "value", field: "a.b.gear", equals: null }), "when gear is on");
  assert.equal(showText({ when: "value", field: "a.mode", equals: "NAV" }, () => "MODE", (value) => value.toLowerCase()), "when MODE is nav");
  assert.match(hudProblem({ name: "HUD", buttons: [], show: { when: "value", field: null, equals: null } }), /value/);
});

test("the QUANTUM and LANDING HUDs come and go with the ship", () => {
  const rule = (id) => HUD_PRESETS.find((preset) => preset.id === id).show;
  const seated = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED" };
  const foot = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT" };
  const jump = "vehicle.state.quantum_travel.state";
  assert.equal(hudVisible(rule("quantum"), { ...seated, [jump]: "QUANTUM_TRAVEL_STATE_TRAVELING" }), true);
  assert.equal(hudVisible(rule("quantum"), { ...seated, [jump]: "QUANTUM_TRAVEL_STATE_IDLE" }), false);
  const gear = "vehicle.state.flight.state.gear";
  assert.equal(hudVisible(rule("landing"), { ...seated, [gear]: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" }), true);
  assert.equal(hudVisible(rule("landing"), { ...seated, [gear]: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED" }), false);
  // On foot the game sends no ship: nothing to wait for.
  assert.equal(hudVisible(rule("landing"), foot), false);
  assert.equal(hudVisible(rule("quantum"), foot), false);
  assert.equal(hudVisible(rule("quantum"), {}), true, "before the first values, the player sees it waiting");
});

test("a title strip says its value in words", () => {
  const status = (field, value, more = {}) => stripStatus(field, { [field]: value, ...more });
  assert.deepEqual(status("vehicle.state.flight.settings.ifcs_coupled.enabled", true), { text: "COUPLED", tone: "good" });
  assert.equal(status("vehicle.state.flight.state.gear", "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED").text, "GEAR DOWN");
  assert.equal(status("vehicle.state.flight.state.gear", "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING").text, "GEAR MOVING");
  assert.equal(status("actor.environment.breathable_atmosphere", false).text, "NO BREATHABLE AIR");
  const shields = "vehicle.state.shields.level";
  assert.equal(status(shields, 1).text, "SHIELDS UP");
  // One weak side is enough, whatever the whole level says.
  assert.deepEqual(status(shields, 0.8, { "vehicle.state.shields.faces.0": 1, "vehicle.state.shields.faces.3": 0.1 }), { text: "SHIELD LOW", tone: "bad" });
  assert.equal(stripStatus(shields, {}), null);
  assert.equal(stripStatus(null, {}), null);
  assert.equal(stripStatus("vehicle.state.name", { "vehicle.state.name": "X" }), null);
});

test("HUD blocks and vitals", () => {
  assert.equal(litBlocks(50, 10).filter(Boolean).length, 5);
  assert.equal(litBlocks(1, 10).filter(Boolean).length, 1, "something left always shows");
  assert.equal(litBlocks(0, 10).filter(Boolean).length, 0);
  assert.equal(litBlocks(null, 10).filter(Boolean).length, 0);
  const vitals = vitalBars({ "actor.vitals.health.current": 50, "actor.vitals.health.max": 100, "actor.vitals.thirst.current": 10, "actor.vitals.thirst.max": 100 });
  assert.deepEqual(vitals.map((vital) => [vital.label, vital.percent, vital.tone]), [["HEALTH", 50, "good"], ["OXYGEN", null, "muted"], ["FOOD", null, "muted"], ["WATER", 10, "bad"]]);
});

test("the HUD a new player finds is the FLIGHT one", () => {
  const saved = JSON.parse(readFileSync(new URL("../../src-tauri/src/default_huds.json", import.meta.url), "utf-8")).huds;
  const flight = HUD_PRESETS.find((preset) => preset.id === "flight");
  const make = (id) => fromTemplate(TEMPLATES.find((item) => item.id === id).widget, []);
  const made = hudFromPreset(flight, make, new Set());
  const plain = (hud) => ({ ...hud, id: "", buttons: hud.buttons.map((button) => ({ ...button, id: "" })) });
  assert.deepEqual(saved.map(plain), [plain(JSON.parse(JSON.stringify(made)))]);
});

test("the screen's picture puts each HUD where its window is", () => {
  const main = { x: 0, y: 0, width: 2560, height: 1440, scale: 1.25, primary: true };
  const left = { x: -1920, y: 100, width: 1920, height: 1080, scale: 1, primary: false };
  assert.deepEqual(parseScreens({ screens: [left, main, { x: 0 }] }), [main, left], "the main one first, bad ones out");
  assert.deepEqual(parseScreens(null), [ANY_SCREEN]);
  const small = { width: 400, height: 100 };
  assert.deepEqual(hudSpot({ ...small, x: -1900, y: 150 }, [main, left]), { screen: 1, x: 20, y: 50, width: 400, height: 100 });
  assert.deepEqual(hudSpot({ ...small, x: 100, y: 200 }, [main, left]), { screen: 0, x: 100, y: 200, width: 500, height: 125 });
  // Never moved, or its screen is gone: the top of the main one, as the app does.
  const top = { screen: 0, x: 1030, y: 32, width: 500, height: 125 };
  assert.deepEqual(hudSpot({ ...small, x: null, y: null }, [main, left]), top);
  assert.deepEqual(hudSpot({ ...small, x: 9000, y: 9000 }, [main, left]), top);
});

test("a new HUD opens clear of the others", () => {
  const screens = [ANY_SCREEN];
  const shown = [];
  for (const preset of HUD_PRESETS.filter((item) => item.widgets.length)) {
    const place = newHudPlace(preset, shown, screens);
    assert.ok(place, preset.id);
    const box = hudSpot({ ...preset, ...place }, screens);
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1920 && box.y + box.height <= 1080, preset.id);
    for (const other of shown) {
      const spot = hudSpot(other, screens);
      assert.ok(!overlaps({ x: box.x, y: box.y, w: box.width, h: box.height }, { x: spot.x, y: spot.y, w: spot.width, h: spot.height }), preset.id);
    }
    shown.push({ ...preset, ...place });
  }
  assert.equal(newHudPlace({ width: 1900, height: 1070 }, shown, screens), null, "no room");
});
