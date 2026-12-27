/** BLUEPRINTS (in LOGBOOK): those received, from the logbook, beside those the game has (GET /api/blueprints). Data only. */

import type { LogbookBlueprint, LogbookSession } from "./logbook";

/** A blueprint of the game, by the name of the item it makes. `missions`: a mission can give it. */
export type GameBlueprint = { name: string; kind: string; missions: boolean };

/** Whole systems, or places in them; both empty: the game does not say. */
export type BlueprintArea = { systems: string[]; places: string[] };
/** `title`: null when the game makes it. `elsewhere`: it gives other blueprints in another place; `varies`: here too. */
export type BlueprintMission = { title: string | null; needs: BlueprintNeed[]; elsewhere: boolean; varies: boolean };
/**
 * The reputation a mission asks for with one faction: the standing, and the points it starts `from`; `to`: the highest
 * standing it is offered at. `kind`: which reputation, when it is not the usual one (hauling…).
 */
export type BlueprintNeed = { with: string | null; kind: string | null; rank: string | null; from: number; to: string | null };
/** Missions of one client that give one of the same blueprints (rewards.rs). */
export type BlueprintSource = {
  client: string | null;
  areas: BlueprintArea[];
  /** Offered only while the game opens them. */
  event: boolean;
  /** Taken at a guild's terminal, not in the mobiGlas. */
  terminal: boolean;
  /** The chance to get one of them, in %. */
  chance: number;
  blueprints: string[];
  /** From the lowest standing asked to the highest. */
  missions: BlueprintMission[];
};

export type GameBlueprints = {
  branches: string[];
  branch: string | null;
  version: string | null;
  /** The game's database is being read: ask again soon. */
  reading: boolean;
  blueprints: GameBlueprint[];
  sources: BlueprintSource[];
  /** Those the player has on scmdb.net (IMPORT FROM SCMDB): none but on LIVE. */
  imported: string[];
};

/** The kinds, in the order they are shown (game_tables.rs names them). */
export const BLUEPRINT_KINDS = [
  "Armor",
  "Undersuit",
  "Backpack",
  "Clothing",
  "Personal weapon",
  "Weapon attachment",
  "Ship weapon",
  "Ship component",
  "Mining",
  "Salvage",
  "Other"
] as const;

const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : []);
const objects = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null) : [];

function parseSource(raw: Record<string, unknown>): BlueprintSource | null {
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
  const blueprints = texts(raw.blueprints);
  const missions = objects(raw.missions).map((mission) => ({
    title: text(mission.title),
    needs: objects(mission.needs).map((need) => ({
      with: text(need.with),
      kind: text(need.kind),
      rank: text(need.rank),
      from: typeof need.from === "number" && need.from > 0 ? need.from : 0,
      to: text(need.to)
    })),
    elsewhere: mission.elsewhere === true,
    varies: mission.varies === true
  }));
  if (!blueprints.length || !missions.length) return null;
  return {
    client: text(raw.client),
    areas: objects(raw.areas).map((area) => ({ systems: texts(area.systems), places: texts(area.places) })),
    event: raw.event === true,
    terminal: raw.terminal === true,
    chance: typeof raw.chance === "number" && raw.chance > 0 && raw.chance <= 100 ? raw.chance : 100,
    blueprints,
    missions
  };
}

export function parseGameBlueprints(raw: unknown): GameBlueprints {
  const data = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const list = Array.isArray(data.blueprints) ? data.blueprints : [];
  return {
    branches: Array.isArray(data.branches) ? data.branches.filter((item): item is string => typeof item === "string") : [],
    branch: text(data.branch),
    version: text(data.version),
    reading: data.reading === true,
    blueprints: list.flatMap((item) => {
      const entry = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
      const name = text(entry.name)?.trim();
      return name ? [{ name, kind: text(entry.kind) ?? "Other", missions: entry.missions === true }] : [];
    }),
    sources: objects(data.sources).flatMap((source) => parseSource(source) ?? []),
    imported: text(data.branch) === "LIVE" ? texts(data.imported) : []
  };
}

/** Two spellings of one name are the same blueprint: case, spaces and curly quotes aside. */
export const blueprintKey = (name: string): string =>
  name.normalize("NFKC").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** The state's `wantedBlueprints`: names. */
export const parseWanted = (raw: unknown): string[] => texts(raw);

export type OwnedBlueprint = LogbookBlueprint & { kind: string | null };
/** One to get: `sources` are the missions that give it, none when the game's files name none. */
export type WantedBlueprint = { name: string; kind: string | null; sources: BlueprintSource[] };
export type BlueprintGroup = { kind: string; blueprints: WantedBlueprint[] };

