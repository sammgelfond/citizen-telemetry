/**
 * Missions read from the game's Game.log by the server (mission_log.py), sent as `missions` in
 * each state message. Data and helpers only, for the MISSIONS card (MissionPanel.svelte).
 */

export type MissionState = "active" | "completed" | "failed" | "abandoned" | "ended";
export type MissionObjective = { text: string; state: string };
/** One of the sets of blueprints a mission can give one of, as rewards.rs says it. */
export type MissionReward = {
  client: string | null;
  /** The chance to get one of them, in %. */
  chance: number;
  blueprints: RewardBlueprint[];
};
/** `received`: the player has it already; `wanted`: ticked in BLUEPRINTS, and still to get. */
export type RewardBlueprint = { name: string; received: boolean; wanted: boolean };
/** `wanted`: the player was waiting for it. `mission`: the one it seems to come from. */
export type ReceivedBlueprint = { name: string; at: string; mission: string | null; wanted: boolean };
export type MissionInfo = {
  id: string;
  title: string | null;
  contract: string | null;
  type: string | null;
  organization: string | null;
  /** The planet or moon of its last marker, as the game's files name it ("nyx1"); null in space, or when not known. */
  world: string | null;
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
  /** From the game's own tracked contract (telemetry, PTU and later), else null. */
  giver: string | null;
  progress: { done: number; total: number } | null;
  /** When the contract runs out (ISO time), if it has a limit. */
  endsAt: string | null;
  /** The blueprints it can give, while it is active; null when not known (yet). */
  rewards: MissionReward[] | null;
  /** Completed: the items it gave the player beside the money, from the game's files. */
  gives?: { name: string; amount: number }[];
};
export type MissionsState = {
  /** A Game.log was found. */
  available: boolean;
  branch: string | null;
  /** The game quit at the end of this log (a normal quit drops every mission). */
  gameClosed: boolean;
  trackedId: string | null;
  /** "game": the game itself said which mission is tracked (telemetry); "log": a guess from Game.log. */
  trackedBy: "game" | "log";
  /** Active missions first (oldest first), then the newest ended ones. */
  missions: MissionInfo[];
  /** The last blueprints received in this session. */
  received: ReceivedBlueprint[];
  /** How many wanted ones are still to get. */
  wantedLeft: number;
};

export const NO_MISSIONS: MissionsState = {
  available: false,
  branch: null,
  gameClosed: false,
  trackedId: null,
  trackedBy: "log",
  missions: [],
  received: [],
  wantedLeft: 0
};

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

/** "Find Mason <EM4>[BP]</EM4>": without the game's own marks for its colours, which mods add too (StarStrings). */
const plain = (value: unknown): string | null => text(text(value)?.replace(/<\/?EM\d*>/gi, "").trim());

function parseMission(value: unknown): MissionInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  const id = text(raw.id);
  if (id === null) return null;
  const gives = parseGifts(raw.gives);
  const objectives = Array.isArray(raw.objectives)
    ? raw.objectives.flatMap((item) => {
        const objective = item as Record<string, unknown> | null;
        const objectiveText = plain(objective?.text);
        return objectiveText === null ? [] : [{ text: objectiveText, state: text(objective?.state) ?? "active" }];
      })
    : [];
  return {
    id,
    title: plain(raw.title),
    contract: text(raw.contract),
    type: text(raw.type),
    organization: text(raw.organization),
    world: text(raw.world),
    state: STATES.includes(raw.state as MissionState) ? (raw.state as MissionState) : "ended",
    tracked: raw.tracked === true,
    acceptedAt: text(raw.acceptedAt),
    endedAt: text(raw.endedAt),
    objective: plain(raw.objective),
    objectives,
    description: text(raw.description),
    giver: plain(raw.giver),
    progress: parseProgress(raw.progress),
    endsAt: text(raw.endsAt),
    rewards: Array.isArray(raw.rewards) ? raw.rewards.flatMap((item) => parseReward(item) ?? []) : null,
    ...(gives.length ? { gives } : {})
  };
}

function parseGifts(value: unknown): { name: string; amount: number }[] {
  return (Array.isArray(value) ? value : []).flatMap((item) => {
    const gift = item as Record<string, unknown> | null;
    const name = text(gift?.name);
    return name !== null && typeof gift?.amount === "number" && gift.amount > 0 ? [{ name, amount: gift.amount }] : [];
  });
}

function parseReward(value: unknown): MissionReward | null {
  const raw = value as Record<string, unknown> | null;
  const blueprints = (Array.isArray(raw?.blueprints) ? raw.blueprints : []).flatMap((item) => {
    const blueprint = item as Record<string, unknown> | null;
    const name = text(blueprint?.name);
    return name === null ? [] : [{ name, received: blueprint?.received === true, wanted: blueprint?.wanted === true }];
  });
  if (!blueprints.length) return null;
  const chance = typeof raw?.chance === "number" && raw.chance > 0 && raw.chance <= 100 ? raw.chance : 100;
  return { client: text(raw?.client), chance, blueprints };
}

