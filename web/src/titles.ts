/**
 * TITLES (the HUDS tab): the name of the place reached, of the ship entered, or what the player has just earned
 * (rewardTitles.ts), a few seconds over the game, like at the start of a film's scene. Off until the player turns it on. Data and rules only: App.svelte asks for the window
 * (hud_windows.rs), TitleView.svelte draws it.
 */

import { HYDROGEN_PATH, QUANTUM_PATH, numberValue, percent } from "./dashboard.ts";
import { viewForLocomotion } from "./dashboardViews.ts";
import { locate, systemNamed } from "./partyMap.ts";
import type { ShipSpecs } from "./shipSpecs.ts";
import { shipDisplayName } from "./visuals.ts";
import { gameName, type ItemNames } from "./weapons.ts";
import type { Here } from "./whereabouts.ts";
import { hasLook, stationLook } from "./worlds.ts";

type Values = Readonly<Record<string, unknown>>;

export type TitleStyle = "cinema" | "report" | "dateline" | "picture";
export type TitleX = "left" | "center" | "right";
export type TitleY = "top" | "middle" | "low";

/** With the place each looks best in. Keep these lists in step with titles.rs (a test checks it). */
export const TITLE_STYLES: readonly { id: TitleStyle; label: string; x: TitleX; y: TitleY }[] = [
  { id: "cinema", label: "CINEMA", x: "center", y: "top" },
  { id: "report", label: "REPORT", x: "left", y: "low" },
  { id: "dateline", label: "DATELINE", x: "left", y: "low" },
  { id: "picture", label: "PICTURE", x: "left", y: "top" }
];
export const TITLE_ACROSS: readonly TitleX[] = ["left", "center", "right"];
export const TITLE_DOWN: readonly TitleY[] = ["top", "middle", "low"];
export const TITLE_SIZES = { s: 0.72, m: 1, l: 1.3 } as const;
export type TitleSize = keyof typeof TITLE_SIZES;
/** In seconds. */
export const TITLE_STAYS = [3, 5, 8] as const;
export const TITLE_INKS = [{ id: "white", label: "WHITE" }, { id: "theme", label: "MY THEME" }] as const;
export const TITLE_UNDER = [{ id: "planet", label: "PLANET & SYSTEM" }, { id: "system", label: "SYSTEM ONLY" }, { id: "nothing", label: "NOTHING" }] as const;
export const TITLE_SOUNDS = [
  { id: "off", label: "OFF" }, { id: "touch", label: "TOUCH" }, { id: "cabin", label: "CABIN" }, { id: "piano", label: "PIANO" },
  { id: "horizon", label: "HORIZON" }, { id: "impact", label: "IMPACT" }, { id: "airlock", label: "AIRLOCK" }, { id: "mine", label: "MY FILE…" }
] as const;
export type TitleSound = (typeof TITLE_SOUNDS)[number]["id"];
export const MAX_TITLE_SOUND_BYTES = 1_500_000;
/** How much of the screen's height the window takes, in hundredths, as in hud_windows.rs. */
export const TITLE_BAND = 45;

export interface TitleChoices {
  enabled: boolean;
  style: TitleStyle;
  x: TitleX;
  y: TitleY;
  size: TitleSize;
  stay: number;
  ink: (typeof TITLE_INKS)[number]["id"];
  under: (typeof TITLE_UNDER)[number]["id"];
  cities: boolean;
  stations: boolean;
  worlds: boolean;
  outposts: boolean;
  /** Whose law it is, under a place's name. */
  law: boolean;
  ships: boolean;
  /** What is low in the ship entered. */
  low: boolean;
  /** A mission completed, with its money. */
  missions: boolean;
  /** The items it gave: MG Scrip… */
  items: boolean;
  blueprints: boolean;
  sound: TitleSound;
  /** 0 to 100. */
  volume: number;
}

export const NO_TITLES: TitleChoices = {
  enabled: false, style: "cinema", x: "center", y: "top", size: "m", stay: 5, ink: "white", under: "planet",
  cities: true, stations: true, worlds: true, outposts: false, law: false, ships: true, low: true,
  missions: true, items: true, blueprints: true, sound: "touch", volume: 70
};

/** The state's `titles`, which the server has checked. */
export function parseTitles(raw: unknown): TitleChoices {
  if (typeof raw !== "object" || raw === null) return NO_TITLES;
  const found: Record<string, unknown> = { ...NO_TITLES };
  for (const [key, value] of Object.entries(raw)) if (key in found && typeof value === typeof found[key]) found[key] = value;
  return found as unknown as TitleChoices;
}

// --- what it says -----------------------------------------------------------------------------------------------

