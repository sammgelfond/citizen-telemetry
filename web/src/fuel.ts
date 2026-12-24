/**
 * What the fuel left allows.
 *
 * Hydrogen: the time left at the rate of the last ~90 s. Quantum fuel burns with the distance: how far it takes the ship,
 * in Gm, from what its drive burns (measured on a jump by quantum.rs, else the drive the ship is sold with).
 */

import { specsFor, type ShipSpecs } from "./shipSpecs.ts";

export const WINDOW_MS = 90_000;
export const MIN_SPAN_MS = 20_000;
/** Below this drop over the window the ship is idle: no estimate. */
export const MIN_DROP = 0.004;
/** A rise bigger than this is a refuel. */
export const REFUEL_RISE = 0.005;
/** How far the quantum tank takes the ship, in Gm (a million km). `measured`: on the player's own jump. */
export type QuantumRange = { now: number; full: number; measured: boolean };

export type FuelEstimate = {
  /** Minutes of hydrogen left at the current rate, or null when idle / not enough data. */
  hydrogenMinutes: number | null;
  /** Null for a ship without a quantum tank, or whose drive the app knows nothing of. */
  range: QuantumRange | null;
};

/** The state's `quantumUse`: the share of this ship's tank one Gm takes. */
export type QuantumUse = { ship: string; perGm: number };

export function parseQuantumUse(raw: unknown): QuantumUse | null {
  const { ship, perGm } = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return typeof ship === "string" && typeof perGm === "number" && perGm > 0 ? { ship, perGm } : null;
}

export function quantumRange(values: Record<string, unknown>, specs: ShipSpecs | null, use: QuantumUse | null): QuantumRange | null {
  const ship = values["vehicle.state.class_name"];
  const level = fuelFraction(values["vehicle.state.flight.instruments.quantum_fuel"]);
  const own = specsFor(specs, ship);
  const measured = use !== null && use.ship === ship;
  const perGm = measured ? use.perGm : own?.quantum && own.quantumUse ? own.quantumUse / own.quantum : null;
  return level === null || perGm === null ? null : { now: level / perGm, full: 1 / perGm, measured };
}

/** "38 Gm", "4.2 Gm" */
export const gmText = (gm: number): string => `${gm >= 9.95 ? Math.round(gm) : gm.toFixed(1)} Gm`;

type Sample = { t: number; v: number };

/** Telemetry sends 0..1; accept 0..100 too. */
export function fuelFraction(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;
  return raw > 1 ? Math.min(raw / 100, 1) : raw;
}

export class FuelTracker {
  private ship: string | null = null;
  private hydrogen: Sample[] = [];
  update(time: number, ship: unknown, hydrogenRaw: unknown): void {
    // No class name for a moment (leaving the seat, a dropped frame) is not another ship.
    const shipKey = typeof ship === "string" && ship ? ship : null;
    if (shipKey !== null && shipKey !== this.ship) {
      this.reset();
      this.ship = shipKey;
    }
    this.updateHydrogen(time, fuelFraction(hydrogenRaw));
  }

  reset(): void {
    this.hydrogen = [];
  }

  private updateHydrogen(time: number, value: number | null): void {
    if (value === null) {
      this.hydrogen = [];
      return;
    }
    const last = this.hydrogen.at(-1);
    if (last && value > last.v + REFUEL_RISE) this.hydrogen = [];
    if (last && last.v === value && time - last.t < 1_000) return; // same value, keep the list short
    this.hydrogen.push({ t: time, v: value });
    while (this.hydrogen.length > 2 && time - this.hydrogen[0].t > WINDOW_MS) this.hydrogen.shift();
  }

  /** Minutes of hydrogen left, null when idle or too soon to say. */
  hydrogenMinutes(): number | null {
    const first = this.hydrogen[0];
    const last = this.hydrogen.at(-1);
    if (!first || !last || last.t - first.t < MIN_SPAN_MS || first.v - last.v < MIN_DROP) return null;
    return last.v / ((first.v - last.v) / (last.t - first.t)) / 60_000;
  }
}

export function formatMinutes(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 1) return "<1 MIN";
  if (minutes < 100) return `~${Math.round(minutes)} MIN`;
  return `~${(minutes / 60).toFixed(1)} H`;
}
