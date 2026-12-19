/**
 * The frame of a DASHBOARD card: orange when something on it needs a look, red when it is serious.
 * Same limits as the colours the card already uses. Nothing for a value the game does not send.
 */

import { HYDROGEN_PATH, QUANTUM_PATH, numberValue, percent } from "./dashboard.ts";
import { bodyTemperatureTone, gaugePercent, num, vitalTone, type Tone } from "./instruments.ts";
import { annunciatorTone, levelTone, shieldFaces, shieldPercent } from "./visuals.ts";

export type Problem = "warn" | "bad" | null;
type Values = Readonly<Record<string, unknown>>;

const INSTRUMENTS = "vehicle.state.flight.instruments.";
const ANNUNCIATORS = "vehicle.state.annunciators.";
const SHIELD_POWER = "vehicle.state.power.shield_generators";
const MASTER_MODE = "vehicle.state.master_mode.mode";

/** The worst of several. */
export function worst(...problems: Problem[]): Problem {
  return problems.includes("bad") ? "bad" : problems.includes("warn") ? "warn" : null;
}

const ofLevel = (level: number | null): Problem => {
  const tone = levelTone(level);
  return tone === "danger" ? "bad" : tone === "caution" ? "warn" : null;
};
const ofTone = (tone: Tone): Problem => (tone === "bad" || tone === "warn" ? tone : null);
const below = (level: number | null, warn: number, bad: number): Problem =>
  level === null ? null : level < bad ? "bad" : level < warn ? "warn" : null;

function hull(values: Values): Problem {
  const health = numberValue(values["vehicle.state.health"]);
  // The game sends 0 when it does not say.
  return health !== null && health > 0 ? ofLevel(percent(health)) : null;
}

/** Shields that are off (in NAV, or without power) are not a problem. */
function shields(values: Values, eachFace = true): Problem {
  if (values[MASTER_MODE] === "VEHICLE_MASTER_MODE_NAVIGATION" || values[SHIELD_POWER] === false) return null;
  const faces = eachFace ? shieldFaces(values) : [];
  return worst(...(faces.length ? faces : [shieldPercent(values["vehicle.state.shields.level"])]).map(ofLevel));
}

function gForce(values: Values): Problem {
  const now = num(values[`${INSTRUMENTS}g_meter.current`]);
  const most = num(values[`${INSTRUMENTS}g_meter.max`]);
  return now !== null && Math.abs(now) > 0.8 * (most && most > 0 ? most : 12) ? "warn" : null;
}

function boost(values: Values): Problem {
  return values[`${INSTRUMENTS}boost.critical`] === true ? "bad" : below(gaugePercent(values[`${INSTRUMENTS}boost.reserves`]), 25, 0);
}

function systems(values: Values): Problem {
  return worst(
    ...Object.keys(values)
      .filter((path) => path.startsWith(ANNUNCIATORS))
      .map((path): Problem => {
        const tone = annunciatorTone(values[path]);
        return tone === "critical" ? "bad" : tone === "warning" ? "warn" : null;
      })
  );
}

function pilot(values: Values): Problem {
  const meters = ["health", "oxygen", "hunger", "thirst"].map((id) =>
    ofTone(vitalTone(gaugePercent(values[`actor.vitals.${id}.current`], values[`actor.vitals.${id}.max`])))
  );
  return worst(...meters, ofTone(bodyTemperatureTone(num(values["actor.vitals.body_temperature.current"]))));
}

/**
 * WEAPONS says it itself (`weapons`): only its card knows how many decoys this ship had. SHIP & SHIELDS without its
 * ring (`look`) is judged on the whole shield, the only one it shows.
 */
export function cardProblem(card: string, values: Values, weapons: Problem = null, look: string | null = null): Problem {
  if (card === "flight") return worst(gForce(values), boost(values));
  if (card === "g_force") return gForce(values);
  if (card === "ship") return worst(hull(values), shields(values), systems(values));
  if (card === "ship_shields") return worst(hull(values), shields(values, look !== "ship"));
  if (card === "shields") return shields(values);
  if (card === "fuel") return worst(below(percent(values[HYDROGEN_PATH]), 25, 10), below(percent(values[QUANTUM_PATH]), 15, 5));
  if (card === "systems") return systems(values);
  if (card === "vitals" || card === "foot_status") return pilot(values);
  if (card === "weapons") return weapons;
  return null;
}
