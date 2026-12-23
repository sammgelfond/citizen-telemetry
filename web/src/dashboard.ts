/** Data and small helpers for the DASHBOARD cards drawn outside App.svelte (SHIP, POWER, FUEL, ACTIVITY). */

type Scalar = string | number | boolean | null;
type Values = Readonly<Record<string, Scalar | undefined>>;

export const POWER_SYSTEMS = [
  // `short` fits the POWER card's narrow tiles, `tiny` the line of SYSTEMS & POWER; `label` is the full name (tooltips, alerts, lists).
  { path: "vehicle.state.power.powerplants", label: "Power plants", short: "PWR PLANTS", tiny: "PLANTS" },
  { path: "vehicle.state.power.engines", label: "Engines", short: "ENGINES", tiny: "ENGINES" },
  { path: "vehicle.state.power.weapons", label: "Weapons", short: "WEAPONS", tiny: "WEAPONS" },
  { path: "vehicle.state.power.coolers", label: "Coolers", short: "COOLERS", tiny: "COOLERS" },
  { path: "vehicle.state.power.life_support", label: "Life support", short: "LIFE SUP", tiny: "LIFE" },
  { path: "vehicle.state.power.sensors", label: "Sensors", short: "SENSORS", tiny: "SENSORS" },
  { path: "vehicle.state.power.shield_emitters", label: "Shield emitters", short: "SHLD EMIT", tiny: "EMITTERS" },
  { path: "vehicle.state.power.shield_generators", label: "Shield generators", short: "SHLD GEN", tiny: "SHIELDS" },
  { path: "vehicle.state.power.gravity_generators", label: "Gravity generators", short: "GRAVITY", tiny: "GRAVITY" }
];

export const HYDROGEN_PATH = "vehicle.state.flight.instruments.hydrogen_fuel";
export const QUANTUM_PATH = "vehicle.state.flight.instruments.quantum_fuel";
export const FUEL_METERS = [
  { path: HYDROGEN_PATH, label: "HYDROGEN" },
  { path: QUANTUM_PATH, label: "QUANTUM" },
  { path: "vehicle.state.flight.instruments.boost.reserves", label: "BOOST" }
];

/** A level as 0–100: fractions (0–1) are scaled up; the game's "no value" float counts as unset. */
export function percent(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || Math.abs(raw) >= 1e30) return null;
  const normalized = Math.abs(raw) <= 1 ? raw * 100 : raw;
  return Math.max(0, Math.min(100, normalized));
}

/** A real number, or null when missing or the game's "no value" float. */
export function numberValue(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) < 1e30 ? raw : null;
}

export function onlinePowerSystems(values: Values): number {
  return POWER_SYSTEMS.filter((system) => values[system.path] === true).length;
}

/** Rows stored as `prefix<index>.<field>`, in index order. */
export function indexedRecords(prefix: string, values: Values): Record<string, Scalar>[] {
  const records = new Map<number, Record<string, Scalar>>();
  for (const [path, raw] of Object.entries(values)) {
    if (!path.startsWith(prefix) || raw === undefined) continue;
    const [indexText, ...rest] = path.slice(prefix.length).split(".");
    const index = Number(indexText);
    if (!Number.isInteger(index) || rest.length === 0) continue;
    const record = records.get(index) ?? {};
    record[rest.join(".")] = raw;
    records.set(index, record);
  }
  return [...records.entries()].sort(([left], [right]) => left - right).map(([, record]) => record);
}
