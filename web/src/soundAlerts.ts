export interface BuiltInSoundAlert {
  id: string;
  label: string;
  description: string;
  trigger: "gear_deployed" | "gear_retracted" | "threshold_below" | "major" | "death" | "proximity";
  fieldPath?: string;
  threshold?: number;
  unit?: string;
}

export const SOUND_ALERTS: readonly BuiltInSoundAlert[] = [
  {
    id: "gear_deployed",
    label: "Landing gear deployed",
    description: "When the landing gear changes to deployed.",
    trigger: "gear_deployed"
  },
  {
    id: "gear_retracted",
    label: "Landing gear retracted",
    description: "When the landing gear changes to retracted.",
    trigger: "gear_retracted"
  },
  {
    id: "shields_low",
    label: "Shields threshold",
    description: "When shield strength crosses below the selected level.",
    trigger: "threshold_below",
    fieldPath: "vehicle.state.shields.level",
    threshold: 25,
    unit: "%"
  },
  {
    id: "hull_low",
    label: "Hull threshold",
    description: "When hull health crosses below the selected level.",
    trigger: "threshold_below",
    fieldPath: "vehicle.state.health",
    threshold: 25,
    unit: "%"
  },
  {
    id: "pilot_health_low",
    label: "Pilot health threshold",
    description: "When pilot health crosses below the selected level.",
    trigger: "threshold_below",
    fieldPath: "actor.vitals.health.current",
    threshold: 25,
    unit: "%"
  },
  {
    id: "major_system_alert",
    label: "Major system alert",
    description: "When a major ship-system warning appears.",
    trigger: "major"
  },
  {
    id: "proximity_warning",
    label: "Proximity warning",
    description: "When the ship's proximity annunciator reports a warning.",
    trigger: "proximity"
  },
  {
    id: "pilot_death",
    label: "Pilot death",
    description: "When the telemetry reports a player death.",
    trigger: "death"
  }
];

export type SoundAlertId = string;
export type ThresholdOperator = "below" | "above" | "changes" | "equals";
export type TelemetryValueKind = "number" | "boolean" | "string";
export type SoundAlertSourceType =
  | "field"
  | "gear_deployed"
  | "gear_retracted"
  | "major_system_alert"
  | "proximity_warning"
  | "pilot_death";

export interface StoredSoundAlert {
  id: SoundAlertId;
  fileName?: string;
  audio?: Blob;
  enabled: boolean;
  custom?: true;
  label?: string;
  sourceType?: SoundAlertSourceType;
  fieldPath?: string;
  valueKind?: TelemetryValueKind;
  operator?: ThresholdOperator;
  threshold?: number;
  matchValue?: string | boolean;
}

const DATABASE_NAME = "citizen-telemetry-sound-alerts";
const STORE_NAME = "sounds";
const DATABASE_VERSION = 1;
const PROXIMITY_WARNINGS = new Set([
  "ANNUNCIATOR_STATE_MINOR_FLASHING",
  "ANNUNCIATOR_STATE_MINOR_ON",
  "ANNUNCIATOR_STATE_MAJOR_FLASHING",
  "ANNUNCIATOR_STATE_MAJOR_ON"
]);

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support local sound storage."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open sound storage."));
    request.onblocked = () => reject(new Error("Sound storage is blocked by another tab."));
  });
}

function isBuiltInAlertId(value: string): boolean {
  return SOUND_ALERTS.some((alert) => alert.id === value);
}

function isSoundAlertSourceType(value: unknown): value is SoundAlertSourceType {
  return (
    value === "field" ||
    value === "gear_deployed" ||
    value === "gear_retracted" ||
    value === "major_system_alert" ||
    value === "proximity_warning" ||
    value === "pilot_death"
  );
}

function isStoredSoundAlert(value: unknown): value is StoredSoundAlert {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.enabled !== "boolean") return false;

  const hasAudio = record.audio !== undefined;
  const hasFileName = record.fileName !== undefined;
  if (hasAudio !== hasFileName) return false;
  if (hasAudio && (!(record.audio instanceof Blob) || typeof record.fileName !== "string")) return false;

  if (record.custom === true) {
    const hasValidIdentity =
      record.id.startsWith("custom-") &&
      typeof record.label === "string" &&
      record.label.trim().length > 0;
    if (!hasValidIdentity) return false;
    if (record.sourceType !== undefined && !isSoundAlertSourceType(record.sourceType)) return false;
    if (record.sourceType !== undefined && record.sourceType !== "field") return true;
    if (
      typeof record.fieldPath !== "string" ||
      record.fieldPath.length === 0 ||
      (record.valueKind !== undefined &&
        record.valueKind !== "number" &&
        record.valueKind !== "boolean" &&
        record.valueKind !== "string") ||
      !["below", "above", "changes", "equals"].includes(String(record.operator))
    ) {
      return false;
    }
    if (record.operator === "below" || record.operator === "above") {
      return typeof record.threshold === "number" && Number.isFinite(record.threshold);
    }
    if (record.operator === "equals") {
      return (
        (typeof record.matchValue === "string" || typeof record.matchValue === "boolean") ||
        (typeof record.threshold === "number" && Number.isFinite(record.threshold))
      );
    }
    return true;
  }

  return (
    record.custom === undefined &&
    isBuiltInAlertId(record.id) &&
    (record.threshold === undefined ||
      (typeof record.threshold === "number" && Number.isFinite(record.threshold)))
  );
}

