import assert from "node:assert/strict";
import test from "node:test";

import { POWER_SYSTEMS, indexedRecords, numberValue, onlinePowerSystems, percent } from "../src/dashboard.ts";

test("percent: fractions scale up, levels clamp, no value stays unset", () => {
  assert.equal(percent(0.42), 42);
  assert.equal(percent(73), 73);
  assert.equal(percent(150), 100);
  assert.equal(percent(3.4028234663852886e38), null);
  assert.equal(percent("full"), null);
  assert.equal(percent(undefined), null);
});

test("numberValue refuses the game's no-value float", () => {
  assert.equal(numberValue(12.5), 12.5);
  assert.equal(numberValue(-3.4028234663852886e38), null);
  assert.equal(numberValue(true), null);
});

test("onlinePowerSystems counts only systems that are on", () => {
  const values = { [POWER_SYSTEMS[0].path]: true, [POWER_SYSTEMS[1].path]: false, [POWER_SYSTEMS[2].path]: true };
  assert.equal(onlinePowerSystems(values), 2);
});

test("indexedRecords groups rows by index, in order", () => {
  const values = {
    "events.events.2.type": "Second",
    "events.events.0.type": "First",
    "events.events.x.type": "ignored",
    "events.events.3": "no field",
    "other.0.type": "elsewhere"
  };
  assert.deepEqual(indexedRecords("events.events.", values), [{ type: "First" }, { type: "Second" }]);
});
