import assert from "node:assert/strict";
import test from "node:test";

import { cardFlashes, motionMode } from "../src/motion.ts";

test("motion follows the setting and Windows", () => {
  assert.equal(motionMode(true, false), "full");
  assert.equal(motionMode(true, true), "reduced");
  assert.equal(motionMode(false, false), "reduced");
});

test("shields flash only when they fall to zero", () => {
  const key = "vehicle.state.shields.level";
  assert.deepEqual(cardFlashes({ [key]: 0.4 }, { [key]: 0 }, [], []), [{ card: "shields", tone: "alert" }]);
  assert.deepEqual(cardFlashes({ [key]: 0 }, { [key]: 0 }, [], []), []);
  assert.deepEqual(cardFlashes({}, { [key]: 0 }, [], []), []); // first message
});

test("flight flashes when a quantum jump starts", () => {
  const key = "vehicle.state.quantum_travel.state";
  const traveling = "QUANTUM_TRAVEL_STATE_TRAVELING";
  assert.deepEqual(cardFlashes({ [key]: "QUANTUM_TRAVEL_STATE_ALIGNING" }, { [key]: traveling }, [], []), [{ card: "flight", tone: "info" }]);
  assert.deepEqual(cardFlashes({}, { [key]: traveling }, [], []), []); // first message
  assert.deepEqual(cardFlashes({ [key]: traveling }, { [key]: traveling }, [], []), []);
  // The SCM/NAV mode being ready is not a jump.
  const mode = "vehicle.state.master_mode.spooled";
  assert.deepEqual(cardFlashes({ [mode]: false }, { [mode]: true }, [], []), []);
});

test("missions flash when an active one ends", () => {
  const active = [{ id: "a", state: "active" }, { id: "b", state: "active" }];
  assert.deepEqual(cardFlashes({}, {}, active, [{ id: "a", state: "completed" }, { id: "b", state: "active" }]), [{ card: "missions", tone: "good" }]);
  assert.deepEqual(cardFlashes({}, {}, active, [{ id: "a", state: "failed" }, { id: "b", state: "active" }]), [{ card: "missions", tone: "alert" }]);
  assert.deepEqual(cardFlashes({}, {}, [], [{ id: "a", state: "completed" }]), []); // first message
  assert.deepEqual(cardFlashes({}, {}, active, [{ id: "z", state: "completed" }]), []); // a new Game.log
  assert.deepEqual(cardFlashes({}, {}, [{ id: "a", state: "completed" }], [{ id: "a", state: "completed" }]), []);
});