export type BlueprintView = {
  /** Received, the newest first, each once. */
  owned: OwnedBlueprint[];
  /** The player's own on scmdb.net, that the logbook knows nothing of, by name. */
  imported: { name: string; kind: string | null }[];
  /** Those the player wants and has not received, in the order they were ticked. */
  wanted: WantedBlueprint[];
  /** The others the missions can give and none was received yet, by kind. */
  missing: BlueprintGroup[];
  /** Kept for missions, but none gives them now. */
  unknown: WantedBlueprint[];
  /** Before the search and the place: how many are wanted, and how many others are still to get. */
  wantedCount: number;
  missingCount: number;
  /** How many the missions can give, and how many of those were received. */
  fromMissions: number;
  ownedFromMissions: number;
};

/** The blueprints received on one branch (null: all), each once with the first time it was; the newest first. */
export function ownedOn(sessions: readonly LogbookSession[], branch: string | null): LogbookBlueprint[] {
  const own = branch ? sessions.filter((session) => session.branch === branch) : sessions;
  const newest = own.flatMap((session) => session.blueprints).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const first = new Map(newest.map((blueprint) => [blueprintKey(blueprint.name), blueprint]));
  return newest.filter((blueprint) => first.get(blueprintKey(blueprint.name)) === blueprint);
}

/** The game's blueprints by name, with their missions, ready to be searched. */
export type BlueprintIndex = Map<string, WantedBlueprint & { missions: boolean; words: string }>;

export function blueprintIndex({ blueprints, sources }: Pick<GameBlueprints, "blueprints" | "sources">): BlueprintIndex {
  const index: BlueprintIndex = new Map(
    blueprints.map(({ name, kind, missions }) => [blueprintKey(name), { name, kind, missions, sources: [], words: `${name} ${kind}` }])
  );
  for (const source of sources) {
    const places = source.areas.flatMap((area) => [...area.systems, ...area.places]);
    const words = [source.client ?? "", ...places, ...source.missions.flatMap((mission) => [mission.title ?? "", ...mission.needs.map((need) => need.with ?? "")])].join(" ");
    for (const name of source.blueprints) {
      const found = index.get(blueprintKey(name));
      found?.sources.push(source);
      if (found) found.words += ` ${words}`;
    }
  }
  for (const blueprint of index.values()) {
    blueprint.words = blueprintKey(blueprint.words);
    // A patch may leave the missions unread: then all those kept for missions are to get, as before.
    blueprint.missions = sources.length ? blueprint.sources.length > 0 : blueprint.missions;
  }
  return index;
}

/** Whether a mission offered in that system gives it. */
export const isIn = (sources: readonly BlueprintSource[], system: string): boolean =>
  sources.some((source) => source.areas.some((area) => area.systems.includes(system)));

export type BlueprintFilter = {
  words?: string;
  /** Only what the missions of this system give. */
  system?: string | null;
  /** The names the player wants. */
  wanted?: readonly string[];
  /** Those the player has on scmdb.net. */
  imported?: readonly string[];
};

export function blueprintView(owned: readonly LogbookBlueprint[], game: Pick<GameBlueprints, "blueprints" | "sources">, index: BlueprintIndex, filter: BlueprintFilter = {}): BlueprintView {
  const received = new Set(owned.map((blueprint) => blueprintKey(blueprint.name)));
  const imported = [...new Map((filter.imported ?? []).map((name) => [blueprintKey(name), name]))].filter(([key]) => !received.has(key));
  const have = new Set([...received, ...imported.map(([key]) => key)]);
  const find = blueprintKey(filter.words ?? "");
  const system = filter.system ?? null;
  const shown = (blueprint: WantedBlueprint) => {
    const words = index.get(blueprintKey(blueprint.name))?.words ?? blueprintKey(blueprint.name);
    return (!find || words.includes(find)) && (!system || isIn(blueprint.sources, system));
  };
  const toGet = [...index.values()].filter((blueprint) => !have.has(blueprintKey(blueprint.name)));
  // Each once, whatever its capitals: they may have changed since it was ticked.
  const names = [...new Map((filter.wanted ?? []).map((name) => [blueprintKey(name), name])).values()].filter((name) => !have.has(blueprintKey(name)));
  const wantedKeys = new Set(names.map(blueprintKey));
  const wanted = names.map((name) => index.get(blueprintKey(name)) ?? { name, kind: null, sources: [] });
  const others = toGet.filter((blueprint) => !wantedKeys.has(blueprintKey(blueprint.name)));
  const missing = others.filter((blueprint) => blueprint.missions);
  const kept = new Set(game.blueprints.filter((blueprint) => blueprint.missions).map((blueprint) => blueprintKey(blueprint.name)));
  const byName = (a: WantedBlueprint, b: WantedBlueprint) => a.name.localeCompare(b.name);
  const order = (kind: string) => {
    const at = (BLUEPRINT_KINDS as readonly string[]).indexOf(kind);
    return at < 0 ? BLUEPRINT_KINDS.length : at;
  };
  const groups = new Map<string, WantedBlueprint[]>();
  for (const blueprint of missing.filter(shown)) {
    const kind = blueprint.kind ?? "Other";
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind)!.push(blueprint);
  }
  const fromMissions = [...index.values()].filter((blueprint) => blueprint.missions);
  return {
    owned: owned
      .map((blueprint) => ({ ...blueprint, kind: index.get(blueprintKey(blueprint.name))?.kind ?? null }))
      .filter((blueprint) => !find || blueprintKey(`${blueprint.name} ${blueprint.kind ?? ""} ${blueprint.mission ?? ""}`).includes(find)),
    imported: imported
      .map(([key, name]) => ({ name, kind: index.get(key)?.kind ?? null }))
      .filter((blueprint) => !find || blueprintKey(`${blueprint.name} ${blueprint.kind ?? ""}`).includes(find))
      .sort((a, b) => a.name.localeCompare(b.name)),
    wanted: wanted.filter(shown),
    missing: [...groups].sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b)).map(([kind, blueprints]) => ({ kind, blueprints: blueprints.sort(byName) })),
    unknown: others.filter((blueprint) => !blueprint.missions && kept.has(blueprintKey(blueprint.name)) && shown(blueprint)).sort(byName),
    wantedCount: wanted.length,
    missingCount: missing.length,
    fromMissions: fromMissions.length,
    ownedFromMissions: fromMissions.filter((blueprint) => have.has(blueprintKey(blueprint.name))).length
  };
}

