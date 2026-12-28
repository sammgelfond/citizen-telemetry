/**
 * HUDs: see-through windows over the game (hud_layouts.py, hud_windows.py). Each one is a
 * one-page cockpit panel of displays, cards and decorations on the 48×27 grid, with its window:
 * size in CSS pixels, background, opacity, shown or not. Data only (Node tests load this file).
 */
import type { BoundKey, CockpitButton } from "./cockpit";

export const HUD_BACKGROUNDS = ["none", "glass", "solid"] as const;
export type HudBackground = (typeof HUD_BACKGROUNDS)[number];
/** Same as HUD_GRID in hud_layouts.py. */
export const HUD_GRID = { columns: 48, rows: 27 } as const;

/** When a HUD shows over the game (same as SHOW_WHEN in hud_layouts.py). */
export const HUD_SHOW = ["always", "ship", "foot", "value"] as const;
export type HudShowWhen = (typeof HUD_SHOW)[number];
/** `field` and `equals` only for "value": shown while it is on, or equal to `equals` when set. */
export type HudShow = { when: HudShowWhen; field: string | null; equals: string | null };
export const SHOW_ALWAYS: HudShow = { when: "always", field: null, equals: null };
const LOCOMOTION = "actor.state.locomotion";
const OUT_OF_A_SEAT = ["ACTOR_LOCOMOTION_STATE_ON_FOOT", "ACTOR_LOCOMOTION_STATE_EVA"];

export type Hud = {
  id: string;
  name: string;
  shown: boolean;
  width: number;
  height: number;
  background: HudBackground;
  opacity: number;
  x: number | null;
  y: number | null;
  theme: string;
  show: HudShow;
  buttons: CockpitButton[];
};

/**
 * The state's `hudWindows`: whether this app can open them, which are open, MOVE HUDS, every HUD
 * hidden for now (`off`, the HUD key), and that key (null: none) with why Windows refused it.
 */
export type HudWindowsState = {
  available: boolean;
  open: string[];
  moving: boolean;
  off: boolean;
  toggleKey: BoundKey | null;
  toggleKeyProblem: string | null;
};

export const NO_HUD_WINDOWS: HudWindowsState = { available: false, open: [], moving: false, off: false, toggleKey: null, toggleKeyProblem: null };

/** `?hud=hud-flight` means this window is that HUD; anything else is not a HUD window. */
export function hudIdFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get("hud");
  return value && /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : null;
}

function isHud(raw: unknown): raw is Hud {
  if (typeof raw !== "object" || raw === null) return false;
  const hud = raw as Record<string, unknown>;
  return (
    typeof hud.id === "string" &&
    typeof hud.name === "string" &&
    typeof hud.shown === "boolean" &&
    typeof hud.width === "number" &&
    typeof hud.height === "number" &&
    (HUD_BACKGROUNDS as readonly unknown[]).includes(hud.background) &&
    typeof hud.opacity === "number" &&
    typeof hud.theme === "string" &&
    Array.isArray(hud.buttons)
  );
}

/** The HUDs from GET /api/huds (the server checked them already; this only drops what is not one). */
export function parseHuds(raw: unknown): Hud[] {
  const list = (raw as { huds?: unknown } | null)?.huds;
  return Array.isArray(list) ? list.filter(isHud).map((hud) => ({ ...hud, show: parseShow((hud as { show?: unknown }).show) })) : [];
}

function parseShow(raw: unknown): HudShow {
  if (typeof raw !== "object" || raw === null) return SHOW_ALWAYS;
  const { when, field, equals } = raw as Record<string, unknown>;
  if (!(HUD_SHOW as readonly unknown[]).includes(when)) return SHOW_ALWAYS;
  if (when !== "value") return { when: when as HudShowWhen, field: null, equals: null };
  return typeof field === "string" && field ? { when, field, equals: typeof equals === "string" && equals ? equals : null } : SHOW_ALWAYS;
}

/**
 * Whether the HUD shows now. A value the game does not send (no stream yet, or this game version
 * lacks it) shows it: the player then sees it waiting rather than wonder where it went. But out of
 * a seat no ship is sent at all: a HUD that follows one of its values goes.
 */
