/** BLUEPRINTS (in LOGBOOK): those received, from the logbook, beside those the game has (GET /api/blueprints). Data only. */

import type { LogbookBlueprint, LogbookSession } from "./logbook";

/** A blueprint of the game, by the name of the item it makes. `missions`: a mission can give it. */
export type GameBlueprint = { name: string; kind: string; missions: boolean };

export type GameBlueprints = {
  branches: string[];
  branch: string | null;
  version: string | null;
  /** The game's database is being read: ask again soon. */
  reading: boolean;
  blueprints: GameBlueprint[];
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
    })
  };
}

/** Two spellings of one name are the same blueprint: case, spaces and curly quotes aside. */
export const blueprintKey = (name: string): string =>
  name.normalize("NFKC").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

export type OwnedBlueprint = LogbookBlueprint & { kind: string | null };
export type BlueprintGroup = { kind: string; names: string[] };

export type BlueprintView = {
  /** Received, the newest first, each once. */
  owned: OwnedBlueprint[];
  /** Missions can give them and none was received yet, by kind. */
  missing: BlueprintGroup[];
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

export function blueprintView(owned: readonly LogbookBlueprint[], game: readonly GameBlueprint[], words = ""): BlueprintView {
  const byKey = new Map(game.map((blueprint) => [blueprintKey(blueprint.name), blueprint]));
  const have = new Set(owned.map((blueprint) => blueprintKey(blueprint.name)));
  const find = blueprintKey(words);
  const shown = (name: string, kind: string | null) => !find || blueprintKey(`${name} ${kind ?? ""}`).includes(find);
  const given = game.filter((blueprint) => blueprint.missions);
  const missingAll = given.filter((blueprint) => !have.has(blueprintKey(blueprint.name)));
  const order = (kind: string) => {
    const at = (BLUEPRINT_KINDS as readonly string[]).indexOf(kind);
    return at < 0 ? BLUEPRINT_KINDS.length : at;
  };
  const groups = new Map<string, string[]>();
  for (const blueprint of missingAll) {
    if (!shown(blueprint.name, blueprint.kind)) continue;
    if (!groups.has(blueprint.kind)) groups.set(blueprint.kind, []);
    groups.get(blueprint.kind)!.push(blueprint.name);
  }
  return {
    owned: owned
      .map((blueprint) => ({ ...blueprint, kind: byKey.get(blueprintKey(blueprint.name))?.kind ?? null }))
      .filter((blueprint) => shown(blueprint.name, blueprint.kind)),
    missing: [...groups]
      .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
      .map(([kind, names]) => ({ kind, names: names.sort((a, b) => a.localeCompare(b)) })),
    missingCount: missingAll.length,
    fromMissions: given.length,
    ownedFromMissions: given.length - missingAll.length
  };
}