export async function loadSoundAlerts(): Promise<StoredSoundAlert[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const records: unknown = request.result;
        if (!Array.isArray(records) || !records.every(isStoredSoundAlert)) {
          reject(new Error("Saved sound settings are invalid."));
          return;
        }
        resolve(records);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not load saved sounds."));
    });
  } finally {
    database.close();
  }
}

export async function saveSoundAlert(sound: StoredSoundAlert): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(sound);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save sound."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Sound save was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function removeSoundAlert(id: SoundAlertId): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove saved alert."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Alert removal was cancelled."));
    });
  } finally {
    database.close();
  }
}

function normalizedPercent(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.abs(value) <= 1 ? value * 100 : value));
}

function pilotHealthPercent(values: Readonly<Record<string, unknown>>): number | null {
  const current = values["actor.vitals.health.current"];
  const maximum = values["actor.vitals.health.max"];
  if (typeof current !== "number" || !Number.isFinite(current)) return null;
  if (typeof maximum === "number" && Number.isFinite(maximum) && maximum > 0) {
    return Math.max(0, Math.min(100, (current / maximum) * 100));
  }
  return normalizedPercent(current);
}

function numericValue(path: string, values: Readonly<Record<string, unknown>>): number | null {
  if (path === "vehicle.state.shields.level" || path === "vehicle.state.health") {
    return normalizedPercent(values[path]);
  }
  if (path === "actor.vitals.health.current") return pilotHealthPercent(values);
  const value = values[path];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function crossedThreshold(
  previous: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  path: string,
  threshold: number,
  operator: ThresholdOperator
): boolean {
  const previousValue = numericValue(path, previous);
  const currentValue = numericValue(path, current);
  if (previousValue === null || currentValue === null) return false;
  return operator === "below"
    ? previousValue > threshold && currentValue <= threshold
    : previousValue < threshold && currentValue >= threshold;
}

function fieldRuleTriggered(
  previous: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  rule: StoredSoundAlert
): boolean {
  if (!rule.fieldPath || !rule.operator) return false;
  if (rule.operator === "below" || rule.operator === "above") {
    return (
      typeof rule.threshold === "number" &&
      crossedThreshold(previous, current, rule.fieldPath, rule.threshold, rule.operator)
    );
  }

  const previousValue = previous[rule.fieldPath];
  const currentValue = current[rule.fieldPath];
  if (currentValue === undefined || currentValue === null) return false;
  if (rule.operator === "changes") {
    return previousValue !== undefined && previousValue !== null && previousValue !== currentValue;
  }

  if (typeof currentValue === "number" && typeof rule.threshold === "number") {
    const previousNumber = numericValue(rule.fieldPath, previous);
    const currentNumber = numericValue(rule.fieldPath, current);
    return previousNumber !== null && currentNumber === rule.threshold && previousNumber !== rule.threshold;
  }
  const expectedValue = rule.matchValue;
  return expectedValue !== undefined && previousValue !== expectedValue && currentValue === expectedValue;
}

export function detectSoundAlerts(
  previous: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  savedRules: readonly StoredSoundAlert[] = []
): SoundAlertId[] {
  const triggered: SoundAlertId[] = [];
  const savedRulesById = new Map(savedRules.map((rule) => [rule.id, rule]));
  const previousGear = previous["vehicle.state.flight.state.gear"];
  const currentGear = current["vehicle.state.flight.state.gear"];

  if (typeof previousGear === "string" && previousGear !== currentGear) {
    if (currentGear === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED") {
      triggered.push("gear_deployed");
    } else if (currentGear === "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED") {
      triggered.push("gear_retracted");
    }
  }

  for (const alert of SOUND_ALERTS) {
    if (alert.trigger === "threshold_below" && alert.fieldPath && alert.threshold !== undefined) {
      const threshold = savedRulesById.get(alert.id)?.threshold ?? alert.threshold;
      if (crossedThreshold(previous, current, alert.fieldPath, threshold, "below")) {
        triggered.push(alert.id);
      }
    }
  }

  const previousProximity = previous["vehicle.state.annunciators.prox"];
  const currentProximity = current["vehicle.state.annunciators.prox"];
  if (
    typeof currentProximity === "string" &&
    PROXIMITY_WARNINGS.has(currentProximity) &&
    previousProximity !== currentProximity &&
    !(typeof previousProximity === "string" && PROXIMITY_WARNINGS.has(previousProximity))
  ) {
    triggered.push("proximity_warning");
  }

  const hasNewMajorAlert = Object.entries(current).some(
    ([path, value]) =>
      path.startsWith("vehicle.state.annunciators.") &&
      path !== "vehicle.state.annunciators.prox" &&
      typeof value === "string" &&
      value.includes("ANNUNCIATOR_STATE_MAJOR") &&
      typeof previous[path] === "string" &&
      previous[path] !== value
  );
  if (hasNewMajorAlert) triggered.push("major_system_alert");

  const hasNewDeathEvent = Object.entries(current).some(
    ([path, value]) =>
      path.startsWith("events.events.") &&
      path.endsWith(".type") &&
      value === "GAME_EVENT_TYPE_ACTOR_DEAD" &&
      previous[path] !== value
  );
  if (hasNewDeathEvent) triggered.push("pilot_death");

  for (const rule of savedRules) {
    if (!rule.custom) continue;
    const sourceType = rule.sourceType ?? "field";
    if (
      sourceType === "field"
        ? fieldRuleTriggered(previous, current, rule)
        : triggered.includes(sourceType)
    ) triggered.push(rule.id);
  }

  return triggered;
}