export function hudVisible(show: HudShow, values: Record<string, unknown>): boolean {
  if (show.when === "always") return true;
  if (show.when === "ship" || show.when === "foot") {
    const state = values[LOCOMOTION];
    if (state === "ACTOR_LOCOMOTION_STATE_SEATED") return show.when === "ship";
    if (OUT_OF_A_SEAT.includes(String(state))) return show.when === "foot";
    return true;
  }
  const value = show.field ? values[show.field] : undefined;
  if (value === undefined || value === null) return !(show.field?.startsWith("vehicle.") && OUT_OF_A_SEAT.includes(String(values[LOCOMOTION])));
  if (show.equals !== null) return String(value) === show.equals;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0 && Math.abs(value) < 1e30;
  return value !== "" && !String(value).endsWith("_UNSPECIFIED");
}

/** The condition in a few words, for the HUD's card ("" when it always shows). */
export function showText(
  show: HudShow,
  label: (field: string) => string = (field) => field.split(".").pop() ?? field,
  valueText: (value: string) => string = (value) => value
): string {
  if (show.when === "ship") return "in a ship";
  if (show.when === "foot") return "on foot";
  if (show.when === "value" && show.field) {
    return show.equals ? `when ${label(show.field)} is ${valueText(show.equals)}` : `when ${label(show.field)} is on`;
  }
  return "";
}

export function parseHudWindows(raw: unknown): HudWindowsState {
  if (typeof raw !== "object" || raw === null) return NO_HUD_WINDOWS;
  const { available, open, moving, off, toggleKey, toggleKeyProblem } = raw as Record<string, unknown>;
  const key = toggleKey as BoundKey | null;
  return {
    available: available === true,
    open: Array.isArray(open) ? open.filter((id): id is string => typeof id === "string") : [],
    moving: moving === true,
    off: off === true,
    toggleKey: typeof key === "object" && key !== null && typeof key.code === "string" ? key : null,
    toggleKeyProblem: typeof toggleKeyProblem === "string" ? toggleKeyProblem : null
  };
}

/** A value as a HUD shows it: short, since a HUD is small ("—" when the game sends nothing). */
export function formatHudValue(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "boolean") return value ? "ON" : "OFF";
  if (typeof value === "number") {
    // The game's "no value" float (about 3.4e38), sent for altitude and air density in space.
    if (!Number.isFinite(value) || Math.abs(value) >= 1e30) return "—";
    return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(value);
  }
  return String(value);
}

/** Where each widget sits: CSS grid-area on the HUD's 48×27 grid; null when it has no place. */
export function hudArea(button: Pick<CockpitButton, "pos">): string | null {
  const pos = button.pos;
  if (!pos) return null;
  return `${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`;
}

/** Most HUDs: same as MAX_HUDS in hud_layouts.py. */
export const MAX_HUDS = 8;
/** HUD files (EXPORT, then + NEW HUD → IMPORT FILE): same as hud_layouts.py. */
export const HUD_PACK_FORMAT = "citizen-telemetry-hud";
export const MAX_HUD_FILE_BYTES = 48 * 1024 * 1024;
/** Longest HUD name (MAX_TEXT_LENGTH in controls.py). */
export const MAX_NAME = 40;
/** Window size limits in CSS pixels and the faintest opacity: same as hud_layouts.py. */
export const MIN_HUD_SIZE = { width: 80, height: 40 } as const;
export const MAX_HUD_SIZE = { width: 3840, height: 2160 } as const;
export const MIN_OPACITY = 30;
/** Widget types a HUD may hold: it only shows (same as HUD_WIDGET_TYPES in hud_layouts.py). */
export const HUD_WIDGET_TYPES = ["display", "card", "decor"] as const;

/** A widget of a ready-made HUD: an INSERT template (templates.ts) at a place on the 48×27 grid. */
type PresetWidget = { template: string; x: number; y: number; w: number; h: number; /** Instead of the template's name. */ label?: string };
/**
 * `kind`: "shape" (EMPTY, to fill at will) or "activity" (one moment of play, with its SHOW rule
 * already set and a `hint` for the button). A missing `show` means always.
 */
export type HudPreset = {
  id: string;
  name: string;
  kind: "shape" | "activity";
  hint?: string;
  width: number;
  height: number;
  background: HudBackground;
  show?: HudShow;
  widgets: PresetWidget[];
};

const IN_A_SHIP: HudShow = { when: "ship", field: null, equals: null };

