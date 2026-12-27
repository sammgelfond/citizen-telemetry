/**
 * TO CRAFT (LOGBOOK → BLUEPRINTS): recipes, the places where rocks are mined and what the quality changes, read from the
 * game's files (GET /api/crafting), and the blueprints of a file exported by scmdb.net. Data and text only.
 */

import { BLUEPRINT_KINDS, blueprintKey, type BlueprintIndex } from "./blueprints.ts";

/** `scu`: the amount is in SCU, else a count. `least`: the lowest quality accepted. */
export type CraftMaterial = { name: string; amount: number; scu: boolean; least: number };
/** From one quality to another, what is added or multiplied. */
export type CraftRange = [from: number, to: number, start: number, end: number];
export type CraftEffect = { stat: string; adds: boolean; ranges: CraftRange[] };
/** Several `materials`: any one of them does. */
export type CraftPart = { name: string; materials: CraftMaterial[]; effects: CraftEffect[] };
export type CraftRecipe = {
  key: string;
  name: string;
  /** "Quantum drive". */
  detail: string | null;
  size: number | null;
  seconds: number;
  /** Every player has it from the start. */
  given: boolean;
  /** How many of the parts are enough; null for all of them. */
  pick: number | null;
  /** Another blueprint of this name takes something else. */
  twins: boolean;
  parts: CraftPart[];
};
export type MiningHow = "ship" | "vehicle" | "hand";
/** `share`: of the rocks of that kind mined there, in %; 0 for traces. */
export type MiningRock = { material: string; how: MiningHow; share: number };
export type MiningPlace = { name: string; system: string; rocks: MiningRock[] };
/** The names to craft, and the materials the player has. */
export type CraftList = { craft: string[]; have: string[] };
export type Crafting = {
  branch: string | null;
  /** The game's database is being read: ask again soon. */
  reading: boolean;
  list: CraftList;
  recipes: Map<string, CraftRecipe>;
  places: MiningPlace[];
  /** Mined at some Lagrange points; the game's files do not say which. */
  lagrange: Set<string>;
};

export const BEST_QUALITY = 1000;
export const QUALITY_STEPS = [0, 250, 500, 750, 1000] as const;
export const HOW_TEXTS: Record<MiningHow, string> = { ship: "BY SHIP", vehicle: "BY VEHICLE", hand: "BY HAND" };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const objects = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);
const texts = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : []);
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const number = (value: unknown, or = 0) => (typeof value === "number" && Number.isFinite(value) ? value : or);

export const parseCraftList = (raw: unknown): CraftList => ({ craft: texts(isObject(raw) ? raw.craft : null), have: texts(isObject(raw) ? raw.have : null) });

function parsePart(raw: Record<string, unknown>): CraftPart | null {
  const materials = objects(raw.materials).map((one) => ({ name: text(one.name) ?? "Unnamed material", amount: number(one.amount), scu: one.scu === true, least: number(one.least) }));
  if (!materials.length) return null;
  const effects = objects(raw.effects).flatMap((one) => {
    const stat = text(one.stat);
    const ranges = (Array.isArray(one.ranges) ? one.ranges : []).filter((range): range is CraftRange => Array.isArray(range) && range.length === 4 && range.every((value) => Number.isFinite(value)));
    return stat && ranges.length ? [{ stat, adds: one.adds === true, ranges }] : [];
  });
  return { name: text(raw.name) ?? "Part", materials, effects };
}

function parseRecipe(raw: Record<string, unknown>): CraftRecipe | null {
  const name = text(raw.name);
  const parts = objects(raw.parts).flatMap((part) => parsePart(part) ?? []);
  if (!name || !parts.length) return null;
  const pick = number(raw.pick);
  return {
    key: blueprintKey(name),
    name,
    detail: text(raw.detail),
    size: typeof raw.size === "number" ? raw.size : null,
    seconds: number(raw.seconds),
    given: raw.given === true,
    pick: pick > 0 && pick < parts.length ? pick : null,
    twins: raw.twins === true,
    parts
  };
}

