import assert from "node:assert/strict";
import test from "node:test";

import {
  conditionForField,
  describeCondition,
  newRule,
  operatorsFor,
  parseLog,
  ruleErrors,
  ruleProblems,
  secondsToMs,
  setOperator,
  toggleValue
} from "../src/automations.ts";

const MISL = "vehicle.state.annunciators.misl";

test("operators follow the field kind and conditions stay valid when the field changes", () => {
  assert.deepEqual(operatorsFor("boolean"), ["is_on", "is_off"]);
  assert.equal(conditionForField("vehicle.state.shields.level", "number").operator, "above");
  assert.equal(conditionForField("vehicle.state.shields.level", "number").threshold, 0);
  const kept = { field: MISL, operator: "equals", values: ["A"], threshold: null };
  assert.deepEqual(conditionForField(MISL, "string", kept), kept);
  assert.deepEqual(conditionForField("vehicle.state.lights_enabled", "boolean", kept).values, []);
});

test("switching operator and picking values", () => {
  let condition = { field: MISL, operator: "any_of", values: [], threshold: null };
  condition = toggleValue(condition, "A");
  condition = toggleValue(condition, "B");
  assert.deepEqual(condition.values, ["A", "B"]);
  assert.deepEqual(toggleValue(condition, "A").values, ["B"]);
  const single = setOperator(condition, "equals");
  assert.deepEqual(single.values, ["A"]);
  assert.deepEqual(toggleValue(single, "C").values, ["C"]);
  const numeric = setOperator(condition, "below");
  assert.deepEqual([numeric.values, numeric.threshold], [[], 0]);
});

test("problems and save errors", () => {
  const rule = newRule("rule-1");
  assert.deepEqual(ruleProblems(rule), ["No key set.", "Pick at least one value."]);
  assert.deepEqual(ruleErrors(rule), ["Pick at least one value."]);
  assert.deepEqual(ruleErrors({ ...rule, name: " ", condition: { ...rule.condition, values: ["X"] } }), ["Name is empty."]);
});

test("summary, intervals and log parsing", () => {
  const text = describeCondition(
    { field: MISL, operator: "any_of", values: ["A", "B"], threshold: null },
    () => "Missile",
    (value) => `<${value}>`
  );
  assert.equal(text, "Missile is any of <A>, <B>");
  assert.equal(secondsToMs(0.2, 3000), 1000);
  assert.equal(secondsToMs(2.5, 3000), 2500);
  assert.equal(secondsToMs(Number.NaN, 3000), 3000);
  assert.equal(parseLog([{ time: 1, rule: "r", result: "sent" }, { nope: true }, null]).length, 1);
  assert.deepEqual(parseLog("x"), []);
});
