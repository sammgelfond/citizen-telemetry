import { isUnsetFloat, num } from "./instruments.ts";
import { annunciatorTone, shipLight } from "./visuals.ts";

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

/**
 * Spoken alerts: fixed lines made once with Kokoro (tools/voices/make_voices.py, Apache-2.0
 * voices) and shipped as `web/public/voices/<speaker>/<line>.ogg`. No numbers: a line cannot say
 * a reading. `level` picks the chime.
 */
export const VOICE_SPEAKERS = [
  { id: "heart", name: "Heart", about: "US", kokoro: "af_heart" },
  { id: "bella", name: "Bella", about: "US", kokoro: "af_bella" },
  { id: "emma", name: "Emma", about: "UK", kokoro: "bf_emma" }
] as const;
export type VoiceSpeaker = (typeof VOICE_SPEAKERS)[number]["id"];

export const VOICE_STYLES = [
  { id: "plain", name: "PLAIN" },
  { id: "chime", name: "COCKPIT CHIME" },
  { id: "radio", name: "RADIO" }
] as const;
export type VoiceStyle = (typeof VOICE_STYLES)[number]["id"];

export type VoiceLevel = "major" | "minor" | "info";
export type VoiceLine = { id: string; text: string; level: VoiceLevel; group: string };

export const VOICE_LINES: readonly VoiceLine[] = [
  { id: "warning", text: "Warning.", level: "major", group: "Warnings" },
  { id: "caution", text: "Caution.", level: "minor", group: "Warnings" },
  { id: "shields-down", text: "Shields down.", level: "major", group: "Warnings" },
  { id: "shields-low", text: "Shields low.", level: "minor", group: "Warnings" },
  { id: "hull-damaged", text: "Hull damaged.", level: "minor", group: "Warnings" },
  { id: "hull-critical", text: "Warning. Hull critical.", level: "major", group: "Warnings" },
  { id: "missile-warning", text: "Missile warning.", level: "major", group: "Warnings" },
  { id: "proximity-warning", text: "Proximity warning.", level: "major", group: "Warnings" },
  { id: "pull-up", text: "Pull up.", level: "major", group: "Warnings" },
  { id: "high-g", text: "High G.", level: "minor", group: "Warnings" },
  { id: "system-failure", text: "System failure.", level: "major", group: "Warnings" },
  { id: "power-failure", text: "Power failure.", level: "major", group: "Warnings" },
  { id: "fuel-low", text: "Fuel low.", level: "minor", group: "Fuel" },
  { id: "fuel-critical", text: "Fuel critical.", level: "major", group: "Fuel" },
  { id: "quantum-fuel-low", text: "Quantum fuel low.", level: "minor", group: "Fuel" },
  { id: "oxygen-low", text: "Oxygen low.", level: "major", group: "Pilot" },
  { id: "health-low", text: "Health low.", level: "minor", group: "Pilot" },
  { id: "health-critical", text: "Health critical.", level: "major", group: "Pilot" },
  { id: "temperature-warning", text: "Temperature warning.", level: "minor", group: "Pilot" },
  { id: "radiation-warning", text: "Radiation warning.", level: "major", group: "Pilot" },
  { id: "pilot-down", text: "Pilot down.", level: "major", group: "Pilot" },
  { id: "shields-restored", text: "Shields restored.", level: "info", group: "Ship" },
  { id: "quantum-ready", text: "Quantum drive ready.", level: "info", group: "Ship" },
  { id: "gear-down", text: "Gear down.", level: "info", group: "Ship" },
  { id: "gear-up", text: "Gear up.", level: "info", group: "Ship" },
  { id: "touchdown", text: "Touchdown.", level: "info", group: "Ship" },
  { id: "lift-off", text: "Lift off.", level: "info", group: "Ship" },
  { id: "vtol-on", text: "VTOL on.", level: "info", group: "Ship" },
  { id: "vtol-off", text: "VTOL off.", level: "info", group: "Ship" },
  { id: "lights-on", text: "Lights on.", level: "info", group: "Ship" },
  { id: "lights-off", text: "Lights off.", level: "info", group: "Ship" },
  { id: "power-on", text: "Power on.", level: "info", group: "Ship" },
  { id: "power-off", text: "Power off.", level: "info", group: "Ship" },
  { id: "doors-open", text: "Doors open.", level: "info", group: "Ship" },
  { id: "doors-closed", text: "Doors closed.", level: "info", group: "Ship" },
  { id: "check-gear", text: "Check gear.", level: "minor", group: "Landing" },
  { id: "too-fast", text: "Too fast.", level: "major", group: "Landing" },
  { id: "height-200", text: "Two hundred.", level: "info", group: "Landing" },
  { id: "height-100", text: "One hundred.", level: "info", group: "Landing" },
  { id: "height-50", text: "Fifty.", level: "info", group: "Landing" },
  { id: "height-30", text: "Thirty.", level: "info", group: "Landing" },
  { id: "height-20", text: "Twenty.", level: "info", group: "Landing" },
  { id: "height-10", text: "Ten.", level: "info", group: "Landing" },
  { id: "height-5", text: "Five.", level: "info", group: "Landing" },
  { id: "decoupled", text: "Decoupled.", level: "info", group: "Flight" },
  { id: "coupled", text: "Coupled.", level: "info", group: "Flight" },
  { id: "cruise-on", text: "Cruise control on.", level: "info", group: "Flight" },
  { id: "cruise-off", text: "Cruise control off.", level: "info", group: "Flight" },
  { id: "gimbals-locked", text: "Gimbals locked.", level: "info", group: "Flight" },
  { id: "gimbals-free", text: "Gimbals free.", level: "info", group: "Flight" },
  { id: "boost", text: "Boost.", level: "info", group: "Flight" },
  { id: "countermeasures-low", text: "Countermeasures low.", level: "minor", group: "Combat" },
  { id: "weapons-online", text: "Weapons online.", level: "info", group: "Combat" },
  { id: "weapons-offline", text: "Weapons offline.", level: "info", group: "Combat" },
  { id: "contract-complete", text: "Contract complete.", level: "info", group: "Other" },
  { id: "contract-failed", text: "Contract failed.", level: "minor", group: "Other" },
  { id: "attention", text: "Attention.", level: "minor", group: "Other" },
  { id: "all-clear", text: "All clear.", level: "info", group: "Other" }
];