export function parseCrafting(raw: unknown): Crafting {
  const data = isObject(raw) ? raw : {};
  const game = isObject(data.crafting) ? data.crafting : {};
  const isHow = (value: unknown): value is MiningHow => typeof value === "string" && Object.hasOwn(HOW_TEXTS, value);
  return {
    branch: text(data.branch),
    reading: data.reading === true,
    list: parseCraftList(data.list),
    recipes: new Map(objects(game.recipes).flatMap((one) => parseRecipe(one) ?? []).map((recipe) => [recipe.key, recipe])),
    places: objects(game.places).flatMap((place) => {
      const [name, system] = [text(place.name), text(place.system)];
      const rocks = (Array.isArray(place.rocks) ? place.rocks : []).flatMap((rock): MiningRock[] => {
        const [material, how, share] = Array.isArray(rock) ? rock : [];
        return typeof material === "string" && isHow(how) ? [{ material, how, share: number(share) }] : [];
      });
      return name && system ? [{ name, system, rocks }] : [];
    }),
    lagrange: new Set(texts(game.lagrange))
  };
}

// --- what the player has, and the list ------------------------------------------------------------------------------

/** The blueprints the player can craft: received, imported, or everyone's. */
export function ownedRecipes({ recipes }: Pick<Crafting, "recipes">, names: Iterable<string>): Set<string> {
  const have = new Set([...names].map(blueprintKey));
  return new Set([...recipes.values()].filter((recipe) => recipe.given || have.has(recipe.key)).map((recipe) => recipe.key));
}

export type RecipeGroup = { kind: string; recipes: CraftRecipe[] };

/** Those shown, by kind, in the order of BLUEPRINT_KINDS; `words` are looked for in names, kinds and materials. */
export function recipeGroups(recipes: Iterable<CraftRecipe>, index: BlueprintIndex, words = ""): RecipeGroup[] {
  const find = blueprintKey(words);
  const groups = new Map<string, CraftRecipe[]>();
  for (const recipe of recipes) {
    const kind = index.get(recipe.key)?.kind ?? "Other";
    const all = [recipe.name, kind, recipe.detail ?? "", ...recipe.parts.flatMap((part) => part.materials.map((material) => material.name))].join(" ");
    if (find && !blueprintKey(all).includes(find)) continue;
    groups.set(kind, [...(groups.get(kind) ?? []), recipe]);
  }
  const order = (kind: string) => {
    const at = (BLUEPRINT_KINDS as readonly string[]).indexOf(kind);
    return at < 0 ? BLUEPRINT_KINDS.length : at;
  };
  return [...groups]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([kind, found]) => ({ kind, recipes: found.sort((a, b) => a.name.localeCompare(b.name)) }));
}

/** The parts a list counts: the first ones, when some are enough. */
const counted = (recipe: CraftRecipe) => recipe.parts.slice(0, recipe.pick ?? recipe.parts.length);
/** Something else could be used: the list counts the first choice, and says so. */
export const hasChoice = (recipe: CraftRecipe): boolean => recipe.pick !== null || recipe.parts.some((part) => part.materials.length > 1);

export type BagLine = { name: string; amount: number; scu: boolean };

/** Everything the chosen blueprints take, added up: SCU first, the most first. */
export function bagOf(recipes: readonly CraftRecipe[]): BagLine[] {
  const need = new Map<string, BagLine>();
  for (const { name, amount, scu } of recipes.flatMap(counted).map((part) => part.materials[0])) {
    const id = `${name} ${scu}`;
    const line = need.get(id) ?? { name, amount: 0, scu };
    line.amount += amount;
    need.set(id, line);
  }
  return [...need.values()].sort((a, b) => Number(b.scu) - Number(a.scu) || b.amount - a.amount || a.name.localeCompare(b.name));
}

