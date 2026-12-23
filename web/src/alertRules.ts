/** ALERTS & SOUNDS: the ready-made alerts, and what the page says of a rule. What makes one play is in soundAlerts.ts. */
import {
  numericValue,
  voiceLine,
  type SoundAlertSourceType,
  type StoredSoundAlert,
  type TelemetryValueKind,
  type ThresholdOperator,
  type VoiceLevel
} from "./soundAlerts.ts";

type Values = Readonly<Record<string, unknown>>;
export type AlertField = { path: string; label: string; unit: string; kind: TelemetryValueKind };
export type AlertEvent = Exclude<SoundAlertSourceType, "field">;
/** How the app names a field and writes a value. */
export type AlertWords = { field: (path: string) => string; value: (raw: unknown) => string };

const INSTRUMENTS = "vehicle.state.flight.instruments.";
const VITALS = "actor.vitals.";
const HYDROGEN = `${INSTRUMENTS}hydrogen_fuel`;
const QUANTUM = `${INSTRUMENTS}quantum_fuel`;
const G_FORCE = `${INSTRUMENTS}g_meter.current`;
const GEAR = "vehicle.state.flight.state.gear";

export const ALERT_EVENTS: readonly { type: AlertEvent; label: string }[] = [
  { type: "gear_deployed", label: "Landing gear · Deployed" },
  { type: "gear_retracted", label: "Landing gear · Retracted" },
  { type: "proximity_warning", label: "Proximity warning" },
  { type: "major_system_alert", label: "Major system warning" },
  { type: "pilot_death", label: "Pilot death" }
];

/** A number the game really reported: not its "no value" float (about 3.4e38, sent in space). */
export function reported(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) < 1e30 ? raw : null;
}

export function formatMetric(value: number): string {
  const rounded = Math.abs(value) < 0.005 ? 0 : value;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(rounded);
}

/** The values soundAlerts.ts already compares in %. */
const COMPARED_IN_PERCENT = ["vehicle.state.shields.level", "vehicle.state.health", `${VITALS}health.current`];
const FROM_0_TO_1 = [HYDROGEN, QUANTUM];
const GAUGES = ["oxygen", "hunger", "thirst"].map((id) => `${VITALS}${id}.current`);

/**
 * Rules keep and compare the game's own numbers (0.2 of the hydrogen tank): the page shows them times this. A rule
 * saved by any version so means the same as before.
 */
export function displayScale(path: string, values: Values): number {
  if (FROM_0_TO_1.includes(path) || path.startsWith("vehicle.state.shields.faces.")) return 100;
  if (GAUGES.includes(path)) {
    const max = reported(values[path.replace(/current$/, "max")]);
    if (max !== null && max > 0) return 100 / max;
  }
  return 1;
}

export function telemetryUnit(path: string): string {
  if (path === G_FORCE || path === `${INSTRUMENTS}g_meter.max`) return "G";
  if (path.includes("altitude")) return "m";
  if (COMPARED_IN_PERCENT.includes(path) || GAUGES.includes(path) || displayScale(path, {}) === 100) return "%";
  return "";
}

const tidy = (value: number) => Math.round(value * 1e4) / 1e4;
/** A rule's level as shown, and back. */
export const shownLevel = (path: string, level: number, values: Values) => tidy(level * displayScale(path, values));
export const storedLevel = (path: string, shown: number, values: Values) => shown / displayScale(path, values);

export function withUnit(path: string, shown: number): string {
  const unit = telemetryUnit(path);
  return `${formatMetric(shown)}${unit === "%" || !unit ? unit : ` ${unit}`}`;
}

/** The field's reading in the numbers shown, else null. */
export function readingNow(path: string, values: Values): number | null {
  const value = reported(numericValue(path, values));
  return value === null ? null : value * displayScale(path, values);
}

