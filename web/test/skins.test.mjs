import assert from "node:assert/strict";
import test from "node:test";
import * as server from "./server.mjs";
import { THEMES as GALLERY_THEMES } from "../../gallery/src/panel.mjs";
import { DEFAULT_THEME, PANEL_THEMES, themeLabel, THEMES } from "../src/cockpit.ts";
import { cut, pill, skinAccent, skinOf, skinReading } from "../src/skins/skin.ts";

test("panel themes: the same list in cockpit.ts, controls.rs and the gallery's server", () => {
  assert.deepEqual([...THEMES], server.list("controls", "THEMES"));
  assert.deepEqual([...THEMES], [...GALLERY_THEMES]);
});

test("STARFIGHTER and FAST JET are chosen by the player; the older themes keep their look", () => {
  assert.deepEqual(THEMES.filter((theme) => skinOf(theme)), ["starfighter", "fast-jet"]);
  assert.equal(skinOf("starfighter"), "sc");
  assert.equal(skinOf("fast-jet"), "jet");
  assert.equal(skinOf(undefined), null);
  assert.equal(skinOf(DEFAULT_THEME), null);
  assert.ok(PANEL_THEMES.includes("starfighter") && PANEL_THEMES.includes("fast-jet"));
  assert.equal(themeLabel("fast-jet"), "FAST JET");
});

test("the ready-made colours follow the app theme; one the player chose stays", () => {
  assert.equal(skinAccent("#5DD39E", "sc"), "var(--ok)");
  assert.equal(skinAccent("#ff5a4a", "jet"), "var(--bad)");
  assert.equal(skinAccent("#123456", "sc"), "#123456");
  assert.equal(skinAccent(null, "sc"), null);
  assert.equal(skinAccent("#5dd39e", null), "#5dd39e", "no look: nothing changes");
  assert.equal(skinReading("#5dd39e", "jet"), "", "what is well has no colour of its own");
  assert.equal(skinReading("#ffb347", "jet"), "var(--warn)");
  assert.equal(skinReading("#5dd39e", null), "#5dd39e");
});

test("the frames are closed paths, cut only at the corners named", () => {
  assert.equal(cut(0, 0, 100, 50, 10, "tl"), "M10 0H100l0 0V50l0 0H0l0 0V10Z");
  assert.match(cut(0, 0, 100, 50), /^M10 0H100.*Z$/);
  assert.match(pill(0, 0, 100, 40), /^M20 0H80a20 20 .*Z$/);
});
