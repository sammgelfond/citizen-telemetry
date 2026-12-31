import assert from "node:assert/strict";
import test from "node:test";
import * as server from "./server.mjs";

import {
  DECOR_KINDS,
  DISPLAY_STYLES,
  fromTemplate,
  GRIDS,
  insertPlace,
  newButton,
  pageLayout,
  SHAPES,
  TEXT_SIZES,
  WIDGET_TYPES
} from "../src/cockpit.ts";
import { GALLERY_TABS, TEMPLATES } from "../src/templates.ts";

const at = (page, x, y, w, h) => ({ page, x, y, w, h });
const placed = (id, pos) => ({ ...newButton([]), id, pos });

test("templates: every one is valid and fits an 8×5 page", () => {
  const ids = new Set();
  const tabs = new Set(GALLERY_TABS.map((tab) => tab.id));
  for (const template of TEMPLATES) {
    assert.ok(!ids.has(template.id), `${template.id} is unique`);
    ids.add(template.id);
    assert.ok(tabs.has(template.tab), template.id);
    assert.ok(template.size.w >= 1 && template.size.w <= GRIDS["8x5"].columns, template.id);
    assert.ok(template.size.h >= 1 && template.size.h <= GRIDS["8x5"].rows, template.id);
    const widget = fromTemplate(template.widget, []);
    assert.ok(WIDGET_TYPES.includes(widget.type), template.id);
    assert.ok(DISPLAY_STYLES.includes(widget.display.style), template.id);
    assert.ok(TEXT_SIZES.includes(widget.style.textSize) && SHAPES.includes(widget.style.shape), template.id);
    // A divider, a stripe or a plate may have no text; every other widget needs a name.
    assert.ok((widget.type === "decor" || widget.label.length > 0) && widget.label.length <= 40, template.id);
    if (widget.type === "display") assert.equal(widget.key, null, `${template.id}: a display never has a key`);
    if (widget.type === "decor") {
      assert.ok(DECOR_KINDS.includes(widget.decor), template.id);
      assert.deepEqual([widget.key, widget.actions, widget.state.field], [null, [], null], `${template.id}: a decoration never presses`);
    }
  }
  for (const tab of ["buttons", "switches", "screens", "decor"]) {
    assert.ok(TEMPLATES.some((template) => template.tab === tab), `${tab} has templates`);
  }
});

test("templates: an inserted widget is a copy with its own id", () => {
  const template = TEMPLATES.find((item) => item.id === "push-big");
  const before = JSON.stringify(template);
  const one = fromTemplate(template.widget, []);
  const two = fromTemplate(template.widget, [one.id]);
  assert.notEqual(one.id, two.id);
  assert.equal(one.pos, null);
  assert.equal(one.look, null);
  assert.equal(one.style.textSize, "large");
  one.style.textSize = "small";
  one.label = "CHANGED";
  assert.equal(JSON.stringify(template), before, "the template never changes");
  // Everything the template leaves out takes a new button's defaults.
  const { id: _a, ...made } = fromTemplate({ label: "NEW BUTTON" }, []);
  const { id: _b, ...fresh } = newButton([]);
  assert.deepEqual(made, fresh);
  // A display never gets a key, even from a careless template.
  const display = fromTemplate({ label: "X", type: "display", key: { code: "KeyN", label: "N", ctrl: false, shift: false, alt: false } }, []);
  assert.equal(display.key, null);
});

