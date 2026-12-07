/**
 * QUANTUM: the quantum travel block of the FLIGHT card, from `vehicle.state.quantum_travel`
 * (PTU 13359551 and later; LIVE does not send it, so the block never shows there). Data only.
 */

const Q = "vehicle.state.quantum_travel.";

export type QuantumPhase = "aligning" | "traveling" | "cooldown";

export interface QuantumView {
  phase: QuantumPhase;
  /** "SPOOLING", "IN QUANTUM", "COOLDOWN". */
  label: string;
  destination: string | null;
  /** 0–100, while aligning only. */
  spool: number | null;
  calibration: number | null;
  /** "3 MIN 12 S", while traveling. */
  eta: string | null;
  /** "1.2 Gm", while traveling. */
  distance: string | null;
}

const PHASES: Record<string, QuantumPhase> = {
  QUANTUM_TRAVEL_STATE_ALIGNING: "aligning",
  QUANTUM_TRAVEL_STATE_TRAVELING: "traveling",
  QUANTUM_TRAVEL_STATE_COOLDOWN: "cooldown"
};

const LABELS: Record<QuantumPhase, string> = { aligning: "SPOOLING", traveling: "IN QUANTUM", cooldown: "COOLDOWN" };

function number(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
}

function percent(value: unknown): number | null {
  const ratio = number(value);
  return ratio === null ? null : Math.round(Math.min(1, Math.max(0, ratio)) * 100);
}

/** "42 S", "3 MIN 12 S", "1 H 5 MIN". */
export function etaText(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null;
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} S`;
  const minutes = Math.floor(whole / 60);
  if (minutes < 60) return `${minutes} MIN ${whole % 60} S`;
  return `${Math.floor(minutes / 60)} H ${minutes % 60} MIN`;
}

/** Metres in the game's own units: "850 m", "12.4 km", "305 Mm", "1.22 Gm". */
export function distanceText(metres: number | null): string | null {
  if (metres === null || metres < 0) return null;
  const units: [number, string][] = [[1e9, "Gm"], [1e6, "Mm"], [1e3, "km"]];
  for (const [size, unit] of units) {
    if (metres >= size) {
      const value = metres / size;
      return `${value >= 100 ? Math.round(value) : Number(value.toPrecision(3))} ${unit}`;
    }
  }
  return `${Math.round(metres)} m`;
}

/** The block to show, or null when no jump is under way (or the game does not send quantum travel). */
export function quantumView(values: Record<string, unknown>): QuantumView | null {
  const phase = PHASES[String(values[`${Q}state`])];
  if (!phase) return null;
  const name = values[`${Q}destination.display_name`];
  return {
    phase,
    label: LABELS[phase],
    destination: typeof name === "string" && name.trim() ? name.trim() : null,
    spool: phase === "aligning" ? percent(values[`${Q}spool_ratio`]) : null,
    calibration: phase === "aligning" ? percent(values[`${Q}calibration_ratio`]) : null,
    eta: phase === "traveling" ? etaText(number(values[`${Q}eta_seconds`])) : null,
    distance: phase === "traveling" ? distanceText(number(values[`${Q}remaining_distance_m`])) : null
  };
}
