/** Pure helpers behind the dashboard's vector visuals (gear, shields, indicators). */

import { oncePer } from "./once.ts";

export type DeploymentPhase = "absent" | "unknown" | "retracted" | "deploying" | "deployed" | "retracting";

/** `undefined` means the game does not send the field at all (e.g. no landing gear). */
export function deploymentPhase(raw: unknown): DeploymentPhase {
  if (raw === undefined || raw === null) return "absent";
  if (typeof raw !== "string") return "unknown";
  if (raw.endsWith("_RETRACTED")) return "retracted";
  if (raw.endsWith("_DEPLOYING")) return "deploying";
  if (raw.endsWith("_DEPLOYED")) return "deployed";
  if (raw.endsWith("_RETRACTING")) return "retracting";
  return "unknown";
}

export function isMoving(phase: DeploymentPhase): boolean {
  return phase === "deploying" || phase === "retracting";
}

export function deploymentText(phase: DeploymentPhase, label: string): string {
  switch (phase) {
    case "absent":
      return `NO ${label}`;
    case "unknown":
      return `${label} · STATE UNKNOWN`;
    case "retracted":
      return `${label} RETRACTED`;
    case "deploying":
      return `${label} DEPLOYING`;
    case "deployed":
      return `${label} DEPLOYED`;
    case "retracting":
      return `${label} RETRACTING`;
  }
}

export type AnnunciatorTone = "nominal" | "off" | "warning" | "critical" | "unknown";

export function annunciatorTone(raw: unknown): AnnunciatorTone {
  if (raw === "ANNUNCIATOR_STATE_MAJOR_ON" || raw === "ANNUNCIATOR_STATE_MAJOR_FLASHING") return "critical";
  if (raw === "ANNUNCIATOR_STATE_MINOR_ON" || raw === "ANNUNCIATOR_STATE_MINOR_FLASHING") return "warning";
  if (raw === "ANNUNCIATOR_STATE_OFF") return "off";
  if (raw === "ANNUNCIATOR_STATE_NOMINAL") return "nominal";
  return "unknown";
}

const THRUSTERS = "vehicle.state.annunciators.thr";

/**
 * A ship light as the app shows it. In a quantum jump the drive moves the ship, not the thrusters, and the game then puts
 * their light on alert: they are off, not broken.
 */
export function shipLight(values: Readonly<Record<string, unknown>>, path: string): unknown {
  const raw = values[path];
  const alert = ["critical", "warning"].includes(annunciatorTone(raw));
  const jump = values["vehicle.state.quantum_travel.state"] === "QUANTUM_TRAVEL_STATE_TRAVELING";
  return path === THRUSTERS && alert && jump ? "ANNUNCIATOR_STATE_OFF" : raw;
}

export function annunciatorFlashing(raw: unknown): boolean {
  return raw === "ANNUNCIATOR_STATE_MINOR_FLASHING" || raw === "ANNUNCIATOR_STATE_MAJOR_FLASHING";
}

export function annunciatorLabel(raw: unknown): string {
  const tone = annunciatorTone(raw);
  if (tone === "critical") return "ALERT";
  if (tone === "warning") return "CAUTION";
  if (tone === "off") return "OFF";
  if (tone === "nominal") return "NOMINAL";
  return "N/A";
}

/** Shield strength as 0–100, accepting either 0–1 ratios or percentages. */
export function shieldPercent(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  const normalized = Math.abs(raw) <= 1 ? raw * 100 : raw;
  return Math.max(0, Math.min(100, normalized));
}

export type LevelTone = "good" | "caution" | "danger" | "none";

export function levelTone(percentValue: number | null): LevelTone {
  if (percentValue === null) return "none";
  if (percentValue >= 60) return "good";
  if (percentValue >= 30) return "caution";
  return "danger";
}

export interface ShieldArc {
  index: number;
  /** Start angle in degrees, clockwise from 12 o'clock. */
  start: number;
  /** Arc length in degrees available for this face. */
  span: number;
  /** Middle of the arc, for the label. */
  middle: number;
}

/** Split the ring into `count` equal arcs, face 1 centred at 12 o'clock. */
export function shieldArcs(count: number, gapDegrees = 8): ShieldArc[] {
  const faces = Math.max(1, Math.floor(count));
  if (faces === 1) return [{ index: 0, start: 0, span: 360, middle: 0 }];
  const segment = 360 / faces;
  const span = Math.max(1, segment - gapDegrees);
  return Array.from({ length: faces }, (_, index) => {
    const middle = index * segment;
    return { index, start: middle - span / 2, span, middle };
  });
}