/** + NEW HUD starting points, all in the CLEAR theme; every one opens in the HUD editor to be changed at will. */
export const HUD_PRESETS: readonly HudPreset[] = [
  { id: "empty", name: "NEW HUD", kind: "shape", width: 400, height: 120, background: "glass", widgets: [] },
  {
    id: "flight",
    name: "FLIGHT HUD",
    kind: "activity",
    hint: "Speed, altitude, G-force and both fuels in one line. Shows in a ship.",
    width: 560,
    height: 84,
    background: "glass",
    show: IN_A_SHIP,
    widgets: [
      { template: "strip-flight", x: 0, y: 0, w: 48, h: 8 },
      { template: "speed", x: 0, y: 8, w: 11, h: 19 },
      { template: "altitude", x: 11, y: 8, w: 12, h: 19 },
      { template: "g-number", x: 23, y: 8, w: 8, h: 19 },
      { template: "hydrogen-blocks", x: 31, y: 8, w: 17, h: 10 },
      { template: "quantum-blocks", x: 31, y: 18, w: 17, h: 9 }
    ]
  },
  {
    id: "combat",
    name: "COMBAT HUD",
    kind: "activity",
    hint: "The four shields around the hull, weapons ready, decoys, noise, speed and G-force. Shows in a ship.",
    width: 600,
    height: 150,
    background: "glass",
    show: IN_A_SHIP,
    widgets: [
      { template: "strip-shields", x: 0, y: 0, w: 48, h: 5 },
      { template: "hud-shields", x: 0, y: 5, w: 12, h: 22 },
      { template: "hud-weapons", x: 12, y: 5, w: 24, h: 22 },
      { template: "speed", x: 36, y: 5, w: 12, h: 11 },
      { template: "g-number", x: 36, y: 16, w: 12, h: 11 }
    ]
  },
  {
    id: "quantum",
    name: "QUANTUM HUD",
    kind: "activity",
    hint: "Where you are going, the time and distance left, and the quantum fuel. Shows during a jump.",
    width: 460,
    height: 112,
    background: "glass",
    show: { when: "value", field: "vehicle.state.quantum_travel.state", equals: "QUANTUM_TRAVEL_STATE_TRAVELING" },
    widgets: [{ template: "hud-quantum", x: 0, y: 0, w: 48, h: 27 }]
  },
  {
    id: "landing",
    name: "LANDING HUD",
    kind: "activity",
    hint: "Height above the ground in big digits, descent, speed and LANDED. Shows when the gear is down.",
    width: 430,
    height: 128,
    background: "glass",
    show: { when: "value", field: "vehicle.state.flight.state.gear", equals: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" },
    widgets: [
      { template: "strip-gear", x: 0, y: 0, w: 48, h: 5 },
      { template: "radar-altitude", label: "ABOVE GROUND", x: 0, y: 5, w: 19, h: 22 },
      { template: "descent", x: 19, y: 5, w: 16, h: 22 },
      { template: "speed", x: 35, y: 5, w: 13, h: 12 },
      { template: "landed", x: 35, y: 17, w: 13, h: 10 }
    ]
  },
  {
    id: "on-foot",
    name: "ON FOOT HUD",
    kind: "activity",
    hint: "Health, oxygen, food and water, breathable air, outside temperature and heart rate. Shows on foot and in EVA.",
    width: 330,
    height: 200,
    background: "glass",
    show: { when: "foot", field: null, equals: null },
    widgets: [
      { template: "strip-air", x: 0, y: 0, w: 48, h: 3 },
      { template: "hud-vitals", x: 0, y: 3, w: 48, h: 17 },
      { template: "outside-temp", x: 0, y: 20, w: 24, h: 7 },
      { template: "heart-rate", x: 24, y: 20, w: 24, h: 7 }
    ]
  },
  {
    id: "mission",
    name: "MISSION HUD",
    kind: "activity",
    hint: "The mission you track, its next objective and the time left. Always shown.",
    width: 350,
    height: 150,
    background: "glass",
    widgets: [{ template: "hud-mission", x: 0, y: 0, w: 48, h: 27 }]
  },
  {
    id: "map",
    name: "MAP HUD",
    kind: "activity",
    hint: "The map of the system you are in, your jump, and your party as plain dots without names. Always shown.",
    width: 420,
    height: 330,
    background: "glass",
    widgets: [{ template: "card-map", x: 0, y: 0, w: 48, h: 27 }]
  }
];

/** Every HUD and HUD widget id in use (new ones must differ from all of them). */
export function hudIds(huds: readonly Hud[]): Set<string> {
  return new Set(huds.flatMap((hud) => [hud.id, ...hud.buttons.map((button) => button.id)]));
}

export function freshId(prefix: string, taken: Set<string>): string {
  for (;;) {
    const id = `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

function blankHud(name: string, width: number, height: number, background: HudBackground, taken: Set<string>): Hud {
  return { id: freshId("hud", taken), name, shown: false, width, height, background, opacity: 100, x: null, y: null, theme: "clear", show: SHOW_ALWAYS, buttons: [] };
}

/**
 * A ready-made HUD. `make` builds a widget from an INSERT template id (fromTemplate with TEMPLATES,
 * passed in: this module cannot import them); null when the template is gone.
 */
export function hudFromPreset(preset: HudPreset, make: (template: string) => CockpitButton | null, taken: Set<string>): Hud {
  const hud = { ...blankHud(preset.name, preset.width, preset.height, preset.background, taken), show: { ...(preset.show ?? SHOW_ALWAYS) } };
  for (const { template, label, x, y, w, h } of preset.widgets) {
    const button = make(template);
    if (!button) continue;
    hud.buttons.push({ ...button, label: label ?? button.label, id: freshId("button", taken), pos: { page: 0, x, y, w, h } });
  }
  return hud;
}

/** DUPLICATE: the same HUD under new ids, hidden, not placed yet. */
export function duplicateHud(hud: Hud, taken: Set<string>): Hud {
  const name = `${hud.name.slice(0, MAX_NAME - 5)} COPY`;
  return {
    ...structuredClone(hud),
    id: freshId("hud", taken),
    name,
    shown: false,
    x: null,
    y: null,
    buttons: hud.buttons.map((button) => ({ ...structuredClone(button), id: freshId("button", taken) }))
  };
}

/** A screen of the PC: its place and size in physical pixels, and Windows' scale. */
export type Screen = { x: number; y: number; width: number; height: number; scale: number; primary: boolean };
/** Until the app says, and outside it. */
export const ANY_SCREEN: Screen = { x: 0, y: 0, width: 1920, height: 1080, scale: 1, primary: true };

/** The screens from GET /api/huds/screens, the main one first; always at least one. */
export function parseScreens(raw: unknown): Screen[] {
  const list = (raw as { screens?: unknown } | null)?.screens;
  const size = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;
  const good = (Array.isArray(list) ? list : []).filter(
    (one): one is Screen => one && Number.isFinite(one.x) && Number.isFinite(one.y) && size(one.width) && size(one.height) && size(one.scale)
  );
  return good.length ? good.map((one) => ({ ...one, primary: one.primary === true })).sort((a, b) => Number(b.primary) - Number(a.primary)) : [ANY_SCREEN];
}

type Box = { x: number; y: number; width: number; height: number };
/** Space above a HUD never moved (TOP_MARGIN in hud_windows.rs). */
const TOP_MARGIN = 32;

/** Where a HUD is: its screen (an index), and its box in physical pixels from that screen's corner. As hud_windows.rs places it. */
export function hudSpot(hud: Pick<Hud, "x" | "y" | "width" | "height">, screens: readonly Screen[]): { screen: number } & Box {
  const { x, y } = hud;
  const within = (one: Screen) => x !== null && y !== null && x + 20 >= one.x && x + 20 < one.x + one.width && y + 10 >= one.y && y + 10 < one.y + one.height;
  const found = screens.findIndex(within);
  const screen = Math.max(0, found);
  const on = screens[screen];
  const size = { width: hud.width * on.scale, height: hud.height * on.scale };
  if (found < 0 || x === null || y === null) return { screen, x: Math.max(0, (on.width - size.width) / 2), y: TOP_MARGIN, ...size };
  return { screen, x: x - on.x, y: y - on.y, ...size };
}

/**
 * A place for a new HUD on the main screen, clear of those shown: from the top, in the middle, then on the left, then
 * on the right. Null when there is no room (it then opens at the top, over the others).
 */
export function newHudPlace(hud: Pick<Hud, "width" | "height">, shown: readonly Hud[], screens: readonly Screen[]): { x: number; y: number } | null {
  const GAP = 12;
  const on = screens[0];
  const others = shown.map((one) => hudSpot(one, screens)).filter((spot) => spot.screen === 0);
  const width = hud.width * on.scale;
  const height = hud.height * on.scale;
  const free = (x: number, y: number) =>
    others.every((box) => x + width + GAP <= box.x || box.x + box.width + GAP <= x || y + height + GAP <= box.y || box.y + box.height + GAP <= y);
  for (let y = TOP_MARGIN; y + height + GAP <= on.height; y += 8) {
    for (const x of [(on.width - width) / 2, 2 * GAP, on.width - width - 2 * GAP]) {
      if (x >= 0 && free(x, y)) return { x: Math.round(on.x + x), y: Math.round(on.y + y) };
    }
  }
  return null;
}

/** A widget place on another grid: edges scaled and rounded (the HUD grid is finer than any page). */
export function scalePos(
  pos: { x: number; y: number; w: number; h: number },
  from: { columns: number; rows: number },
  to: { columns: number; rows: number } = HUD_GRID
): { page: number; x: number; y: number; w: number; h: number } {
  const across = (value: number) => Math.round((value * to.columns) / from.columns);
  const down = (value: number) => Math.round((value * to.rows) / from.rows);
  const x = across(pos.x);
  const y = down(pos.y);
  return { page: 0, x, y, w: Math.max(1, across(pos.x + pos.w) - x), h: Math.max(1, down(pos.y + pos.h) - y) };
}

/**
 * FROM A PANEL: the readings of one cockpit page (displays, cards, decorations; never a key) as a
 * HUD, same places, the page's shape (2.2:1, as the cockpit pages).
 */
export function hudFromPage(
  name: string,
  placed: readonly { button: CockpitButton; pos: { x: number; y: number; w: number; h: number } }[],
  grid: { columns: number; rows: number },
  theme: string,
  taken: Set<string>
): Hud {
  const hud = { ...blankHud(name.slice(0, MAX_NAME), 660, 300, "solid", taken), opacity: 90, theme };
  for (const { button, pos } of placed) {
    if (!showsOnly(button)) continue;
    hud.buttons.push({ ...structuredClone(button), id: freshId("button", taken), actions: [], hidden: false, locked: false, pos: scalePos(pos, grid) });
  }
  return hud;
}

/** Whether a cockpit widget can go on a HUD (it shows, never presses). */
export function showsOnly(button: Pick<CockpitButton, "type">): boolean {
  return (HUD_WIDGET_TYPES as readonly string[]).includes(button.type);
}

/** A HUD file, checked before the server checks it again; the error says what the file is instead. */
export function readHudPack(text: string): { pack: Record<string, unknown> } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This file is not a Citizen Telemetry HUD (it is not JSON)." };
  }
  if (typeof data !== "object" || data === null) return { error: "This file is not a Citizen Telemetry HUD." };
  const format = (data as { format?: unknown }).format;
  if (format === "citizen-telemetry-cockpit-panel") return { error: "This file is a cockpit panel: import it in COCKPIT → + PANEL." };
  if (format === "citizen-telemetry-cockpit-templates") return { error: "This file is a template pack: import it in INSERT → MINE." };
  if (format !== HUD_PACK_FORMAT) return { error: "This file is not a Citizen Telemetry HUD." };
  const hud = (data as { hud?: unknown }).hud;
  if (typeof hud !== "object" || hud === null) return { error: "This HUD file is damaged." };
  return { pack: data as Record<string, unknown> };
}

/** A window side typed in the editor, kept within the limits (whole pixels). */
export function clampHudSide(value: number, axis: "width" | "height"): number {
  const low = MIN_HUD_SIZE[axis];
  const high = MAX_HUD_SIZE[axis];
  return Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : low;
}

export function clampOpacity(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(MIN_OPACITY, Math.round(value))) : 100;
}

/** Why the HUD editor cannot save this HUD yet (the server would refuse it), or "" when it can. `kind`: what it is called; a dashboard is edited the same way. */
export function hudProblem(hud: Pick<Hud, "name" | "buttons"> & { show?: HudShow }, kind: "HUD" | "dashboard" = "HUD"): string {
  if (!hud.name.trim()) return `Give the ${kind} a name.`;
  if (hud.show?.when === "value" && !hud.show.field) return "Pick the value that shows the HUD, or show it ALWAYS.";
  for (const button of hud.buttons) {
    if (!showsOnly(button)) return `A ${kind} only shows values: displays, cards and decorations.`;
    if (!button.pos || button.pos.page !== 0) return `${button.label || "A widget"} has no place on the ${kind}.`;
    const { x, y, w, h } = button.pos;
    if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > HUD_GRID.columns || y + h > HUD_GRID.rows) {
      return `${button.label || "A widget"} is outside the ${kind}.`;
    }
  }
  return "";
}

/**
 * The list to save after editing one HUD: the edited one in place of the saved one (the list as
 * the server has it now, so changes made meanwhile in another window are kept). Whether it is
 * shown and where it sits stay as saved: the editor changes neither. A HUD deleted meanwhile
 * comes back at the end.
 */
export function withEditedHud(saved: readonly Hud[], edited: Hud): Hud[] {
  const current = saved.find((hud) => hud.id === edited.id);
  if (!current) return [...saved, edited];
  const merged = { ...edited, shown: current.shown, x: current.x, y: current.y };
  return saved.map((hud) => (hud.id === edited.id ? merged : hud));
}

/** A cockpit page as the INSERT sizes mean it: 8×5 cells of about 82 × 60 CSS pixels (a 660 × 300 page). */
const TEMPLATE_CELL_PX = { width: 660 / 8, height: 300 / 5 } as const;

/**
 * The cells of the HUD's 48×27 grid a new widget takes: the INSERT size (8×5 cells) at the pixel
 * size it has on a cockpit page, on this HUD's window, kept within the grid.
 */
export function hudCellsFor(size: { w: number; h: number }, hud: Pick<Hud, "width" | "height">): { w: number; h: number } {
  const across = (size.w * TEMPLATE_CELL_PX.width) / (hud.width / HUD_GRID.columns);
  const down = (size.h * TEMPLATE_CELL_PX.height) / (hud.height / HUD_GRID.rows);
  return {
    w: Math.min(HUD_GRID.columns, Math.max(1, Math.round(across))),
    h: Math.min(HUD_GRID.rows, Math.max(1, Math.round(down)))
  };
}

type Rect = { x: number; y: number; w: number; h: number };

/** The smallest a HUD widget may be: nothing on a HUD is pressed, so only readability limits it. */
export const HUD_MIN_CELLS = { w: 3, h: 3 } as const;

/**
 * Room on the HUD for a new widget that wants `want` cells: the biggest free rectangle up to that
 * size (and at least `min`), so a widget shrinks to fit rather than being refused. With `at` (the
 * pointer, in cells) it is one that covers that point if any, the closest to it otherwise; else
 * the top left first. `taken` are the other widgets (decorations excepted: they cover nothing).
 * Null when not even `min` fits anywhere.
 */
export function hudFreeRect(
  taken: readonly Rect[],
  want: { w: number; h: number },
  min: { w: number; h: number } = HUD_MIN_CELLS,
  at: { x: number; y: number } | null = null
): Rect | null {
  const { columns, rows } = HUD_GRID;
  const used = Array.from({ length: rows }, () => Array<boolean>(columns).fill(false));
  for (const { x, y, w, h } of taken) {
    for (let row = Math.max(0, y); row < Math.min(rows, y + h); row++) {
      for (let column = Math.max(0, x); column < Math.min(columns, x + w); column++) used[row][column] = true;
    }
  }
  const wantW = Math.min(columns, Math.max(1, want.w));
  const wantH = Math.min(rows, Math.max(1, want.h));
  const minW = Math.min(wantW, Math.max(1, min.w));
  const minH = Math.min(wantH, Math.max(1, min.h));
  // Free cells to the right of each cell, on its row.
  const run = used.map((line) => {
    const out = Array<number>(columns).fill(0);
    for (let column = columns - 1; column >= 0; column--) out[column] = line[column] ? 0 : 1 + (out[column + 1] ?? 0);
    return out;
  });
  const covers = (rect: Rect) => at !== null && at.x >= rect.x && at.x < rect.x + rect.w && at.y >= rect.y && at.y < rect.y + rect.h;
  const distance = (rect: Rect) => (at ? Math.hypot(rect.x + rect.w / 2 - at.x, rect.y + rect.h / 2 - at.y) : rect.y * columns + rect.x);
  let best: Rect | null = null;
  const better = (rect: Rect, than: Rect) => {
    if (at && covers(rect) !== covers(than)) return covers(rect);
    const area = rect.w * rect.h;
    const other = than.w * than.h;
    if (area !== other) return area > other;
    return distance(rect) < distance(than);
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      let width = wantW;
      for (let h = 1; h <= wantH && y + h <= rows; h++) {
        width = Math.min(width, run[y + h - 1][x]);
        if (width < minW) break;
        if (h < minH) continue;
        const rect = { x, y, w: width, h };
        if (!best || better(rect, best)) best = rect;
      }
    }
  }
  return best;
}
