/** Automations tab: press a keybind when a telemetry condition becomes true (evaluated by the server). */

import type { BoundKey } from "./cockpit";

export type Operator = "equals" | "any_of" | "above" | "below" | "is_on" | "is_off";
export type MatchValue = string | number | boolean;
export type Condition = { field: string; operator: Operator; values: MatchValue[]; threshold: number | null };
export type AutomationRule = {
  id: string;
  name: string;
  enabled: boolean;
  condition: Condition;
  key: BoundKey | null;
  press: "tap" | "hold";
  holdMs: number;
  cooldownMs: number;
  repeatMs: number | null;
};
export type Automations = { version: 1; rules: AutomationRule[] };
export type LogResult = "sent" | "not_in_front" | "busy" | "blocked" | "not_found" | "error";
export type LogEntry = {
  time: number;
  ruleId: string;
  rule: string;
  value: MatchValue | null;
  result: LogResult;
  message: string;
};

export const MIN_COOLDOWN_MS = 1000;
export const MAX_INTERVAL_MS = 600_000;
export const DEFAULT_COOLDOWN_MS = 3000;

export const OPERATOR_LABELS: Record<Operator, string> = {
  equals: "is",
  any_of: "is any of",
  above: "is at or above",
  below: "is at or below",
  is_on: "turns ON",
  is_off: "turns OFF"
};

export const RESULT_LABELS: Record<LogResult, string> = {
  sent: "KEY SENT",
  not_in_front: "SKIPPED · GAME NOT IN FRONT",
  busy: "SKIPPED · ANOTHER PRESS RUNNING",
  blocked: "BLOCKED BY WINDOWS",
  not_found: "GAME NOT FOUND",
  error: "ERROR"
};

export type FieldKind = "number" | "boolean" | "string";

export function operatorsFor(kind: FieldKind): Operator[] {
  if (kind === "boolean") return ["is_on", "is_off"];
  if (kind === "number") return ["above", "below", "equals"];
  return ["any_of", "equals"];
}

/** Keep a condition valid when the field (and so its kind) changes. */
export function conditionForField(field: string, kind: FieldKind, previous?: Condition): Condition {
  const operators = operatorsFor(kind);
  const operator = previous && operators.includes(previous.operator) && previous.field === field ? previous.operator : operators[0];
  return {
    field,
    operator,
    values: previous?.field === field ? previous.values : [],
    threshold: operator === "above" || operator === "below" ? (previous?.field === field ? previous.threshold ?? 0 : 0) : null
  };
}

export function setOperator(condition: Condition, operator: Operator): Condition {
  const numeric = operator === "above" || operator === "below";
  const values = operator === "equals" ? condition.values.slice(0, 1) : operator === "any_of" ? condition.values : [];
  return { ...condition, operator, values: numeric ? [] : values, threshold: numeric ? condition.threshold ?? 0 : null };
}

export function toggleValue(condition: Condition, value: MatchValue): Condition {
  if (condition.operator === "equals") return { ...condition, values: [value] };
  const has = condition.values.includes(value);
  return { ...condition, values: has ? condition.values.filter((item) => item !== value) : [...condition.values, value] };
}

/** Problems that stop a rule from ever firing; shown before saving. */
export function ruleProblems(rule: AutomationRule): string[] {
  const problems: string[] = [];
  if (!rule.key) problems.push("No key set.");
  const { operator, values, threshold } = rule.condition;
  if ((operator === "equals" || operator === "any_of") && values.length === 0) problems.push("Pick at least one value.");
  if ((operator === "above" || operator === "below") && (threshold === null || !Number.isFinite(threshold))) {
    problems.push("Enter a threshold.");
  }
  return problems;
}

/** Errors that the server would reject; the rule cannot be saved like this. */
export function ruleErrors(rule: AutomationRule): string[] {
  const errors = ruleProblems(rule).filter((problem) => problem !== "No key set.");
  if (!rule.name.trim()) errors.push("Name is empty.");
  return errors;
}

export function describeCondition(
  condition: Condition,
  fieldLabel: (path: string) => string,
  format: (value: unknown) => string
): string {
  const subject = fieldLabel(condition.field);
  const verb = OPERATOR_LABELS[condition.operator];
  if (condition.operator === "is_on" || condition.operator === "is_off") return `${subject} ${verb}`;
  if (condition.operator === "above" || condition.operator === "below") return `${subject} ${verb} ${condition.threshold ?? "?"}`;
  const listed = condition.values.map((value) => format(value)).join(", ") || "?";
  return `${subject} ${verb} ${listed}`;
}

export function newRule(id: string): AutomationRule {
  return {
    id,
    name: "NEW AUTOMATION",
    enabled: false,
    condition: { field: "vehicle.state.annunciators.misl", operator: "any_of", values: [], threshold: null },
    key: null,
    press: "tap",
    holdMs: 500,
    cooldownMs: DEFAULT_COOLDOWN_MS,
    repeatMs: null
  };
}

export function secondsToMs(seconds: number, fallback: number): number {
  if (!Number.isFinite(seconds)) return fallback;
  return Math.round(Math.min(MAX_INTERVAL_MS, Math.max(MIN_COOLDOWN_MS, seconds * 1000)));
}

export function parseLog(raw: unknown): LogEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is LogEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.time === "number" &&
      typeof entry.rule === "string" &&
      typeof entry.result === "string"
  );
}
