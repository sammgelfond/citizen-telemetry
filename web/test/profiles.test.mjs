import assert from "node:assert/strict";
import test from "node:test";

import { parseProfileInfo, parseShipProfile, profileLabel } from "../src/profiles.ts";

test("profile labels drop the maker and read like the ship", () => {
  assert.equal(profileLabel("default"), "ALL SHIPS");
  assert.equal(profileLabel("drak_marauder"), "MARAUDER");
  assert.equal(profileLabel("aegs_vanguard_sentinel"), "VANGUARD SENTINEL");
});

test("live state and API answers are checked", () => {
  assert.deepEqual(parseShipProfile(null), { ship: null, controls: "default", automations: "default" });
  assert.deepEqual(parseShipProfile({ ship: "drak_marauder", controls: "drak_marauder", automations: "<x>" }), {
    ship: "drak_marauder",
    controls: "drak_marauder",
    automations: "default"
  });
  assert.deepEqual(parseProfileInfo({ profile: "drak_marauder", active: "default", ship: null, ships: ["drak_marauder", 4, "A B"] }), {
    profile: "drak_marauder",
    active: "default",
    ship: null,
    ships: ["drak_marauder"]
  });
});
