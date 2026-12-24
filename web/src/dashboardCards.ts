/** The DASHBOARD's cards (names, smallest sizes, looks) and its ready-made layouts. */

import type { DashboardStyleId } from "./dashboardStyle";
import type { DashboardView } from "./dashboardViews";
import { FOOT_CARDS } from "./dashboardViews.ts";
import { clampItem, hasOverlap, isGridItem, type GridItem, type GridLimits } from "./gridLayout.ts";

export type CardLook = {
  /** Saved with the card; null for the first look, which is not saved. */
  id: string | null;
  name: string;
};

export type CardDefinition = GridLimits & {
  title: string;
  /** Ways to draw it, the usual one first. Keep in step with LOOKS in settings.rs. */
  looks?: readonly CardLook[];
  /** One value in big. */
  number?: true;
  /** The size it is added with, when no default layout gives one. */
  size?: { w: number; h: number };
};

const NUMBER = { minW: 1, minH: 3, number: true, size: { w: 2, h: 4 } } as const;

export const CARD_CATALOG: Readonly<Record<string, CardDefinition>> = {
  flight: { title: "FLIGHT & INSTRUMENTS", minW: 4, minH: 7, looks: [{ id: null, name: "DIAL" }, { id: "number", name: "NUMBER" }] },
  ship: { title: "SHIP & SYSTEMS", minW: 5, minH: 8 },
  shields: { title: "SHIELDS", minW: 3, minH: 6 },
  ship_shields: { title: "SHIP & SHIELDS", minW: 2, minH: 7, size: { w: 4, h: 15 }, looks: [{ id: null, name: "SHIELDS" }, { id: "ship", name: "SHIP ONLY" }, { id: "strip", name: "NAME BELOW" }] },
  landing_gear: { title: "GEAR & VTOL", minW: 2, minH: 5 },
  fuel: { title: "FUEL", minW: 2, minH: 6, looks: [{ id: null, name: "COLUMNS" }, { id: "bars", name: "BARS" }] },
  power: { title: "POWER", minW: 2, minH: 6 },
  weapons: { title: "WEAPONS", minW: 3, minH: 6, looks: [{ id: null, name: "FULL" }, { id: "compact", name: "COMPACT" }] },
  vitals: { title: "PILOT STATUS", minW: 2, minH: 5, looks: [{ id: null, name: "RINGS" }, { id: "bars", name: "BARS" }] },
  environment: { title: "ENVIRONMENT", minW: 2, minH: 3 },
  flight_settings: { title: "FLIGHT SETTINGS", minW: 3, minH: 3 },
  systems: { title: "SYSTEMS", minW: 2, minH: 3, size: { w: 5, h: 5 } },
  session: { title: "MY SESSION", minW: 2, minH: 3, size: { w: 2, h: 5 } },
  events: { title: "ACTIVITY", minW: 2, minH: 4 },
  missions: { title: "MISSIONS", minW: 2, minH: 5 },
  map: { title: "MAP", minW: 2, minH: 5, size: { w: 4, h: 12 }, looks: [{ id: null, name: "SYSTEM" }, { id: "near", name: "NEAR ME" }] },
  foot_status: { title: "ON FOOT STATUS", minW: 3, minH: 5 },
  force_feedback: { title: "FORCE FEEDBACK", minW: 2, minH: 3 },
  turret: { title: "TURRET", minW: 2, minH: 3 },
  other: { title: "OTHER DATA", minW: 2, minH: 3 },
  speed: { title: "SPEED", ...NUMBER },
  ground: { title: "GROUND", ...NUMBER },
  g_force: { title: "G-FORCE", ...NUMBER },
  heading: { title: "HEADING", ...NUMBER },
  flight_band: { title: "FLIGHT", minW: 6, minH: 3, size: { w: 12, h: 4 } },
  now: { title: "NOW", minW: 2, minH: 6, size: { w: 3, h: 8 } },
  systems_power: { title: "SYSTEMS & POWER", minW: 3, minH: 5, size: { w: 5, h: 7 } },
  pilot_air: { title: "PILOT & AIR", minW: 3, minH: 6, size: { w: 4, h: 8 } },
  body: { title: "YOU", minW: 3, minH: 9, size: { w: 5, h: 15 } },
  trade: { title: "TRADE", minW: 2, minH: 5, size: { w: 3, h: 13 } }
};

/** A layout as it is saved: the cards, and whether their rows share the height of the window (FIT TO WINDOW). */
export type Layout = { grid: GridItem[]; fit: boolean };

const cards = (...rows: [id: string, x: number, y: number, w: number, h: number, look?: string][]): GridItem[] =>
  rows.map(([id, x, y, w, h, look]) => (look ? { id, x, y, w, h, look } : { id, x, y, w, h }));

