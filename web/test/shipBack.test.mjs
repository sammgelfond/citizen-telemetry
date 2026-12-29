import assert from "node:assert/strict";
import test from "node:test";
import { backAt, nearest } from "../src/ships3d/back.ts";

test("the ship comes back by the shortest way", () => {
  assert.equal(nearest(0), 0);
  assert.equal(nearest(90), 90);
  assert.equal(nearest(270), -90);
  assert.equal(nearest(-270), 90);
  assert.equal(nearest(730), 10);
  assert.equal(nearest(-360), 0);
});

test("it leaves from where it was, never turns further, and ends exactly in place", () => {
  assert.equal(backAt(-1), 1);
  assert.equal(backAt(0), 1);
  assert.equal(backAt(0.5), 0.5);
  assert.equal(backAt(1), 0);
  assert.equal(backAt(3), 0);
  let before = 1;
  for (let part = 0; part <= 1; part += 0.01) {
    const left = backAt(part);
    assert.ok(left <= before);
    before = left;
  }
});
