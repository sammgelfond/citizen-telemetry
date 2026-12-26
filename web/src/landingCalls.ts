/**
 * LANDING CALLS (ALERTS & SOUNDS): the height above the ground, read aloud as the ship comes down to land, with a word
 * when the gear is still up or the ship falls too fast. Off until the player turns it on. Data and rules only: App.svelte
 * plays the lines.
 */

import { num } from "./instruments.ts";
import { VOICE_SPEAKERS, VOICE_STYLES, type VoiceSpeaker, type VoiceStyle } from "./soundAlerts.ts";
import { inShip } from "./streamCard.ts";
import { deploymentPhase } from "./visuals.ts";

type Values = Readonly<Record<string, unknown>>;

/** The heights that have a spoken line, in metres. Keep in step with LANDING_HEIGHTS in preferences.rs (a test checks it). */
export const LANDING_HEIGHTS = [200, 100, 50, 30, 20, 10, 5] as const;

export interface LandingCalls {
  enabled: boolean;
  speaker: VoiceSpeaker;
  style: VoiceStyle;
  /** 0 to 100. */
  volume: number;
  /** Those it says, highest first. */
  heights: number[];
}

export const NO_LANDING_CALLS: LandingCalls = { enabled: false, speaker: "heart", style: "plain", volume: 80, heights: [100, 50, 30, 20, 10, 5] };

/** The state's `landingCalls`, which the server has checked; a phone page of another version may not know it. */
export function parseLandingCalls(value: unknown): LandingCalls {
  if (typeof value !== "object" || value === null) return NO_LANDING_CALLS;
  const { enabled, speaker, style, volume, heights } = value as Record<string, unknown>;
  return {
    enabled: enabled === true,
    speaker: VOICE_SPEAKERS.find((entry) => entry.id === speaker)?.id ?? NO_LANDING_CALLS.speaker,
    style: VOICE_STYLES.find((entry) => entry.id === style)?.id ?? NO_LANDING_CALLS.style,
    volume: typeof volume === "number" ? volume : NO_LANDING_CALLS.volume,
    heights: Array.isArray(heights) ? LANDING_HEIGHTS.filter((height) => heights.includes(height)) : NO_LANDING_CALLS.heights
  };
}

const INSTRUMENTS = "vehicle.state.flight.instruments.";
export const LANDED = "vehicle.state.flight.state.is_landed";
/** Faster than this, in m/s, the ship is passing by, not landing. The gear down tells a landing sooner. */
const SLOW = 60;
const SLOW_WITH_GEAR = 120;
/** Going down faster than this near the ground is a fall: a warning, not a count. */
const FALLING = 20;
const CHECK_GEAR_UNDER = 70;
const TOO_FAST_UNDER = 150;
const PULL_UP_UNDER = 85;
/** A line is ready again once the ship has climbed this much over its height. */
const AGAIN = 1.2;
/** A height is still true this far below it: a fifth of it, and at least this much, in metres (a fast ship crosses "five" in a few frames). */
const CLOSE = 0.2;
const CLOSE_METRES = 2;
/** Work close to the ground, not a landing. */
const BUSY = ["MINING", "SALVAGE", "TURRET", "REFUEL"].map((mode) => `ACTOR_OPERATOR_MODE_${mode}`);
const OTHER_CREW = ["ACTOR_CREW_ROLE_GUNNER", "ACTOR_CREW_ROLE_CREW"];

/** A warning and the touchdown are always said; a height only on time. */
export type LandingCall = { line: string; warning: boolean };

const WARNINGS: readonly [line: string, under: number][] = [
  ["check-gear", CHECK_GEAR_UNDER],
  ["too-fast", TOO_FAST_UNDER],
  ["pull-up", PULL_UP_UNDER]
];

export interface LandingWatch {
  /** What to say after this frame, at most one line. */
  update(values: Values, heights: readonly number[]): LandingCall | null;
}

export function createLandingWatch(): LandingWatch {
  /** The lines that may be said: those of a height the ship has been well above since it left the ground. */
  const ready = new Set<string>();
  let landed: unknown = null;
  /** After "pull up", the count waits for the next approach. */
  let fell = false;

  const lines = [...LANDING_HEIGHTS.map((height): [string, number] => [`height-${height}`, height]), ...WARNINGS];

  return {
    update(values, heights) {
      if (!inShip(values)) {
        ready.clear();
        landed = null;
        return null;
      }
      const before = landed;
      landed = values[LANDED];
      if (landed === true) {
        ready.clear();
        fell = false;
        // Boarding a parked ship is no touchdown.
        return before === false && ship(values) ? { line: "touchdown", warning: false } : null;
      }
      // Too high for the radar: no reading, or 0 in the air.
      const ground = num(values[`${INSTRUMENTS}radar_altitude`]) || Infinity;
      for (const [line, height] of lines) if (ground > height * AGAIN) ready.add(line);

      const vertical = num(values[`${INSTRUMENTS}vertical_speed_indicator`]) ?? 0;
      const speed = num(values[`${INSTRUMENTS}speed`]);
      const gear = deploymentPhase(values["vehicle.state.flight.state.gear"]);
      const gearOut = gear === "deployed" || gear === "deploying";
      if (vertical >= 0) fell = false;
      const landing = ship(values) && vertical < -0.3 && speed !== null && speed < (gearOut ? SLOW_WITH_GEAR : SLOW);

      let call: LandingCall | null = null;
      if (landing) {
        const falling = vertical < -FALLING;
        const due: Record<string, boolean> = { "pull-up": falling, "too-fast": falling, "check-gear": gear === "retracted" };
        // The gravest first, one at a time: the others come with the next frames.
        const warning = ["pull-up", "too-fast", "check-gear"].find((line) => due[line] && ready.has(line) && ground <= (WARNINGS.find(([name]) => name === line)?.[1] ?? 0));
        if (warning) {
          ready.delete(warning);
          if (warning === "pull-up") {
            ready.delete("too-fast");
            fell = true;
          }
          call = { line: warning, warning: true };
        }
      }
      // A height passed without a word is passed all the same. One far above (a roof, a cliff) would be a false number.
      const passed = LANDING_HEIGHTS.filter((height) => ground <= height && ready.has(`height-${height}`));
      if (call && !fell) return call; // the count goes on with the next frame
      for (const height of passed) ready.delete(`height-${height}`);
      if (call) return call;
      const height = passed.findLast((one) => heights.includes(one) && one - ground < Math.max(one * CLOSE, CLOSE_METRES));
      return landing && !fell && height ? { line: `height-${height}`, warning: false } : null;
    }
  };
}

/** The pilot, flying: not mining, nor in a turret. */
function ship(values: Values): boolean {
  return !BUSY.includes(String(values["actor.state.operator_mode"])) && !OTHER_CREW.includes(String(values["actor.state.crew_role"]));
}
