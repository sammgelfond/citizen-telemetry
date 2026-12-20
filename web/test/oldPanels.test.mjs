import assert from "node:assert/strict";
import test from "node:test";

import { allButtonIds, MAX_PANELS, newPanel, panelFromPreset } from "../src/cockpit.ts";
import { newPresets, oldPanels, roomFor, withNewPanels } from "../src/oldPanels.ts";
import { PRESETS } from "../src/presets.ts";
import { TEMPLATES } from "../src/templates.ts";

/** Ready-made panels as 2.0.0 saved them: where each widget was is all that counts. */
const PLACES = {
  FLIGHT: ["0043 0322 2322 4021 4121 4222 4411 5421 6022 6222 7411", "0042 0241 0341 0421 2421 4021 4121 4222 4421 6011 6121 6221 6321 6421 7011"],
  COMBAT: ["0043 0312 1312 2321 2411 3411 4022 4243 6021 6121", "0032 0222 0441 2222 3012 4012 4222 4421 5012 6021 6122 6322"],
  SYSTEMS: ["0042 0222 0421 2222 2421 4022 4222 4411 5411 6022 6222 6421", "0032 0223 2223 3022 4223 5032 6221 6322"],
  SALVAGE: ["0022 0222 0421 2022 2221 2321 2441 4022 4221 4321 6022 6222 6421"],
  MINING: ["0022 0221 0322 2022 2221 2341 2441 4022 4221 6022 6221 6321 6421"]
};
const old = (title, more = {}) => ({
  ...newPanel([]),
  id: `old-${title.toLowerCase()}`,
  title,
  buttons: PLACES[title].flatMap((places, page) =>
    places.split(" ").map((place, index) => {
      const [x, y, w, h] = [...place].map(Number);
      return { id: `${title}-${page}-${index}`, label: "X", pos: { page, x, y, w, h }, actions: [] };
    })
  ),
  ...more
});
const mine = { ...newPanel([]), id: "mine", title: "MY PANEL" };
const cockpit = (...panels) => ({ version: 1, panels });
const titles = (controls) => controls.panels.map((panel) => panel.title);
const made = (id) => panelFromPreset(PRESETS.find((preset) => preset.id === id), TEMPLATES, []);

test("the old ready-made panels are known, also after a few changes", () => {
  for (const title of Object.keys(PLACES)) assert.equal(oldPanels(cockpit(old(title))).length, 1, title);
  const changed = old("SALVAGE", { title: " Salvage " });
  changed.buttons.splice(0, 4);
  changed.buttons[0].pos = null;
  assert.equal(oldPanels(cockpit(changed)).length, 1, "five widgets of thirteen changed");
});

test("the player's own panels and the new ones are never taken for old ones", () => {
  const rebuilt = old("FLIGHT");
  rebuilt.buttons.forEach((button, index) => { if (index % 3) button.pos = { ...button.pos, page: 3 }; });
  const others = [
    mine,
    { ...mine, title: "FLIGHT" },
    old("COMBAT", { title: "PVP" }),
    old("FLIGHT", { grid: "16x10" }),
    rebuilt,
    ...PRESETS.map((preset) => made(preset.id))
  ];
  for (const panel of others) assert.deepEqual(oldPanels(cockpit(panel)), [], panel.title);
  const controls = cockpit(...others);
  assert.deepEqual(withNewPanels(controls, true, TEMPLATES), controls);
  assert.deepEqual(withNewPanels(controls, false, TEMPLATES), controls);
});

test("REPLACE: one new panel where the first old one was, the player's stay as they are", () => {
  const before = cockpit(mine, old("FLIGHT"), old("MINING"), old("COMBAT"), { ...mine, id: "mine-2", title: "LAST" }, old("SYSTEMS"));
  const copy = structuredClone(before);
  const after = withNewPanels(before, true, TEMPLATES);
  assert.deepEqual(titles(after), ["MY PANEL", "COMPLETE", "MINING", "LAST"]);
  assert.deepEqual(after.panels[0], mine);
  assert.deepEqual(before, copy, "what was read is not changed");
  const ids = [...after.panels.map((panel) => panel.id), ...allButtonIds(after)];
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(oldPanels(after), []);
});

test("REPLACE keeps when the panels show (SHOW WHEN)", () => {
  const after = withNewPanels(cockpit(old("FLIGHT", { pageShow: [null, "nav"] }), old("COMBAT", { pageShow: ["scm"] }), old("SYSTEMS", { pageShow: ["ship"] }), old("SALVAGE")), true, TEMPLATES);
  assert.deepEqual(after.panels.map((panel) => panel.pageShow), [["nav", "scm"], []]);
});

test("ADD: the new panels after the others, once", () => {
  const before = cockpit(old("FLIGHT", { pageShow: ["nav"] }), old("COMBAT"), old("SALVAGE"), mine);
  const after = withNewPanels(before, false, TEMPLATES);
  assert.deepEqual(titles(after), ["FLIGHT", "COMBAT", "SALVAGE", "MY PANEL", "COMPLETE", "SALVAGE"]);
  assert.deepEqual(after.panels.slice(0, 4), before.panels);
  assert.deepEqual(after.panels[4].pageShow, [], "two panels never ask for the same moment");
  assert.deepEqual(newPresets(after), []);
  assert.deepEqual(withNewPanels(after, false, TEMPLATES), after);
  assert.deepEqual(titles(withNewPanels(after, true, TEMPLATES)), ["MY PANEL", "COMPLETE", "SALVAGE"], "replaced later");
});

test("ADD needs room", () => {
  const full = (count) => cockpit(old("FLIGHT"), ...Array.from({ length: count - 1 }, (_, index) => ({ ...mine, id: `m${index}` })));
  assert.ok(roomFor(full(MAX_PANELS - 1)));
  assert.ok(!roomFor(full(MAX_PANELS)));
});
