/** What the HUDs' own parts show: the title strip, the vitals, the weapons. Data only. */
import { gaugePercent, vitalTone, type Tone } from "./instruments.ts";
import { deploymentPhase, isMoving, levelTone, shieldFaces, shieldPercent } from "./visuals.ts";

export type StripStatus = { text: string; tone: Tone };

const SHIELDS = "vehicle.state.shields.level";

/**
 * The words on the right of a title strip, for the values that read better as words. Null for any
 * other value: the strip then shows it as a display does.
 */
export function stripStatus(field: string | null, values: Record<string, unknown>): StripStatus | null {
  const value = field === null ? undefined : values[field];
  if (value === undefined || value === null) return null;
  if (field === "vehicle.state.flight.settings.ifcs_coupled.enabled") {
    return value === true ? { text: "COUPLED", tone: "good" } : { text: "DECOUPLED", tone: "warn" };
  }
  if (field === "vehicle.state.flight.state.gear") {
    const phase = deploymentPhase(value);
    if (isMoving(phase)) return { text: "GEAR MOVING", tone: "warn" };
    return phase === "deployed" ? { text: "GEAR DOWN", tone: "good" } : phase === "retracted" ? { text: "GEAR UP", tone: "warn" } : null;
  }
  if (field === "actor.environment.breathable_atmosphere") {
    return value === true ? { text: "AIR IS BREATHABLE", tone: "good" } : { text: "NO BREATHABLE AIR", tone: "warn" };
  }
  if (field === SHIELDS) {
    // The game numbers the faces without saying which side each is: no side is named.
    const known = [shieldPercent(value), ...shieldFaces(values)].filter((level): level is number => level !== null);
    if (!known.length) return null;
    const tone = levelTone(Math.min(...known));
    return tone === "danger" ? { text: "SHIELD LOW", tone: "bad" } : tone === "caution" ? { text: "SHIELD HIT", tone: "warn" } : { text: "SHIELDS UP", tone: "good" };
  }
  return null;
}

/** The game's hunger and thirst are full at 100 % (fed, not thirsty): named for what is left. */
export function vitalBars(values: Record<string, unknown>): { label: string; percent: number | null; tone: Tone }[] {
  return ([["health", "HEALTH"], ["oxygen", "OXYGEN"], ["hunger", "FOOD"], ["thirst", "WATER"]] as const).map(([id, label]) => {
    const percent = gaugePercent(values[`actor.vitals.${id}.current`], values[`actor.vitals.${id}.max`]);
    return { label, percent, tone: vitalTone(percent) };
  });
}

/** A row of `count` blocks, lit up to `percent`; something left always lights one. */
export function litBlocks(percent: number | null, count: number): boolean[] {
  const lit = percent === null || percent <= 0 ? 0 : Math.max(1, Math.round((Math.min(100, percent) / 100) * count));
  return Array.from({ length: count }, (_, index) => index < lit);
}
