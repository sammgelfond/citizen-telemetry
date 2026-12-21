/** The game's values in words, the same in the app and on a Stream Deck. */

type Scalar = string | number | boolean | null;

export const ENUM_LABELS: Record<string, string> = {
  VEHICLE_TYPE_SPACESHIP: "Spaceship",
  VEHICLE_TYPE_GROUND: "Ground vehicle",
  VEHICLE_TYPE_GRAVLEV: "Gravlev",
  VEHICLE_TYPE_BOAT: "Boat",
  VEHICLE_TYPE_UNSPECIFIED: "Unspecified",
  VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED: "Retracted",
  VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING: "Deploying",
  VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED: "Deployed",
  VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING: "Retracting",
  VEHICLE_COMPONENT_DEPLOYMENT_STATE_UNSPECIFIED: "Unspecified",
  VEHICLE_MASTER_MODE_NAVIGATION: "Navigation",
  VEHICLE_MASTER_MODE_SCM: "SCM",
  VEHICLE_MASTER_MODE_STEALTH: "Stealth",
  VEHICLE_MASTER_MODE_UNSPECIFIED: "Unspecified",
  ACTOR_LOCOMOTION_STATE_ON_FOOT: "On foot",
  ACTOR_LOCOMOTION_STATE_EVA: "EVA",
  ACTOR_LOCOMOTION_STATE_SEATED: "Seated",
  ACTOR_LOCOMOTION_STATE_UNSPECIFIED: "Unspecified",
  ACTOR_CREW_ROLE_PILOT: "Pilot",
  ACTOR_CREW_ROLE_GUNNER: "Gunner",
  ACTOR_CREW_ROLE_CREW: "Crew",
  ACTOR_CREW_ROLE_UNSPECIFIED: "Unspecified",
  DOOR_OPEN_STATE_OPENED: "Open",
  DOOR_OPEN_STATE_CLOSED: "Closed",
  DOOR_LOCK_STATE_UNLOCKED: "Unlocked",
  DOOR_LOCK_STATE_LOCKED: "Locked",
  ANNUNCIATOR_STATE_NOMINAL: "Normal",
  ANNUNCIATOR_STATE_OFF: "Off",
  ANNUNCIATOR_STATE_MINOR_FLASHING: "Minor alert flashing",
  ANNUNCIATOR_STATE_MINOR_ON: "Minor alert",
  ANNUNCIATOR_STATE_MAJOR_ON: "Major alert",
  ANNUNCIATOR_STATE_MAJOR_FLASHING: "Major alert flashing",
  ANNUNCIATOR_STATE_UNSPECIFIED: "Unspecified",
  COUNTERMEASURE_TYPE_DECOY: "Decoy",
  COUNTERMEASURE_TYPE_NOISE: "Noise",
  COUNTERMEASURE_TYPE_UNSPECIFIED: "Unspecified",
  GAME_EVENT_TYPE_ACTOR_SPAWN: "Spawn",
  GAME_EVENT_TYPE_ACTOR_DEAD: "Death",
  GAME_EVENT_TYPE_ACTOR_ENTER_SEAT: "Entered seat",
  GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT: "Left seat",
  GAME_EVENT_TYPE_ACTOR_RESPAWN: "Respawn",
  GAME_EVENT_TYPE_ACTOR_DOWNED: "Downed",
  GAME_EVENT_TYPE_UNSPECIFIED: "Unspecified"
};

export function formatValue(value: Scalar | undefined): string {
  if (value === undefined || value === null) return "— NOT TRANSMITTED —";
  if (typeof value === "boolean") return value ? "ON" : "OFF";
  if (typeof value === "number") {
    // The game's "no value" float (about 3.4e38), sent for altitude and air density in space.
    if (Math.abs(value) >= 1e30) return "—";
    return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(value);
  }
  return ENUM_LABELS[value] ?? value;
}
