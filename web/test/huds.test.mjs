import assert from "node:assert/strict";
import test from "node:test";

import {
  duplicateHud,
  formatHudValue,
  HUD_GRID,
  HUD_PRESETS,
  hudArea,
  hudFromPage,
  hudFromPreset,
  hudIdFromSearch,
  hudIds,
  NO_HUD_WINDOWS,
  parseHuds,
  parseHudWindows,
  readHudPack,
  scalePos
} from "../src/huds.ts";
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
  assert.deepEqual(parseHudWindows({ available: true, open: ["a", 3], moving: true }), { available: true, open: ["a"], moving: true });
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
  assert.equal(hud.buttons.length, 4);
  assert.equal(new Set(hud.buttons.map((button) => button.id)).size, 4);
  assert.deepEqual(hud.buttons[1].pos, { page: 0, x: 12, y: 0, w: 12, h: 27 });
  assert.ok(taken.has(hud.id));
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
