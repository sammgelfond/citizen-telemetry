// ANIMATIONS (SETTINGS): the root's data-motion, and which DASHBOARD cards flash on a game event.
// Only decoration: warning lights that carry information blink whatever this says.

export type FlashTone = "good" | "alert" | "info";
export type CardFlash = { card: string; tone: FlashTone };
type MissionLike = { id: string; state: string };

const SHIELDS = "vehicle.state.shields.level";
// The jump itself (5.0 and later). Not master_mode.spooled: that only says the SCM/NAV mode is ready.
const QUANTUM = "vehicle.state.quantum_travel.state";
const TRAVELING = "QUANTUM_TRAVEL_STATE_TRAVELING";

/** "full" when the setting is on and Windows does not ask for less motion, else "reduced". */
export function motionMode(enabled: boolean, reducedBySystem: boolean): "full" | "reduced" {
  return enabled && !reducedBySystem ? "full" : "reduced";
}

/**
 * The cards to flash for what changed between two state messages: shields down (SHIELDS),
 * a quantum jump starting (FLIGHT), a mission ending (MISSIONS). Nothing on the first message, nor
 * when the mission list was replaced (a new Game.log).
 */
export function cardFlashes(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  missionsBefore: readonly MissionLike[],
  missionsAfter: readonly MissionLike[]
): CardFlash[] {
  const flashes: CardFlash[] = [];
  const shieldsBefore = before[SHIELDS];
  const shieldsAfter = after[SHIELDS];
  if (typeof shieldsBefore === "number" && typeof shieldsAfter === "number" && shieldsBefore > 0 && shieldsAfter <= 0) {
    flashes.push({ card: "shields", tone: "alert" });
  }
  if (QUANTUM in before && before[QUANTUM] !== TRAVELING && after[QUANTUM] === TRAVELING) {
    flashes.push({ card: "flight", tone: "info" });
  }
  if (missionsBefore.length && missionsAfter.length) {
    const was = new Map(missionsBefore.map((mission) => [mission.id, mission.state]));
    for (const mission of missionsAfter) {
      if (was.get(mission.id) !== "active" || mission.state === "active") continue;
      flashes.push({ card: "missions", tone: mission.state === "completed" ? "good" : "alert" });
      break;
    }
  }
  return flashes;
}
