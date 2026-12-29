import assert from "node:assert/strict";
import { test } from "node:test";
import { ours as served } from "../../gallery/src/ours.mjs";
import { insert } from "../../gallery/src/insert.mjs";
import { cleaners } from "../../gallery/src/panel.mjs";
import { look, risksOf } from "../../gallery/src/robot.mjs";
import { hudOfShape, KINDS, MAX_ABOUT, MAX_BY, shownPanels, templateOfShape, themeOfShape, WHATS, whatOf } from "../src/gallery.ts";
import { HUD_PRESETS } from "../src/huds.ts";
import { APP_ONLY, OURS } from "../src/ours.ts";
import { PRESETS } from "../src/presets.ts";
import { parseLook } from "../src/themeShapes.ts";

const of = (what) => OURS.filter(({ panel }) => panel.what === what);
const plain = (value) => JSON.parse(JSON.stringify(value));

test("everything of ours comes with the app: what the server shows, and what the app had already", () => {
  assert.deepEqual(WHATS.map((what) => of(what).length), [10, 19, 9, 12, 8]);
  assert.equal(new Set(OURS.map(({ panel }) => panel.id)).size, OURS.length);
  assert.deepEqual(served.map((one) => one.id), OURS.map(({ panel }) => panel.id).filter((id) => !APP_ONLY.has(id)));
  for (const { panel, shape } of OURS) {
    // The app's own rule for an identifier (valid_id in gallery.rs).
    assert.match(panel.id, /^[a-z0-9-]{3,40}$/);
    assert.ok(panel.ours && panel.about && panel.about.length <= MAX_ABOUT && panel.by.length <= MAX_BY && KINDS[panel.what].includes(panel.kind), panel.id);
    assert.deepEqual([panel.what, panel.title, panel.id], [whatOf(shape), shape.title, shape.id]);
    assert.deepEqual(panel.risks, risksOf(cleaners[panel.what](plain(shape))), panel.id);
  }
});

test("the panels in + PANEL and the HUDs in ADD A HUD until 2.11.0 are all there, first in their list", () => {
  assert.deepEqual(of("panel").slice(0, 5).map(({ panel }) => panel.title), ["COMPLETE", "STARFIGHTER", "FAST JET", "SALVAGE", "MINING"]);
  assert.deepEqual(PRESETS.map((preset) => preset.title).filter((title) => !of("panel").some(({ panel }) => panel.title === title)), []);
  const ready = HUD_PRESETS.filter((preset) => preset.kind === "activity");
  assert.deepEqual(of("hud").slice(0, ready.length).map(({ panel }) => `${panel.title} HUD`), ready.map((preset) => preset.name));
});

test("one of ours can be taken, and nobody shares the very same", () => {
  const others = [...insert.map((one) => ({ ...one, insert: true }))];
  for (const { panel, shape } of OURS.filter(({ panel }) => APP_ONLY.has(panel.id))) {
    const seen = look({ what: panel.what, panel: cleaners[panel.what](plain(shape)), kind: panel.kind }, others);
    assert.match(seen.checks.find((one) => one.id === "new").note, /^The app already has it/, panel.id);
  }
  for (const { shape } of of("hud")) assert.ok(hudOfShape(shape, new Set()).buttons.length === shape.buttons.length && shape.buttons.length);
  for (const { shape } of of("widget")) assert.equal(templateOfShape(shape, "tpl-1").name, shape.title);
  for (const { shape } of of("theme")) assert.ok(parseLook(themeOfShape(shape)));
});

test("each dashboard of screens has its HUDs, one to fly and one to fight, in its own look; an older app, which cannot draw it, is never offered them", () => {
  for (const look of ["starfighter", "fast-jet"]) {
    const huds = of("hud").filter(({ shape }) => shape.theme === look);
    assert.deepEqual(huds.map(({ panel }) => [panel.id, panel.kind]), [[`ours-hud-${look}-flight`, "FLYING"], [`ours-hud-${look}-fight`, "COMBAT"]]);
    for (const { panel, shape } of huds) {
      assert.ok(APP_ONLY.has(panel.id));
      assert.equal(hudOfShape(shape, new Set()).theme, look);
      assert.deepEqual([shape.show?.when ?? shape.hud?.show?.when, panel.risks], ["ship", []]);
    }
  }
});

test("a search finds ours by its name, what it is for and its kind", () => {
  const found = (find, kind = "ALL") => shownPanels(of("panel").map(({ panel }) => panel), { kind, find, sort: "MOST ADDED" }).map((panel) => panel.title);
  assert.deepEqual(found("fast jet"), ["FAST JET"]);
  assert.deepEqual(found("", "MINING & SALVAGE").sort(), ["MINING", "SALVAGE"]);
  assert.equal(found("citizen telemetry").length, 10);
});
