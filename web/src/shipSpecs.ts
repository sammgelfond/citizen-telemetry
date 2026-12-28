/**
 * The flown ship's own specs, read from the game's files by the PC app ("shipSpecs" in the
 * state): only what belongs to the hull (crew, role, size, speeds, fuel tanks), never parts a
 * player can swap, since telemetry does not say which ones are fitted. Except `quantumUse`.
 */

export type ShipSpecs = {
  /** The class name the specs are for, as telemetry sends it. */
  ship: string;
  crew: number | null;
  /** "Multi-Role" */
  career: string | null;
  /** "Light Freight / Medium Fighter" */
  role: string | null;
  /** The three sides of the ship's box in metres, largest first (which is the length varies). */
  size: number[] | null;
  /** m/s */
  scm: number | null;
  boost: number | null;
  max: number | null;
  /** Tank capacities in SCU. */
  hydrogen: number | null;
  quantum: number | null;
  /** What the quantum drive the ship is sold with burns, in SCU for each Gm. */
  quantumUse: number | null;
  /** What its main engines burn at full thrust, in SCU for each minute. */
  hydrogenUse: number | null;
};

const count = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

/** The state's "shipSpecs", checked; null when there are none. */
export function parseShipSpecs(raw: unknown): ShipSpecs | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const ship = text(data.ship);
  if (!ship) return null;
  const size = Array.isArray(data.size) && data.size.length === 3 && data.size.every((side) => count(side) !== null) ? (data.size as number[]) : null;
  return {
    ship,
    crew: count(data.crew),
    career: text(data.career),
    role: text(data.role),
    size,
    scm: count(data.scm),
    boost: count(data.boost),
    max: count(data.max),
    hydrogen: count(data.hydrogen),
    quantum: count(data.quantum),
    quantumUse: count(data.quantumUse),
    hydrogenUse: count(data.hydrogenUse)
  };
}

/** The specs only when they are for the ship flown now (a stale message never shows another ship's). */
export function specsFor(specs: ShipSpecs | null, ship: unknown): ShipSpecs | null {
  return specs && typeof ship === "string" && specs.ship === ship ? specs : null;
}

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const tankTenths = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "CREW 3 · 37.5 × 26.5 × 11.5 M · SCM 217 · MAX 1,150 M/S" (only the parts known). */
export function specsLine(specs: ShipSpecs | null): string | null {
  if (!specs) return null;
  const parts = [
    specs.crew !== null ? `CREW ${whole.format(specs.crew)}` : null,
    specs.size ? `${specs.size.map((side) => tenths.format(side)).join(" × ")} M` : null,
    specs.scm !== null ? `SCM ${whole.format(specs.scm)}` : null,
    specs.max !== null ? `MAX ${whole.format(specs.max)} M/S` : null
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** "Multi-Role · Light Freight / Medium Fighter" */
export function roleLine(specs: ShipSpecs | null): string | null {
  if (!specs) return null;
  return [specs.career, specs.role].filter(Boolean).join(" · ") || null;
}

/** "5.1 / 7.8 SCU" from a 0–100 level and the tank's capacity; null when either is unknown. */
export function tankAmount(level: number | null, capacity: number | null): string | null {
  if (level === null || capacity === null) return null;
  const left = (Math.max(0, Math.min(100, level)) / 100) * capacity;
  const format = capacity < 10 ? tankTenths : whole;
  return `${format.format(left)} / ${format.format(capacity)} SCU`;
}
