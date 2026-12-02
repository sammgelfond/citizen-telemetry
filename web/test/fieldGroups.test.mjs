import assert from "node:assert/strict";
import test from "node:test";

import { fieldCategory, groupFields } from "../src/fieldGroups.ts";

const field = (path, label = path) => ({ path, label });

test("fields land in the right category", () => {
  assert.equal(fieldCategory("vehicle.state.annunciators.misl"), "Warnings & indicators");
  assert.equal(fieldCategory("vehicle.state.flight.state.gear"), "Landing gear & VTOL");
  assert.equal(fieldCategory("vehicle.state.shields.faces.0"), "Shields");
  assert.equal(fieldCategory("vehicle.state.lights_enabled"), "Ship, power & doors");
  assert.equal(fieldCategory("vehicle.state.flight.instruments.altitude"), "Flight instruments");
  assert.equal(fieldCategory("vehicle.state.flight.settings.ifcs_esp.enabled"), "Flight settings");
  assert.equal(fieldCategory("weapons.countermeasures.0.amount"), "Countermeasures");
  assert.equal(fieldCategory("weapons.weapons.0.ready_to_fire"), "Weapons");
  assert.equal(fieldCategory("actor.vitals.health.current"), "Pilot");
  assert.equal(fieldCategory("actor.environment.gravity"), "Environment");
  assert.equal(fieldCategory("something.new"), "Other");
});

test("groups keep a fixed order and put key fields first", () => {
  const groups = groupFields([
    field("weapons.weapons.0.name", "A weapon"),
    field("vehicle.state.flight.state.is_landed", "Landed"),
    field("vehicle.state.annunciators.cool", "Cooling"),
    field("vehicle.state.flight.state.gear", "Landing gear"),
    field("vehicle.state.annunciators.misl", "Missile warning"),
    field("vehicle.state.flight.state.vtol", "VTOL")
  ]);
  assert.deepEqual(
    groups.map((group) => group.label),
    ["Warnings & indicators", "Landing gear & VTOL", "Weapons"]
  );
  assert.deepEqual(groups[0].fields.map((item) => item.label), ["Missile warning", "Cooling"]);
  assert.deepEqual(groups[1].fields.map((item) => item.label), ["Landing gear", "VTOL", "Landed"]);
  assert.equal(groupFields([field("x")], () => false).length, 0);
});
