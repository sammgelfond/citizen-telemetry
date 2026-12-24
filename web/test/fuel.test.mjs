import assert from "node:assert/strict";
import test from "node:test";

import { FuelTracker, formatMinutes, fuelFraction, gmText, parseQuantumUse, quantumRange } from "../src/fuel.ts";
import { parseShipSpecs } from "../src/shipSpecs.ts";

const SHIP = "DRAK_Marauder_1";
const rounded = ({ now, full, measured }) => ({ now: Math.round(now), full: Math.round(full), measured });

test("hydrogen: minutes left at the measured rate, nothing while idle", () => {
  const tracker = new FuelTracker();
  // 1 % per 10 s from 70 % -> 70 % / (0.1 %/s) = 700 s ≈ 11.7 min.
  for (let s = 0; s <= 60; s += 2) tracker.update(s * 1000, SHIP, 0.7 - 0.001 * s);
  const minutes = tracker.hydrogenMinutes();
  assert.ok(minutes !== null && Math.abs(minutes - (0.64 / 0.001) / 60) < 0.01, String(minutes));

  const idle = new FuelTracker();
  for (let s = 0; s <= 60; s += 2) idle.update(s * 1000, SHIP, 0.7);
  assert.equal(idle.hydrogenMinutes(), null);
});

test("hydrogen: a refuel or a new ship starts over", () => {
  const tracker = new FuelTracker();
  for (let s = 0; s <= 40; s += 2) tracker.update(s * 1000, SHIP, 0.5 - 0.001 * s);
  tracker.update(42_000, SHIP, 0.95);
  assert.equal(tracker.hydrogenMinutes(), null);
  for (let s = 44; s <= 90; s += 2) tracker.update(s * 1000, SHIP, 0.95 - 0.001 * (s - 44));
  assert.notEqual(tracker.hydrogenMinutes(), null);
  tracker.update(92_000, "RSI_Perseus_2", 0.9);
  assert.equal(tracker.hydrogenMinutes(), null);
});

test("quantum: how far the tank goes, by the ship's own jump before the drive it is sold with", () => {
  const values = (level, ship = SHIP) => ({ "vehicle.state.class_name": ship, "vehicle.state.flight.instruments.quantum_fuel": level });
  const specs = parseShipSpecs({ ship: SHIP, quantum: 0.6, quantumUse: 0.01 });
  assert.deepEqual(rounded(quantumRange(values(0.5), specs, null)), { now: 30, full: 60, measured: false });
  const use = parseQuantumUse({ ship: SHIP, perGm: 0.02 });
  assert.deepEqual(rounded(quantumRange(values(50), specs, use)), { now: 25, full: 50, measured: true });
  // Another ship's jump, or another ship's specs, say nothing.
  assert.equal(quantumRange(values(0.5, "RSI_Perseus_2"), specs, use), null);
  assert.equal(quantumRange(values(0.5), parseShipSpecs({ ship: SHIP, quantumUse: 0.01 }), null), null);
  assert.equal(quantumRange(values(undefined), specs, use), null);
  assert.equal(quantumRange({}, null, null), null);
  for (const raw of [null, {}, { ship: SHIP }, { ship: SHIP, perGm: 0 }, { ship: 3, perGm: 1 }]) assert.equal(parseQuantumUse(raw), null);
});

test("values and labels", () => {
  assert.equal(fuelFraction(71), 0.71);
  assert.equal(fuelFraction(0.71), 0.71);
  assert.equal(fuelFraction("x"), null);
  assert.equal(formatMinutes(null), "—");
  assert.equal(formatMinutes(0.4), "<1 MIN");
  assert.equal(formatMinutes(11.7), "~12 MIN");
  assert.equal(formatMinutes(150), "~2.5 H");
  assert.equal(gmText(38.4), "38 Gm");
  assert.equal(gmText(9.96), "10 Gm");
  assert.equal(gmText(4.21), "4.2 Gm");
});