test("templates: where an inserted widget goes", () => {
  // A panel laid out automatically keeps flowing.
  assert.equal(insertPlace({ buttons: [newButton([])] }, { w: 2, h: 2 }), null);
  assert.equal(insertPlace({ buttons: [] }, { w: 2, h: 2 }), null);

  // First place with room for the full size, rows from the top.
  const buttons = [placed("a", at(0, 0, 0, 2, 2)), placed("b", at(0, 4, 0, 2, 1))];
  assert.deepEqual(insertPlace({ buttons }, { w: 2, h: 2 }), at(0, 2, 0, 2, 2));
  assert.deepEqual(insertPlace({ buttons }, { w: 2, h: 1 }), at(0, 2, 0, 2, 1));

  // Doubled on a fine grid.
  assert.deepEqual(insertPlace({ buttons: [placed("a", at(0, 0, 0, 4, 4))], grid: "16x10" }, { w: 2, h: 1 }), at(0, 4, 0, 4, 2));

  // Only a smaller place on the page shown: made smaller to fit it, though the next page is free.
  const oneCell = [placed("a", at(0, 0, 0, 8, 4)), placed("b", at(0, 0, 4, 7, 1))];
  assert.deepEqual(insertPlace({ buttons: oneCell }, { w: 2, h: 1 }), at(0, 7, 4, 1, 1));
  assert.deepEqual(insertPlace({ buttons: oneCell }, { w: 2, h: 2 }), at(0, 7, 4, 1, 1));
  const twoByTwo = [placed("a", at(0, 0, 0, 16, 8)), placed("b", at(0, 0, 8, 14, 2)), placed("c", at(1, 0, 0, 4, 2))];
  assert.deepEqual(insertPlace({ buttons: twoByTwo, grid: "16x10" }, { w: 2, h: 1 }), at(0, 14, 8, 2, 2), "it keeps its height");
  // Not below half its size, nor below its minimum: the next page, at full size.
  assert.deepEqual(insertPlace({ buttons: oneCell }, { w: 4, h: 1 }), at(1, 0, 0, 4, 1));
  assert.deepEqual(insertPlace({ buttons: oneCell }, { w: 2, h: 2 }, { w: 2, h: 2 }), at(1, 0, 0, 2, 2));
  // A full page: the next page, at full size.
  const full = [placed("a", at(0, 0, 0, 8, 5))];
  assert.deepEqual(insertPlace({ buttons: full }, { w: 2, h: 2 }), at(1, 0, 0, 2, 2));

  // Every page full but one cell: a smaller widget in that cell.
  const almost = Array.from({ length: 6 }, (_, page) => placed(`p${page}`, page === 0 ? at(0, 0, 0, 7, 5) : at(page, 0, 0, 8, 5)));
  almost.push(placed("q", at(0, 7, 0, 1, 4)));
  assert.deepEqual(insertPlace({ buttons: almost }, { w: 2, h: 2 }), at(0, 7, 4, 1, 1));
  almost.push(placed("r", at(0, 7, 4, 1, 1)));
  assert.equal(insertPlace({ buttons: almost }, { w: 2, h: 2 }), null);

  // The place found never covers a widget the pages show.
  const mixed = [placed("a", at(0, 0, 0, 2, 2)), newButton(["a"])];
  const pos = insertPlace({ buttons: mixed }, { w: 2, h: 2 });
  const auto = pageLayout(mixed).flat().find((item) => item.button.id !== "a").pos;
  assert.ok(pos.page !== auto.page || pos.x >= auto.x + auto.w || auto.x >= pos.x + pos.w || pos.y >= auto.y + auto.h || auto.y >= pos.y + pos.h);
});

