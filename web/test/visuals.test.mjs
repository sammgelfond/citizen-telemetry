import assert from "node:assert/strict";
import test from "node:test";

import {
  annunciatorFlashing,
  annunciatorLabel,
  annunciatorTone,
  deploymentPhase,
  deploymentText,
  holoToneForLevel,
  HOLO_GREY,
  HOLO_TINTS,
  isMoving,
  levelTone,
  polarPoint,
  arcLeft,
  shieldArcs,
  shieldFaces,
  shieldQuadrants,
  shieldPercent,
  shipDisplayName,
  shipImageUrl,
  shipPhotoUrl,
  vehicleShape
} from "../src/visuals.ts";

test("maps deployment states, keeping a missing field distinct from an unknown one", () => {
  assert.equal(deploymentPhase(undefined), "absent");
  assert.equal(deploymentPhase("VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED"), "unknown");
  assert.equal(deploymentPhase("VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED"), "retracted");
  assert.equal(deploymentPhase("VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING"), "deploying");
  assert.equal(deploymentPhase("VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"), "deployed");
  assert.equal(deploymentPhase("VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING"), "retracting");
  assert.equal(isMoving("deploying"), true);
  assert.equal(isMoving("deployed"), false);
  assert.equal(deploymentText("absent", "LANDING GEAR"), "NO LANDING GEAR");
  assert.equal(deploymentText("retracting", "GEAR"), "GEAR RETRACTING");
});

test("flashing annunciators keep their severity instead of falling back to N/A", () => {
  assert.equal(annunciatorTone("ANNUNCIATOR_STATE_MINOR_FLASHING"), "warning");
  assert.equal(annunciatorLabel("ANNUNCIATOR_STATE_MINOR_FLASHING"), "CAUTION");
  assert.equal(annunciatorTone("ANNUNCIATOR_STATE_MAJOR_FLASHING"), "critical");
  assert.equal(annunciatorFlashing("ANNUNCIATOR_STATE_MAJOR_FLASHING"), true);
  assert.equal(annunciatorFlashing("ANNUNCIATOR_STATE_MAJOR_ON"), false);
  assert.equal(annunciatorTone(undefined), "unknown");
  assert.equal(annunciatorLabel("ANNUNCIATOR_STATE_UNSPECIFIED"), "N/A");
});

test("shield values and colour thresholds", () => {
  assert.equal(shieldPercent(0.84), 84);
  assert.equal(shieldPercent(72), 72);
  assert.equal(shieldPercent(140), 100);
  assert.equal(shieldPercent("x"), null);
  assert.equal(levelTone(60), "good");
  assert.equal(levelTone(59.9), "caution");
  assert.equal(levelTone(29), "danger");
  assert.equal(levelTone(null), "none");
});

test("shield arcs split the ring evenly with face 1 at the top", () => {
  assert.deepEqual(shieldArcs(1), [{ index: 0, start: 0, span: 360, middle: 0 }]);
  const four = shieldArcs(4, 8);
  assert.deepEqual(four.map((arc) => arc.middle), [0, 90, 180, 270]);
  assert.ok(four.every((arc) => arc.span === 82));
  assert.equal(four[0].start, -41);
  assert.equal(shieldArcs(2).length, 2);
  const top = polarPoint(50, 50, 10, 0);
  assert.ok(Math.abs(top.x - 50) < 1e-9 && Math.abs(top.y - 40) < 1e-9);
  const right = polarPoint(50, 50, 10, 90);
  assert.ok(Math.abs(right.x - 60) < 1e-9 && Math.abs(right.y - 50) < 1e-9);
});

test("a shield arc shrinks towards its middle, on every side alike", () => {
  for (const arc of shieldArcs(4, 8)) {
    assert.deepEqual(arcLeft(arc, 100), { start: arc.start, span: arc.span });
    const half = arcLeft(arc, 50);
    assert.equal(half.span, 41);
    assert.equal(half.start + half.span / 2, arc.middle);
    assert.equal(arcLeft(arc, 0).span, 0);
    assert.equal(arcLeft(arc, 130).span, arc.span);
  }
});

test("reads shield faces in index order and ignores other fields", () => {
  const faces = shieldFaces({
    "vehicle.state.shields.faces.1": 0.5,
    "vehicle.state.shields.faces.0": 0.9,
    "vehicle.state.shields.level": 0.7,
    "vehicle.state.shields.faces.10": 0.1
  });
  assert.deepEqual(faces, [90, 50, 10]);
});

test("vehicle shape follows the reported type", () => {
  assert.equal(vehicleShape("VEHICLE_TYPE_GROUND"), "ground");
  assert.equal(vehicleShape("VEHICLE_TYPE_BOAT"), "boat");
  assert.equal(vehicleShape(undefined), "spaceship");
});

test("ship images: safe URL from the class name, tone from the shield level", () => {
  assert.equal(shipImageUrl("DRAK_Marauder_200000304238", true), "/api/ship-image/DRAK_Marauder_200000304238");
  assert.equal(shipImageUrl("DRAK_Marauder_1", false), null);
  assert.equal(shipPhotoUrl("San'tok.yāi /x", true, 7), "/api/ship-photo/San'tok.y%C4%81i%20%2Fx?v=7");
  assert.equal(shipPhotoUrl("Cutlass Black", false), null);
  assert.equal(shipImageUrl("../api/grid", true), null);
  assert.equal(shipImageUrl(undefined, true), null);
  assert.equal(shipImageUrl("DRAK_Marauder_1", true, 1796421000), "/api/ship-image/DRAK_Marauder_1?v=1796421000");
  assert.equal(shipImageUrl("DRAK_Marauder_1", false, 1796421000), null);
  assert.equal(holoToneForLevel("none"), "gold");
  assert.equal(holoToneForLevel("danger"), "danger");
  assert.equal(HOLO_GREY.trim().split(/\s+/).length, 20);
  for (const tint of Object.values(HOLO_TINTS)) assert.match(tint.color, /^var\(--(accent|accent-bright|signal|warning|error)\)$/);
});

test("ship names drop the maker code and the instance number", () => {
  assert.equal(shipDisplayName("DRAK_Marauder_200000304238"), "Marauder");
  assert.equal(shipDisplayName("AEGS_Vanguard_Sentinel_200000001"), "Vanguard Sentinel");
  assert.equal(shipDisplayName("RSI_Perseus"), "Perseus");
  assert.equal(shipDisplayName("ORIG_100i"), "100i");
  assert.equal(shipDisplayName("Black Pearl"), "Black Pearl");
  assert.equal(shipDisplayName(""), null);
});

test("one shield face fills the four quadrants, more go in order", () => {
  assert.deepEqual(shieldQuadrants([]), [null, null, null, null]);
  assert.deepEqual(shieldQuadrants([100]), [100, 100, 100, 100]);
  assert.deepEqual(shieldQuadrants([100, 80]), [100, 80, null, null]);
  assert.deepEqual(shieldQuadrants([1, 2, 3, 4, 5]), [1, 2, 3, 4]);
});
