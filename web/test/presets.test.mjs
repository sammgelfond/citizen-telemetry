import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";

import { PRESETS } from "../src/presets.ts";
import { TEMPLATES } from "../src/templates.ts";
import { canPlace, controlParts, gridOf, hasOwnKey, isDecor, MAX_PAGES, pageLayout, panelFromPreset, smallestSize, THEMES } from "../src/cockpit.ts";

test("ready-made panels: known templates, inside the page, no overlap, never below a widget's minimum", () => {
  assert.ok(PRESETS.length >= 2);
  assert.equal(new Set(PRESETS.map((preset) => preset.id)).size, PRESETS.length, "unique ids");
  const ids = new Set(TEMPLATES.map((template) => template.id));
  for (const preset of PRESETS) {
    assert.ok(THEMES.includes(preset.theme), `${preset.id}: known theme`);
    assert.ok(preset.pages.length >= 1 && preset.pages.length <= MAX_PAGES, `${preset.id}: page count`);
    for (const widget of preset.pages.flat()) assert.ok(ids.has(widget.template), `${preset.id}: no template ${widget.template}`);

    const taken = ["panel-a", "button-a"];
    const panel = panelFromPreset(preset, TEMPLATES, taken);
    assert.equal(panel.title, preset.title);
    assert.equal(panel.buttons.length, preset.pages.flat().length, `${preset.id}: one widget per entry`);
    assert.ok(panel.buttons.length <= 48, "controls.py: MAX_BUTTONS_PER_PANEL");
    const allIds = [panel.id, ...panel.buttons.map((button) => button.id)];
    assert.equal(new Set([...allIds, ...taken]).size, allIds.length + taken.length, `${preset.id}: new ids only`);

    const grid = gridOf(panel);
    // Every widget keeps the place it was given (nothing is moved by the automatic layout).
    const placed = pageLayout(panel.buttons, grid).flat();
    for (const button of panel.buttons) {
      const name = `${preset.id}: ${button.label}`;
      assert.deepEqual(placed.find((item) => item.button.id === button.id)?.pos, button.pos, name);
      const min = smallestSize(button, grid);
      assert.ok(button.pos.w >= min.w && button.pos.h >= min.h, `${name} is below its minimum ${min.w}×${min.h}`);
      if (!isDecor(button)) assert.ok(canPlace(placed, button.id, button.pos, grid), `${name} covers another widget or leaves the page`);
    }
  }
});

test("ready-made panels: every button presses a game key or asks the game (no NO KEY to fix first)", () => {
  for (const preset of PRESETS) {
    const panel = panelFromPreset(preset, TEMPLATES, []);
    for (const button of panel.buttons) {
      const name = `${preset.id}: ${button.label}`;
      if (button.type === "card" || button.type === "display" || isDecor(button)) continue;
      if (hasOwnKey(button)) assert.ok(button.key || button.gameAction, `${name} has no key`);
      else for (const part of controlParts(button, button.control)) assert.ok(part.key || button.actions.find((action) => action.id === part.id)?.gameAction, `${name} ${part.label} has no key`);
    }
  }
});

test("the first cockpit of a new player is the COMPLETE panel (UPDATE=1 writes it again)", () => {
  const file = new URL("../../src-tauri/src/default-cockpit.json", import.meta.url);
  const panel = JSON.parse(JSON.stringify(panelFromPreset(PRESETS[0], TEMPLATES, [])));
  // Ids are random: here they are counted. No tile is a missing one, as the app saves it.
  panel.id = "complete";
  panel.buttons.forEach((button, index) => {
    button.id = `complete-${index + 1}`;
    if (!button.tile) delete button.tile;
  });
  if (process.env.UPDATE) writeFileSync(file, `${JSON.stringify(panel, null, 1)}\n`);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), panel);
});

test("ready-made panels: COMPLETE, SALVAGE and MINING, then one for each look of the screens", () => {
  assert.deepEqual(PRESETS.map((preset) => preset.id), ["complete", "salvage", "mining", "starfighter", "fast-jet"]);
  for (const id of ["starfighter", "fast-jet"]) assert.equal(PRESETS.find((preset) => preset.id === id).theme, id);
});

test("Ready-made panels: no command twice on a page", () => {
  for (const preset of PRESETS) {
    const panel = panelFromPreset(preset, TEMPLATES, []);
    preset.pages.forEach((_, page) => {
      const keys = panel.buttons
        .filter((button) => button.pos.page === page)
        .flatMap((button) => [button.key, ...button.actions.map((action) => action.key)])
        .filter(Boolean)
        .map((key) => [key.code, key.ctrl, key.shift, key.alt, key.rightAlt ?? false].join());
      const twice = keys.filter((key, index) => keys.indexOf(key) !== index);
      assert.deepEqual(twice, [], `${preset.id}, page ${page + 1}`);
    });
  }
});