/** Every card, as before 2.1.0. Layouts saved as an order of cards (before 0.1) still take their sizes here. */
export const CLASSIC_GRID: readonly GridItem[] = cards(
  ["flight", 0, 0, 6, 10],
  ["ship", 6, 0, 6, 10],
  ["shields", 0, 10, 3, 9],
  ["landing_gear", 3, 10, 3, 9],
  ["fuel", 6, 10, 3, 9],
  ["power", 9, 10, 3, 9],
  ["weapons", 0, 19, 6, 11],
  ["vitals", 6, 19, 3, 11],
  ["environment", 9, 19, 3, 11],
  ["flight_settings", 0, 30, 6, 8],
  ["events", 6, 30, 3, 10],
  ["force_feedback", 9, 30, 3, 10],
  ["turret", 0, 38, 3, 8],
  ["other", 3, 40, 9, 8],
  ["missions", 0, 48, 6, 10]
);

/** STANDARD comes first: what a player who saved nothing sees. */
export const PRESETS: Readonly<Record<DashboardView, Readonly<Record<string, Layout>>>> = {
  ship: {
    STANDARD: {
      fit: true,
      grid: cards(
        ["flight", 0, 0, 4, 10],
        ["ship_shields", 4, 0, 4, 18],
        ["weapons", 8, 0, 4, 9],
        ["fuel", 0, 10, 2, 8],
        ["power", 2, 10, 2, 8],
        ["vitals", 8, 9, 2, 9],
        ["environment", 10, 9, 2, 9],
        ["systems", 0, 18, 5, 5],
        ["landing_gear", 5, 18, 3, 5],
        ["missions", 8, 18, 2, 5],
        ["session", 10, 18, 2, 5]
      )
    },
    COMBAT: {
      fit: true,
      grid: cards(
        ["speed", 0, 0, 3, 6],
        ["ship_shields", 3, 0, 6, 18],
        ["weapons", 9, 0, 3, 11],
        ["g_force", 0, 6, 3, 5],
        ["fuel", 0, 11, 3, 7, "bars"],
        ["vitals", 9, 11, 3, 7],
        ["systems", 0, 18, 12, 3]
      )
    },
    MINIMAL: {
      fit: true,
      grid: cards(
        ["speed", 0, 0, 3, 6],
        ["ship_shields", 3, 0, 6, 18],
        ["systems", 9, 0, 3, 12],
        ["ground", 0, 6, 3, 6],
        ["fuel", 0, 12, 3, 6, "bars"],
        ["missions", 9, 12, 3, 6]
      )
    },
    CLASSIC: { fit: false, grid: [...CLASSIC_GRID] }
  },
  // Only what matters out of a seat (FOOT_CARDS). ON FOOT STATUS says all PILOT STATUS does.
  foot: {
    STANDARD: {
      fit: false,
      grid: cards(["foot_status", 0, 0, 6, 9], ["environment", 6, 0, 6, 9], ["missions", 0, 9, 6, 10], ["events", 6, 9, 6, 10])
    }
  }
};

/** BRIDGE's (STYLE): the flight in a band, what matters now, the ship in the middle. */
const BRIDGE_PRESETS: typeof PRESETS = {
  ship: {
    STANDARD: {
      fit: true,
      grid: cards(
        ["flight_band", 0, 0, 12, 4],
        ["now", 0, 4, 3, 7],
        ["map", 0, 11, 3, 7],
        ["ship_shields", 3, 4, 5, 14, "strip"],
        ["weapons", 8, 4, 4, 7, "compact"],
        ["pilot_air", 8, 11, 4, 7],
        ["systems_power", 0, 18, 4, 6],
        ["landing_gear", 4, 18, 2, 6],
        ["fuel", 6, 18, 2, 6],
        ["missions", 8, 18, 2, 6],
        ["session", 10, 18, 2, 6]
      )
    }
  },
  foot: {
    STANDARD: {
      fit: true,
      grid: cards(["body", 0, 0, 5, 15], ["map", 5, 0, 7, 15], ["environment", 0, 15, 4, 7], ["missions", 4, 15, 4, 7], ["events", 8, 15, 4, 7])
    }
  }
};

/** The ready-made layouts a style offers, STANDARD first. */
export function presetsFor(style: DashboardStyleId): typeof PRESETS {
  return style === "bridge" ? BRIDGE_PRESETS : PRESETS;
}

const copy = ({ grid, fit }: Layout): Layout => ({ grid: grid.map((item) => ({ ...item })), fit });