function parseProgress(value: unknown): { done: number; total: number } | null {
  const raw = value as Record<string, unknown> | null;
  const whole = (number: unknown) => (typeof number === "number" && Number.isInteger(number) && number >= 0 ? number : null);
  const done = whole(raw?.done);
  const total = whole(raw?.total);
  return done !== null && total !== null && total > 0 ? { done: Math.min(done, total), total } : null;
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
    trackedBy: raw.trackedBy === "game" ? "game" : "log",
    missions,
    received: Array.isArray(raw.received)
      ? raw.received.flatMap((item) => {
          const blueprint = item as Record<string, unknown> | null;
          const [name, at] = [text(blueprint?.name), text(blueprint?.at)];
          return name && at ? [{ name, at, mission: text(blueprint?.mission), wanted: blueprint?.wanted === true }] : [];
        })
      : [],
    wantedLeft: typeof raw.wantedLeft === "number" && raw.wantedLeft > 0 ? raw.wantedLeft : 0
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

/** "Wave Attack · Navy · Baramsco": what kind of mission, for whom (the game's giver when the log has neither). */
export function missionKind(mission: MissionInfo): string {
  return [words(mission.type), words(mission.organization)].filter(Boolean).join(" · ") || (mission.giver ?? "");
}

/** "1 / 4 OBJECTIVES DONE", from the game's tracked contract, else null. */
export function progressText(mission: MissionInfo): string | null {
  return mission.progress ? `${mission.progress.done} / ${mission.progress.total} OBJECTIVES DONE` : null;
}

/** "ENDS IN 2 D 5 H" / "ENDS IN 1 H 12 MIN" / "ENDS IN 4 MIN" / "ENDS IN UNDER A MINUTE"; null without a limit or once past. */
export function timeLeft(endsAt: string | null, now: number): string | null {
  const end = endsAt === null ? NaN : Date.parse(endsAt);
  if (!Number.isFinite(end) || end <= now) return null;
  const minutes = Math.floor((end - now) / 60_000);
  if (minutes < 1) return "ENDS IN UNDER A MINUTE";
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `ENDS IN ${Math.floor(hours / 24)} D ${hours % 24} H`;
  return hours ? `ENDS IN ${hours} H ${minutes % 60} MIN` : `ENDS IN ${minutes} MIN`;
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

// --- the blueprints a mission can give ---------------------------------------------------------------------------

/** "CAN GIVE ONE OF THESE 7 BLUEPRINTS", with the chance when it is not sure. */
export function rewardTitle({ blueprints, chance }: Pick<MissionReward, "blueprints" | "chance">): string {
  const gives = blueprints.length > 1 ? `CAN GIVE ONE OF THESE ${blueprints.length} BLUEPRINTS` : "CAN GIVE THIS BLUEPRINT";
  return chance < 100 ? `${gives} · ${chance} %` : gives;
}

/** Those named first: the wanted ones, else one the player does not have, else the first. `others`: the rest. */
export function rewardNames({ blueprints }: Pick<MissionReward, "blueprints">): { first: RewardBlueprint[]; others: RewardBlueprint[] } {
  const wanted = blueprints.filter((blueprint) => blueprint.wanted);
  const first = wanted.length ? wanted : blueprints.filter((blueprint) => !blueprint.received).concat(blueprints).slice(0, 1);
  return { first, others: blueprints.filter((blueprint) => !first.includes(blueprint)) };
}

/** The names of the wanted blueprints it can give, each once. */
export const wantedFrom = (mission: Pick<MissionInfo, "rewards">): string[] => [
  ...new Set((mission.rewards ?? []).flatMap((reward) => reward.blueprints.filter((blueprint) => blueprint.wanted).map((blueprint) => blueprint.name)))
];

/** The strip on every tab: an accepted mission that can give a wanted blueprint, or one `received`. */
export type WantedNews = { id: string; received: boolean; title: string; detail: string };

/** A mission accepted, or a blueprint received, longer ago (the app has just opened) is no news. The game's files can take a while to be read. */
export const WANTED_NEWS_MS = 3 * 60 * 1000;

/**
 * What to tell of the missions just accepted and of the blueprints just received. `checked` keeps those looked at, so each
 * is told once, and a mission the player ticks a blueprint for later is not: the MISSIONS card has its star.
 */
export function wantedNews(state: MissionsState, checked: Set<string>, now: number): WantedNews[] {
  const received = state.received.flatMap(({ name, at, mission, wanted }) => {
    const id = `received ${at} ${name}`;
    if (checked.has(id)) return [];
    checked.add(id);
    if (!wanted || !(now - Date.parse(at) <= WANTED_NEWS_MS)) return [];
    const left = state.wantedLeft ? `${state.wantedLeft} STILL WANTED` : "NONE LEFT TO GET";
    return [{ id, received: true, title: `Blueprint received: ${name}`, detail: [mission && `FROM ${mission.toUpperCase()}`, "NO LONGER IN WANTED", left].filter(Boolean).join(" · ") }];
  });
  if (state.gameClosed) return received;
  const accepted = state.missions.flatMap((mission) => {
    if (mission.state !== "active" || mission.rewards === null || checked.has(mission.id)) return [];
    checked.add(mission.id);
    const wanted = wantedFrom(mission);
    const since = mission.acceptedAt === null ? NaN : Date.parse(mission.acceptedAt);
    if (!wanted.length || !(now - since <= WANTED_NEWS_MS)) return [];
    const reward = mission.rewards.find((one) => one.blueprints.some((blueprint) => blueprint.wanted))!;
    const names = wanted.length > 1 ? `${wanted.length} blueprints you want: ${wanted.join(", ")}` : `a blueprint you want: ${wanted[0]}`;
    const odds = reward.blueprints.length > 1 ? `ONE OF ${reward.blueprints.length} BLUEPRINTS` : "";
    return [{
      id: mission.id,
      received: false,
      title: `${missionTitle(mission)} can give ${names}`,
      detail: [reward.client?.toUpperCase(), odds, reward.chance < 100 ? `${reward.chance} % CHANCE` : ""].filter(Boolean).join(" · ")
    }];
  });
  return [...received, ...accepted];
}
