/**
 * Dashboard cards the cockpit can show as widgets ("card" type). Data only, shared by the
 * DASHBOARD tab and the cockpit, so both draw the same thing.
 */

import type { FuelEstimate } from "./fuel";
import type { Injury } from "./injuries";
import type { MissionsState } from "./missions";
import type { ItemNames } from "./weapons";
import type { SessionSummary } from "./logbook";
import type { ShipSpecs } from "./shipSpecs";
import type { Here } from "./whereabouts";

/** Same list as CARDS in controls.py (checked by the tests). */
export type CardName =
  | "ship-systems"
  | "gear-vtol"
  | "flight"
  | "ship"
  | "shields"
  | "fuel"
  | "power"
  | "weapons"
  | "vitals"
  | "environment"
  | "flight-settings"
  | "events"
  | "missions"
  | "foot-status"
  | "ship-shields"
  | "map"
  | "map-near"
  | "hud-shields"
  | "hud-weapons"
  | "hud-vitals"
  | "hud-quantum"
  | "hud-mission";
export const CARDS: readonly CardName[] = [
  "ship-systems",
  "gear-vtol",
  "flight",
  "ship",
  "shields",
  "fuel",
  "power",
  "weapons",
  "vitals",
  "environment",
  "flight-settings",
  "events",
  "missions",
  "foot-status",
  "ship-shields",
  "map",
  "map-near",
  "hud-shields",
  "hud-weapons",
  "hud-vitals",
  "hud-quantum",
  "hud-mission"
];

/**
 * The instruments of the player's own dashboards (DASHBOARD → DASHBOARDS, dashboards/Instrument.svelte): cards too, for
 * these pages only. Same list as INSTRUMENTS in dashboards.rs.
 */
export const INSTRUMENTS = [
  "dash-jet-screen",
  "dash-jet-lamps",
  "dash-jet-ufc",
  "dash-jet-advisory",
  "dash-jet-ifei",
  "dash-sc-screen",
  "dash-sc-disc",
  "dash-sc-core",
  "dash-sc-gauge",
  "dash-sc-tape",
  "dash-sc-lamps",
  "dash-sc-keys",
  "dash-place",
  "dash-heading",
  "dash-speed",
  "dash-ground",
  "dash-tactical",
  "dash-ring",
  "dash-sides",
  "dash-guns",
  "dash-g",
  "dash-warnings",
  "dash-energy",
  "dash-route",
  "dash-mission",
  "dash-vitals",
  "dash-air",
  "dash-body",
  "dash-title",
  "dash-vsi",
  "dash-money",
  "dash-clock",
  "dash-numbers",
  "dash-strip"
] as const;
export type InstrumentName = (typeof INSTRUMENTS)[number];
export const isInstrument = (card: string | null | undefined): card is InstrumentName => (INSTRUMENTS as readonly unknown[]).includes(card);

/** Made for the HUDs: they fill their widget, in their own look, and only show (cards/HudCard.svelte). */
export const isHudCard = (card: string | null | undefined): boolean => card?.startsWith("hud-") ?? false;

/**
 * What some cards need besides the game's values, worked out by the app (App.svelte) and handed
 * to every card through a Svelte context (CockpitTab sets it, CardFace reads it).
 */
export const CARD_DATA = "cockpit-card-data";
export type CardData = {
  /** The stream is live (not standby). */
  live: boolean;
  /** Time left, and how far the quantum tank goes (fuel.ts). */
  fuelEstimate: FuelEstimate;
  /** The player allows ship pictures, and when the picture cache was last cleared. */
  shipImages: boolean;
  shipImagesCleared: number;
  /** Ship flown now (class name), for the countermeasure peaks of the WEAPONS card. */
  ship: string | null;
  /** Missions read from the game's Game.log, for the MISSIONS card. */
  missions: MissionsState;
  /** Injuries the same log announced, for the ON FOOT STATUS card. */
  injuries: Injury[];
  /** The game's own ship and weapon names (SHIP and WEAPONS cards). */
  itemNames: ItemNames;
  /** The flown ship's own specs (SHIP, FLIGHT and FUEL cards). */
  shipSpecs: ShipSpecs | null;
  /** Where the player is, and how many are in their party (null: none), for the MAP cards. */
  here: Here;
  /** Its place is made up (a picture of a dashboard): nothing may remember it. */
  sample?: boolean;
  members: number | null;
  /** The session being played, from the LOGBOOK. */
  session: SessionSummary | null;
};
export const NO_CARD_DATA: CardData = {
  live: false,
  fuelEstimate: { hydrogenMinutes: null, hydrogen: null, range: null },
  shipImages: false,
  shipImagesCleared: 0,
  ship: null,
  // Same as NO_MISSIONS in missions.ts (a .ts module here may only import types).
  missions: { available: false, branch: null, gameClosed: false, trackedId: null, trackedBy: "log", missions: [], received: [], wantedLeft: 0 },
  injuries: [],
  itemNames: {},
  shipSpecs: null,
  here: {},
  members: null,
  session: null
};