/**
 * A rule's spoken line, instead of an audio file (a rule has one or the other, never both).
 * `twice`: the line is said twice (the player's choice; missing = once).
 */
export type VoiceChoice = { line: string; speaker: VoiceSpeaker; style: VoiceStyle; twice?: boolean };

/**
 * The player's own lines, made with Citizen Telemetry Voices and listed by `GET /api/my-voices`
 * (`my_voices.py`, same name rule). A choice names one as `my:<name>`; its speaker is kept but
 * not used (the file already has a voice).
 */
export const MY_VOICE_PREFIX = "my:";
/** Where players get the tool that makes MY LINES (linked from ALERTS & SOUNDS). */
export const VOICES_TOOL_URL = "https://github.com/sammgelfond/citizen-telemetry-voices";
export type MyVoiceLine = { id: string; text: string; voice: string };
const MY_VOICE_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** The file name of a `my:` line, else null (a shipped line or not a valid name). */
export function myVoiceName(line: unknown): string | null {
  if (typeof line !== "string" || !line.startsWith(MY_VOICE_PREFIX)) return null;
  const name = line.slice(MY_VOICE_PREFIX.length);
  return MY_VOICE_NAME.test(name) ? name : null;
}

export function isMyVoiceLines(value: unknown): value is MyVoiceLine[] {
  return (
    Array.isArray(value) &&
    value.every(
      (line) =>
        typeof line === "object" &&
        line !== null &&
        MY_VOICE_NAME.test((line as MyVoiceLine).id) &&
        typeof (line as MyVoiceLine).text === "string" &&
        typeof (line as MyVoiceLine).voice === "string"
    )
  );
}

export function isVoiceChoice(value: unknown): value is VoiceChoice {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { line, speaker, style, twice } = value as Record<string, unknown>;
  return (
    (twice === undefined || typeof twice === "boolean") &&
    (VOICE_LINES.some((entry) => entry.id === line) || myVoiceName(line) !== null) &&
    VOICE_SPEAKERS.some((entry) => entry.id === speaker) &&
    VOICE_STYLES.some((entry) => entry.id === style)
  );
}

export function voiceLine(id: string): VoiceLine | undefined {
  return VOICE_LINES.find((entry) => entry.id === id);
}

/** The file of a line: shipped ones from web/dist, the player's own from the settings folder. */
export function voiceUrl(choice: Pick<VoiceChoice, "line" | "speaker">): string {
  const mine = myVoiceName(choice.line);
  if (mine !== null) return `/api/my-voices/${mine}`;
  return `/voices/${choice.speaker}/${choice.line}.ogg`;
}