export type MiningSpot = MiningRock & { place: string; system: string };

/** Where a material is mined, the biggest share first. */
export const spotsOf = (places: readonly MiningPlace[], material: string): MiningSpot[] =>
  places
    .flatMap(({ name, system, rocks }) => rocks.filter((rock) => rock.material === material).map((rock) => ({ ...rock, place: name, system })))
    .sort((a, b) => b.share - a.share || a.place.localeCompare(b.place));

export type MiningStop = { place: string; system: string; rocks: MiningRock[] };
/** `lagrange`, `left`: what no stop has, found at some Lagrange points or not at all. */
export type MiningTrip = { stops: MiningStop[]; lagrange: string[]; left: string[] };

/** The fewest places where everything is mined: each time, the one with the most of what is left. Traces do not count. */
export function tripFor(places: readonly MiningPlace[], lagrange: ReadonlySet<string>, materials: readonly string[], system: string | null = null): MiningTrip {
  const left = new Set(materials);
  const stops: MiningStop[] = [];
  while (left.size) {
    let best: { stop: MiningStop; kinds: number; sum: number } | null = null;
    for (const place of places) {
      if (system && place.system !== system) continue;
      const rocks = place.rocks.filter((rock) => rock.share > 0 && left.has(rock.material)).sort((a, b) => b.share - a.share);
      const kinds = new Set(rocks.map((rock) => rock.material)).size;
      const sum = rocks.reduce((all, rock) => all + rock.share, 0);
      if (kinds && (!best || kinds > best.kinds || (kinds === best.kinds && sum > best.sum))) best = { stop: { place: place.name, system: place.system, rocks }, kinds, sum };
    }
    if (!best) break;
    for (const rock of best.stop.rocks) left.delete(rock.material);
    stops.push(best.stop);
  }
  const some = [...left].filter((material) => lagrange.has(material));
  return { stops, lagrange: some, left: [...left].filter((material) => !lagrange.has(material)) };
}

// --- in words -------------------------------------------------------------------------------------------------------

export const amountText = ({ amount, scu }: Pick<CraftMaterial, "amount" | "scu">): string =>
  scu ? `${amount.toLocaleString("en-US", { maximumFractionDigits: 3 })} SCU` : `× ${Math.round(amount).toLocaleString("en-US")}`;

/** "20 min 30 s", "1 h 02", "45 s". */
export function craftTimeText(seconds: number): string {
  const all = Math.max(0, Math.round(seconds));
  const [hours, minutes, rest] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  if (hours) return `${hours} h${minutes ? ` ${String(minutes).padStart(2, "0")}` : ""}`;
  return [minutes ? `${minutes} min` : "", rest || !minutes ? `${rest} s` : ""].filter(Boolean).join(" ");
}

/** "Quantum drive · SIZE 2". */
export const recipeText = ({ detail, size }: Pick<CraftRecipe, "detail" | "size">): string => [detail, size === null ? null : `SIZE ${size}`].filter(Boolean).join(" · ");

/** What a quality does to a stat: "+12 %"; `good`: on the side where the best quality leads, null when nothing changes. */
export function effectAt({ adds, ranges }: CraftEffect, quality: number): { text: string; good: boolean | null } {
  const [from, to, start, end] = ranges.find((range) => quality <= range[1]) ?? ranges[ranges.length - 1];
  const at = to > from ? Math.min(1, Math.max(0, (quality - from) / (to - from))) : 0;
  const value = start + (end - start) * at;
  const now = adds ? Math.round(value) : Math.round((value - 1) * 1000) / 10;
  if (now === 0) return { text: adds ? "±0" : "±0 %", good: null };
  const higher = ranges[ranges.length - 1][3] >= ranges[0][2];
  return { text: `${now > 0 ? "+" : "−"}${Math.abs(now)}${adds ? "" : " %"}`, good: now > 0 === higher };
}

