import assert from "node:assert/strict";
import test from "node:test";

import { SETTINGS_SECTIONS, sectionBadge, sectionsWith, stepSection } from "../src/settingsSections.ts";

test("the SETTINGS categories come in a fixed order", () => {
  assert.deepEqual(SETTINGS_SECTIONS.map((section) => section.id), ["appearance", "game", "telemetry", "ship-images", "stream-deck", "cloud-save", "updates", "help"]);
  assert.deepEqual(SETTINGS_SECTIONS.map((section) => section.label), ["APPEARANCE", "GAME", "TELEMETRY", "SHIP IMAGES", "STREAM DECK", "CLOUD SAVE", "UPDATES", "HELP"]);
  for (const section of SETTINGS_SECTIONS) assert.ok(section.hint.length > 0);
});

test("the arrow keys move through the categories and wrap", () => {
  assert.equal(stepSection("appearance", 1), "game");
  assert.equal(stepSection("help", 1), "appearance");
  assert.equal(stepSection("appearance", -1), "help");
  assert.equal(stepSection("updates", -1), "cloud-save");
  assert.equal(stepSection("updates", -1, sectionsWith(false)), "stream-deck");
  assert.deepEqual(sectionsWith(true), SETTINGS_SECTIONS);
});

test("a badge shows only on its own category", () => {
  const both = { updateReady: true, recording: true };
  assert.equal(sectionBadge("updates", both), "dot");
  assert.equal(sectionBadge("help", both), "rec");
  assert.equal(sectionBadge("appearance", both), null);
  assert.equal(sectionBadge("updates", { updateReady: false, recording: true }), null);
  assert.equal(sectionBadge("help", { updateReady: true, recording: false }), null);
});
