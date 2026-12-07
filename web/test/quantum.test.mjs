import assert from "node:assert/strict";
import test from "node:test";

import { distanceText, etaText, quantumView } from "../src/quantum.ts";

const Q = "vehicle.state.quantum_travel.";

test("LIVE (no quantum travel) and a drive at rest show nothing", () => {
  assert.equal(quantumView({ "vehicle.state.flight.instruments.speed": 120 }), null);
  for (const state of ["QUANTUM_TRAVEL_STATE_UNSPECIFIED", "QUANTUM_TRAVEL_STATE_OFF", "QUANTUM_TRAVEL_STATE_IDLE"]) {
    assert.equal(quantumView({ [`${Q}state`]: state, [`${Q}destination.display_name`]: "ArcCorp" }), null);
  }
});

test("spooling shows the spool and calibration, travelling the time and distance left", () => {
  assert.deepEqual(
    quantumView({
      [`${Q}state`]: "QUANTUM_TRAVEL_STATE_ALIGNING",
      [`${Q}spool_ratio`]: 0.456,
      [`${Q}calibration_ratio`]: 1.2,
      [`${Q}destination.display_name`]: " ArcCorp ",
      [`${Q}eta_seconds`]: 40
    }),
    { phase: "aligning", label: "SPOOLING", destination: "ArcCorp", spool: 46, calibration: 100, eta: null, distance: null }
  );
  assert.deepEqual(
    quantumView({
      [`${Q}state`]: "QUANTUM_TRAVEL_STATE_TRAVELING",
      [`${Q}eta_seconds`]: 192.4,
      [`${Q}remaining_distance_m`]: 1215000000
    }),
    { phase: "traveling", label: "IN QUANTUM", destination: null, spool: null, calibration: null, eta: "3 MIN 12 S", distance: "1.22 Gm" }
  );
  assert.equal(quantumView({ [`${Q}state`]: "QUANTUM_TRAVEL_STATE_COOLDOWN" }).label, "COOLDOWN");
});

test("times and distances read like the game's", () => {
  assert.equal(etaText(42.4), "42 S");
  assert.equal(etaText(3900), "1 H 5 MIN");
  assert.equal(etaText(null), null);
  assert.equal(distanceText(850), "850 m");
  assert.equal(distanceText(12400), "12.4 km");
  assert.equal(distanceText(305_000_000), "305 Mm");
  assert.equal(distanceText(-1), null);
});
