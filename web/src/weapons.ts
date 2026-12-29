/** WEAPONS card: readable weapon names, weapons grouped by model, and their state. */

import { oncePer } from "./once.ts";

export type WeaponRecord = Record<string, unknown>;

export type WeaponName = {
  /** "Laser Repeater" */
  model: string;
  /** "S3", or null when the name has no size. */
  size: string | null;
  /** Maker code from the game name, e.g. "KLWE". */
  makerCode: string | null;
  /** "Klaus & Werner", or the code itself when unknown. */
  maker: string | null;
};

/** The game's own name for a class, read from its files by the PC app ("itemNames" in the state). */
export type ItemName = { name: string; short: string | null };
/** Keyed by the value exactly as telemetry sends it ("KLWE_LaserRepeater_S3_200000305711"). */
export type ItemNames = Record<string, ItemName>;

export type Tone = "good" | "warn" | "muted";

export type WeaponStatus = { text: string; tone: Tone };

export type WeaponGroup = {
  key: string;
  name: WeaponName | null;
  label: string;
  count: number;
  /** Weapons in the active preset (all of them when the game does not say). */
  active: number;
  ready: number;
  status: WeaponStatus;
  weapons: { index: number; raw: string; status: WeaponStatus }[];
};

export type WeaponsSummary = {
  total: number;
  /** In the active preset, or null when the game does not say for every weapon. */
  inPreset: number | null;
  /** Ready to fire among the weapons in the preset (or all of them). */
  ready: number;
  active: number;
};

// Maker codes used in the game's item names.
const MAKERS: Record<string, string> = {
  AMRS: "Amon & Reese",
  APAR: "Apocalypse Arms",
  BANU: "Banu",
  BEHR: "Behring",
  ESPR: "Esperia",
  GATS: "Gallenson Tactical",
  HRST: "Hurston Dynamics",
  JOKR: "Joker Engineering",
  KBAR: "KnightBridge Arms",
  KLWE: "Klaus & Werner",
  KRIG: "Kruger Intergalactic",
  MXOX: "MaxOx",
  PRAR: "Preacher Armaments",
  VNCL: "Vanduul"
};

const SIZE = /^S\d{1,2}$/i;
const MAKER_CODE = /^[A-Z]{3,5}$/;
const INSTANCE_ID = /_\d{5,}$/;

function words(token: string): string {
  return token
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim();
}

/** "KLWE_LaserRepeater_S3_200000305711" → Laser Repeater, S3, Klaus & Werner. Readable names are kept. */
export function parseWeaponName(raw: unknown): WeaponName | null {
  if (typeof raw !== "string") return null;
  let name = raw.trim().replace(INSTANCE_ID, "");
  if (!name) return null;
  let makerCode: string | null = null;
  let size: string | null = null;
  let parts: string[];
  if (name.includes("_")) {
    const tokens = name.split("_").filter(Boolean);
    if (tokens.length > 1 && MAKER_CODE.test(tokens[0])) makerCode = tokens.shift() ?? null;
    parts = [];
    for (const token of tokens) {
      if (size === null && SIZE.test(token)) size = token.toUpperCase();
      else parts.push(words(token));
    }
  } else {
    const match = /^(.*?)\s+(S\d{1,2})$/i.exec(name);
    if (match) {
      name = match[1];
      size = match[2].toUpperCase();
    }
    parts = [name];
  }
  const model = parts.join(" ").replace(/\s+/g, " ").trim();
  if (!model) return null;
  return { model, size, makerCode, maker: makerCode ? (MAKERS[makerCode] ?? makerCode) : null };
}

/** The state's "itemNames", checked: only entries with a name. */
export function parseItemNames(raw: unknown): ItemNames {
  const names: ItemNames = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return names;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const entry = value as Record<string, unknown> | null;
    if (!entry || typeof entry !== "object" || typeof entry.name !== "string" || !entry.name.trim()) continue;
    names[key] = { name: entry.name.trim(), short: typeof entry.short === "string" && entry.short.trim() ? entry.short.trim() : null };
  }
  return names;
}

/** A parsed weapon name shown with the game's own model name; the size badge goes when the name already says it. */
function withGameName(parsed: WeaponName | null, model: string): WeaponName {
  const base = parsed ?? { model, size: null, makerCode: null, maker: null };
  const saysSize = base.size !== null && new RegExp(`(^|[^A-Za-z0-9])${base.size}([^A-Za-z0-9]|$)`, "i").test(model);
  return { ...base, model, size: saysSize ? null : base.size };
}

/** The game's name for a telemetry value, if the PC app read it. */
export function gameName(names: ItemNames, raw: unknown): ItemName | null {
  return typeof raw === "string" && Object.hasOwn(names, raw) ? names[raw] : null;
}

export function weaponLabel(name: WeaponName | null, fallback: string): string {
  return name ? [name.model, name.size].filter(Boolean).join(" ") : fallback;
}

export function weaponStatus(record: WeaponRecord): WeaponStatus {
  if (record.contained_in_preset === false) return { text: "NOT IN PRESET", tone: "muted" };
  if (record.ready_to_fire === true) return { text: "READY", tone: "good" };
  if (record.is_powered === false) return { text: "POWERED OFF", tone: "muted" };
  if (record.is_powered === true) return { text: "STANDBY", tone: "warn" };
  return { text: "UNKNOWN", tone: "muted" };
}

