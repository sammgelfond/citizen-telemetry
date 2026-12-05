/**
 * Missions read from the game's Game.log by the server (mission_log.py), sent as `missions` in
 * each state message. Data and helpers only, for the MISSIONS card (MissionPanel.svelte).
 */

export type MissionState = "active" | "completed" | "failed" | "abandoned" | "ended";
export type MissionObjective = { text: string; state: string };
export type MissionInfo = {
  id: string;
  title: string | null;
  contract: string | null;
  type: string | null;
  organization: string | null;
  state: MissionState;
  /** The mission tracked in the mobiGlas (a guess: the game writes no line for it). */
  tracked: boolean;
  acceptedAt: string | null;
  endedAt: string | null;
  /** The objective in progress, if the game has named it yet. */
  objective: string | null;
  objectives: MissionObjective[];
  /** The contract's brief from the game's own files (English, plain text with line breaks;
   * what the game fills in at play time shows as [Location]), or null when unknown. */
  description: string | null;
};
export type MissionsState = {
  /** A Game.log was found. */
  available: boolean;
  branch: string | null;
  /** The game quit at the end of this log (a normal quit drops every mission). */
  gameClosed: boolean;
  trackedId: string | null;
  /** Active missions first (oldest first), then the newest ended ones. */
  missions: MissionInfo[];
};

export const NO_MISSIONS: MissionsState = { available: false, branch: null, gameClosed: false, trackedId: null, missions: [] };

/** How long after its end a mission shows the CONTRACT COMPLETE / FAILED banner. */
export const END_BANNER_MS = 2 * 60 * 1000;
/** Ended missions listed under the active ones. */
export const RECENT_ENDED = 3;

export const END_LABELS: Readonly<Record<Exclude<MissionState, "active">, string>> = {
  completed: "CONTRACT COMPLETE",
  failed: "CONTRACT FAILED",
  abandoned: "CONTRACT ABANDONED",
  ended: "CONTRACT ENDED"
};

const STATES: readonly MissionState[] = ["active", "completed", "failed", "abandoned", "ended"];

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

function parseMission(value: unknown): MissionInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = text(raw.id);
  if (id === null) return null;
  const objectives = Array.isArray(raw.objectives)
    ? raw.objectives.flatMap((item) => {
        const objective = item as Record<string, unknown> | null;
        const objectiveText = text(objective?.text);
        return objectiveText === null ? [] : [{ text: objectiveText, state: text(objective?.state) ?? "active" }];
      })
    : [];
  return {
    id,
    title: text(raw.title),
    contract: text(raw.contract),
    type: text(raw.type),
    organization: text(raw.organization),
    state: STATES.includes(raw.state as MissionState) ? (raw.state as MissionState) : "ended",
    tracked: raw.tracked === true,
    acceptedAt: text(raw.acceptedAt),
    endedAt: text(raw.endedAt),
    objective: text(raw.objective),
    objectives,
    description: text(raw.description)
  };
}

/** The `missions` field of a state message, cleaned (anything missing or wrong gives no mission). */
export function parseMissions(value: unknown): MissionsState {
  if (typeof value !== "object" || value === null) return NO_MISSIONS;
  const raw = value as Record<string, unknown>;
  const missions = Array.isArray(raw.missions) ? raw.missions.flatMap((item) => parseMission(item) ?? []) : [];
  return {
    available: raw.available === true,
    branch: text(raw.branch),
    gameClosed: raw.gameClosed === true,
    trackedId: text(raw.trackedId),
    missions
  };
}

/** Game identifiers made readable: "WaveAttack" -> "Wave Attack", "Navy.Baramsco" -> "Navy · Baramsco". */
export function words(id: string | null): string | null {
  if (id === null) return null;
  return id
    .split(".")
    .map((part) => part.replace(/_/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim())
    .filter(Boolean)
    .join(" · ");
}

/** The contract's name, or its game identifier made readable when the log gave no title. */
export function missionTitle(mission: MissionInfo): string {
  if (mission.title) return mission.title;
  if (mission.contract) return words(mission.contract.replace(/_\d+$/, "")) ?? mission.contract;
  return "UNKNOWN CONTRACT";
}

/** "Wave Attack · Navy · Baramsco": what kind of mission, for whom. */
export function missionKind(mission: MissionInfo): string {
  return [words(mission.type), words(mission.organization)].filter(Boolean).join(" · ");
}

/**
 * What the card shows: the tracked mission in big (else the newest active one), the other active
 * missions, and the few last ended ones.
 */
export function missionFocus(state: MissionsState): { focus: MissionInfo | null; others: MissionInfo[]; recent: MissionInfo[] } {
  const active = state.missions.filter((mission) => mission.state === "active");
  const focus = active.find((mission) => mission.tracked) ?? active.at(-1) ?? null;
  return {
    focus,
    others: active.filter((mission) => mission !== focus),
    recent: state.missions.filter((mission) => mission.state !== "active").slice(0, RECENT_ENDED)
  };
}

/** The mission that ended in the last END_BANNER_MS, for the end banner, or null. */
export function recentEnd(state: MissionsState, now: number): MissionInfo | null {
  const ended = state.missions.find((mission) => mission.state !== "active");
  if (!ended?.endedAt) return null;
  const at = Date.parse(ended.endedAt);
  // A minute of slack: the phone's clock may be a little behind the PC's.
  return Number.isFinite(at) && now - at >= -60_000 && now - at <= END_BANNER_MS ? ended : null;
}