/** The slider of a level: whole and steady numbers around what is read and what is set. */
export function levelBounds(path: string, shown: number, now: number | null): { min: number; max: number; step: number } {
  const unit = telemetryUnit(path);
  if (unit === "%") return { min: 0, max: 100, step: 1 };
  const reach = Math.max(Math.abs(shown), Math.abs(now ?? 0));
  if (unit === "G" && reach <= 12) return { min: 0, max: 12, step: 0.1 };
  const power = 10 ** Math.floor(Math.log10(Math.max(1, reach * 1.25)));
  const max = Math.max(10, ([1, 2, 5, 10].find((step) => step * power >= reach * 1.25) ?? 10) * power);
  return { min: shown < 0 || (now ?? 0) < 0 ? -max : 0, max, step: max <= 100 ? 0.1 : 1 };
}

/** The first condition of a field just chosen. */
export function firstCondition(field: AlertField, values: Values): Pick<StoredSoundAlert, "operator" | "threshold"> {
  if (field.kind !== "number") return { operator: "changes", threshold: undefined };
  const unit = telemetryUnit(field.path);
  const level = unit === "%" ? 25 : unit === "G" ? 6 : unit === "m" ? 100 : Math.round(readingNow(field.path, values) ?? 0);
  return { operator: unit === "%" ? "below" : "above", threshold: storedLevel(field.path, level, values) };
}

/** Plainer than the pickers' names, which cannot tell the ship's health from the pilot's. */
const PLAIN_NAMES: Record<string, string> = {
  "vehicle.state.shields.level": "Shields",
  "vehicle.state.health": "Hull",
  [`${VITALS}health.current`]: "Pilot health",
  [`${VITALS}oxygen.current`]: "Oxygen",
  [`${VITALS}hunger.current`]: "Food",
  [`${VITALS}thirst.current`]: "Water",
  [G_FORCE]: "G-force"
};
export const plainName = (path: string, words: AlertWords): string => PLAIN_NAMES[path] ?? words.field(path);

export const OPERATOR_WORDS: Record<ThresholdOperator, string> = {
  below: "falls below",
  above: "rises above",
  equals: "becomes",
  changes: "changes"
};

/** "Shields" takes a plural verb: "Shields fall below 25%". */
const PLURAL_NAMES: readonly string[] = ["Shields"];

/** "Hull falls below 25%". */
export function describeRule(rule: StoredSoundAlert, values: Values, words: AlertWords): string {
  if (rule.sourceType && rule.sourceType !== "field") {
    return ALERT_EVENTS.find((event) => event.type === rule.sourceType)?.label ?? rule.sourceType;
  }
  const path = rule.fieldPath ?? "";
  const operator = rule.operator ?? "changes";
  const name = plainName(path, words);
  const verb = OPERATOR_WORDS[operator];
  const start = `${name} ${PLURAL_NAMES.includes(name) ? verb.replace(/s\b/, "") : verb}`;
  if (operator === "changes") return start;
  if (typeof rule.threshold === "number" && !(operator === "equals" && rule.valueKind !== "number")) {
    return `${start} ${withUnit(path, shownLevel(path, rule.threshold, values))}`;
  }
  return `${start} ${words.value(rule.matchValue)}`;
}

/** What the rule watches reads now; null when it has nothing to read. */
export function ruleReading(rule: StoredSoundAlert, values: Values, words: AlertWords): string | null {
  const gear = rule.sourceType === "gear_deployed" || rule.sourceType === "gear_retracted";
  const path = gear ? GEAR : (rule.sourceType ?? "field") === "field" ? rule.fieldPath : undefined;
  const raw = path ? values[path] : undefined;
  if (!path || raw === undefined || raw === null) return null;
  if (typeof raw !== "number") return words.value(raw);
  const now = readingNow(path, values);
  return now === null ? null : withUnit(path, now);
}

/** How serious its line is; null for an audio file or the player's own line. */
export function ruleLevel(rule: Pick<StoredSoundAlert, "voice">): VoiceLevel | null {
  return voiceLine(rule.voice?.line ?? "")?.level ?? null;
}