/** What to know of a recipe's lowest qualities: materials bought at a terminal have none. */
export function qualityNote({ parts }: Pick<CraftRecipe, "parts">): { text: string; refused: boolean } | null {
  const least = Math.max(...parts.map((part) => Math.min(...part.materials.map((material) => material.least))));
  if (least > 1) return { text: `QUALITY ${least} OR MORE: MINE GOOD ROCKS FOR IT`, refused: true };
  if (least === 1) return { text: "QUALITY 1 OR MORE: MATERIALS BOUGHT AT A TERMINAL (QUALITY 0) ARE REFUSED", refused: true };
  return parts.some((part) => part.effects.length) ? { text: "Bought materials (quality 0) are accepted here, but give the worst result.", refused: false } : null;
}

// --- a file of scmdb.net --------------------------------------------------------------------------------------------

/** The lines of a CSV, quotes and line breaks in them included. */
function csvRows(source: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let at = 0; at < source.length; at++) {
    const char = source[at];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[at + 1] === '"') row[row.length - 1] += source[++at];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else if (char !== "\r") row[row.length - 1] += char;
  }
  return rows.filter((row) => row.some((cell) => cell.trim()));
}

/** One blueprint owned: its names, the one of the game first when the file tells them apart. */
type Exported = string[];

/** The blueprints a file of scmdb.net says are owned: the CSV of its Fabricator, or EXPORT JSON of a profile. */
export function readScmdbFile(name: string, content: string): Exported[] {
  if (/(ptu|eptu|tech-?preview)/i.test(name)) throw new Error("This file is not about the LIVE game. Export your LIVE blueprints.");
  const source = content.replace(/^\ufeff/, "").trim();
  if (source.startsWith("{") || source.startsWith("[")) {
    let data: unknown;
    try {
      data = JSON.parse(source);
    } catch {
      throw new Error("This file is damaged: export it again.");
    }
    if (!isObject(data) || !Array.isArray(data.blueprints)) throw new Error("This file holds no blueprint. On scmdb.net, use EXPORT JSON in your profile.");
    return objects(data.blueprints).flatMap((one) => (one.completed === true && text(one.name) ? [[text(one.name)!]] : []));
  }
  const [head = [], ...rows] = csvRows(source);
  const column = (title: string) => head.findIndex((cell) => cell.trim().toLowerCase() === title);
  const [own, plain, game] = [column("owned"), column("name"), column("in-game name")];
  if (own < 0 || plain < 0) throw new Error("This is not a file of scmdb.net this app can read.");
  return rows
    .filter((row) => /^(yes|true|1)$/i.test((row[own] ?? "").trim()))
    .map((row) => [game < 0 ? null : text(row[game]), text(row[plain])].filter((one) => one !== null))
    .filter((names) => names.length > 0);
}

export type ImportPlan = {
  owned: number;
  /** Known to the game and new in the app, as the game writes them. */
  added: string[];
  /** The app had them already. */
  known: number;
  /** Not in the game's files: left out. */
  unknown: string[];
};

/** What importing would add. `game`: the game's names; `have`: the keys of those the app knows are owned. */
export function planImport(exported: readonly Exported[], game: Iterable<string>, have: ReadonlySet<string>): ImportPlan {
  const names = new Map([...game].map((name) => [blueprintKey(name), name]));
  const plan: ImportPlan = { owned: 0, added: [], known: 0, unknown: [] };
  const seen = new Set<string>();
  for (const spellings of exported) {
    const key = spellings.map(blueprintKey).find((one) => names.has(one)) ?? blueprintKey(spellings[0]);
    if (seen.has(key)) continue;
    seen.add(key);
    plan.owned += 1;
    if (!names.has(key)) plan.unknown.push(spellings[0]);
    else if (have.has(key)) plan.known += 1;
    else plan.added.push(names.get(key)!);
  }
  return plan;
}