/** What a rule plays: its audio file or its voice. */
export function hasSound(rule: Pick<StoredSoundAlert, "audio" | "voice"> | undefined): boolean {
  return Boolean(rule?.audio || rule?.voice);
}

/** What a rule plays, in words: the file name or the spoken line. */
export function soundName(rule: Pick<StoredSoundAlert, "fileName" | "voice"> | undefined, myLines: readonly MyVoiceLine[] = []): string {
  const mine = myVoiceName(rule?.voice?.line);
  if (mine !== null) {
    const line = myLines.find((entry) => entry.id === mine);
    return `"${line?.text ?? mine}" · MY LINE`;
  }
  if (rule?.voice) {
    const line = voiceLine(rule.voice.line);
    const speaker = VOICE_SPEAKERS.find((entry) => entry.id === rule.voice?.speaker);
    return `"${line?.text ?? rule.voice.line}" · ${speaker?.name ?? rule.voice.speaker}`;
  }
  return rule?.fileName ?? "";
}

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
  /** A shipped spoken line instead of a file (never with `audio`). */
  voice?: VoiceChoice;
  enabled: boolean;
  custom?: true;
  label?: string;
  sourceType?: SoundAlertSourceType;
  fieldPath?: string;
  valueKind?: TelemetryValueKind;
  operator?: ThresholdOperator;
  threshold?: number;
  matchValue?: string | boolean;
  repeat?: boolean;
  repeatIntervalSeconds?: number;
  volume?: number;
}

export interface SoundProfileData {
  format: "citizen-telemetry-sound-profile";
  version: 1;
  name: string;
  alerts: Array<Omit<StoredSoundAlert, "audio"> & { audio?: { type: string; base64: string } }>;
}

export interface SoundProfile {
  name: string;
  alerts: StoredSoundAlert[];
  /** Alerts this version cannot use (made by a newer one, damaged), as the file has them. */
  refused: object[];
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
  if (record.voice !== undefined && (hasAudio || !isVoiceChoice(record.voice))) return false;
  if (record.repeat !== undefined && typeof record.repeat !== "boolean") return false;
  if (
    record.repeatIntervalSeconds !== undefined &&
    (typeof record.repeatIntervalSeconds !== "number" ||
      !Number.isInteger(record.repeatIntervalSeconds) ||
      record.repeatIntervalSeconds < 1 ||
      record.repeatIntervalSeconds > 60)
  ) return false;
  if (
    record.volume !== undefined &&
    (typeof record.volume !== "number" || !Number.isInteger(record.volume) || record.volume < 0 || record.volume > 100)
  ) return false;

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
        resolve(Array.isArray(records) ? records.filter(isStoredSoundAlert) : []);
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

export async function replaceSoundAlerts(alerts: readonly StoredSoundAlert[]): Promise<void> {
  if (!alerts.every(isStoredSoundAlert)) throw new Error("Profile contains invalid sound settings.");
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      store.clear();
      for (const alert of alerts) store.put(alert);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not load sound profile."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Sound profile load was cancelled."));
    });
  } finally {
    database.close();
  }
}

export async function createSoundProfileBlob(
  name: string,
  alerts: readonly StoredSoundAlert[]
): Promise<Blob> {
  const profile = await createSoundProfileData(name, alerts);
  return new Blob([JSON.stringify(profile)], { type: "application/json" });
}

/** `refused`: what parseSoundProfileData() could not use, written back as it was. */
export async function createSoundProfileData(
  name: string,
  alerts: readonly StoredSoundAlert[],
  refused: readonly object[] = []
): Promise<SoundProfileData> {
  const profileName = name.trim();
  if (!profileName) throw new Error("Enter a profile name before saving.");
  if (!alerts.every(isStoredSoundAlert)) throw new Error("Saved sound settings are invalid.");

  const serializedAlerts: SoundProfileData["alerts"] = await Promise.all(
    alerts.map(async (alert) => {
      const { audio, ...settings } = alert;
      return {
        ...settings,
        ...(audio
          ? {
              audio: {
                type: audio.type,
                base64: await audioToBase64(audio)
              }
            }
          : {})
      };
    })
  );
  return {
    format: "citizen-telemetry-sound-profile",
    version: 1,
    name: profileName,
    alerts: [...serializedAlerts, ...(refused as SoundProfileData["alerts"])]
  };
}

export async function parseSoundProfileFile(file: File): Promise<SoundProfile> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch (error) {
    throw new Error(`Could not read sound profile JSON: ${String(error)}`);
  }
  return parseSoundProfileData(parsed);
}

