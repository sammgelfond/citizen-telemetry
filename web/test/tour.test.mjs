import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { tourKey, tourStops } from "../src/tour.ts";
import { mainTabs } from "../src/windowing.ts";

const page = readFileSync(new URL("../src/App.svelte", import.meta.url), "utf-8");

test("the tour shows every tab, in the order of the bar", () => {
  for (const gallery of [true, false]) {
    const tabs = mainTabs(gallery);
    assert.deepEqual(tourStops(gallery).map((stop) => stop.id).filter((id) => tabs.includes(id)), [...tabs]);
  }
  assert.ok(!tourStops(false).some((stop) => stop.id === "gallery"));
});

test("the tour never opens a tab that asks a server by itself", () => {
  const opened = tourStops(true).map((stop) => stop.opens);
  assert.ok(!opened.includes("gallery") && !opened.includes("social"));
});

test("what a stop lights is in the page", () => {
  for (const { target } of tourStops(true)) {
    if (target.startsWith("#")) assert.ok(page.includes("id={`${tab}-tab`}"));
    else assert.ok(page.includes(target.slice(1, -1)), target);
  }
});

test("each stop is short", () => {
  for (const stop of tourStops(true)) {
    assert.ok(stop.text.length <= 150, `${stop.id}: ${stop.text.length}`);
    assert.ok(stop.start.length <= 130, `${stop.id}: ${stop.start.length}`);
  }
});

test("the arrows stop at both ends", () => {
  assert.equal(tourKey("ArrowRight", 0, 3), 1);
  assert.equal(tourKey("ArrowRight", 2, 3), null);
  assert.equal(tourKey("ArrowLeft", 0, 3), null);
  assert.equal(tourKey("ArrowLeft", 2, 3), 1);
  assert.equal(tourKey("Enter", 1, 3), null);
});
