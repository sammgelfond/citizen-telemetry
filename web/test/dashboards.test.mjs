import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { CARDS, INSTRUMENTS, isInstrument } from "../src/cards.ts";
import { APP_THEMES } from "../src/appThemes.ts";
import { PIECES, labelOf, wordsOf } from "../src/dashboards/pieces.ts";
import { READY } from "../src/dashboards/ready.ts";
import {
  BACK_KINDS, DASHBOARD_PACK_FORMAT, MAX_DASHBOARDS, NO_DASHBOARDS, NUMBERS, SIDES,
  freshName, fromHud, isAutoMoment, isScreen, pageOf, parseDashboards, partsOf, screensOf, skinOf, toHud
} from "../src/dashboards.ts";
import { PAGES, RULES } from "../src/mfd/pages.ts";
import { screenLook } from "../src/mfd/tones.ts";
import { lightness } from "../src/themeShapes.ts";
import { hudProblem } from "../src/huds.ts";
import { list, number, text } from "./server.mjs";

const ready = (id) => READY.find((one) => one.id === id);

test("the page and the server have the same instruments and choices", () => {
  const server = (name) => list("dashboards", name);
  assert.deepEqual([...INSTRUMENTS].sort(), server("INSTRUMENTS").sort());
  assert.deepEqual(PAGES.map(([page]) => page), server("PAGES"));
  assert.deepEqual([...NUMBERS], server("NUMBERS"));
  assert.deepEqual(RULES.map(({ when }) => when), server("MOMENTS"));
  assert.deepEqual([...BACK_KINDS], server("BACKS"));
  assert.equal(MAX_DASHBOARDS, number("dashboards", "MAX_DASHBOARDS"));
  assert.equal(DASHBOARD_PACK_FORMAT, text("dashboards", "PACK_FORMAT"));
});

test("every instrument can be inserted, with a name of its own", () => {
  assert.deepEqual(PIECES.map(({ id }) => id).sort(), [...INSTRUMENTS].sort());
  assert.equal(new Set(PIECES.map(({ name }) => name)).size, PIECES.length);
  for (const card of INSTRUMENTS) assert.ok(labelOf(card) && wordsOf(card), card);
  for (const card of Object.keys(SIDES)) assert.ok(isInstrument(card), card);
});

