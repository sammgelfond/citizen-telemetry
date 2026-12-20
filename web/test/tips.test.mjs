import assert from "node:assert/strict";
import test from "node:test";

import { parseTips, TIP_IDS, TIPS } from "../src/tips.ts";
import { list } from "./server.mjs";

test("the tips are the server's, one short text each", () => {
  assert.deepEqual(TIP_IDS, list("preferences", "TIPS"));
  for (const text of Object.values(TIPS)) assert.ok(text.length <= 160, text);
  assert.deepEqual(parseTips(["logbook", "cockpit", "nope", 3]), ["cockpit", "logbook"]);
  assert.deepEqual(parseTips(undefined), []);
});
