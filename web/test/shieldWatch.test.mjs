import assert from "node:assert/strict";
import test from "node:test";

import { createShieldWatch } from "../src/shieldWatch.ts";

const LEVEL = "vehicle.state.shields.level";
const FACE = "vehicle.state.shields.faces.0";
const frame = (mode, level, more = {}) => ({
  "vehicle.state.master_mode.mode": `VEHICLE_MASTER_MODE_${mode}`,
  [LEVEL]: level,
  ...more
});
const rule = (more = {}) => ({
  id: "custom-shields",
  custom: true,
  label: "Shields",
  sourceType: "field",
  fieldPath: LEVEL,
  operator: "below",
  threshold: 15,
  enabled: true,
  ...more
});

/** Whether the rule is quiet after each frame. */
function follow(watched, ...frames) {
  const watch = createShieldWatch();
  return frames.map((values) => {
    watch.update(values);
    return watch.quiet(watched);
  });
}

test("a low-shield alert is quiet in NAV and speaks in SCM", () => {
  assert.deepEqual(follow(rule(), frame("SCM", 1), frame("SCM", 0.1), frame("NAVIGATION", 0)), [false, false, true]);
  assert.deepEqual(follow({ id: "shields_low", enabled: true }, frame("SCM", 0.1), frame("NAVIGATION", 0)), [false, true]);
});

test("back in SCM it stays quiet until the shields are over its level", () => {
  const back = [frame("NAVIGATION", 0), frame("SCM", 0), frame("SCM", 0.1), frame("SCM", 0.2), frame("SCM", 0.1)];
  assert.deepEqual(follow(rule(), ...back), [true, true, true, false, false]);
});

test("a hit while the shields charge lets it speak", () => {
  assert.deepEqual(
    follow(rule(), frame("NAVIGATION", 0), frame("SCM", 0.1), frame("SCM", 0.095), frame("SCM", 0.05)),
    [true, true, true, false]
  );
  // One face goes down while the whole still climbs.
  assert.deepEqual(
    follow(rule(), frame("NAVIGATION", 0), frame("SCM", 0.05, { [FACE]: 0.1 }), frame("SCM", 0.06, { [FACE]: 0 })),
    [true, true, false]
  );
});

test("a shield face and 'equals 0' count as low shields too", () => {
  const nav = frame("NAVIGATION", 0, { [FACE]: 0 });
  assert.deepEqual(follow(rule({ fieldPath: FACE, threshold: 0.2 }), nav), [true]);
  assert.deepEqual(follow(rule({ operator: "equals", threshold: 0 }), nav), [true]);
});

test("other alerts, and shields going up, are never quiet", () => {
  const nav = frame("NAVIGATION", 0);
  assert.deepEqual(follow(rule({ fieldPath: "vehicle.state.health" }), nav), [false]);
  assert.deepEqual(follow(rule({ operator: "above", threshold: 90 }), nav), [false]);
  assert.deepEqual(follow({ id: "hull_low", enabled: true }, nav), [false]);
  assert.deepEqual(follow({ id: "gear_deployed", enabled: true }, nav), [false]);
});

test("a game that sends no mode changes nothing", () => {
  assert.deepEqual(follow(rule(), { [LEVEL]: 1 }, { [LEVEL]: 0 }), [false, false]);
});
