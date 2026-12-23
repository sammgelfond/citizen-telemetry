/** The pilot's levels, for the cards that draw them as rings (PILOT & AIR, YOU). Data only. */

import { gaugePercent, vitalTone, type Tone } from "./instruments.ts";

export type PilotMeter = { label: string; level: number | null; text: string; tone: Tone };

/** The game's hunger and thirst are full at 100 % (fed, not thirsty): named for what is left. */
export function pilotMeters(values: Readonly<Record<string, unknown>>): PilotMeter[] {
  return ([["health", "HEALTH"], ["oxygen", "OXYGEN"], ["hunger", "FOOD"], ["thirst", "WATER"]] as const).map(([id, label]) => {
    const level = gaugePercent(values[`actor.vitals.${id}.current`], values[`actor.vitals.${id}.max`]);
    return { label, level, text: level === null ? "—" : `${Math.round(level)}%`, tone: vitalTone(level) };
  });
}

export const heartTone = (rate: number | null): Tone => (rate === null ? "muted" : rate > 160 || rate < 40 ? "warn" : "good");
