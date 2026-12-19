import assert from "node:assert/strict";
import test from "node:test";

import { TEXT_SIZES, textSize } from "../src/textSize.ts";
import * as server from "./server.mjs";

test("the text sizes are the server's, NORMAL changes nothing", () => {
  assert.deepEqual(TEXT_SIZES.map((size) => size.id), server.list("preferences", "TEXT_SIZES"));
  assert.equal(TEXT_SIZES[0].pixels, 16);
  assert.equal(textSize("large"), "large");
  assert.equal(textSize(undefined), "normal");
});