/**
 * Narrowest width in pixels a DASHBOARD card can be laid out at and still read well. In the
 * cockpit a card is laid out at the widget's width; a narrower or shorter widget scales the whole
 * card down to fit (CardFace) instead of cutting it off. Only the DASHBOARD's own cards do this;
 * SHIP SYSTEMS and GEAR & VTOL fill the widget.
 */
export const CARD_LAYOUT_WIDTH: Partial<Record<CardName, number>> = {
  flight: 380,
  ship: 420,
  shields: 200,
  fuel: 200,
  power: 260,
  weapons: 380,
  vitals: 300,
  environment: 240,
  "flight-settings": 340,
  events: 240,
  missions: 280,
  "foot-status": 300,
  "ship-shields": 260,
  map: 200,
  "map-near": 200
};

/**
 * The system tiles of the SHIP & SYSTEMS card. In the cockpit, a tile is a zone when the widget
 * has an action whose id is the tile's code in lower case ("pwr").
 */
export const SYSTEM_INDICATORS = [
  { path: "vehicle.state.annunciators.pwr", code: "PWR", label: "POWER" },
  { path: "vehicle.state.annunciators.wpn", code: "WPN", label: "WEAPONS" },
  { path: "vehicle.state.annunciators.thr", code: "THR", label: "THRUST" },
  { path: "vehicle.state.annunciators.shld", code: "SHLD", label: "SHIELDS" },
  { path: "vehicle.state.annunciators.cool", code: "COOL", label: "COOLING" },
  { path: "vehicle.state.annunciators.qdrv", code: "QDRV", label: "QUANTUM" },
  { path: "vehicle.state.annunciators.radr", code: "RADR", label: "RADAR" },
  { path: "vehicle.state.annunciators.prox", code: "PROX", label: "PROX." },
  { path: "vehicle.state.annunciators.hit", code: "HIT", label: "IMPACT" },
  { path: "vehicle.state.annunciators.misl", code: "MISL", label: "MISSILE" }
] as const;

export const zoneIdOf = (code: string) => code.toLowerCase();

/** The parts of the GEAR & VTOL card that can be zones: the gear half and the VTOL half. */
export const GEAR_VTOL_ZONES = [
  { id: "gear", label: "LANDING GEAR" },
  { id: "vtol", label: "VTOL" }
] as const;

/** The countermeasure counters of the WEAPONS card. */
export const WEAPONS_ZONES = [
  { id: "decoy", label: "DECOYS" },
  { id: "noise", label: "NOISE" }
] as const;

/** The three big tiles of the FLIGHT SETTINGS card, by the IFCS setting they show. */
export const FLIGHT_SETTINGS_ZONES = [
  { id: "coupled", label: "FLIGHT MODE", setting: "ifcs_coupled" },
  { id: "g-safe", label: "G-SAFE", setting: "ifcs_g_safe" },
  { id: "cruise", label: "CRUISE", setting: "ifcs_cruise_mode" }
] as const;

/**
 * The parts of each card that can be zones, in the order the editor lists them. A card with none
 * only shows the game's values.
 */
export const CARD_ZONE_LIST: Record<CardName, readonly { id: string; label: string }[]> & Partial<Record<InstrumentName, undefined>> = {
  "ship-systems": SYSTEM_INDICATORS.map((indicator) => ({ id: zoneIdOf(indicator.code), label: indicator.label })),
  "gear-vtol": GEAR_VTOL_ZONES,
  flight: [],
  ship: [],
  shields: [],
  fuel: [],
  power: [],
  weapons: WEAPONS_ZONES,
  vitals: [],
  environment: [],
  "flight-settings": FLIGHT_SETTINGS_ZONES.map(({ id, label }) => ({ id, label })),
  events: [],
  missions: [],
  "foot-status": [],
  "ship-shields": [],
  map: [],
  "map-near": [],
  "hud-shields": [],
  "hud-weapons": [],
  "hud-vitals": [],
  "hud-quantum": [],
  "hud-mission": []
};

/** Zone ids each card can have (an action with another id is never drawn). */
export const CARD_ZONES = Object.fromEntries(
  CARDS.map((card) => [card, CARD_ZONE_LIST[card].map((zone) => zone.id)])
) as unknown as Record<CardName, readonly string[]>;
