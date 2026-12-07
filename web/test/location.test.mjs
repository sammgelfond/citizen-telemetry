import assert from "node:assert/strict";
import test from "node:test";

import { locationView } from "../src/location.ts";

const L = "actor.state.location.";

test("LIVE (no location) shows nothing, even with the 0 CrimeStat the app's own schema prints", () => {
  assert.equal(locationView({ "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT" }), null);
  assert.equal(locationView({ "actor.state.crime_stat": 0 }), null);
});

test("the place, the places around it, its jurisdiction, armistice and CrimeStat", () => {
  assert.deepEqual(
    locationView({
      [`${L}hierarchy.1.display_name`]: "Made-up Moon",
      [`${L}hierarchy.0.display_name`]: "Made-up System",
      [`${L}hierarchy.2.display_name`]: " Made-up Outpost ",
      [`${L}hierarchy.2.id`]: "made_up_outpost",
      [`${L}jurisdiction.display_name`]: "Made-up Authority",
      [`${L}armistice_zone`]: true,
      "actor.state.crime_stat": 2
    }),
    {
      place: "Made-up Outpost",
      around: ["Made-up System", "Made-up Moon"],
      jurisdiction: "Made-up Authority",
      armistice: true,
      crimeStat: 2
    }
  );
});

test("a location with no names still shows, plainly", () => {
  assert.deepEqual(locationView({ [`${L}armistice_zone`]: false, "actor.state.crime_stat": "x" }), {
    place: null,
    around: [],
    jurisdiction: null,
    armistice: false,
    crimeStat: null
  });
});
