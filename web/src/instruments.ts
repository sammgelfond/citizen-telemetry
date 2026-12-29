/** FLIGHT & INSTRUMENTS, PILOT STATUS and ENVIRONMENT cards: scales, tones and the heading tape. */

export type Tone = "good" | "warn" | "bad" | "muted";

/**
 * The game sends the largest 32-bit float (about 3.4e38) for "no value": altitude, ground
 * distance and air density in space. Nothing real comes near 1e30, so such values count as unset.
 */
export const UNSET_FLOAT = 1e30;

export function isUnsetFloat(raw: unknown): boolean {
  return typeof raw === "number" && Math.abs(raw) >= UNSET_FLOAT;
}

/** A finite number the game really reported, or null (missing, NaN, or its "no value" float). */
export function num(raw: unknown): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && Math.abs(raw) < UNSET_FLOAT ? raw : null;
}

/** 0–100 from a gauge (current / max), or from a lone value given as 0–1 or 0–100. */
export function gaugePercent(current: unknown, max?: unknown): number | null {
  const value = num(current);
  if (value === null) return null;
  const maximum = num(max);
  const result = maximum !== null && maximum > 0 ? (value / maximum) * 100 : Math.abs(value) <= 1 ? value * 100 : value;
  return Math.max(0, Math.min(100, result));
}

/** Health, oxygen, hunger, thirst: 100 % is full (fed, rested); low is the danger. */
export function vitalTone(percent: number | null): Tone {
  if (percent === null) return "muted";
  if (percent < 15) return "bad";
  if (percent < 30) return "warn";
  return "good";
}

/** Body temperature in °C; anything that does not look like °C stays neutral. */
export function bodyTemperatureTone(celsius: number | null): Tone {
  if (celsius === null || celsius < 20 || celsius > 50) return "muted";
  if (celsius < 33 || celsius > 40) return "bad";
  if (celsius < 35 || celsius > 38.5) return "warn";
  return "good";
}

/** The one-number cards: the value as text, and its unit. */
export function bigNumber(card: string, values: Readonly<Record<string, unknown>>): { text: string; unit: string } {
  const read = (path: string) => num(values[`vehicle.state.flight.instruments.${path}`]);
  const show = (value: number | null, digits = 0) =>
    value === null ? "—" : new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value).replace(/^-(0(\.0)?)$/, "$1");
  if (card === "speed") return { text: show(read("speed")), unit: "M/S" };
  if (card === "ground") return { text: show(read("radar_altitude")), unit: "METRES" };
  if (card === "g_force") return { text: show(read("g_meter.current"), 1), unit: "G" };
  const heading = read("heading");
  return { text: heading === null ? "—" : headingText(heading), unit: "DEGREES" };
}

/** 7.6 -> "008", 359.7 -> "000". */
export function headingText(heading: number): string {
  return String(((Math.round(heading) % 360) + 360) % 360).padStart(3, "0");
}

/**
 * The player's aUEC ("125,000"), or null when not sent. The game's 64-bit balance arrives as text
 * (that is how protobuf writes one in JSON), so num() cannot read it.
 */
export function balanceText(raw: unknown): string | null {
  if (typeof raw === "string" && !/^-?\d{1,19}$/.test(raw)) return null;
  if (typeof raw !== "string" && num(raw) === null) return null;
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number(raw));
}

const MODE_SCALES: Record<string, number> = {
  VEHICLE_MASTER_MODE_SCM: 400,
  VEHICLE_MASTER_MODE_NAVIGATION: 1500,
  VEHICLE_MASTER_MODE_STEALTH: 300
};
const NICE_SCALES = [100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000, 50000];

/**
 * Full scale of the speed dial: the ship's own top speed for the mode when the game's files gave
 * it (SCM: its boost speed; NAV: its top speed), else a usual one; raised when the ship goes faster.
 */
