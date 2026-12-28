import assert from "node:assert/strict";
import test from "node:test";

import { PHONE_TABS, phoneTabByKey } from "../src/phoneTabs.ts";

test("the arrow keys go from one tab to the next, and stop at both ends", () => {
  const met = ["cockpit"];
  for (let next = phoneTabByKey("cockpit", "ArrowRight"); next; next = phoneTabByKey(next, "ArrowRight")) met.push(next);
  assert.deepEqual(met, [...PHONE_TABS]);
  assert.equal(phoneTabByKey("dashboard", "ArrowLeft"), "cockpit");
  assert.equal(phoneTabByKey("cockpit", "ArrowLeft"), null);
  assert.equal(phoneTabByKey("cockpit", "Enter"), null);
  assert.equal(phoneTabByKey("huds", "ArrowRight"), null);
});