function groupStatus(group: Omit<WeaponGroup, "status">): WeaponStatus {
  if (group.active === 0) return { text: "NOT IN PRESET", tone: "muted" };
  if (group.ready === group.active) return { text: group.count === 1 ? "READY" : `${group.ready}/${group.active} READY`, tone: "good" };
  if (group.ready > 0) return { text: `${group.ready}/${group.active} READY`, tone: "warn" };
  const states = new Set(group.weapons.filter((weapon) => weapon.status.text !== "NOT IN PRESET").map((weapon) => weapon.status.text));
  if (states.size === 1) {
    const [only] = group.weapons.filter((weapon) => weapon.status.text !== "NOT IN PRESET");
    return only.status;
  }
  return { text: "NOT READY", tone: "warn" };
}

/**
 * Same model and size together, in the order the game lists them. With the game's own names the
 * model reads as the game shows it ("CF-337 Panther Repeater"); groups stay keyed on the class.
 */
export function groupWeapons(records: readonly WeaponRecord[], names: ItemNames = {}): WeaponGroup[] {
  const groups = new Map<string, Omit<WeaponGroup, "status">>();
  records.forEach((record, index) => {
    const raw = typeof record.name === "string" ? record.name : "";
    const parsed = parseWeaponName(raw);
    const key = parsed ? `${parsed.makerCode ?? ""}|${weaponLabel(parsed, "")}` : `#${index}`;
    const game = gameName(names, raw);
    const name = game ? withGameName(parsed, game.name) : parsed;
    const label = weaponLabel(name, `WEAPON ${index + 1}`);
    const group = groups.get(key) ?? { key, name, label, count: 0, active: 0, ready: 0, weapons: [] };
    const status = weaponStatus(record);
    group.count += 1;
    if (record.contained_in_preset !== false) group.active += 1;
    if (record.contained_in_preset !== false && record.ready_to_fire === true) group.ready += 1;
    group.weapons.push({ index, raw, status });
    groups.set(key, group);
  });
  return [...groups.values()].map((group) => ({ ...group, status: groupStatus(group) }));
}

export function summarizeWeapons(records: readonly WeaponRecord[]): WeaponsSummary {
  const known = records.every((record) => typeof record.contained_in_preset === "boolean");
  const active = records.filter((record) => record.contained_in_preset !== false);
  return {
    total: records.length,
    inPreset: known ? active.length : null,
    ready: active.filter((record) => record.ready_to_fire === true).length,
    active: active.length
  };
}

/** Sum of the countermeasures of one type, or null when the game reports none. */
export function countermeasureAmount(records: readonly WeaponRecord[], type: string): number | null {
  const amounts = records
    .filter((record) => record.type === type)
    .map((record) => record.amount)
    .filter((amount): amount is number => typeof amount === "number" && Number.isFinite(amount));
  return amounts.length ? amounts.reduce((sum, amount) => sum + amount, 0) : null;
}

/** The game sends no maximum: the highest amount seen this session stands in for a full load. */
export function nextPeak(peak: number | null, amount: number | null): number | null {
  if (amount === null) return peak;
  return peak === null || amount > peak ? amount : peak;
}

export const HUD_SETTINGS: { path: string; short: string; label: string }[] = [
  { path: "weapons.settings.precision_lines", short: "PRECISION", label: "Precision lines" },
  { path: "weapons.settings.staggered_fire", short: "STAGGER", label: "Staggered fire" },
  { path: "weapons.settings.use_lag_pips", short: "LAG PIPS", label: "Use lag pips" },
  { path: "weapons.settings.use_single_pips", short: "SINGLE PIP", label: "Use single pips" },
  { path: "weapons.settings.use_fading_pips", short: "FADING PIPS", label: "Use fading pips" },
  { path: "weapons.settings.magnified_ui", short: "MAGNIFIED", label: "Magnified UI" },
  { path: "weapons.settings.fallback_convergence_distance", short: "CONV. FALLBACK", label: "Fallback convergence distance" }
];

/** Records of a repeated telemetry field: "weapons.weapons.0.name" … → [{ name: … }, …], in index order. */
export function recordsAt(prefix: string, values: Record<string, unknown>): readonly WeaponRecord[] {
  let read = recordsOf.get(prefix);
  if (!read) recordsOf.set(prefix, (read = oncePer((all) => readRecords(prefix, all))));
  return read(values);
}
const recordsOf = new Map<string, (values: Record<string, unknown>) => readonly WeaponRecord[]>();

function readRecords(prefix: string, values: Record<string, unknown>): readonly WeaponRecord[] {
  const records = new Map<number, WeaponRecord>();
  for (const [path, raw] of Object.entries(values)) {
    if (!path.startsWith(prefix)) continue;
    const [indexText, ...rest] = path.slice(prefix.length).split(".");
    const index = Number(indexText);
    if (!Number.isInteger(index) || rest.length === 0) continue;
    const record = records.get(index) ?? {};
    record[rest.join(".")] = raw;
    records.set(index, record);
  }
  return [...records.entries()].sort(([left], [right]) => left - right).map(([, record]) => record);
}
