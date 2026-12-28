/** Made-up values for the pictures of the ready-made HUDs (HUDS → ADD A HUD) and of the GALLERY. Never shown as the player's own. */
import { NO_CARD_DATA, type CardData } from "./cards.ts";

const INSTRUMENTS = "vehicle.state.flight.instruments.";
const JUMP = "vehicle.state.quantum_travel.";
const VITALS = "actor.vitals.";

const weapons = Object.fromEntries(
  Array.from({ length: 6 }, (_, index) => [
    [`weapons.weapons.${index}.ready_to_fire`, true],
    [`weapons.weapons.${index}.contained_in_preset`, true]
  ]).flat()
);

export const SAMPLE_VALUES: Readonly<Record<string, unknown>> = {
  [`${INSTRUMENTS}speed`]: 212,
  [`${INSTRUMENTS}altitude`]: 3480,
  [`${INSTRUMENTS}radar_altitude`]: 46,
  [`${INSTRUMENTS}vertical_speed_indicator`]: -4.2,
  [`${INSTRUMENTS}g_meter.current`]: 1.2,
  [`${INSTRUMENTS}hydrogen_fuel`]: 0.71,
  [`${INSTRUMENTS}quantum_fuel`]: 0.93,
  "vehicle.state.flight.settings.ifcs_coupled.enabled": true,
  "vehicle.state.flight.state.gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED",
  "vehicle.state.flight.state.is_landed": false,
  "vehicle.state.health": 0.98,
  "vehicle.state.shields.level": 0.84,
  "vehicle.state.shields.faces.0": 1,
  "vehicle.state.shields.faces.1": 1,
  "vehicle.state.shields.faces.2": 0.9,
  "vehicle.state.shields.faces.3": 0.45,
  ...weapons,
  "weapons.countermeasures.0.type": "COUNTERMEASURE_TYPE_DECOY",
  "weapons.countermeasures.0.amount": 48,
  "weapons.countermeasures.1.type": "COUNTERMEASURE_TYPE_NOISE",
  "weapons.countermeasures.1.amount": 5,
  [`${JUMP}state`]: "QUANTUM_TRAVEL_STATE_TRAVELING",
  [`${JUMP}destination.display_name`]: "Crusader",
  [`${JUMP}eta_seconds`]: 102,
  [`${JUMP}remaining_distance_m`]: 18.4e9,
  [`${VITALS}health.current`]: 100,
  [`${VITALS}health.max`]: 100,
  [`${VITALS}oxygen.current`]: 88,
  [`${VITALS}oxygen.max`]: 100,
  [`${VITALS}hunger.current`]: 27,
  [`${VITALS}hunger.max`]: 100,
  [`${VITALS}thirst.current`]: 63,
  [`${VITALS}thirst.max`]: 100,
  [`${VITALS}heart_rate`]: 82,
  "actor.environment.external_temperature": 24,
  "actor.environment.breathable_atmosphere": true
};

const lit = (names: string[], state: string) => Object.fromEntries(names.map((name) => [`vehicle.state.annunciators.${name}`, `ANNUNCIATOR_STATE_${state}`]));

/** For the panels of the GALLERY: the same ship, flying near a moon, with everything a panel can show. */
export const PANEL_VALUES: Readonly<Record<string, unknown>> = {
  ...Object.fromEntries(Object.entries(SAMPLE_VALUES).filter(([path]) => !path.startsWith(JUMP))),
  "vehicle.state.class_name": "DRAK_Cutlass_Black",
  [`${INSTRUMENTS}heading`]: 128,
  [`${INSTRUMENTS}g_meter.max`]: 9,
  [`${INSTRUMENTS}boost.reserves`]: 0.64,
  [`${INSTRUMENTS}atmospheric_density`]: 0.74,
  "vehicle.state.flight.state.vtol": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
  "vehicle.state.flight.settings.ifcs_cruise_mode.enabled": false,
  "vehicle.state.flight.settings.ifcs_esp.enabled": true,
  "vehicle.state.flight.settings.ifcs_g_safe.enabled": true,
  "vehicle.state.flight.settings.ifcs_speed_limiter.enabled": false,
  [`${INSTRUMENTS}boost.engaged`]: false,
  "vehicle.state.master_mode.spooled": false,
  "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_SCM",
  "vehicle.state.doors.open_state": "DOOR_OPEN_STATE_CLOSED",
  "vehicle.state.doors.lock_state": "DOOR_LOCK_STATE_LOCKED",
  "vehicle.state.lights_enabled": true,
  ...Object.fromEntries(
    ["engines", "powerplants", "weapons", "shield_generators", "shield_emitters", "coolers", "sensors", "life_support", "gravity_generators"].map((name) => [`vehicle.state.power.${name}`, true])
  ),
  ...lit(["pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr"], "NOMINAL"),
  ...lit(["prox", "hit", "misl"], "OFF"),
  "weapons.settings.gimbals_locked": false,
  "actor.environment.ambient_radiation_rate": 0.02,
  [`${VITALS}body_temperature.current`]: 36.8,
  [`${VITALS}gravity`]: 0.92,
  [`${VITALS}pressure`]: 0.87
};

/** The same ship with nothing to look at, for the THEME MAKER. */
export const WELL_VALUES: Readonly<Record<string, unknown>> = {
  "vehicle.state.shields.level": 0.97,
  "vehicle.state.shields.faces.3": 0.95,
  [`${VITALS}hunger.current`]: 81
};

/** The same ship in a bad way: what must never be missed, for the THEME MAKER. */
export const TROUBLE_VALUES: Readonly<Record<string, unknown>> = {
  "vehicle.state.health": 0.21,
  "vehicle.state.shields.level": 0.34,
  "vehicle.state.shields.faces.0": 0.12,
  "vehicle.state.shields.faces.1": 0.62,
  "vehicle.state.shields.faces.2": 0.41,
  "vehicle.state.shields.faces.3": 0,
  [`${INSTRUMENTS}hydrogen_fuel`]: 0.08,
  [`${INSTRUMENTS}quantum_fuel`]: 0.13,
  [`${VITALS}oxygen.current`]: 12,
  [`${VITALS}hunger.current`]: 18,
  "weapons.countermeasures.0.amount": 2,
  "vehicle.state.power.coolers": false,
  ...lit(["shld", "hit"], "MAJOR_ON"),
  ...lit(["cool", "thr"], "MINOR_ON")
};

/** For the picture of a dashboard: the same ship, near a town. */
export const DASHBOARD_VALUES: Readonly<Record<string, unknown>> = {
  ...PANEL_VALUES,
  ...Object.fromEntries(["Stanton", "Hurston", "Lorville"].map((name, at) => [`actor.state.location.hierarchy.${at}.display_name`, name]))
};

/** `here` is the player's own: the map remembers where they were, a made-up place would mislead it. */
export function sampleCardData(here: CardData["here"]): CardData {
  return {
    ...NO_CARD_DATA,
    live: true,
    here,
    missions: {
      ...NO_CARD_DATA.missions,
      available: true,
      missions: [
        {
          id: "sample", title: "Outpost Under Siege: Wave Defense", contract: null, type: null, organization: null, world: null,
          state: "active", tracked: true, acceptedAt: null, endedAt: null, objective: "Defeat Hostile Ships",
          objectives: [{ text: "Fly to the outpost near Daymar", state: "completed" }, { text: "Defeat Hostile Ships", state: "active" }],
          description: null, giver: null, progress: { done: 1, total: 3 }, endsAt: new Date(Date.now() + 71 * 60_000).toISOString(), rewards: null
        }
      ]
    }
  };
}