export function speedScale(mode: unknown, speed: number | null, limits: { boost: number | null; max: number | null } | null = null): number {
  const own = mode === "VEHICLE_MASTER_MODE_SCM" ? limits?.boost : mode === "VEHICLE_MASTER_MODE_NAVIGATION" ? limits?.max : null;
  const base = own || (typeof mode === "string" && MODE_SCALES[mode]) || 1000;
  const needed = Math.max(base, Math.abs(speed ?? 0));
  return NICE_SCALES.find((scale) => scale >= needed) ?? Math.ceil(needed / 10000) * 10000;
}

export function modeLabel(mode: unknown): string {
  if (mode === "VEHICLE_MASTER_MODE_SCM") return "SCM";
  if (mode === "VEHICLE_MASTER_MODE_NAVIGATION") return "NAV";
  if (mode === "VEHICLE_MASTER_MODE_STEALTH") return "STEALTH";
  return "—";
}

/** A bar from the middle: right for climbing, left for descending. Percent of the half width. */
export function centeredBar(value: number | null, scale: number): { left: number; width: number } {
  if (value === null || scale <= 0) return { left: 50, width: 0 };
  const half = Math.min(50, (Math.abs(value) / scale) * 50);
  return value >= 0 ? { left: 50, width: half } : { left: 50 - half, width: half };
}

const POINTS: Record<number, string> = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };

/** Ticks of a compass tape centred on the heading; offset is in degrees from the centre. `bearing` is the same for a tick while it slides: its key. */
export function headingTicks(heading: number | null, span = 60): { bearing: number; offset: number; label: string | null; major: boolean }[] {
  if (heading === null) return [];
  const ticks = [];
  const first = Math.ceil((heading - span) / 5) * 5;
  for (let degrees = first; degrees <= heading + span; degrees += 5) {
    const bearing = ((degrees % 360) + 360) % 360;
    const label = POINTS[bearing] ?? (bearing % 30 === 0 ? String(bearing).padStart(3, "0") : null);
    ticks.push({ bearing, offset: degrees - heading, label, major: bearing % 15 === 0 });
  }
  return ticks;
}

/** Outside a planet's air the density is zero. */
export function inSpace(density: number | null): boolean {
  return density !== null && density < 0.001;
}

export function zeroG(gravity: number | null): boolean {
  return gravity !== null && Math.abs(gravity) < 0.05;
}

/**
 * A readable seat name from the game's entity name (`DRAK_Marauder_Seat_Pilot_200000303037` →
 * "PILOT"): what follows "Seat", else the name without its maker; never the entity number.
 */
export function seatName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const words = raw.trim().split(/[_\s]+/).filter(Boolean);
  while (words.length && /^\d+$/.test(words[words.length - 1])) words.pop();
  const seat = words.findIndex((word) => word.toLowerCase() === "seat");
  const kept = seat >= 0 && seat < words.length - 1 ? words.slice(seat + 1) : seat >= 0 ? words.slice(0, seat) : words;
  if (seat < 0 && kept.length > 1 && /^[A-Z]{3,5}$/.test(kept[0])) kept.shift();
  return kept.join(" ").toUpperCase();
}

export function crewLine(locomotion: unknown, role: unknown, seat: unknown): string {
  const parts = [];
  const move: Record<string, string> = {
    ACTOR_LOCOMOTION_STATE_SEATED: "SEATED",
    ACTOR_LOCOMOTION_STATE_ON_FOOT: "ON FOOT",
    ACTOR_LOCOMOTION_STATE_EVA: "EVA"
  };
  const roles: Record<string, string> = {
    ACTOR_CREW_ROLE_PILOT: "PILOT",
    ACTOR_CREW_ROLE_GUNNER: "GUNNER",
    ACTOR_CREW_ROLE_CREW: "CREW"
  };
  if (typeof locomotion === "string" && move[locomotion]) parts.push(move[locomotion]);
  if (typeof role === "string" && roles[role]) parts.push(roles[role]);
  const name = seatName(seat);
  // "PILOT" after PILOT says nothing more.
  if (name && !parts.includes(name)) parts.push(name);
  return parts.join(" · ");
}