export interface Title {
  kind: "place" | "ship" | "mission" | "blueprint";
  /** A mission's: "+45,000 aUEC". */
  name: string;
  /** A place's: those around it, the nearest first. A ship's: its maker and its role. A mission's: its title. */
  around: string[];
  /** "Hydrogen 22 %", in a ship; the items a mission gave. */
  low: string[];
  law: string | null;
  /** Of the PICTURE style: a planet, a moon or a station's shape (worlds.ts), or the ship's class name. */
  picture: string | null;
}

export const isReward = (kind: Title["kind"]): boolean => kind === "mission" || kind === "blueprint";

/** The line under the name. */
export function underText({ kind, around }: Pick<Title, "kind" | "around">, { style, under }: Pick<TitleChoices, "style" | "under">): string {
  // What was earned means nothing without its line.
  if (under === "nothing" && !isReward(kind)) return "";
  const shown = kind === "place" && under === "system" ? around.slice(-1) : around;
  return shown.join(style === "dateline" ? ", " : "  ·  ");
}

/** The last line, and whether it is a warning. */
export function noteText({ kind, low, law }: Pick<Title, "kind" | "low" | "law">, choices: Pick<TitleChoices, "law" | "low">): { text: string; warning: boolean } | null {
  if (isReward(kind)) return low.length ? { text: low.join("  ·  "), warning: false } : null;
  if (kind === "ship") return choices.low && low.length ? { text: low.join("  ·  "), warning: true } : null;
  return choices.law && law ? { text: `Law: ${law}`, warning: false } : null;
}

/** The name's size and the width of its letters, spacing included, for each style, in units of a hundredth of the screen's width. */
const LETTERS: Record<TitleStyle, { size: number; wide: number; beside: number }> = {
  cinema: { size: 5.6, wide: 1, beside: 0 },
  report: { size: 4.6, wide: 0.58, beside: 2 },
  dateline: { size: 3, wide: 0.56, beside: 0 },
  picture: { size: 4, wide: 0.72, beside: 11 }
};
const MOST_WIDE = 86;

/** How much smaller a long name is written, for it to hold on one line of the screen. */
export function nameScale(name: string, style: TitleStyle, size: number): number {
  const { size: letter, wide, beside } = LETTERS[style];
  const length = [...name].length;
  return Math.min(1, 16 / length, (MOST_WIDE / size - beside) / (length * wide * letter));
}

/** One for ships, one for the rest. */
export const titleSoundUrl = (sound: TitleSound, kind: Title["kind"]): string | null => (sound === "off" || sound === "mine" ? null : `/titles/${sound}-${kind === "ship" ? "ship" : "place"}.ogg`);

// --- places -----------------------------------------------------------------------------------------------------

export type PlaceSort = "cities" | "stations" | "worlds" | "outposts";

const NEAR = "Near ";
const plain = (name: string) => name.trim().toLowerCase();
const STATION = /\b(station|harbor|gateway|transit point|shipping hub|platform)\b/;

/** `known`: what the game's own data says of it. A system counts as a world. */
export function placeSort(name: string, system: string, known: unknown = null): PlaceSort {
  const same = (other: string) => plain(other) === plain(name);
  if (systemNamed(name)) return "worlds";
  const map = systemNamed(system);
  if (map?.bodies.some((body) => body.places.some(same))) return "cities";
  if (map?.bodies.some((body) => same(body.name) || body.moons.some((moon) => same(moon.name))) || map?.belts.some((belt) => same(belt.name))) return "worlds";
  if (known === "ground") return "outposts";
  if (known === "station" || map?.stops.some((stop) => same(stop.name)) || map?.gates.some((gate) => same(gate.name)) || STATION.test(plain(name))) return "stations";
  return "outposts";
}

/** What the PICTURE style draws of it: its station, else the planet or the moon it is on. */
function placePicture(trail: readonly string[], sort: PlaceSort): string | null {
  const name = trail[trail.length - 1];
  const station = stationLook(name);
  if (sort === "stations" && !station.endsWith("cluster")) return station;
  const spot = locate(trail);
  const body = spot?.key.split("/").findLast((part) => hasLook(part));
  return body ?? null;
}

// --- when -------------------------------------------------------------------------------------------------------

/** What the watch reads of a state message. */
export interface TitleFacts {
  values: Values;
  here: Here;
  /** The state's `placeKind`, of the innermost place. */
  placeKind: unknown;
  names: ItemNames;
  specs: ShipSpecs | null;
  /** In the game's menu, or loading. */
  away: boolean;
  /** What was just earned (rewardTitles.ts): shown in turn. */
  earned?: readonly Title[];
}