/** What the status line adds about the alerts left out. */
export function refusedText(count: number): string {
  return count ? ` · ${count} MORE THIS VERSION CANNOT READ, KEPT IN THE FILE` : "";
}

/** One alert as a file holds it, or null when this version cannot use it. */
function parseAlert(entry: object): StoredSoundAlert | null {
  const { audio, ...alert } = entry as Record<string, unknown>;
  if (audio !== undefined) {
    const { type, base64 } = (audio ?? {}) as Record<string, unknown>;
    if (typeof type !== "string" || typeof base64 !== "string") return null;
    try {
      alert.audio = audioFromBase64(base64, type);
    } catch {
      return null;
    }
  }
  return isStoredSoundAlert(alert) ? alert : null;
}

/** Throws when it is not a profile at all. An alert this version cannot use never takes the others with it. */
export function parseSoundProfileData(value: unknown): SoundProfile {
  const parsed = value;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Sound profile must be a JSON object.");
  }
  const profile = parsed as Record<string, unknown>;
  if (
    profile.format !== "citizen-telemetry-sound-profile" ||
    profile.version !== 1 ||
    typeof profile.name !== "string" ||
    !profile.name.trim() ||
    !Array.isArray(profile.alerts)
  ) {
    throw new Error("Sound profile format is not supported.");
  }

  const alerts = new Map<string, StoredSoundAlert>();
  const refused: object[] = [];
  for (const entry of profile.alerts) {
    if (typeof entry !== "object" || entry === null) continue;
    const alert = parseAlert(entry);
    if (!alert) refused.push(entry);
    else if (!alerts.has(alert.id)) alerts.set(alert.id, alert);
  }
  return { name: profile.name.trim(), alerts: [...alerts.values()], refused };
}

async function audioToBase64(audio: Blob): Promise<string> {
  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function audioFromBase64(base64: string, type: string): Blob {
  if (
    base64.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)
  ) {
    throw new Error("Sound profile contains invalid audio encoding.");
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes.buffer], { type });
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

export function numericValue(path: string, values: Readonly<Record<string, unknown>>): number | null {
  if (path === "vehicle.state.shields.level" || path === "vehicle.state.health") {
    return normalizedPercent(values[path]);
  }
  if (path === "actor.vitals.health.current") return pilotHealthPercent(values);
  return num(values[path]);
}

function crossedThreshold(
  previous: Readonly<Record<string, unknown>>,
  current: Readonly<Record<string, unknown>>,
  path: string,
  threshold: number,
  operator: ThresholdOperator
): boolean {
  // No ground in reach, then some: that is coming down from very high. The other way round, nothing was reached.
  const previousValue = numericValue(path, previous) ?? (isUnsetFloat(previous[path]) ? Infinity : null);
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
  if (currentValue === undefined || currentValue === null || isUnsetFloat(currentValue)) return false;
  if (rule.operator === "changes") {
    return previousValue !== undefined && previousValue !== null && previousValue !== currentValue;
  }

  if (typeof currentValue === "number" && typeof rule.threshold === "number") {
    const previousNumber = numericValue(rule.fieldPath, previous);
    const currentNumber = numericValue(rule.fieldPath, current);
    return previousNumber !== null && currentNumber === rule.threshold && previousNumber !== rule.threshold;
  }
  const expectedValue = rule.matchValue;
  // Boarding a ship already landed is not a touchdown: ON or OFF must have been read before.
  if (typeof expectedValue === "boolean" && typeof previousValue !== "boolean") return false;
  return expectedValue !== undefined && previousValue !== expectedValue && currentValue === expectedValue;
}

export function isSoundAlertConditionActive(
  values: Readonly<Record<string, unknown>>,
  rule: StoredSoundAlert
): boolean {
  if ((rule.sourceType ?? "field") !== "field" || !rule.fieldPath || !rule.operator || rule.operator === "changes") {
    return false;
  }

  if (rule.operator === "below" || rule.operator === "above") {
    if (typeof rule.threshold !== "number") return false;
    const value = numericValue(rule.fieldPath, values);
    if (value === null) return false;
    return rule.operator === "below" ? value <= rule.threshold : value >= rule.threshold;
  }

  const value = values[rule.fieldPath];
  if (value === undefined || value === null) return false;
  if (typeof value === "number" && typeof rule.threshold === "number") {
    return numericValue(rule.fieldPath, values) === rule.threshold;
  }
  return rule.matchValue !== undefined && value === rule.matchValue;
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
      annunciatorTone(shipLight(current, path)) === "critical" &&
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
