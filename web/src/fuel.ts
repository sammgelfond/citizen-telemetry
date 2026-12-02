/**
 * Fuel estimates from the real consumption.
 *
 * Hydrogen: time left at the rate of the last ~90 s. Quantum fuel only burns during a jump, so a
 * time estimate means nothing; instead: how many jumps like the last one the tank still allows.
 */

export const WINDOW_MS = 90_000;
export const MIN_SPAN_MS = 20_000;
/** Below this drop over the window the ship is idle: no estimate. */
export const MIN_DROP = 0.004;
/** A rise bigger than this is a refuel. */
export const REFUEL_RISE = 0.005;
/** The quantum level must stay still this long before a jump counts as finished. */
export const JUMP_SETTLE_MS = 4_000;
export const MIN_JUMP_DROP = 0.003;

export type FuelEstimate = {
  /** Minutes of hydrogen left at the current rate, or null when idle / not enough data. */
  hydrogenMinutes: number | null;
  /** Jumps like the last one the quantum tank still allows. */
  quantumJumps: number | null;
  /** Fraction of the tank the last jump used. */
  lastJumpUse: number | null;
};

type Sample = { t: number; v: number };

/** Telemetry sends 0..1; accept 0..100 too. */
export function fuelFraction(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0) return null;
  return raw > 1 ? Math.min(raw / 100, 1) : raw;
}

export class FuelTracker {
  private ship: string | null = null;
  private hydrogen: Sample[] = [];
  private quantumLast: number | null = null;
  private quantumDropStart: number | null = null;
  private quantumLastChange = 0;
  private lastJump: number | null = null;

  update(time: number, ship: unknown, hydrogenRaw: unknown, quantumRaw: unknown): void {
    // No class name for a moment (leaving the seat, a dropped frame) is not another ship.
    const shipKey = typeof ship === "string" && ship ? ship : null;
    if (shipKey !== null && shipKey !== this.ship) {
      this.reset();
      this.ship = shipKey;
    }
    this.updateHydrogen(time, fuelFraction(hydrogenRaw));
    this.updateQuantum(time, fuelFraction(quantumRaw));
  }

  reset(): void {
    this.hydrogen = [];
    this.quantumLast = null;
    this.quantumDropStart = null;
    this.lastJump = null;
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

  private updateQuantum(time: number, value: number | null): void {
    if (value === null) {
      this.quantumLast = null;
      this.quantumDropStart = null;
      return;
    }
    const last = this.quantumLast;
    if (last !== null) {
      if (value < last - 1e-4) {
        if (this.quantumDropStart === null) this.quantumDropStart = last;
        this.quantumLastChange = time;
      } else if (value > last + REFUEL_RISE) {
        this.quantumDropStart = null; // refuelled
      }
    }
    if (this.quantumDropStart !== null && time - this.quantumLastChange >= JUMP_SETTLE_MS) {
      const used = this.quantumDropStart - value;
      if (used >= MIN_JUMP_DROP) this.lastJump = used;
      this.quantumDropStart = null;
    }
    this.quantumLast = value;
  }

  estimate(): FuelEstimate {
    let hydrogenMinutes: number | null = null;
    const first = this.hydrogen[0];
    const last = this.hydrogen.at(-1);
    if (first && last && last.t - first.t >= MIN_SPAN_MS && first.v - last.v >= MIN_DROP) {
      const perMs = (first.v - last.v) / (last.t - first.t);
      hydrogenMinutes = last.v / perMs / 60_000;
    }
    const quantum = this.quantumLast;
    const quantumJumps =
      this.lastJump !== null && quantum !== null && this.quantumDropStart === null
        ? Math.floor(quantum / this.lastJump + 1e-9)
        : null;
    return { hydrogenMinutes, quantumJumps, lastJumpUse: this.lastJump };
  }
}

export function formatMinutes(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 1) return "<1 MIN";
  if (minutes < 100) return `~${Math.round(minutes)} MIN`;
  return `~${(minutes / 60).toFixed(1)} H`;
}

export function formatJumps(jumps: number | null): string {
  if (jumps === null) return "—";
  return `≈${jumps} JUMP${jumps === 1 ? "" : "S"}`;
}
