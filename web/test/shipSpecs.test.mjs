import assert from "node:assert/strict";
import test from "node:test";

import { parseShipSpecs, roleLine, specsFor, specsLine, tankAmount } from "../src/shipSpecs.ts";

const RAW = {
  ship: "TEST_Hauler_123",
  crew: 3,
  size: [37.5, 26.5, 11.5],
  scm: 217,
  boost: 465,
  max: 1150,
  hydrogen: 7.8,
  quantum: 4.6,
  career: "Test Career",
  role: "Test Role"
};

test("ship specs from the state are checked", () => {
  const specs = parseShipSpecs(RAW);
  assert.equal(specs.crew, 3);
  assert.deepEqual(specs.size, [37.5, 26.5, 11.5]);
  assert.equal(parseShipSpecs(null), null);
  assert.equal(parseShipSpecs({ crew: 3 }), null);
  const partial = parseShipSpecs({ ship: "X", crew: -1, size: [1, 2], scm: "fast", role: " " });
  assert.equal(partial.crew, null);
  assert.equal(partial.size, null);
  assert.equal(partial.scm, null);
  assert.equal(partial.role, null);
});

test("specs only for the ship flown now", () => {
  const specs = parseShipSpecs(RAW);
  assert.equal(specsFor(specs, "TEST_Hauler_123"), specs);
  assert.equal(specsFor(specs, "TEST_Other_1"), null);
  assert.equal(specsFor(null, "TEST_Hauler_123"), null);
});

test("spec lines say only what is known", () => {
  const specs = parseShipSpecs(RAW);
  assert.equal(specsLine(specs), "CREW 3 · 37.5 × 26.5 × 11.5 M · SCM 217 · MAX 1,150 M/S");
  assert.equal(roleLine(specs), "Test Career · Test Role");
  assert.equal(specsLine(parseShipSpecs({ ship: "X", scm: 100 })), "SCM 100");
  assert.equal(specsLine(parseShipSpecs({ ship: "X" })), null);
  assert.equal(roleLine(parseShipSpecs({ ship: "X" })), null);
});

test("tank amounts from the level and the capacity", () => {
  assert.equal(tankAmount(50, 7.8), "3.9 / 7.8 SCU");
  assert.equal(tankAmount(25, 40.6), "10 / 41 SCU");
  assert.equal(tankAmount(120, 4), "4.0 / 4.0 SCU");
  assert.equal(tankAmount(93, 3.2), "3.0 / 3.2 SCU");
  assert.equal(tankAmount(null, 4), null);
  assert.equal(tankAmount(50, null), null);
});
