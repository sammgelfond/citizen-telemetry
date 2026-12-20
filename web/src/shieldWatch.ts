/**
 * Keeps the low-shield alerts quiet while the game itself holds the shields down: in NAV mode, which turns them
 * off, then back in SCM while they charge again from nothing. They can speak again once the shields have climbed
 * over the alert's level, or as soon as they drop while charging: the ship is being hit.
 */

import { SOUND_ALERTS, numericValue, type StoredSoundAlert } from "./soundAlerts.ts";
import { shieldPercent } from "./visuals.ts";

type Values = Readonly<Record<string, unknown>>;

const MASTER_MODE = "vehicle.state.master_mode.mode";
const SHIELDS = "vehicle.state.shields.";
/** Points lost while charging that count as a hit, not as a reading that wavers. */
const HIT = 1;

/** What a rule about low shields watches, else null. "Above" and "changes" rules are left alone. */
function lowShieldRule(rule: StoredSoundAlert): { path: string; level: number } | null {
  const preset = rule.custom ? undefined : SOUND_ALERTS.find((alert) => alert.id === rule.id);
  const path = preset ? preset.fieldPath : (rule.sourceType ?? "field") === "field" ? rule.fieldPath : undefined;
  const level = rule.threshold ?? preset?.threshold;
  if (!path?.startsWith(SHIELDS) || level === undefined) return null;
  const low = preset !== undefined || rule.operator === "below" || (rule.operator === "equals" && level === 0);
  return low ? { path, level } : null;
}

export interface ShieldWatch {
  /** Every new frame, before `quiet()`. */
  update(values: Values): void;
  /** Whether this alert must stay silent for now. */
  quiet(rule: StoredSoundAlert): boolean;
}

export function createShieldWatch(): ShieldWatch {
  let state: "normal" | "nav" | "charging" = "normal";
  /** The highest reading of each shield value since NAV was left. */
  const highest = new Map<string, { value: number; percent: number }>();

  return {
    update(values) {
      if (values[MASTER_MODE] === "VEHICLE_MASTER_MODE_NAVIGATION") {
        state = "nav";
        highest.clear();
        return;
      }
      if (state === "nav") state = "charging";
      if (state !== "charging") return;
      for (const path of Object.keys(values)) {
        if (!path.startsWith(SHIELDS)) continue;
        const value = numericValue(path, values);
        const percent = shieldPercent(values[path]);
        if (value === null || percent === null) continue;
        const best = highest.get(path);
        if (best && percent < best.percent - HIT) {
          state = "normal";
          return;
        }
        if (!best || percent > best.percent) highest.set(path, { value, percent });
      }
    },
    quiet(rule) {
      if (state === "normal") return false;
      const watched = lowShieldRule(rule);
      if (!watched) return false;
      return state === "nav" || (highest.get(watched.path)?.value ?? 0) <= watched.level;
    }
  };
}