/** A name that comes and goes at once is a place flown past. */
const HOLD_MS = 2000;
/** The app takes a ship's name from its seat until the game says it (frame.rs), which may be another: longer than the game takes. */
const GUESS_HOLD_MS = 8000;
/** The start of the game, or of the app: the player has not arrived, they are there. */
const CALM_MS = 8000;
/** The same place is told again only this long after it was left. */
export const TITLE_AGAIN_MS = 10 * 60_000;
/** Said later than this, a title has no meaning any more. */
const LATE_MS = 25_000;
/** Between two titles, after the first one has gone. */
const BETWEEN_MS = 1500;

export interface TitleWatch {
  /** The title to show after this frame. `busy`: an alert or a landing call speaks. */
  update(facts: TitleFacts, choices: TitleChoices, now: number, busy: boolean): Title | null;
  /** The game stopped sending: what comes next is a start. */
  reset(): void;
}

/** Follows one thing, and says when it has changed for good. */
function settling<T>(key: (value: T) => string) {
  let settled: T | null = null;
  let next: { key: string; since: number } | null = null;
  return {
    /** What it was before, once the new one has held; null while nothing changed. */
    follow(value: T, now: number, hold: number): { before: T | null } | null {
      const [mine, known] = [key(value), settled === null ? null : key(settled)];
      if (mine === known) {
        next = null;
        return null;
      }
      if (next?.key !== mine) next = { key: mine, since: now };
      if (now - next.since < hold) return null;
      const before = settled;
      settled = value;
      next = null;
      return { before };
    },
    get value(): T | null {
      return settled;
    }
  };
}

const LOW: readonly [name: string, path: string, under: number][] = [["Hydrogen", HYDROGEN_PATH, 25], ["Quantum fuel", QUANTUM_PATH, 15]];

const OTHER_CREW = ["ACTOR_CREW_ROLE_GUNNER", "ACTOR_CREW_ROLE_CREW"];

/** What is low in the ship, for its pilot: the game gives the others false zeros. */
export function lowIn(values: Values): string[] {
  if (OTHER_CREW.includes(String(values["actor.state.crew_role"]))) return [];
  const low = LOW.flatMap(([name, path, under]) => {
    const level = percent(numberValue(values[path]));
    return level !== null && level < under ? [`${name} ${Math.round(level)} %`] : [];
  });
  const hull = numberValue(values["vehicle.state.health"]);
  const level = hull !== null && hull > 0 ? percent(hull) : null; // 0: the game does not say
  return level !== null && Math.round(level) < 60 ? [...low, `Hull ${Math.round(level)} %`] : low;
}

export function shipTitle({ values, names, specs }: Pick<TitleFacts, "values" | "names" | "specs">): Title | null {
  const ship = values["vehicle.state.class_name"];
  const known = gameName(names, ship);
  const name = known?.short ?? known?.name ?? shipDisplayName(ship);
  if (!name || typeof ship !== "string") return null;
  // "Drake Marauder" without "Marauder": the maker as players say it, not "Drake Interplanetary".
  const maker = known?.short && known.name.endsWith(known.short) ? known.name.slice(0, -known.short.length).trim() : "";
  const role = specs?.ship === ship ? specs.role : null;
  return { kind: "ship", name, around: [maker, role].filter((part): part is string => !!part), low: lowIn(values), law: null, picture: /^\w{1,120}$/.test(ship) ? ship : null };
}

export function placeTitle(trail: readonly string[], sort: PlaceSort, values: Values): Title {
  const law = values["actor.state.location.jurisdiction.display_name"];
  return {
    kind: "place",
    name: trail[trail.length - 1],
    around: trail.slice(0, -1).reverse().slice(0, 3),
    low: [],
    law: typeof law === "string" && law.trim() ? law.trim() : null,
    picture: placePicture(trail, sort)
  };
}

/** The system a trail is in, even when the game does not name it. */
const systemOf = (trail: readonly string[]): string | null => systemNamed(trail[0])?.name ?? locate(trail)?.system ?? null;

/** The game says nothing of the ship, not even its name: its class comes from the seat (frame.rs). */
const guessed = (values: Values): boolean => !String(values["vehicle.state.name"] ?? "").trim();

/** The ship the player sits in, and their seat as the game names it, with its number. Both empty out of a ship. */
interface Aboard {
  ship: string;
  seat: string;
}

/** "ORIG_m60_Seat_Pilot_200000303137": the same seat with another number is that of another ship, after a respawn. */
function otherHull(before: string, seat: string): boolean {
  const [was, is] = [before, seat].map((name) => /^(.+)_(\d+)$/.exec(name));
  return !!was && !!is && was[1] === is[1] && was[2] !== is[2];
}

