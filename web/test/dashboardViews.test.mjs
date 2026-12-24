import assert from "node:assert/strict";
import test from "node:test";

import { FOOT_CARDS, stepView, swipeStep, viewForLocomotion } from "../src/dashboardViews.ts";

test("AUTO picks the view from what the player is doing", () => {
  assert.equal(viewForLocomotion("ACTOR_LOCOMOTION_STATE_ON_FOOT"), "foot");
  assert.equal(viewForLocomotion("ACTOR_LOCOMOTION_STATE_EVA"), "foot");
  assert.equal(viewForLocomotion("ACTOR_LOCOMOTION_STATE_SEATED"), "ship");
  assert.equal(viewForLocomotion("ACTOR_LOCOMOTION_STATE_UNSPECIFIED"), null);
  assert.equal(viewForLocomotion(undefined), null);
});

test("only a clear sideways swipe changes the view", () => {
  assert.equal(swipeStep(-120, 10), 1); // finger to the left: next view
  assert.equal(swipeStep(120, -20), -1);
  assert.equal(swipeStep(-40, 0), 0); // too short
  assert.equal(swipeStep(-100, 80), 0); // mostly scrolling
  assert.equal(stepView("ship", 1), "foot");
  assert.equal(stepView("foot", -1), "ship");
  assert.equal(stepView("foot", 1), null);
  assert.equal(stepView("ship", 0), null);
});

test("the ON FOOT view only offers cards that matter on foot", () => {
  assert.deepEqual([...FOOT_CARDS], ["vitals", "environment", "events", "missions", "foot_status", "session", "map", "body", "trade"]);
});
