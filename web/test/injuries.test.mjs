import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { injuryTime, parseInjuries, PART_NAMES } from "../src/injuries.ts";

test("the parts of the body are the server's", () => {
  const python = readFileSync(new URL("../../app/injuries.py", import.meta.url), "utf-8");
  const table = /BODY_PARTS = \{([^}]*)\}/.exec(python)[1];
  assert.deepEqual([...table.matchAll(/: "([a-z-]+)"/g)].map((match) => match[1]), Object.keys(PART_NAMES));
});

test("injuries from the state: only well-formed ones", () => {
  const arm = { part: "left-arm", tier: 3, severity: "minor", at: "2030-01-01T10:00:00.000Z" };
  assert.deepEqual(parseInjuries([arm, { ...arm, part: "tail" }, { ...arm, part: "toString" }, { ...arm, tier: 4 }, null, "x"]), [arm]);
  assert.deepEqual(parseInjuries(undefined), []);
});

test("the time is the player's own clock", () => {
  const local = new Date(2030, 0, 1, 9, 5);
  assert.equal(injuryTime(local.toISOString()), "09:05");
  assert.equal(injuryTime(""), "");
});
