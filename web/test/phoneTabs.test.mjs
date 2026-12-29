import assert from "node:assert/strict";
import test from "node:test";

import { PHONE_TABS, pageStepByKey, phoneTabByKey } from "../src/phoneTabs.ts";

test("the arrow keys go from one tab to the next, and stop at both ends", () => {
  const met = ["cockpit"];
  for (let next = phoneTabByKey("cockpit", "ArrowRight"); next; next = phoneTabByKey(next, "ArrowRight")) met.push(next);
  assert.deepEqual(met, [...PHONE_TABS]);
  assert.equal(phoneTabByKey("dashboard", "ArrowLeft"), "cockpit");
  assert.equal(phoneTabByKey("cockpit", "ArrowLeft"), null);
  assert.equal(phoneTabByKey("cockpit", "Enter"), null);
  assert.equal(phoneTabByKey("huds", "ArrowRight"), null);
});

test("up and down turn the cockpit's pages, never the tabs", () => {
  assert.equal(pageStepByKey("ArrowDown"), 1);
  assert.equal(pageStepByKey("ArrowUp"), -1);
  for (const key of ["ArrowLeft", "ArrowRight", "PageDown", "Enter"]) assert.equal(pageStepByKey(key), 0);
  for (const key of ["ArrowUp", "ArrowDown"]) assert.equal(phoneTabByKey("cockpit", key), null);
});
