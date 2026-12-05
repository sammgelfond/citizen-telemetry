import assert from "node:assert/strict";
import test from "node:test";

import {
  countermeasureAmount,
  gameName,
  groupWeapons,
  nextPeak,
  parseItemNames,
  parseWeaponName,
  summarizeWeapons,
  weaponLabel
} from "../src/weapons.ts";

test("game item names become readable", () => {
  assert.deepEqual(parseWeaponName("KLWE_LaserRepeater_S3_200000305711"), {
    model: "Laser Repeater",
    size: "S3",
    makerCode: "KLWE",
    maker: "Klaus & Werner"
  });
  assert.deepEqual(parseWeaponName("Laser Repeater S4"), { model: "Laser Repeater", size: "S4", makerCode: null, maker: null });
  assert.equal(parseWeaponName("ZZZZ_MassDriverCannon_S2")?.maker, "ZZZZ");
  assert.equal(weaponLabel(parseWeaponName("BEHR_BallisticGatling_S4_123456"), "?"), "Ballistic Gatling S4");
  assert.equal(weaponLabel(parseWeaponName("GATS_BallisticCannon_S1"), "?"), "Ballistic Cannon S1");
  assert.equal(parseWeaponName(""), null);
  assert.equal(parseWeaponName(5), null);
  assert.equal(weaponLabel(null, "WEAPON 3"), "WEAPON 3");
});

const READY = { contained_in_preset: true, ready_to_fire: true, is_powered: true };

test("identical weapons are grouped and counted", () => {
  const records = [
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ ...READY, name: `KLWE_LaserRepeater_S3_20000030571${n}` })),
    { name: "AMRS_LaserCannon_S5_200000305799", contained_in_preset: false, is_powered: true }
  ];
  const groups = groupWeapons(records);
  assert.equal(groups.length, 2);
  assert.deepEqual([groups[0].label, groups[0].count, groups[0].status], ["Laser Repeater S3", 6, { text: "6/6 READY", tone: "good" }]);
  assert.deepEqual([groups[1].label, groups[1].name?.maker, groups[1].status.text], ["Laser Cannon S5", "Amon & Reese", "NOT IN PRESET"]);
  assert.deepEqual(summarizeWeapons(records), { total: 7, inPreset: 6, ready: 6, active: 6 });
});

test("a group that is partly ready or off says so", () => {
  const name = "KLWE_LaserRepeater_S3_1000001";
  const partly = groupWeapons([{ ...READY, name }, { name, contained_in_preset: true, is_powered: true, ready_to_fire: false }]);
  assert.deepEqual(partly[0].status, { text: "1/2 READY", tone: "warn" });
  const off = groupWeapons([{ name, contained_in_preset: true, is_powered: false }, { name, contained_in_preset: true, is_powered: false }]);
  assert.deepEqual(off[0].status, { text: "POWERED OFF", tone: "muted" });
  const single = groupWeapons([{ ...READY, name: "Neutron Cannon S5" }]);
  assert.deepEqual(single[0].status, { text: "READY", tone: "good" });
  // Without names, weapons are never merged.
  assert.equal(groupWeapons([{ ...READY }, { ...READY }]).length, 2);
  assert.equal(summarizeWeapons([{ ...READY }, { ready_to_fire: true }]).inPreset, null);
});

test("countermeasures add up and remember the highest amount", () => {
  const records = [
    { type: "COUNTERMEASURE_TYPE_DECOY", amount: 20 },
    { type: "COUNTERMEASURE_TYPE_DECOY", amount: 28 },
    { type: "COUNTERMEASURE_TYPE_NOISE", amount: "x" }
  ];
  assert.equal(countermeasureAmount(records, "COUNTERMEASURE_TYPE_DECOY"), 48);
  assert.equal(countermeasureAmount(records, "COUNTERMEASURE_TYPE_NOISE"), null);
  assert.equal(nextPeak(null, 48), 48);
  assert.equal(nextPeak(48, 30), 48);
  assert.equal(nextPeak(48, null), 48);
  assert.equal(nextPeak(48, 60), 60);
});

test("the game's own names replace the guessed model, groups stay by class", () => {
  const names = parseItemNames({
    KLWE_LaserRepeater_S3_200000305710: { name: "Test Panther Repeater", short: "Panther" },
    KLWE_LaserRepeater_S3_200000305711: { name: "Test Panther Repeater", short: "Panther" },
    broken: { short: "no name" },
    empty: { name: "  " }
  });
  assert.deepEqual(Object.keys(names), ["KLWE_LaserRepeater_S3_200000305710", "KLWE_LaserRepeater_S3_200000305711"]);
  const groups = groupWeapons(
    [
      { name: "KLWE_LaserRepeater_S3_200000305710", ready_to_fire: true },
      { name: "KLWE_LaserRepeater_S3_200000305711", ready_to_fire: true },
      { name: "BEHR_BallisticCannon_S2_200000305712", ready_to_fire: true }
    ],
    names
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].name.model, "Test Panther Repeater");
  assert.equal(groups[0].name.size, "S3");
  assert.equal(groups[0].name.maker, "Klaus & Werner");
  assert.equal(groups[0].label, "Test Panther Repeater S3");
  assert.equal(groups[0].key, groupWeapons([{ name: "KLWE_LaserRepeater_S3_200000305710" }])[0].key);
  assert.equal(groups[1].name.model, "Ballistic Cannon");
});

test("a game name that already says the size drops the size badge", () => {
  const names = { GLSN_LaserRepeater_S3_1: { name: "Test S3 Repeater", short: null }, GLSN_LaserRepeater_S2_2: { name: "Test Mk2 Repeater", short: null } };
  const groups = groupWeapons([{ name: "GLSN_LaserRepeater_S3_1" }, { name: "GLSN_LaserRepeater_S2_2" }], names);
  assert.equal(groups[0].name.size, null);
  assert.equal(groups[0].label, "Test S3 Repeater");
  assert.equal(groups[1].name.size, "S2");
  assert.notEqual(groups[0].key, groups[1].key);
});

test("item names from the state are checked", () => {
  assert.deepEqual(parseItemNames(null), {});
  assert.deepEqual(parseItemNames(["x"]), {});
  assert.deepEqual(parseItemNames({ A: { name: " Ship ", short: "" } }), { A: { name: "Ship", short: null } });
  assert.equal(gameName({ A: { name: "Ship", short: null } }, "A").name, "Ship");
  assert.equal(gameName({}, "toString"), null);
  assert.equal(gameName({}, 7), null);
});