export function presetLayout(view: DashboardView, name = "STANDARD", style: DashboardStyleId = "original"): Layout {
  return copy(presetsFor(style)[view][name]);
}

/** Cards a view may show: every card on SHIP, FOOT_CARDS on ON FOOT. */
export function cardsFor(view: DashboardView): readonly string[] {
  return view === "foot" ? FOOT_CARDS : Object.keys(CARD_CATALOG);
}

/** The size a card is added with: its place in a default layout of this view, else its own. */
export function addedSize(card: string, view: DashboardView): { w: number; h: number } {
  const { size, minW, minH } = CARD_CATALOG[card];
  const usual = PRESETS[view].STANDARD.grid.find((item) => view === "foot" && item.id === card);
  return usual ?? size ?? CLASSIC_GRID.find((item) => item.id === card) ?? { w: minW, h: minH };
}

/** A text to compare two layouts: the same cards at the same places, in any order. */
function signature({ grid, fit }: Layout): string {
  const rows = grid.map(({ id, x, y, w, h, look, title }) => [id, x, y, w, h, look ?? "", title === false].join());
  return `${fit}|${rows.sort().join("|")}`;
}

export function sameLayout(left: Layout, right: Layout): boolean {
  return signature(left) === signature(right);
}

/** The preset shown now (MINE is the player's own), or null once the player changed something. */
export function presetShown(view: DashboardView, shown: Layout, mine: Layout | null, style: DashboardStyleId = "original"): string | null {
  if (mine && sameLayout(shown, mine)) return "MINE";
  const presets = presetsFor(style)[view];
  return Object.keys(presets).find((name) => sameLayout(shown, presets[name])) ?? null;
}

/** Looks and titles a card can have; anything else in a saved card is left out. */
export function cleanCard(item: GridItem): GridItem {
  const { id, x, y, w, h } = item;
  const clean: GridItem = { id, x, y, w, h };
  if (item.look && CARD_CATALOG[id]?.looks?.some((look) => look.id === item.look)) clean.look = item.look;
  if (item.title === false) clean.title = false;
  return clean;
}

/** Files to share (EXPORT, IMPORT in EDIT LAYOUT). Same as LAYOUT_FORMAT in settings.rs. */
export const LAYOUT_FORMAT = "citizen-telemetry-dashboard-layout";
export const MAX_LAYOUT_BYTES = 1024 * 1024;

/** The layout in a file, for the view shown; the error says what is wrong, or what the file is instead. */
export function readLayoutFile(text: string, view: DashboardView): { layout: Layout } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  const file = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  if (file.format === "citizen-telemetry-cockpit-panel") return { error: "THIS FILE IS A COCKPIT PANEL: COCKPIT → + PANEL" };
  if (file.format === "citizen-telemetry-cockpit-templates") return { error: "THIS FILE IS A TEMPLATE PACK: COCKPIT → INSERT → MINE" };
  if (file.format === "citizen-telemetry-hud") return { error: "THIS FILE IS A HUD: HUDS → + NEW HUD" };
  if (file.format !== LAYOUT_FORMAT) return { error: "THIS FILE IS NOT A DASHBOARD LAYOUT" };
  const newer = { error: "MADE BY A NEWER VERSION: UPDATE THE APP FIRST" };
  if (file.version !== 1) return newer;
  if (file.view !== "ship" && file.view !== "foot") return { error: "THIS FILE IS DAMAGED" };
  if (file.view !== view) {
    return { error: `THIS LAYOUT IS FOR ${file.view === "foot" ? "ON FOOT" : "SHIP"}: PRESS DONE, SHOW THAT VIEW, THEN IMPORT IT` };
  }
  const items: unknown[] = Array.isArray(file.cards) ? file.cards : [];
  if (items.length === 0 || !items.every(isGridItem)) return { error: "THIS FILE IS DAMAGED" };
  if (items.some((item) => !cardsFor(view).includes(item.id))) return newer;
  const grid = items.map((item) => cleanCard(clampItem(item, CARD_CATALOG)));
  if (new Set(grid.map((item) => item.id)).size < grid.length || hasOverlap(grid)) return { error: "THIS FILE IS DAMAGED" };
  return { layout: { grid, fit: file.fit === true } };
}

/** The card with another look (null: its usual one) or its title shown or not. */
export function shapeCard(item: GridItem, change: { look?: string | null; title?: boolean }): GridItem {
  const { look, title, ...place } = item;
  const nextLook = change.look === undefined ? look : change.look;
  const hidden = change.title === undefined ? title === false : !change.title;
  return { ...place, ...(nextLook ? { look: nextLook } : {}), ...(hidden ? { title: false as const } : {}) };
}