// --- the missions, in words ------------------------------------------------------------------------------------

const SYSTEM_ORDER = ["Stanton", "Pyro", "Nyx"];

function inOrder(systems: Iterable<string>): string[] {
  const order = (name: string) => (SYSTEM_ORDER.includes(name) ? SYSTEM_ORDER.indexOf(name) : SYSTEM_ORDER.length);
  return [...new Set(systems)].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
}

/** The systems these missions are offered in. */
export const systemsOf = (sources: readonly BlueprintSource[]): string[] =>
  inOrder(sources.flatMap((source) => source.areas.flatMap((area) => area.systems)));

/** "7 MISSIONS · PYRO": the titles, each once for each client. */
export function missionsText(sources: readonly BlueprintSource[]): string {
  if (sources.length === 0) return "NO KNOWN MISSION";
  const titles = new Set(sources.flatMap((source, at) => source.missions.map((mission) => `${source.client} ${mission.title ?? at}`)));
  const count = `${titles.size} ${titles.size === 1 ? "MISSION" : "MISSIONS"}`;
  return [count, ...systemsOf(sources).map((system) => system.toUpperCase())].join(" · ");
}

const listed = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** Where missions are offered, a line for each system, those with the same words together. */
export function areaLines(areas: readonly BlueprintArea[]): { systems: string; text: string }[] {
  const places = new Map<string, Set<string> | null>();
  for (const area of areas) {
    for (const system of area.systems.length || !area.places.length ? area.systems : [""]) {
      const known = places.get(system);
      if (area.places.length === 0) places.set(system, null);
      else if (known !== null) places.set(system, new Set([...(known ?? []), ...area.places]));
    }
  }
  const systems = inOrder(places.keys());
  const whole = systems.filter((system) => places.get(system) === null);
  const lines = systems.filter((system) => places.get(system)).map((system) => ({ systems: system.toUpperCase(), text: `Around ${listed([...places.get(system)!])}` }));
  if (whole.length) lines.unshift({ systems: whole.map((system) => system.toUpperCase()).join(" · "), text: "Anywhere" });
  return lines.length ? lines : [{ systems: "", text: "The game does not say where" }];
}

/** The reputation a mission asks for, a line for each faction: the client's own first, without its name. */
export function needTexts({ needs }: Pick<BlueprintMission, "needs">, client: string | null): string[] {
  return needs.map((need) => {
    const who = [need.with === client ? null : need.with, need.kind].filter(Boolean).join(" ");
    const rank = need.rank ?? "Reputation";
    const range = need.to === null ? rank : need.to === need.rank ? `${rank} only` : `${rank} to ${need.to}`;
    return `${who ? `${who}: ` : ""}${range}${need.from ? ` · ${need.from.toLocaleString("en-US")}` : ""}`;
  });
}

/** How likely: a mission gives one of its set. */
export function oddsText({ blueprints, chance }: Pick<BlueprintSource, "blueprints" | "chance">): string {
  const gives = blueprints.length > 1 ? `GIVES 1 OF ${blueprints.length}` : "GIVES THIS ONE";
  return chance < 100 ? `${chance} % · ${gives}` : gives;
}

/** What to know before taking them, or null. */
export function sourceNote({ missions }: Pick<BlueprintSource, "missions">): string | null {
  const elsewhere = missions.filter((mission) => mission.elsewhere).length;
  const notes = [
    elsewhere === 0 ? "" : elsewhere === missions.length ? "The same missions give other blueprints in other places: take them here." : "Marked ◆: gives other blueprints in other places. Take it here.",
    missions.some((mission) => mission.varies) ? "Marked ?: the same mission, in the same place, can also give another set." : ""
  ].filter(Boolean);
  return notes.length ? notes.join(" ") : null;
}