test("templates: ready widgets use the game's default keys and real fields", async () => {

  const { SUPPORTED_KEY_CODES, keyText } = await import("../src/cockpit.ts");
  const table = server.body("keybinds", "DEFAULT_BINDS");
  // "lalt+c" -> "ALT + C", as keyText writes it.
  const defaults = new Set(
    [...table.matchAll(/\("[a-z_0-9]+", "[^"]+", "([^"]+)", "(?:tap|hold)"\)/g)].map((match) =>
      match[1].split("+").map((part) => (part === "lalt" ? "ALT" : part === "lctrl" ? "CTRL" : part === "lshift" ? "SHIFT" : part === "ralt" ? "R ALT" : part === "backspace" ? "BKSP" : part.toUpperCase())).join(" + ")
    )
  );
  assert.ok(defaults.size >= 10);
  const ready = TEMPLATES.filter((template) => template.widget.key || template.widget.state?.field || template.widget.actions?.length);
  assert.ok(ready.length >= 15, "about 25 templates in all, most of them ready");
  assert.ok(TEMPLATES.length >= 25);
  for (const template of ready) {
    const { key, state, actions } = fromTemplate(template.widget, []);
    for (const bound of [key, ...actions.map((action) => action.key)].filter(Boolean)) {
      assert.ok(SUPPORTED_KEY_CODES.has(bound.code), template.id);
      assert.ok(defaults.has(keyText(bound)), `${template.id}: ${keyText(bound)} is a game default`);
    }
    // Same rules as controls.py (FIELD_PATTERN, VALUE_PATTERN).
    if (state.field) assert.match(state.field, /^[A-Za-z0-9_.]{1,160}$/, template.id);
    if (state.activeValue) assert.match(state.activeValue, /^[A-Za-z0-9_.-]{1,80}$/, template.id);
  }
  const gear = fromTemplate(TEMPLATES.find((template) => template.id === "gear").widget, []);
  assert.deepEqual([gear.type, keyText(gear.key), gear.state.field], ["toggle", "N", "vehicle.state.flight.state.gear"]);
});

test("templates: card zones are tiles of their card", async () => {
  const { CARDS, CARD_ZONES } = await import("../src/cards.ts");
  const { ACTION_ID_PATTERN, MAX_ACTIONS } = await import("../src/cockpit.ts");
  const cards = TEMPLATES.filter((template) => template.widget.type === "card");
  assert.deepEqual([...new Set(cards.map((template) => template.widget.card))].sort(), [...CARDS].sort(), "a template per card");
  assert.deepEqual([...CARD_ZONES["ship-systems"]].slice(0, 4), ["pwr", "wpn", "thr", "shld"]);
  for (const template of cards) {
    const widget = fromTemplate(template.widget, []);
    assert.ok(CARDS.includes(widget.card), template.id);
    const tiles = new Set(CARD_ZONES[widget.card]);
    assert.equal(widget.key, null, `${template.id}: a card has no key of its own`);
    // A card with parts to press starts with zones; the others (FLIGHT, FUEL…) only show.
    if (CARD_ZONES[widget.card].length > 0) assert.ok(widget.actions.length >= 1, template.id);
    else assert.deepEqual(widget.actions, [], template.id);
    assert.ok(widget.actions.length <= MAX_ACTIONS, template.id);
    for (const action of widget.actions) {
      assert.match(action.id, ACTION_ID_PATTERN);
      assert.ok(tiles.has(action.id), `${template.id}: ${action.id} is a tile`);
    }
  }
});

test("templates: every dashboard card fits its minimum size, and the zones match the panels", async () => {
  const { CARDS, CARD_ZONES } = await import("../src/cards.ts");
  const { minSize, keyText } = await import("../src/cockpit.ts");
  for (const card of CARDS) {
    const template = TEMPLATES.find((item) => item.widget.type === "card" && item.widget.card === card);
    const min = minSize({ type: "card", card });
    assert.ok(min.w >= 1 && min.h >= 1, card);
    assert.ok(template.size.w >= min.w && template.size.h >= min.h, `${card}: ${JSON.stringify(template.size)} < ${JSON.stringify(min)}`);
  }
  // Every DASHBOARD card has a narrowest layout width, below which it scales down (CardFace).
  const { CARD_LAYOUT_WIDTH, isHudCard } = await import("../src/cards.ts");
  for (const card of CARDS.filter((name) => name !== "ship-systems" && name !== "gear-vtol" && !isHudCard(name))) {
    assert.ok(CARD_LAYOUT_WIDTH[card] >= 200, `${card} has a layout width`);
  }
  // The panels draw these zone ids (WeaponsPanel, FlightSettingsPanel).
  assert.deepEqual([...CARD_ZONES.weapons], ["decoy", "noise"]);
  assert.deepEqual([...CARD_ZONES["flight-settings"]], ["coupled", "g-safe", "cruise"]);
  const weapons = fromTemplate(TEMPLATES.find((item) => item.id === "card-weapons").widget, []);
  assert.deepEqual(weapons.actions.map((action) => keyText(action.key)), ["H", "J"]);
});

test("your own templates: made from a widget, sized in 8×5 cells, parsed defensively", async () => {
  const { templateFrom, parseUserTemplates, asGalleryTemplate, GALLERY_TABS: tabs } = await import("../src/templates.ts");
  const { withType } = await import("../src/cockpit.ts");
  assert.ok(tabs.some((tab) => tab.id === "mine"));
  const { MAX_TEMPLATE_NAME, MAX_USER_TEMPLATES } = await import("../src/templates.ts");
  assert.equal(MAX_TEMPLATE_NAME, server.number("cockpit", "MAX_TEMPLATE_NAME"));
  assert.equal(MAX_USER_TEMPLATES, server.number("cockpit", "MAX_TEMPLATES"));

  const button = { ...newButton([]), label: "QUANTUM", key: { code: "KeyB", label: "B", ctrl: false, shift: false, alt: false }, hidden: true, locked: true };
  button.pos = at(2, 6, 0, 18, 11);
  const made = templateFrom(button, button.pos, GRIDS["48x27"], "  My quantum  ", "tpl-1");
  assert.deepEqual([made.id, made.name], ["tpl-1", "My quantum"]);
  assert.deepEqual(made.size, { w: 3, h: 2.037 }, "18×11 on 48×27 is 3 × 2.04 cells of 8×5");
  for (const field of ["id", "pos", "hidden", "locked"]) assert.ok(!(field in made.widget), `${field} is not kept`);
  assert.deepEqual(made.widget.key, button.key);
  made.widget.key.code = "KeyX";
  assert.equal(button.key.code, "KeyB", "a copy: the widget never changes");
  assert.deepEqual(templateFrom(withType(newButton([]), "decor"), null, GRIDS["8x5"], "Plate", "tpl-2").size, { w: 2, h: 2 });
  // Inserted like any template: a fresh widget with the defaults for what is missing.
  const inserted = fromTemplate(asGalleryTemplate(made).widget, []);
  assert.deepEqual([inserted.label, inserted.key.code, inserted.hidden, inserted.locked, inserted.pos], ["QUANTUM", "KeyX", false, false, null]);

  assert.deepEqual(parseUserTemplates(null), []);
  assert.deepEqual(parseUserTemplates({ templates: [made, { id: 1 }, null, { ...made, widget: {} }] }).map((item) => item.id), ["tpl-1"]);
});

test("IMPORT reads a pack file before sending it, with the server's format name", async () => {
  const { readPack, PACK_FORMAT } = await import("../src/templates.ts");
  assert.equal(server.text("cockpit", "TEMPLATES_FORMAT"), PACK_FORMAT);
  const pack = { format: PACK_FORMAT, version: 1, name: "Mine", templates: [{ id: "x" }], pictures: {} };
  assert.deepEqual(readPack(JSON.stringify(pack)), { pack });
  assert.match(readPack("not json").error, /not JSON/);
  assert.match(readPack(JSON.stringify({ format: "sound-profile", templates: [{}] })).error, /not a Citizen Telemetry template pack/);
  assert.match(readPack("[]").error, /not a Citizen Telemetry template pack/);
  assert.match(readPack("null").error, /not a Citizen Telemetry template pack/);
  assert.match(readPack(JSON.stringify({ ...pack, templates: [] })).error, /empty/);
});

test("control templates: a hold ring and a rocker in SWITCHES", async () => {
  const { TEMPLATES } = await import("../src/templates.ts");
  const { fromTemplate, hasOwnKey } = await import("../src/cockpit.ts");
  const ring = TEMPLATES.find((item) => item.id === "hold-ring");
  const rocker = TEMPLATES.find((item) => item.id === "rocker");
  assert.equal(ring.tab, "switches");
  assert.equal(fromTemplate(ring.widget, []).control, "hold-ring");
  const made = fromTemplate(rocker.widget, []);
  assert.equal(made.control, "rocker");
  assert.equal(hasOwnKey(made), false);
  assert.ok(rocker.size.h >= 2, "both halves big enough to tap");
});

test("rotary, selector and keypad templates: no key of their own, at least their minimum size", async () => {
  const { TEMPLATES } = await import("../src/templates.ts");
  const { fromTemplate, hasOwnKey, minSize } = await import("../src/cockpit.ts");
  for (const [id, tab] of [["rotary", "switches"], ["selector", "switches"], ["keypad", "buttons"]]) {
    const template = TEMPLATES.find((item) => item.id === id);
    assert.equal(template?.tab, tab, id);
    const made = fromTemplate(template.widget, []);
    assert.equal(made.control, id);
    assert.equal(hasOwnKey(made), false);
    const min = minSize(made);
    assert.ok(template.size.w >= min.w && template.size.h >= min.h, `${id}: ${JSON.stringify(template.size)}`);
  }
});

test("templates: 4.10 keys, checked against the game's own defaults", () => {
  const widget = (id) => fromTemplate(TEMPLATES.find((template) => template.id === id).widget, []);
  const nav = widget("quantum");
  assert.deepEqual([nav.key.code, nav.press, nav.holdMs], ["KeyB", "hold", 500], "B does nothing on a short press");
  assert.deepEqual([widget("flight-ready").key.code, widget("flight-ready").key.alt, widget("flight-ready").key.rightAlt], ["KeyR", true, true], "Right Alt + R");
  assert.deepEqual([widget("coupled").key.code, widget("coupled").key.alt], ["KeyC", false]);
});
