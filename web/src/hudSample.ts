/** Made-up values for the pictures of the ready-made HUDs (HUDS → ADD A HUD). Never shown as the player's own. */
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
