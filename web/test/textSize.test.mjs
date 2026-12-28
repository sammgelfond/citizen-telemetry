import assert from "node:assert/strict";
import test from "node:test";

import { storedOwnTextSize, storeOwnTextSize, TEXT_SIZES, textSize } from "../src/textSize.ts";
import * as server from "./server.mjs";

test("the text sizes are the server's, NORMAL changes nothing", () => {
  assert.deepEqual(TEXT_SIZES.map((size) => size.id), server.list("preferences", "TEXT_SIZES"));
  assert.equal(TEXT_SIZES[0].pixels, 16);
  assert.equal(textSize("large"), "large");
  assert.equal(textSize(undefined), "normal");
});

test("a phone keeps its own size until it follows the PC again", () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  assert.equal(storedOwnTextSize(), null);
  storeOwnTextSize("larger");
  assert.equal(storedOwnTextSize(), "larger");
  storeOwnTextSize(null);
  assert.equal(storedOwnTextSize(), null);
  kept.set("own-text-size", "huge");
  assert.equal(storedOwnTextSize(), null);
});
