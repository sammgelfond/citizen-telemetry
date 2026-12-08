import assert from "node:assert/strict";
import test from "node:test";

import { formatHudValue, hudArea, hudIdFromSearch, NO_HUD_WINDOWS, parseHuds, parseHudWindows } from "../src/huds.ts";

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
