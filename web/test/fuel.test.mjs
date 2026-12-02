import assert from "node:assert/strict";
import test from "node:test";

import { FuelTracker, formatJumps, formatMinutes, fuelFraction } from "../src/fuel.ts";

const SHIP = "DRAK_Marauder_1";

test("hydrogen: minutes left at the measured rate, nothing while idle", () => {
  const tracker = new FuelTracker();
  // 1 % per 10 s from 70 % -> 70 % / (0.1 %/s) = 700 s ≈ 11.7 min.
  for (let s = 0; s <= 60; s += 2) tracker.update(s * 1000, SHIP, 0.7 - 0.001 * s, 0.9);
  const minutes = tracker.estimate().hydrogenMinutes;
  assert.ok(minutes !== null && Math.abs(minutes - (0.64 / 0.001) / 60) < 0.01, String(minutes));

  const idle = new FuelTracker();
  for (let s = 0; s <= 60; s += 2) idle.update(s * 1000, SHIP, 0.7, 0.9);
  assert.equal(idle.estimate().hydrogenMinutes, null);
});

test("hydrogen: a refuel or a new ship starts over", () => {
  const tracker = new FuelTracker();
  for (let s = 0; s <= 40; s += 2) tracker.update(s * 1000, SHIP, 0.5 - 0.001 * s, 0.9);
  tracker.update(42_000, SHIP, 0.95, 0.9);
  assert.equal(tracker.estimate().hydrogenMinutes, null);
  for (let s = 44; s <= 90; s += 2) tracker.update(s * 1000, SHIP, 0.95 - 0.001 * (s - 44), 0.9);
  assert.notEqual(tracker.estimate().hydrogenMinutes, null);
  tracker.update(92_000, "RSI_Perseus_2", 0.9, 0.9);
  assert.equal(tracker.estimate().hydrogenMinutes, null);
});

test("quantum: jumps left like the last one, once the jump is over", () => {
  const tracker = new FuelTracker();
  tracker.update(0, SHIP, 0.7, 0.9);
  // A jump burns 20 % over 10 s.
  for (let s = 1; s <= 10; s += 1) tracker.update(s * 1000, SHIP, 0.7, 0.9 - 0.02 * s);
  assert.equal(tracker.estimate().quantumJumps, null); // still jumping
  for (let s = 11; s <= 16; s += 1) tracker.update(s * 1000, SHIP, 0.7, 0.7);
  const estimate = tracker.estimate();
  assert.ok(Math.abs(estimate.lastJumpUse - 0.2) < 1e-9);
  assert.equal(estimate.quantumJumps, 3); // 70 % / 20 %
});

test("quantum: the last jump survives frames without a ship", () => {
  const tracker = new FuelTracker();
  tracker.update(0, SHIP, 0.7, 0.9);
  for (let s = 1; s <= 10; s += 1) tracker.update(s * 1000, SHIP, 0.7, 0.9 - 0.02 * s);
  for (let s = 11; s <= 16; s += 1) tracker.update(s * 1000, SHIP, 0.7, 0.7);
  for (let s = 17; s <= 20; s += 1) tracker.update(s * 1000, undefined, null, null);
  tracker.update(21_000, SHIP, 0.7, 0.7);
  const estimate = tracker.estimate();
  assert.ok(Math.abs(estimate.lastJumpUse - 0.2) < 1e-9);
  assert.equal(estimate.quantumJumps, 3);
});

test("values and labels", () => {
  assert.equal(fuelFraction(71), 0.71);
  assert.equal(fuelFraction(0.71), 0.71);
  assert.equal(fuelFraction("x"), null);
  assert.equal(formatMinutes(null), "—");
  assert.equal(formatMinutes(0.4), "<1 MIN");
  assert.equal(formatMinutes(11.7), "~12 MIN");
  assert.equal(formatMinutes(150), "~2.5 H");
  assert.equal(formatJumps(1), "≈1 JUMP");
  assert.equal(formatJumps(3), "≈3 JUMPS");
});
