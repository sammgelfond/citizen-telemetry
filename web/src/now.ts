/** NOW: what the player is doing, from the values, and what its card says of it. Data only. */

import { SYSTEM_INDICATORS } from "./cards.ts";
import { shieldsProblem, type Problem } from "./cardProblems.ts";
import { num } from "./instruments.ts";
import { inShip } from "./streamCard.ts";
import { annunciatorTone, deploymentPhase, shieldFaces, shieldQuadrants, shipLight } from "./visuals.ts";

type Values = Readonly<Record<string, unknown>>;

/** The most urgent first. */
export type Moment = "combat" | "fault" | "jump" | "aligning" | "landing" | "landed" | "flying" | "away" | "none";

const STATE = "vehicle.state.flight.state.";
const GROUND = "vehicle.state.flight.instruments.radar_altitude";
const QUANTUM = "vehicle.state.quantum_travel.";
/** Under this height with the gear down, the player is landing. */
export const LANDING_HEIGHT = 100;
/** A fight stays on the card this long after its last sign: a shield around its limit would make it blink. */
export const COMBAT_HOLD_MS = 4000;

const alarm = (values: Values, code: string): boolean => {
  const tone = annunciatorTone(values[`vehicle.state.annunciators.${code}`]);
  return tone === "critical" || tone === "warning";
};

/** Ship systems with a serious alert, by name. A missile, a hit or something close is not a failure. */
export function faults(values: Values): string[] {
  return SYSTEM_INDICATORS.filter(({ code, path }) => !["PROX", "HIT", "MISL"].includes(code) && annunciatorTone(shipLight(values, path)) === "critical").map(({ label }) => label);
}

/** Why it is a fight, or null. */
export function threat(values: Values): "MISSILE WARNING" | "UNDER FIRE" | "SHIELD LOW" | null {
  if (alarm(values, "misl")) return "MISSILE WARNING";
  if (alarm(values, "hit")) return "UNDER FIRE";
  // The shields of a parked ship start from nothing.
  return values[`${STATE}is_landed`] !== true && shieldsProblem(values) === "bad" ? "SHIELD LOW" : null;
}

export function nowMoment(values: Values): Moment {
  if (Object.keys(values).length === 0) return "none";
  if (!inShip(values)) return "away";
  if (threat(values)) return "combat";
  if (faults(values).length) return "fault";
  const travel = values[`${QUANTUM}state`];
  if (travel === "QUANTUM_TRAVEL_STATE_TRAVELING") return "jump";
  if (travel === "QUANTUM_TRAVEL_STATE_ALIGNING") return "aligning";
  if (values[`${STATE}is_landed`] === true) return "landed";
  const gear = deploymentPhase(values[`${STATE}gear`]);
  const ground = num(values[GROUND]);
  if ((gear === "deployed" || gear === "deploying") && ground !== null && ground >= 0 && ground <= LANDING_HEIGHT) return "landing";
  return "flying";
}

export const nowProblem = (values: Values): Problem => (["combat", "fault"].includes(nowMoment(values)) ? "bad" : null);

export function momentLabel(moment: Moment, values: Values): string {
  switch (moment) {
    case "combat":
      return threat(values) ?? "UNDER FIRE";
    case "fault":
      return "PROBLEM";
    case "jump":
      return "QUANTUM JUMP";
    case "aligning":
      return "SPOOLING";
    case "landing":
      return "LANDING";
    case "landed":
      return "LANDED";
    case "flying":
      return "FLYING";
    case "away":
      return values["actor.state.locomotion"] === "ACTOR_LOCOMOTION_STATE_EVA" ? "EVA" : "ON FOOT";
    case "none":
      return "";
  }
}

/** The four sides as the ring of SHIP & SHIELDS draws them, clockwise from the nose. */
export function shieldSides(values: Values): { name: string; level: number | null }[] {
  const faces = shieldQuadrants(shieldFaces(values));
  return ["FRONT", "RIGHT", "REAR", "LEFT"].map((name, index) => ({ name, level: faces[index] }));
}

/** The side to protect; null when the game says no side. */
export function weakestSide(values: Values): { name: string; level: number } | null {
  const known = shieldSides(values).flatMap(({ name, level }) => (level === null ? [] : [{ name, level }]));
  if (!known.length) return null;
  const weakest = known.reduce((low, side) => (side.level < low.level ? side : low));
  return known.every((side) => side.level === weakest.level) ? { name: "ALL", level: weakest.level } : weakest;
}

const amount = (raw: unknown): number | null => {
  const value = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return num(value) !== null && (value as number) >= 0 ? (value as number) : null;
};

/** Seconds and metres left in a jump. */
export const jumpLeft = (values: Values) => ({ eta: amount(values[`${QUANTUM}eta_seconds`]), metres: amount(values[`${QUANTUM}remaining_distance_m`]) });

/** 102 -> "1:42", 3900 -> "1:05:00". */
export function clockText(seconds: number | null): string {
  if (seconds === null) return "—";
  const whole = Math.round(seconds);
  const two = (value: number) => String(value).padStart(2, "0");
  const minutes = Math.floor(whole / 60);
  return minutes < 60 ? `${minutes}:${two(whole % 60)}` : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(whole % 60)}`;
}
