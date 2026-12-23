/** BRIDGE: what the right of a card's title says, in two or three words. Data only. */

import { POWER_SYSTEMS, onlinePowerSystems } from "./dashboard.ts";
import { formatMinutes, type FuelEstimate } from "./fuel.ts";
import type { Injury } from "./injuries.ts";
import { crewLine, type Tone } from "./instruments.ts";
import { missionFocus, timeLeft, type MissionsState } from "./missions.ts";
import { faults, momentLabel, nowMoment, threat } from "./now.ts";
import { shieldsProblem } from "./cardProblems.ts";
import { recordsAt, summarizeWeapons } from "./weapons.ts";
import { hereText, type Here } from "./whereabouts.ts";

type Values = Record<string, string | number | boolean | null>;
export type CardStatus = { text: string; tone: Tone };

const SETTING = "vehicle.state.flight.settings.";

export type StatusSources = { missions: MissionsState; injuries: readonly Injury[]; fuel: FuelEstimate; here: Here; now: number };

/** Null: nothing to say, or the game does not send it. */
export function cardStatus(card: string, values: Values, { missions, injuries, fuel, here, now }: StatusSources): CardStatus | null {
  const say = (text: string | null | undefined, tone: Tone = "muted"): CardStatus | null => (text ? { text, tone } : null);
  switch (card) {
    case "flight_band": {
      const coupled = values[`${SETTING}ifcs_coupled.enabled`];
      const safe = values[`${SETTING}ifcs_g_safe.enabled`];
      const parts = [
        typeof coupled === "boolean" && (coupled ? "COUPLED" : "DECOUPLED"),
        typeof safe === "boolean" && (safe ? "G-SAFE" : "G-SAFE OFF")
      ].filter(Boolean);
      return say(parts.join(" · "), coupled === false || safe === false ? "warn" : "muted");
    }
    case "now": {
      const moment = nowMoment(values);
      return say(momentLabel(moment, values), moment === "combat" || moment === "fault" ? "bad" : "good");
    }
    case "ship_shields": {
      if (values["vehicle.state.master_mode.mode"] === "VEHICLE_MASTER_MODE_NAVIGATION") return say("SHIELDS OFF IN NAV");
      if (values["vehicle.state.power.shield_generators"] === false) return say("SHIELDS OFF", "warn");
      if (typeof values["vehicle.state.shields.level"] !== "number") return null;
      const problem = shieldsProblem(values);
      return problem === "bad" ? say("SHIELD LOW", "bad") : problem === "warn" ? say("SHIELD DAMAGED", "warn") : say("SHIELDS UP", "good");
    }
    case "weapons": {
      const { total, ready, active } = summarizeWeapons(recordsAt("weapons.weapons.", values));
      if (!total || !active) return null;
      return ready === active ? say("ALL READY", "good") : say(`${ready} OF ${active} READY`, ready ? "warn" : "muted");
    }
    case "systems_power": {
      if (!POWER_SYSTEMS.some(({ path }) => typeof values[path] === "boolean")) return null;
      const broken = faults(values).length;
      if (broken) return say(broken > 1 ? `${broken} PROBLEMS` : "1 PROBLEM", "bad");
      const fight = threat(values);
      if (fight && fight !== "SHIELD LOW") return say(fight, "bad");
      return say(`${onlinePowerSystems(values)} OF ${POWER_SYSTEMS.length} POWERED`, "good");
    }
    case "pilot_air":
      return say(crewLine(values["actor.state.locomotion"], values["actor.state.crew_role"], values["actor.state.seat_name"]));
    case "body":
      return injuries.length ? say(injuries.length > 1 ? `${injuries.length} INJURIES` : "1 INJURY", "warn") : null;
    case "fuel":
      return fuel.hydrogenMinutes === null ? null : say(formatMinutes(fuel.hydrogenMinutes));
    case "missions":
      return missions.gameClosed ? null : say(timeLeft(missionFocus(missions).focus?.endsAt ?? null, now)?.replace("ENDS IN ", ""), "warn");
    case "map":
      return say(hereText(here).toUpperCase(), "good");
    default:
      return null;
  }
}
