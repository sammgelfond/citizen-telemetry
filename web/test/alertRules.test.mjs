import assert from "node:assert/strict";
import test from "node:test";

import * as rules from "../src/alertRules.ts";
import { createSoundProfileData, detectSoundAlerts, parseSoundProfileData, voiceLine } from "../src/soundAlerts.ts";

const words = { field: (path) => path.split(".").at(-1), value: (raw) => (raw === true ? "ON" : raw === false ? "OFF" : String(raw)) };
const FUEL = "vehicle.state.flight.instruments.hydrogen_fuel";
const LANDED = "vehicle.state.flight.state.is_landed";
const OXYGEN = "actor.vitals.oxygen.current";
const ready = (id) => rules.READY_ALERTS.find((alert) => alert.id === id);

test("every ready-made alert says a known line and can be saved in a profile", async () => {
  const all = rules.READY_ALERTS.map((alert) => rules.readyRule(alert, {}));
  assert.equal(new Set(all.map((rule) => rule.id)).size, all.length);
  for (const alert of rules.READY_ALERTS) assert.ok(voiceLine(alert.line), alert.id);
  assert.deepEqual(parseSoundProfileData(await createSoundProfileData("All", all)).alerts, all);
});

test("fuel is shown in % but compared as the game gives it", () => {
  const rule = rules.readyRule(ready("fuel-low"), {});
  assert.equal(rule.threshold, 0.2);
  assert.equal(rules.describeRule(rule, {}, words), "hydrogen_fuel falls below 20%");
  assert.equal(rules.ruleReading(rule, { [FUEL]: 0.71 }, words), "71%");
  assert.deepEqual(detectSoundAlerts({ [FUEL]: 0.21 }, { [FUEL]: 0.19 }, [rule]), [rule.id]);
  assert.deepEqual(detectSoundAlerts({ [FUEL]: 0.71 }, { [FUEL]: 0.7 }, [rule]), []);
});

test("oxygen follows the game's own maximum", () => {
  const values = { [OXYGEN]: 40, "actor.vitals.oxygen.max": 50 };
  const rule = rules.readyRule(ready("oxygen-low"), values);
  assert.equal(rule.threshold, 15);
  assert.equal(rules.ruleReading(rule, values, words), "80%");
  assert.equal(rules.describeRule(rule, values, words), "Oxygen falls below 30%");
  const shields = (operator, threshold) => rules.describeRule({ ...rule, fieldPath: "vehicle.state.shields.level", valueKind: "number", operator, threshold }, {}, words);
  assert.deepEqual([shields("below", 30), shields("above", 90), shields("changes")], ["Shields fall below 30%", "Shields rise above 90%", "Shields change"]);
});

test("TOUCHDOWN speaks on landing, not on boarding a parked ship", () => {
  const rule = rules.readyRule(ready("touchdown"), {});
  assert.deepEqual(detectSoundAlerts({}, { [LANDED]: true }, [rule]), []);
  assert.deepEqual(detectSoundAlerts({ [LANDED]: false }, { [LANDED]: true }, [rule]), [rule.id]);
  assert.equal(rules.describeRule(rule, {}, words), "is_landed becomes ON");
});

test("a ready-made alert is added once, even changed, or when the player already has the same", () => {
  const low = ready("shields-low");
  const rule = rules.readyRule(low, {});
  assert.equal(rules.hasReady(low, [], {}), false);
  assert.equal(rules.hasReady(low, [{ ...rule, threshold: 40 }], {}), true);
  assert.equal(rules.hasReady(low, [{ ...rule, id: "custom-mine" }], {}), true);
  assert.equal(rules.hasReady(ready("shields-down"), [rule], {}), false);
});

test("the level's slider holds the level and the reading", () => {
  assert.deepEqual(rules.levelBounds(FUEL, 20, 71), { min: 0, max: 100, step: 1 });
  for (const [shown, now] of [[0, null], [300, 212], [100, 48213], [-4, 3], [1000, 1000]]) {
    const { min, max } = rules.levelBounds("vehicle.state.flight.instruments.speed", shown, now);
    assert.ok(min <= Math.min(shown, now ?? 0) && max >= Math.max(shown, now ?? 0), `${shown} ${now}`);
  }
});

test("when it last played", () => {
  assert.equal(rules.playedAgo(1000, 30_000), "just now");
  assert.equal(rules.playedAgo(0, 4 * 60_000), "4 min ago");
  assert.equal(rules.playedAgo(0, 125 * 60_000), "2 h ago");
});