export function playedAgo(at: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - at) / 60_000);
  if (minutes < 1) return "just now";
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}

export const READY_GROUPS = ["COMBAT", "FLIGHT", "ON FOOT"] as const;
export type ReadyAlert = {
  id: string;
  name: string;
  group: (typeof READY_GROUPS)[number];
  line: string;
} & (
  | { event: AlertEvent }
  /** `level`: as shown (20 for 20%). */
  | { path: string; operator: "below" | "above"; level: number }
  | { path: string; becomes: boolean }
);

export const READY_ALERTS: readonly ReadyAlert[] = [
  { id: "shields-low", name: "SHIELDS LOW", group: "COMBAT", line: "shields-low", path: "vehicle.state.shields.level", operator: "below", level: 25 },
  { id: "shields-down", name: "SHIELDS DOWN", group: "COMBAT", line: "shields-down", path: "vehicle.state.shields.level", operator: "below", level: 1 },
  { id: "hull-critical", name: "HULL CRITICAL", group: "COMBAT", line: "hull-critical", path: "vehicle.state.health", operator: "below", level: 25 },
  { id: "system-failure", name: "SYSTEM FAILURE", group: "COMBAT", line: "system-failure", event: "major_system_alert" },
  { id: "proximity", name: "PROXIMITY", group: "FLIGHT", line: "proximity-warning", event: "proximity_warning" },
  { id: "high-g", name: "HIGH G", group: "FLIGHT", line: "high-g", path: G_FORCE, operator: "above", level: 6 },
  { id: "fuel-low", name: "FUEL LOW", group: "FLIGHT", line: "fuel-low", path: HYDROGEN, operator: "below", level: 20 },
  { id: "quantum-fuel-low", name: "QUANTUM FUEL LOW", group: "FLIGHT", line: "quantum-fuel-low", path: QUANTUM, operator: "below", level: 20 },
  { id: "gear-down", name: "GEAR DOWN", group: "FLIGHT", line: "gear-down", event: "gear_deployed" },
  { id: "touchdown", name: "TOUCHDOWN", group: "FLIGHT", line: "touchdown", path: "vehicle.state.flight.state.is_landed", becomes: true },
  { id: "oxygen-low", name: "OXYGEN LOW", group: "ON FOOT", line: "oxygen-low", path: `${VITALS}oxygen.current`, operator: "below", level: 30 },
  { id: "health-low", name: "HEALTH LOW", group: "ON FOOT", line: "health-low", path: `${VITALS}health.current`, operator: "below", level: 50 }
];

/** An ordinary rule, free to change. Its id tells that this one was added, even once changed. */
export function readyRule(ready: ReadyAlert, values: Values): StoredSoundAlert & { custom: true } {
  const rule = {
    id: `custom-ready-${ready.id}`,
    custom: true as const,
    label: ready.name,
    enabled: true,
    volume: 80,
    voice: { line: ready.line, speaker: "heart" as const, style: "chime" as const }
  };
  if ("event" in ready) return { ...rule, sourceType: ready.event };
  if ("becomes" in ready) {
    return { ...rule, sourceType: "field", fieldPath: ready.path, valueKind: "boolean", operator: "equals", matchValue: ready.becomes };
  }
  return {
    ...rule,
    sourceType: "field",
    fieldPath: ready.path,
    valueKind: "number",
    operator: ready.operator,
    threshold: storedLevel(ready.path, ready.level, values)
  };
}

/** Added already, or the player has a rule of their own that says the same. */
export function hasReady(ready: ReadyAlert, rules: readonly StoredSoundAlert[], values: Values): boolean {
  const rule = readyRule(ready, values);
  return rules.some(
    (own) =>
      own.id === rule.id ||
      (own.custom === true &&
        (own.sourceType ?? "field") === rule.sourceType &&
        own.fieldPath === rule.fieldPath &&
        own.operator === rule.operator &&
        own.threshold === rule.threshold &&
        own.matchValue === rule.matchValue)
  );
}