/** What is left of an arc at `level` %: it shrinks towards its middle, so the four sides empty alike. */
export function arcLeft(arc: ShieldArc, level: number): { start: number; span: number } {
  const span = (arc.span * Math.min(100, Math.max(0, level))) / 100;
  return { start: arc.middle - span / 2, span };
}

/** The ring always has four quadrants. */
export const SHIELD_QUADRANTS = 4;

/**
 * What each of the four quadrants shows. A ship whose shield is one bubble sends a single face:
 * it covers every side, so all four show it. Otherwise face 1 to 4 in order, "—" (null) for one
 * the game does not send.
 */
export function shieldQuadrants(faces: readonly (number | null)[]): (number | null)[] {
  return Array.from({ length: SHIELD_QUADRANTS }, (_, index) => (faces.length === 1 ? faces[0] : faces[index]) ?? null);
}

/** Point on a circle for an angle measured clockwise from 12 o'clock. */
export function polarPoint(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const radians = ((degrees - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

/** Ordered shield face values from flattened telemetry (`...faces.0`, `...faces.1`, ...). */
export const shieldFaces = oncePer((values: Readonly<Record<string, unknown>>): readonly (number | null)[] => {
  const prefix = "vehicle.state.shields.faces.";
  const faces: [number, number | null][] = [];
  for (const [path, raw] of Object.entries(values)) {
    if (!path.startsWith(prefix)) continue;
    const index = Number(path.slice(prefix.length));
    if (Number.isInteger(index) && index >= 0) faces.push([index, shieldPercent(raw)]);
  }
  return faces.sort(([left], [right]) => left - right).map(([, face]) => face);
});

export type VehicleShape = "spaceship" | "ground" | "gravlev" | "boat";

export function vehicleShape(raw: unknown): VehicleShape {
  if (raw === "VEHICLE_TYPE_GROUND") return "ground";
  if (raw === "VEHICLE_TYPE_GRAVLEV") return "gravlev";
  if (raw === "VEHICLE_TYPE_BOAT") return "boat";
  return "spaceship";
}

export type HoloTone = "gold" | "bright" | "good" | "caution" | "danger";

/**
 * Grey FleetYards render -> app colour: its grey level times the tone's theme colour (a CSS
 * variable, so the picture follows the app theme), transparency kept; glow in % of that colour.
 */
export const HOLO_TINTS: Record<HoloTone, { color: string; glow: number }> = {
  gold: { color: "var(--accent)", glow: 45 },
  /** Away from the warning colour, which BRASS's accent is close to. */
  bright: { color: "var(--accent-bright)", glow: 35 },
  good: { color: "var(--signal)", glow: 45 },
  caution: { color: "var(--warning)", glow: 50 },
  danger: { color: "var(--error)", glow: 60 }
};

/** Grey level of each pixel, alpha kept (the luminance weights of Rec. 601). */
export const HOLO_GREY = ".3 .59 .11 0 0  .3 .59 .11 0 0  .3 .59 .11 0 0  0 0 0 1 0";

export function holoToneForLevel(level: LevelTone): HoloTone {
  return level === "none" ? "gold" : level;
}

/**
 * URL of the cached FleetYards top view for a reported class name, or null. `cleared` (when the
 * cache was last cleared) makes a new URL, so the browser does not reuse its copy of an old picture.
 */
export function shipImageUrl(className: unknown, enabled: boolean, cleared = 0): string | null {
  if (!enabled || typeof className !== "string") return null;
  const name = className.trim();
  if (!/^[A-Za-z0-9_]{1,120}$/.test(name)) return null;
  return cleared > 0 ? `/api/ship-image/${name}?v=${cleared}` : `/api/ship-image/${name}`;
}

/** The same for its large photo, behind a dashboard. */
export function shipPosterUrl(className: unknown, enabled: boolean, cleared = 0): string | null {
  return shipImageUrl(className, enabled, cleared)?.replace("/ship-image/", "/ship-poster/") ?? null;
}

/** The same for the photo of a ship named by UEX ("Cutlass Black"), in TRADE. */
export function shipPhotoUrl(name: string, enabled: boolean, cleared = 0): string | null {
  if (!enabled || !name) return null;
  return `/api/ship-photo/${encodeURIComponent(name)}${cleared > 0 ? `?v=${cleared}` : ""}`;
}

/**
 * Readable ship name from what the game reports: "DRAK_Marauder_200000304238" -> "Marauder",
 * "AEGS_Vanguard_Sentinel" -> "Vanguard Sentinel". A name the player chose is kept as is.
 */
export function shipDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const text = raw.trim();
  const match = /^[A-Z]{2,5}_(.+?)(?:_\d+)*$/.exec(text);
  if (!match || !/^[A-Za-z0-9_]+$/.test(text)) return text;
  return match[1].replace(/_/g, " ");
}

