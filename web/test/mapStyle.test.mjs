import assert from "node:assert/strict";
import test from "node:test";

import { MAP_STYLES, mapStyleOf } from "../src/mapStyle.ts";
import * as server from "./server.mjs";

test("the map styles are the server's, NIGHT SKY without a choice", () => {
  assert.deepEqual(MAP_STYLES.map((style) => style.id), server.list("preferences", "MAP_STYLES"));
  assert.ok(server.source("server").includes('"mapStyle": self.preferences.map_style'));
  assert.equal(mapStyleOf("starmap"), "starmap");
  assert.equal(mapStyleOf(undefined), "night");
  assert.equal(mapStyleOf("made-up"), "night");
});