test("the ready-made dashboards could be saved as they are", () => {
  assert.equal(new Set(READY.map(({ id }) => id)).size, READY.length);
  assert.ok(READY.some(({ view }) => view === "foot"));
  for (const one of READY) {
    assert.equal(hudProblem(toHud(one), "dashboard"), "", one.name);
    assert.equal(one.theme, null, `${one.name}: in the theme of the app`);
    assert.ok(one.about.endsWith("."), one.name);
    assert.equal(one.auto.on, false, `${one.name}: nothing turns by itself unless asked`);
    assert.equal(new Set(one.buttons.map(({ id }) => id)).size, one.buttons.length, one.name);
    for (const { card, pos, key, actions, piece } of one.buttons) {
      assert.ok(isInstrument(card) || CARDS.includes(card), `${one.name}: ${card}`);
      assert.ok(pos.x >= 0 && pos.y >= 0 && pos.x + pos.w <= 48 && pos.y + pos.h <= 27, `${one.name}: ${card}`);
      assert.deepEqual([key, actions], [null, []], "a dashboard never presses");
      if (piece?.page) assert.ok(PAGES.some(([page]) => page === piece.page), `${one.name}: ${piece.page}`);
      if (piece?.numbers) assert.ok(piece.numbers.every((name) => NUMBERS.includes(name)), one.name);
    }
    for (const [at, a] of one.buttons.entries()) {
      for (const b of one.buttons.slice(at + 1)) {
        const [p, q] = [a.pos, b.pos];
        assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${one.name}: ${a.card} is under ${b.card}`);
      }
    }
  }
});

test("the screens in a theme: every colour they need, readable, on a dark glass", () => {
  const light = { ...APP_THEMES[0].colors, background: "#f4f1ea", text: "#1c1b18", muted: "#55524a", accent: "#4a3510", signal: "#14503a", warning: "#6a4300", error: "#7a1418" };
  for (const colors of [...APP_THEMES.map((one) => one.colors), light]) {
    const { ship, sel, vars } = screenLook(colors);
    const made = Object.fromEntries(vars.split(";").map((one) => one.slice(2).split(":")));
    assert.deepEqual(Object.keys(made).sort(), ["bad", "bar", "deep", "frame", "glass", "glass2", "l", "n", "ok", "on", "rim", "sel", "v", "warn"]);
    for (const color of [ship, sel, ...Object.values(made)]) assert.match(color, /^#[0-9a-f]{6}$/i);
    for (const name of ["l", "v", "ok", "warn", "bad", "sel"]) {
      assert.ok((lightness(made[name]) + 0.05) / (lightness(made.glass2) + 0.05) >= 3, `${name} ${made[name]} on ${made.glass2}`);
    }
  }
});

test("the screen the most to the right is the one that turns; a hidden one never", () => {
  const jet = ready("fast-jet");
  const screens = screensOf(jet);
  assert.deepEqual(screens.map(({ pos }) => pos.x), [32, 16, 0]);
  const hidden = { buttons: jet.buttons.map((one) => (one === screens[0] ? { ...one, hidden: true } : one)) };
  assert.equal(screensOf(hidden)[0], screens[1]);
  assert.deepEqual(screensOf(ready("orbit")), []);
  assert.ok(isAutoMoment("fire") && !isAutoMoment("lunch"));
});

test("what the server sends is read, the rest dropped", () => {
  const { about: _, ...jet } = ready("fast-jet");
  const foot = { ...jet, id: "walk", view: "foot" };
  const all = { shown: { ship: "fast-jet", foot: "fast-jet" }, dashboards: [jet, foot, { id: "x" }, null, { ...jet, back: { kind: "url(x)" } }] };
  const read = parseDashboards(JSON.parse(JSON.stringify(all)));
  assert.deepEqual(read.dashboards.map(({ id }) => id), ["fast-jet", "walk"]);
  assert.deepEqual(read.shown, { ship: "fast-jet", foot: null }, "one of the ship is not shown on foot");
  for (const nothing of [null, undefined, "x", {}, { dashboards: "x" }]) assert.deepEqual(parseDashboards(nothing), NO_DASHBOARDS);
});

test("the editor gives back the dashboard it was given", () => {
  const { about: _, ...jet } = ready("fast-jet");
  assert.deepEqual(fromHud(toHud(jet)), jet);
});

test("a name taken gets a number, never too long", () => {
  const taken = [{ name: "ORBIT" }, { name: "ORBIT 2" }, { name: "X".repeat(30) }];
  assert.equal(freshName("DAWN", taken), "DAWN");
  assert.equal(freshName("ORBIT", taken), "ORBIT 3");
  assert.equal(freshName("X".repeat(30), taken), `${"X".repeat(28)} 2`);
});

test("the gallery says once what a dashboard is made of", () => {
  const parts = partsOf(ready("fast-jet"), wordsOf);
  assert.equal(new Set(parts).size, parts.length);
  assert.ok(parts.includes("Screens, nine pages each"));
});

test("the instruments show a value as soon as it comes: nothing follows it late", () => {
  // STARFIGHTER's compass took 0.75 s to catch up with the ship (seen by the user, 2026-12-30).
  for (const folder of ["mfd", "dashboards"]) {
    const files = new URL(`../src/${folder}/`, import.meta.url);
    for (const name of readdirSync(files)) {
      const text = readFileSync(new URL(name, files), "utf-8");
      assert.ok(!text.includes("requestAnimationFrame"), `${folder}/${name}`);
      assert.ok(!/^\s*transition(-\w+)?:/m.test(text), `${folder}/${name}`);
    }
  }
});