export function createTitleWatch(): TitleWatch {
  let places = settling<readonly string[]>((trail) => trail.join("\n"));
  let ships = settling<Aboard>(({ ship, seat }) => `${ship}\n${seat}`);
  let calm: number | null = null;
  /** The ship told from its seat alone, while the player sits in it. */
  let guess: string | null = null;
  /** The game has named the ship the player sits in. */
  let named = false;
  /** When each place was last left. */
  const left = new Map<string, number>();
  let waiting: ({ kind: "place" | "ship"; key: string; trail: readonly string[]; sort: PlaceSort; since: number } | { kind: "earned"; title: Title; since: number })[] = [];
  let free = 0;

  const known = (key: string, now: number) => now - (left.get(key) ?? -Infinity) < TITLE_AGAIN_MS;

  const watch: TitleWatch = {
    reset() {
      places = settling((trail) => trail.join("\n"));
      ships = settling(({ ship, seat }) => `${ship}\n${seat}`);
      calm = null;
      guess = null;
      named = false;
      waiting = [];
    },
    update(facts, choices, now, busy) {
      const { values, here, placeKind, away } = facts;
      if (away) {
        watch.reset();
        return null;
      }
      const trail = (here.place ?? []).map((step) => (step.startsWith(NEAR) ? step.slice(NEAR.length) : step));
      calm ??= now + CALM_MS;
      const starting = now < calm;
      const hold = starting ? 0 : HOLD_MS;

      // In a jump the names are those of what goes by.
      const jumping = here.jump?.phase === "traveling";
      const moved = trail.length && !jumping ? places.follow(trail, now, hold) : null;
      if (moved && !starting) {
        // Leaving a city for its planet is no arrival. Straight to a landing pad, the city is what counts.
        const before = moved.before ?? [];
        // The game may name a station first, and what is around it after: the player was there already.
        const inside = trail.findLastIndex((name) => before.includes(name));
        const system = systemOf(before);
        const found = trail
          .map((name, index) => ({ name, index, sort: placeSort(name, trail[0], index === trail.length - 1 ? placeKind : null) }))
          .findLast(({ name, index, sort }) => index > inside && choices[sort] && !(system && systemNamed(name)?.name === system));
        if (found && !known(found.name, now)) {
          waiting = waiting.filter((one) => one.kind !== "place");
          waiting.push({ kind: "place", key: found.name, trail: trail.slice(0, found.index + 1), sort: found.sort, since: now });
        }
      }
      if (!jumping) for (const name of places.value ?? []) left.set(name, now);

      // Seated: the game keeps the ship's name for a while after the player has left it.
      const view = viewForLocomotion(values["actor.state.locomotion"]);
      const ship = view === "ship" ? String(values["vehicle.state.class_name"] ?? "") : "";
      const unsure = !!ship && guessed(values);
      if (view === "foot") named = false;
      else if (ship && !unsure) named = true;
      // Getting up: the game stops naming the ship before it says the player stands, and the seat may tell another
      // name ("Golem" in a "Golem WWS").
      const leaving = named && unsure;
      const seat = ship ? String(values["actor.state.seat_name"] ?? "").trim() : "";
      const boarded = view && !leaving ? ships.follow({ ship, seat }, now, unsure && !starting ? GUESS_HOLD_MS : hold) : null;
      // Told each time the player sits down, and once: until they get up, only another ship counts. The same seat is
      // the same ship, whatever its name becomes, and so is the one the game names at last after its seat told it.
      const before = boarded?.before;
      const same = !!before?.ship && !otherHull(before.seat, seat) && (before.ship === ship || before.ship === guess || (!!seat && before.seat === seat));
      if (boarded) guess = unsure ? ship : null;
      if (boarded && ship && !same && !starting && choices.ships) {
        waiting = waiting.filter((one) => one.kind !== "ship");
        waiting.push({ kind: "ship", key: ship, trail: [], sort: "outposts", since: now });
      }

      for (const title of facts.earned ?? []) waiting.push({ kind: "earned", title, since: now });
      if (!choices.enabled) waiting = [];
      // Still there, and not for too long.
      waiting = waiting.filter((one) => now - one.since < LATE_MS && (one.kind === "earned" || (one.kind === "ship" ? ships.value?.ship === one.key && !leaving : !jumping && (places.value ?? []).includes(one.key))));
      const index = jumping ? waiting.findIndex((one) => one.kind === "earned") : 0;
      if (index < 0 || !waiting.length || busy || now < free) return null;
      const [next] = waiting.splice(index, 1);
      free = now + choices.stay * 1000 + BETWEEN_MS;
      if (next.kind === "earned") return next.title;
      return next.kind === "ship" ? shipTitle(facts) : placeTitle(next.trail, next.sort, values);
    }
  };
  return watch;
}
