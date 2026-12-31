/** Cockpit tab: buttons that press the player's Star Citizen keybinds and show the matching state. */
import type { CardName, InstrumentName } from "./cards";
import type { Piece } from "./dashboards";
import type { PanelPreset } from "./presets";
import { covers, freeRect } from "./freeRect.ts";

/** A key and its modifiers. right*: the right-hand modifier (only set when true, with the modifier). */
export type BoundKey = {
  code: string;
  label: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  rightCtrl?: boolean;
  rightShift?: boolean;
  rightAlt?: boolean;
  /** One press sends two quick taps: the game's bind is a double tap. Only when true; a long press ignores it. */
  doubleTap?: boolean;
};
export type StateSource = { field: string | null; activeValue: string | null };
/** One key of a sequence, then a wait before the next one. */
export type MacroStep = { key: BoundKey | null; press: "tap" | "hold"; holdMs: number; delayMs: number };
/**
 * Widget types: "button" presses a key; "toggle" is a switch that follows the game state;
 * "guarded" has a cover to lift before pressing; "display" only shows a value, never presses;
 * "card" draws a dashboard card: it has no key, its zones (actions) press their own keys;
 * "decor" is a decoration: it never presses anything, never lights, and sits under the widgets.
 */
export type WidgetType = "button" | "toggle" | "guarded" | "display" | "card" | "decor";
/**
 * A "button" drawn as another control (same list as CONTROL_KINDS in controls.py). Null is a plain
 * button. "hold-ring": keep it pressed until the ring is full, then it presses its key once.
 * The others have no key of their own: each zone presses its own key, one key per press.
 * "rocker": two halves (zones "up" and "down"). "rotary": a knob, turned one step left or right
 * by a tap on that side, and pushed in the middle. "selector": three positions; it never shows
 * which one the game is on. "keypad": twelve keys (as many zones as a widget can have).
 */
export type ControlKind = "hold-ring" | "rocker" | "rotary" | "selector" | "keypad";
/** What a "decor" widget draws (same list as DECOR_KINDS in controls.py). */
export type DecorKind = "frame" | "divider" | "text" | "stripe" | "plate" | "image";
/** "strip": a title on the left, the value in words on the right (the top of a HUD). */
export type DisplayStyle = "number" | "bar" | "gauge" | "lamp" | "strip";
/**
 * From `from` up (compared with the number as shown: 20 for 20 %), the screen takes this colour,
 * may blink, and a status display shows the name.
 */
export type DisplayThreshold = { from: number; color: string; label: string; blink: boolean };
export type DisplaySettings = {
  style: DisplayStyle;
  min: number | null;
  max: number | null;
  unit: string;
  thresholds: DisplayThreshold[];
  /** A number display that shows the threshold's name instead (older versions show the number). */
  status: boolean;
  /** A bar drawn as this many blocks, each in its threshold's colour; null is the plain bar. */
  segments: number | null;
};
/** What the editor offers under SHOW AS: STATUS is a number with `status`, SEGMENTS a bar with `segments`. */
export type DisplayKind = "number" | "status" | "bar" | "segments" | "gauge" | "lamp" | "strip";
/** Place on one page of the panel's grid; null flows in order into the free cells. */
export type WidgetPos = { page: number; x: number; y: number; w: number; h: number };
export type TextSize = "small" | "normal" | "large" | "huge";
export type WidgetShape = "rounded" | "square" | "round";
/** Look of one widget. Null colours follow the panel's theme. */
export type WidgetStyle = { accent: string | null; backlight: string | null; textSize: TextSize; shape: WidgetShape };
export type LookPattern = "none" | "brushed" | "dots" | "scanlines" | "carbon" | "stripes" | "grid";
export type LookFont = "sans" | "condensed" | "light" | "mono" | "serif";
export type LookAlign = "left" | "center" | "right";
/** Null everywhere means "inherit" (see WidgetLook). */
export type LookBackground = { color: string | null; opacity: number | null; pattern: LookPattern | null; image: string | null };
export type LookBorder = { color: string | null; width: number | null; corners: number | null; glow: number | null };
export type LookText = {
  /** Null shows the widget name; "" shows no text. */
  content: string | null;
  font: LookFont | null;
  size: TextSize | null;
  align: LookAlign | null;
  color: string | null;
  glow: number | null;
};
export type LookState = { background: LookBackground; border: LookBorder; text: LookText };
export type LookStateName = "idle" | "active";
/**
 * Full look of one widget, at rest and lit. A null value inherits: active from idle, idle from
 * the widget's style, then from the panel theme. A widget with no look (null) is drawn as before.
 */
export type WidgetLook = { idle: LookState; active: LookState };
/**
 * An extra key of one widget, pressed by one zone of its face. "main" is the widget's own key and
 * is never a zone. A press of a zone sends that zone's key only.
 */
export type ZoneAction = { id: string; label: string; key: BoundKey | null; press: "tap" | "hold"; holdMs: number; /** In-game action sent instead of the key (5.0). */ gameAction?: string | null };
export type GridName = "8x5" | "16x10" | "48x27";
export type ThemeName = "standard" | "industrial" | "luxury" | "military" | "holo" | "clear" | "starfighter" | "fast-jet";
export type Grid = { columns: number; rows: number };
/** A button drawn as a tile (tiles.ts): its icon, and a second reading beside its state. */
export type Tile = { icon: string | null; detail: string | null };
export type CockpitButton = {
  id: string;
  type: WidgetType;
  label: string;
  key: BoundKey | null;
  press: "tap" | "hold" | "sequence";
  holdMs: number;
  /**
   * The in-game action a press sends (Star Citizen 5.0, `ListTriggerableActions`); the key is
   * pressed when the game cannot take it. Missing in older files: none.
   */
  gameAction?: string | null;
  /** Only used with press "sequence". */
  steps: MacroStep[];
  state: StateSource;
  display: DisplaySettings;
  pos: WidgetPos | null;
  style: WidgetStyle;
  look: WidgetLook | null;
  /** Keys of the face's other zones; empty for most widgets. */
  actions: ZoneAction[];
  /** The dashboard card a "card" widget draws; null for every other type. */
  card: CardName | InstrumentName | null;
  /** The choices of a dashboard's instrument (dashboards.ts). */
  piece?: Piece | null;
  /** What a "decor" widget draws; null for every other type. */
  decor: DecorKind | null;
  /** The control a "button" is drawn as; null for a plain button and for every other type. */
  control: ControlKind | null;
  /** Drawn as a tile; missing or null: the classic look, as every panel saved before 2.1. */
  tile?: Tile | null;
  /** Layers: a hidden widget is drawn only while editing; a locked one cannot be moved or resized. */
  hidden: boolean;
  locked: boolean;
};
/** Sequence running now (from the live state). */
export type RunningMacro = { buttonId: string; step: number; steps: number };
/** When the cockpit turns to a page by itself in play; null (or absent) means only by hand. */
export type PanelShow = "foot" | "ship" | "turret" | "nav" | "scm";
export type CockpitPanel = {
  id: string;
  title: string;
  grid: GridName;
  theme: ThemeName;
  /** SHOW WHEN, one rule per page (by page number), without empty ones at the end. */
  pageShow?: (PanelShow | null)[];
  buttons: CockpitButton[];
};
export type CockpitControls = { version: 1; panels: CockpitPanel[] };

export type Light = "on" | "off" | "moving" | "unknown" | "none";
export type ButtonState = { light: Light; text: string };

export const MIN_HOLD_MS = 50;
export const MAX_HOLD_MS = 3000;
export const DEFAULT_HOLD_MS = 500;
export const MAX_LABEL_LENGTH = 40;
/** Must match controls.py. */
export const MAX_STEPS = 10;
export const MAX_STEP_DELAY_MS = 5000;
export const MAX_SEQUENCE_MS = 10_000;
export const WIDGET_TYPES: readonly WidgetType[] = ["button", "toggle", "guarded", "display", "card", "decor"];
export const DECOR_KINDS: readonly DecorKind[] = ["frame", "divider", "text", "stripe", "plate", "image"];
/** Decoration names and what each one is, for the widget settings. */
export const DECOR_NAMES: Record<DecorKind, string> = {
  frame: "FRAME",
  divider: "DIVIDER",
  text: "TEXT",
  stripe: "STRIPE",
  plate: "PLATE",
  image: "PICTURE"
};
export const DECOR_HINTS: Record<DecorKind, string> = {
  frame: "A border with its title, to group widgets.",
  divider: "A line, with its text in the middle if it has one.",
  text: "Text only: size, font and colour are in LOOK.",
  stripe: "Hazard stripes in the ACCENT colour.",
  plate: "A screwed plate, with engraved text if it has one.",
  image: "Add the picture in LOOK → BACKGROUND."
};

/** Fields that move (gear, VTOL…): lit when deployed, blinking while moving; no value to pick. */
export const DEPLOYMENT_FIELDS = new Set([
  "vehicle.state.flight.state.gear",
  "vehicle.state.flight.state.vtol",
  "vehicle.state.flight.state.transformation"
]);
export const ENUM_PREFIXES: [string, string][] = [
  ["vehicle.state.doors.open_state", "DOOR_OPEN_STATE_"],
  ["vehicle.state.doors.lock_state", "DOOR_LOCK_STATE_"],
  ["vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_"],
  ["vehicle.state.annunciators.", "ANNUNCIATOR_STATE_"],
  ["vehicle.state.type", "VEHICLE_TYPE_"],
  ["actor.state.locomotion", "ACTOR_LOCOMOTION_STATE_"],
  ["actor.state.crew_role", "ACTOR_CREW_ROLE_"]
];

export const CONTROL_KINDS: readonly ControlKind[] = ["hold-ring", "rocker", "rotary", "selector", "keypad"];
/** Controls pressed only through their zones: they have no key of their own (same as controls.py). */
export const ZONE_ONLY_CONTROLS: readonly ControlKind[] = ["rocker", "rotary", "selector", "keypad"];
/**
 * The zones each control draws, in order: one press of a zone, that zone's key. The label is the
 * default name; a zone's own label, when it has one, replaces it on the face.
 */
export const CONTROL_ZONE_LIST: Readonly<Record<ControlKind, readonly { id: string; label: string }[]>> = {
  "hold-ring": [],
  rocker: [
    { id: "up", label: "UP" },
    { id: "down", label: "DOWN" }
  ],
  rotary: [
    { id: "left", label: "LEFT" },
    { id: "push", label: "PUSH" },
    { id: "right", label: "RIGHT" }
  ],
  selector: [
    { id: "pos-1", label: "1" },
    { id: "pos-2", label: "2" },
    { id: "pos-3", label: "3" }
  ],
  keypad: Array.from({ length: 12 }, (_, index) => ({ id: `key-${index + 1}`, label: String(index + 1) }))
};

/** The parts a control draws, each with the name its zone gives it (or the default) and its zone. */
export function controlParts(button: CockpitButton, control: ControlKind) {
  return CONTROL_ZONE_LIST[control].map((part) => {
    const zone = button.actions.find((action) => action.id === part.id);
    const key = zone?.key ?? null;
    const action = zone?.gameAction ?? null;
    const hold = zone?.press === "hold";
    // What the part shows: its key, else the game action it sends (5.0); null when it presses nothing.
    const chip = key ? keyText(key) : action ? gameActionLabel(action) : null;
    return { id: part.id, label: zone?.label || part.label, key, action, hold, ready: chip !== null, chip: chip && `${chip}${hold ? " · HOLD" : ""}` };
  });
}
/** How long a hold ring must be kept pressed before it presses its key. */
export const HOLD_RING_MS = 1000;

/**
 * Whether a widget has a key of its own ("main"). Displays and decorations never press; cards and
 * zone-only controls (rocker, rotary, selector, keypad) press only through their zones.
 */
export function hasOwnKey(button: { type: WidgetType; control?: ControlKind | null }): boolean {
  if (button.type === "display" || button.type === "decor" || button.type === "card") return false;
  return !(button.type === "button" && button.control && ZONE_ONLY_CONTROLS.includes(button.control));
}

/** Pressed only through its zones: a card or a zone-only control. */
export const zonesOnly = (button: { type: WidgetType; control?: ControlKind | null }) =>
  button.type !== "display" && button.type !== "decor" && !hasOwnKey(button);

/** A decoration sits on its own layer: it never blocks a widget's place, and widgets never block it. */
export const isDecor = (button: { type: WidgetType }) => button.type === "decor";
export const DISPLAY_STYLES: readonly DisplayStyle[] = ["number", "bar", "gauge", "lamp", "strip"];
export const MAX_UNIT_LENGTH = 8;
/** Same as controls.py. */
export const MAX_ACTIONS = 12;
export const ACTION_ID_PATTERN = /^[a-z0-9-]{1,24}$/;
export const MAIN_ACTION = "main";
/** A page is a grid shaped like a phone held sideways; each panel picks how fine (same as controls.py). */
export const GRIDS: Readonly<Record<GridName, Grid>> = {
  "8x5": { columns: 8, rows: 5 },
  "16x10": { columns: 16, rows: 10 },
  // Square cells on a 16:9 phone, fine enough to line widgets up by eye (with snapping).
  "48x27": { columns: 48, rows: 27 }
};
export const DEFAULT_GRID: GridName = "8x5";
export const PAGE_COLUMNS = 8;
export const PAGE_ROWS = 5;
export const MAX_PAGES = 6;
/** Same list as THEMES in controls.rs. The last two are the looks of the dashboards' screens (skins/), in the app theme's colours. */
export const THEMES: readonly ThemeName[] = ["standard", "industrial", "luxury", "military", "holo", "clear", "starfighter", "fast-jet"];
/** CLEAR has no faces to press: it is for the HUDs. */
export const PANEL_THEMES: readonly ThemeName[] = THEMES.filter((theme) => theme !== "clear");
export const DEFAULT_THEME: ThemeName = "standard";
export const themeLabel = (theme: ThemeName): string => theme.replace("-", " ").toUpperCase();
/** Must match PANEL_SHOW in controls.py. */
export const PANEL_SHOW: readonly PanelShow[] = ["foot", "ship", "turret", "nav", "scm"];
export const PANEL_SHOW_NAMES: Record<PanelShow, string> = {
  foot: "ON FOOT",
  ship: "IN A SHIP",
  turret: "IN A TURRET",
  nav: "NAV MODE",
  scm: "SCM MODE"
};
/** The rule in a word, on the panel's tab in play. */
export const PANEL_SHOW_TAGS: Record<PanelShow, string> = { foot: "FOOT", ship: "SHIP", turret: "TURRET", nav: "NAV", scm: "SCM" };

/**
 * What the player is doing, as far as SHOW WHEN rules go: the rules that fit, the most precise
 * first, or [] when none does (nothing sent yet, a seat outside any rule). On foot wins over
 * anything the ship still reports. Seated, the precise rule comes first (a turret: the 5.0
 * operator mode, else the GUNNER crew role; else the ship's master mode, which only 5.0 sends),
 * then "ship", which any seat fits, LIVE included.
 */
export function playContext(values: Record<string, unknown>): PanelShow[] {
  const move = values["actor.state.locomotion"];
  if (move === "ACTOR_LOCOMOTION_STATE_ON_FOOT" || move === "ACTOR_LOCOMOTION_STATE_EVA") return ["foot"];
  const context: PanelShow[] = [];
  const mode = values["vehicle.state.master_mode.mode"];
  if (values["actor.state.operator_mode"] === "ACTOR_OPERATOR_MODE_TURRET" || values["actor.state.crew_role"] === "ACTOR_CREW_ROLE_GUNNER") {
    context.push("turret");
  } else if (mode === "VEHICLE_MASTER_MODE_NAVIGATION") {
    context.push("nav");
  } else if (mode === "VEHICLE_MASTER_MODE_SCM") {
    context.push("scm");
  }
  if (move === "ACTOR_LOCOMOTION_STATE_SEATED") context.push("ship");
  return context;
}

/** A page's SHOW WHEN rule, null when it has none. */
export function pageRule(panel: Pick<CockpitPanel, "pageShow">, page: number): PanelShow | null {
  return panel.pageShow?.[page] ?? null;
}

/** The rules with one page's changed, without empty ones at the end (as controls.py keeps them). */
export function withPageRule(rules: readonly (PanelShow | null)[] | undefined, page: number, rule: PanelShow | null): (PanelShow | null)[] {
  const next = [...(rules ?? [])];
  while (next.length <= page) next.push(null);
  next[page] = rule;
  while (next.length > 0 && next[next.length - 1] === null) next.pop();
  return next;
}

/** The rules of a panel's pages, each once, in page order (for the panel's tab). */
export function panelRules(panel: Pick<CockpitPanel, "pageShow">): PanelShow[] {
  return [...new Set((panel.pageShow ?? []).filter((rule): rule is PanelShow => rule !== null))];
}

/**
 * The page to turn to when the context goes from `previous` to `context` (playContext()): the
 * first page, panel by panel and page by page, with the context's most precise rule, else with
 * the next one (an IN A SHIP page when no page has SCM), only on a change, else null (stay where
 * you are: no change, no context, or no page for it). So a page picked by hand stays until the
 * player's context changes again.
 */
export function autoPage(
  previous: readonly PanelShow[],
  context: readonly PanelShow[],
  panels: readonly CockpitPanel[]
): { panelId: string; page: number } | null {
  if (context.join(" ") === previous.join(" ")) return null;
  for (const rule of context) {
    for (const panel of panels) {
      const page = (panel.pageShow ?? []).indexOf(rule);
      if (page >= 0) return { panelId: panel.id, page };
    }
  }
  return null;
}
export const TEXT_SIZES: readonly TextSize[] = ["small", "normal", "large", "huge"];
export const SHAPES: readonly WidgetShape[] = ["rounded", "square", "round"];
export const DEFAULT_STYLE: WidgetStyle = { accent: null, backlight: null, textSize: "normal", shape: "rounded" };
export const DEFAULT_DISPLAY: Readonly<DisplaySettings> = {
  style: "number",
  min: null,
  max: null,
  unit: "",
  thresholds: [],
  status: false,
  segments: null
};
/** Same limits as controls.py. */
export const MAX_THRESHOLDS = 6;
export const MAX_THRESHOLD_LABEL = 12;
export const MIN_SEGMENTS = 3;
export const MAX_SEGMENTS = 20;
export const DEFAULT_SEGMENTS = 10;
export const DISPLAY_KINDS: readonly DisplayKind[] = ["number", "status", "bar", "segments", "gauge", "lamp", "strip"];
const COLOR = /^#[0-9a-f]{6}$/i;

/** A display's settings, every field filled in (a template or an old file may lack the later ones). */
export function fullDisplay(display: Partial<DisplaySettings> | null | undefined): DisplaySettings {
  // Copied by hand: structuredClone fails on Svelte's $state proxies.
  return { ...DEFAULT_DISPLAY, ...display, thresholds: (display?.thresholds ?? []).map((threshold) => ({ ...threshold })) };
}

export function displayKind(display: DisplaySettings): DisplayKind {
  if (display.style === "number" && display.status) return "status";
  if (display.style === "bar" && display.segments !== null) return "segments";
  return display.style;
}

/** Show a display another way, keeping its range and thresholds (same clean-up as controls.py). */
export function withDisplayKind(display: DisplaySettings, kind: DisplayKind): DisplaySettings {
  const style: DisplayStyle = kind === "status" ? "number" : kind === "segments" ? "bar" : kind;
  const segments = kind === "segments" ? display.segments ?? DEFAULT_SEGMENTS : null;
  return { ...display, style, status: kind === "status", segments };
}

/**
 * A new threshold above the others, coloured green, amber then red. The `from` is in the number
 * as shown, so 50 on a 0–100 % bar.
 */
export function newThreshold(display: DisplaySettings): DisplayThreshold {
  const colors = ["#5dd39e", "#ffb347", "#ff5a4a"];
  const highest = Math.max(...display.thresholds.map((threshold) => threshold.from), Number.NEGATIVE_INFINITY);
  const scaled = shownAsPercent(display);
  const step = scaled ? 25 : display.max !== null ? Math.max(1, (display.max - (display.min ?? 0)) / 4) : 10;
  const from = Number.isFinite(highest) ? highest + step : display.min !== null ? display.min * (scaled ? 100 : 1) : 0;
  return { from, color: colors[Math.min(display.thresholds.length, colors.length - 1)], label: "", blink: false };
}

/** The threshold a shown value falls in: the highest one at or below it, or null. */
export function thresholdFor(display: DisplaySettings, shown: number | null): DisplayThreshold | null {
  if (shown === null || !Number.isFinite(shown)) return null;
  let found: DisplayThreshold | null = null;
  for (const threshold of display.thresholds) {
    if (threshold.from <= shown && (found === null || threshold.from > found.from)) found = threshold;
  }
  return found;
}

/** A colour safe to put in a style attribute, or null. */
export const safeColor = (color: string | null | undefined): string | null => (color && COLOR.test(color) ? color : null);

/** Whether a display's values from 0 to 1 are shown as 0–100 % (see displayReading). */
export const shownAsPercent = (display: DisplaySettings) => display.unit.trim() === "%" && display.max === 1;

/** Where a raw value sits on a display's scale, 0–100 (not clamped), or null with no scale. */
function scalePercent(display: DisplaySettings, raw: number): number | null {
  const { min, max } = display;
  if (min !== null && max !== null && max > min) return ((raw - min) / (max - min)) * 100;
  if (min === null && max !== null && max > 0) return (raw / max) * 100;
  if (min === null && max === null) return raw * 100;
  return null;
}

/**
 * The thresholds as parts of a bar or gauge scale: from `start` to `end` (0–100), in order.
 * Empty when the display has no scale or no thresholds.
 */
export function thresholdRanges(display: DisplaySettings): { start: number; end: number; threshold: DisplayThreshold }[] {
  const sorted = [...display.thresholds].sort((a, b) => a.from - b.from);
  const at = (from: number) => {
    const percent = scalePercent(display, shownAsPercent(display) ? from / 100 : from);
    return percent === null ? null : Math.max(0, Math.min(100, percent));
  };
  const ranges = [];
  for (let index = 0; index < sorted.length; index++) {
    const start = at(sorted[index].from);
    const end = index + 1 < sorted.length ? at(sorted[index + 1].from) : 100;
    if (start === null || end === null) return [];
    if (end > start) ranges.push({ start, end, threshold: sorted[index] });
  }
  return ranges;
}

/** The blocks of a segmented bar: lit up to the value, each in the colour of its threshold. */
export function barSegments(display: DisplaySettings, percent: number | null): { lit: boolean; color: string | null }[] {
  const count = Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, display.segments ?? DEFAULT_SEGMENTS));
  const ranges = thresholdRanges(display);
  const litCount = percent === null ? 0 : Math.round((percent / 100) * count);
  return Array.from({ length: count }, (_, index) => {
    const middle = ((index + 0.5) / count) * 100;
    const range = ranges.find((part) => middle >= part.start && middle < part.end);
    return { lit: index < litCount, color: safeColor(range?.threshold.color) };
  });
}
/** Same lists and limits as controls.py (checked by the tests). */
export const LOOK_STATES: readonly LookStateName[] = ["idle", "active"];
export const PATTERNS: readonly LookPattern[] = ["none", "brushed", "dots", "scanlines", "carbon", "stripes", "grid"];
export const FONTS: readonly LookFont[] = ["sans", "condensed", "light", "mono", "serif"];
export const ALIGNS: readonly LookAlign[] = ["left", "center", "right"];
export const MAX_BORDER_WIDTH = 8;
export const MAX_CORNERS = 999;
export const MAX_GLOW = 24;
export const IMAGE_NAME_PATTERN = /^[0-9a-f]{32}\.(png|jpg|webp)$/;

/** A look state that inherits everything. */
export function emptyLookState(): LookState {
  return {
    background: { color: null, opacity: null, pattern: null, image: null },
    border: { color: null, width: null, corners: null, glow: null },
    text: { content: null, font: null, size: null, align: null, color: null, glow: null }
  };
}

export function emptyLook(): WidgetLook {
  return { idle: emptyLookState(), active: emptyLookState() };
}

type LookSection = keyof LookState;

/**
 * A widget's own value for one look setting in one state, after the active state falls back to
 * the idle one. Null means the style and the panel theme decide.
 */
export function lookValue<S extends LookSection, K extends keyof LookState[S]>(
  look: WidgetLook | null,
  state: LookStateName,
  section: S,
  key: K
): LookState[S][K] | null {
  if (!look) return null;
  const own = look[state][section][key];
  if (own !== null || state === "idle") return own;
  return look.idle[section][key];
}

/** Set one look value, returning a new look; null again when nothing is left to keep. */
export function withLookValue<S extends LookSection, K extends keyof LookState[S]>(
  look: WidgetLook | null,
  state: LookStateName,
  section: S,
  key: K,
  value: LookState[S][K]
): WidgetLook | null {
  const base = look ?? emptyLook();
  const next: WidgetLook = {
    ...base,
    [state]: { ...base[state], [section]: { ...base[state][section], [key]: value } }
  };
  return isInheritedLook(next) ? null : next;
}

/**
 * Which look state a widget shows: "active" while its light is on. Number, bar and gauge
 * displays stay idle (a value above zero is not "on"); a lamp display follows its lamp.
 */
export function lookStateFor(button: Pick<CockpitButton, "type" | "display">, light: Light): LookStateName {
  if (button.type === "decor") return "idle";
  if (button.type === "display" && button.display.style !== "lamp") return "idle";
  return light === "on" ? "active" : "idle";
}

/** CSS for each pattern: layers drawn under the content, like a theme's --w-texture. */
export const PATTERN_CSS: Readonly<Record<LookPattern, string>> = {
  none: "none",
  brushed: "repeating-linear-gradient(90deg, #ffffff08 0 1px, transparent 1px 3px)",
  dots: "radial-gradient(#ffffff0d 1px, transparent 1px) 0 0 / 5px 5px",
  scanlines: "repeating-linear-gradient(0deg, #ffffff0b 0 1px, transparent 1px 3px)",
  carbon:
    "repeating-linear-gradient(45deg, #ffffff08 0 2px, transparent 2px 4px), repeating-linear-gradient(-45deg, #0000002e 0 2px, transparent 2px 4px)",
  stripes: "repeating-linear-gradient(135deg, #ffffff0b 0 8px, transparent 8px 16px)",
  grid: "linear-gradient(#ffffff0b 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, #ffffff0b 1px, transparent 1px) 0 0 / 8px 8px"
};

/** Font of the widget text, in the same shorthand as a theme's --w-label-font. */
export const FONT_CSS: Readonly<Record<LookFont, string>> = {
  sans: '700 1em "Bahnschrift", "Segoe UI", sans-serif',
  condensed: '700 1em "Bahnschrift SemiCondensed", "Bahnschrift", "Segoe UI", sans-serif',
  light: '300 1em "Segoe UI Light", "Segoe UI", sans-serif',
  mono: '700 1em "Cascadia Code", Consolas, monospace',
  serif: '600 1em Georgia, "Times New Roman", serif'
};

export const TEXT_SCALE: Readonly<Record<TextSize, number>> = { small: 0.8, normal: 1, large: 1.25, huge: 1.55 };

/** What the widget shell applies for one look state. Empty for a widget without a look. */
export type LookCss = {
  /** CSS declarations for the widget's style attribute (custom properties and the border width). */
  declarations: string[];
  /** Classes that switch on the parts of the look the theme does not have (glow, alignment…). */
  classes: string[];
  /** Address of the background picture, or null. */
  image: string | null;
  /** Text shown instead of the widget name, or null to show the name. */
  text: string | null;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const color = (value: string | null): string | null => (value !== null && HEX.test(value) ? value.toLowerCase() : null);
const amount = (value: number | null, max: number): number | null =>
  value !== null && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(0, value))) : null;

/**
 * Turns a widget's look into CSS for the widget shell (CockpitWidget). Only the values the look
 * sets are given: everything else keeps coming from the style and the panel theme. Colours,
 * numbers and names are checked again here, so nothing else can reach the page's CSS.
 */
export function lookCss(look: WidgetLook | null, state: LookStateName): LookCss {
  const result: LookCss = { declarations: [], classes: [], image: null, text: null };
  if (!look) return result;
  const value = <S extends LookSection, K extends keyof LookState[S]>(section: S, key: K) => lookValue(look, state, section, key);
  const add = (declaration: string) => result.declarations.push(declaration);

  const background = color(value("background", "color"));
  const opacity = amount(value("background", "opacity"), 100);
  if (background !== null || opacity !== null) {
    const top = background ?? "var(--w-top, #2c2c26)";
    const bottom = background ? `color-mix(in srgb, ${background} 72%, #000)` : "var(--w-bottom, #1f201c)";
    const see = (css: string) => (opacity === null || opacity === 100 ? css : `color-mix(in srgb, ${css} ${opacity}%, transparent)`);
    add(`--top:${see(top)}`);
    add(`--bottom:${see(bottom)}`);
    // A lit widget with its own active colour shows that colour, not the theme's backlight tint.
    if (state === "active" && (look.active.background.color !== null || look.active.background.opacity !== null)) {
      result.classes.push("look-own-active");
    }
  }
  const pattern = value("background", "pattern");
  if (pattern !== null && pattern in PATTERN_CSS) {
    add(`--w-texture:${PATTERN_CSS[pattern]}`);
    add(`--w-decor:var(--screws, none), ${PATTERN_CSS[pattern]}`);
  }
  const image = value("background", "image");
  if (image !== null && IMAGE_NAME_PATTERN.test(image)) result.image = `/api/cockpit-images/${image}`;

  const border = color(value("border", "color"));
  if (border !== null) add(`--w-border:${border}`);
  // Same for the frame: an own active border colour is not mixed with the backlight.
  if (state === "active" && color(look.active.border.color) !== null) result.classes.push("look-own-active-border");
  const width = amount(value("border", "width"), MAX_BORDER_WIDTH);
  if (width !== null) add(`border-width:${width}px`);
  const corners = amount(value("border", "corners"), MAX_CORNERS);
  if (corners !== null) add(`--radius:${corners}px`);
  const glow = amount(value("border", "glow"), MAX_GLOW);
  if (glow) {
    add(`--look-glow:0 0 ${glow}px ${border ?? "var(--widget-light)"}`);
    result.classes.push("look-glow");
  }

  const content = value("text", "content");
  if (content !== null) result.text = content;
  const font = value("text", "font");
  if (font !== null && font in FONT_CSS) add(`--w-label-font:${FONT_CSS[font]}`);
  const size = value("text", "size");
  if (size !== null && size in TEXT_SCALE) add(`--text-scale:${TEXT_SCALE[size]}`);
  const align = value("text", "align");
  if (align !== null && ALIGNS.includes(align)) result.classes.push(`look-align-${align}`);
  const text = color(value("text", "color"));
  if (text !== null) add(`--w-text:${text}`);
  const textGlow = amount(value("text", "glow"), MAX_GLOW);
  if (textGlow) {
    add(`--look-text-glow:0 0 ${textGlow}px`);
    result.classes.push("look-text-glow");
  }
  return result;
}

/** Whether a look sets nothing of its own (the server stores such a look as null). */
export function isInheritedLook(look: WidgetLook | null): boolean {
  if (!look) return true;
  return LOOK_STATES.every((state) =>
    Object.values(look[state]).every((section) => Object.values(section).every((value) => value === null))
  );
}
const TAP_MS = 80;
const DOUBLE_TAP_GAP_MS = 80;

/** Must match SCAN_CODES in game_input.py (checked by the tests). */
export const SUPPORTED_KEY_CODES: ReadonlySet<string> = new Set([
  "Escape", "Backspace", "Tab", "Enter", "Space", "CapsLock", "ScrollLock",
  ..."0123456789".split("").map((digit) => `Digit${digit}`),
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((letter) => `Key${letter}`),
  "Minus", "Equal", "BracketLeft", "BracketRight", "Semicolon", "Quote", "Backquote",
  "Backslash", "Comma", "Period", "Slash", "IntlBackslash",
  ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
  ..."0123456789".split("").map((digit) => `Numpad${digit}`),
  "NumpadMultiply", "NumpadSubtract", "NumpadAdd", "NumpadDecimal", "NumpadEnter", "NumpadDivide",
  "Home", "End", "PageUp", "PageDown", "Insert", "Delete",
  "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"
]);

const MODIFIER_CODES = new Set([
  "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"
]);

/** A modifier key (Ctrl, Shift, Alt, Windows), either side. */
export const isModifierCode = (code: string) => MODIFIER_CODES.has(code);

const NAMED_KEYS: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Space: "SPACE",
  Escape: "ESC",
  Backspace: "BKSP",
  CapsLock: "CAPS",
  ScrollLock: "SCRL",
  PageUp: "PG UP",
  PageDown: "PG DN",
  Insert: "INS",
  Delete: "DEL",
  NumpadEnter: "NUM ENTER",
  NumpadAdd: "NUM +",
  NumpadSubtract: "NUM −",
  NumpadMultiply: "NUM *",
  NumpadDivide: "NUM /",
  NumpadDecimal: "NUM ."
};

/** What the button shows for a key: the character printed on the player's keyboard when there is one. */
export function keyCapLabel(code: string, key: string): string {
  if (NAMED_KEYS[code]) return NAMED_KEYS[code];
  if (code.startsWith("Numpad")) return `NUM ${code.slice(6)}`;
  if (/^F\d+$/.test(code)) return code;
  if (key.length === 1 && key !== " ") return key.toUpperCase();
  return code.replace(/^Key|^Digit/, "").toUpperCase();
}

export type KeyCapture =
  | { kind: "key"; key: BoundKey }
  | { kind: "waiting" }
  | { kind: "unsupported"; code: string };

/**
 * Turn a keydown into a binding. A lone modifier keeps waiting for the main key.
 * `held`: the modifier keys held down (their codes), which tells the left one from the right one;
 * without it every modifier is the left one.
 */
export function captureKey(
  event: { code: string; key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean },
  held: ReadonlySet<string> = new Set()
): KeyCapture {
  if (MODIFIER_CODES.has(event.code)) return { kind: "waiting" };
  if (!SUPPORTED_KEY_CODES.has(event.code)) return { kind: "unsupported", code: event.code };
  const right = (pressed: boolean, side: string, other: string) => pressed && held.has(side) && !held.has(other);
  const rightAlt = right(event.altKey, "AltRight", "AltLeft");
  // AltGr (Right Alt on many layouts, AZERTY among them): Windows adds a Left Ctrl the player never pressed.
  const ctrl = event.ctrlKey && !(rightAlt && !held.has("ControlRight"));
  const key: BoundKey = {
    code: event.code,
    // With AltGr the character typed is another one (€…): name the key itself then.
    label: keyCapLabel(event.code, rightAlt && !/^[a-z0-9]$/i.test(event.key) ? "" : event.key),
    ctrl,
    shift: event.shiftKey,
    alt: event.altKey
  };
  if (right(ctrl, "ControlRight", "ControlLeft")) key.rightCtrl = true;
  if (right(event.shiftKey, "ShiftRight", "ShiftLeft")) key.rightShift = true;
  if (rightAlt) key.rightAlt = true;
  return { kind: "key", key };
}

export function keyText(key: BoundKey | null): string {
  if (!key) return "NO KEY";
  const side = (on: boolean | undefined, name: string) => (on ? `R ${name}` : name);
  return [
    key.ctrl && side(key.rightCtrl, "CTRL"),
    key.shift && side(key.rightShift, "SHIFT"),
    key.alt && side(key.rightAlt, "ALT"),
    key.label
  ]
    .filter(Boolean)
    .join(" + ") + (key.doubleTap ? " ×2" : "");
}

/** How a key is pressed, as the editor shows it: a double tap is kept on the key itself. */
export type PressKind = "tap" | "double" | "hold";

export const pressKind = (target: { key: BoundKey | null; press: string }): PressKind =>
  target.press === "hold" ? "hold" : target.key?.doubleTap ? "double" : "tap";

/** The key and press for what the player picked in the editor. */
export function withPress(key: BoundKey | null, kind: string): { key: BoundKey | null; press: "tap" | "hold" } {
  const { doubleTap: _, ...plain } = key ?? { doubleTap: false };
  return { key: key && { ...(plain as BoundKey), ...(kind === "double" ? { doubleTap: true } : {}) }, press: kind === "hold" ? "hold" : "tap" };
}

const DEPLOYMENT_PREFIX = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_";

/** Light and caption for a button, from the telemetry field it watches. */
export function buttonState(
  state: StateSource,
  values: Record<string, unknown>,
  format: (value: unknown) => string = String
): ButtonState {
  if (!state.field) return { light: "none", text: "" };
  const raw = values[state.field];
  if (raw === undefined || raw === null) return { light: "unknown", text: "NO DATA" };

  if (state.activeValue !== null) {
    return { light: raw === state.activeValue ? "on" : "off", text: format(raw) };
  }
  if (typeof raw === "boolean") return { light: raw ? "on" : "off", text: raw ? "ON" : "OFF" };
  if (typeof raw === "number") return { light: raw > 0 ? "on" : "off", text: format(raw) };
  if (typeof raw === "string" && raw.startsWith(DEPLOYMENT_PREFIX)) {
    const phase = raw.slice(DEPLOYMENT_PREFIX.length);
    if (phase === "DEPLOYED") return { light: "on", text: "DEPLOYED" };
    if (phase === "RETRACTED") return { light: "off", text: "RETRACTED" };
    if (phase === "DEPLOYING" || phase === "RETRACTING") return { light: "moving", text: phase };
    return { light: "unknown", text: "UNKNOWN" };
  }
  return { light: "unknown", text: format(raw) };
}

export function newId(prefix: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (;;) {
    const id = `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
    if (!used.has(id)) return id;
  }
}

export function newButton(taken: Iterable<string>): CockpitButton {
  return {
    id: newId("button", taken),
    label: "NEW BUTTON",
    key: null,
    press: "tap",
    holdMs: DEFAULT_HOLD_MS,
    gameAction: null,
    steps: [],
    state: { field: null, activeValue: null },
    type: "button",
    display: fullDisplay(null),
    pos: null,
    style: { ...DEFAULT_STYLE },
    look: null,
    actions: [],
    card: null,
    decor: null,
    control: null,
    hidden: false,
    locked: false
  };
}

/** What the INSERT gallery hands over (see templates.ts). */
export type TemplateWidget = Partial<Omit<CockpitButton, "id" | "pos" | "display">> & {
  label: string;
  /** The display fields it sets; the others take their defaults. */
  display?: Partial<DisplaySettings>;
};

/**
 * A new widget made from a gallery template: the template's settings over the defaults of a new
 * button, copied so that the template itself never changes. A display never has a key.
 */
export function fromTemplate(widget: TemplateWidget, taken: Iterable<string>): CockpitButton {
  const base = newButton(taken);
  const { display, ...settings } = structuredClone(widget);
  // Templates (built in, or saved by an older version) may give only part of a display.
  const made: CockpitButton = { ...base, ...settings, display: fullDisplay(display), id: base.id, pos: null };
  if (made.type === "display" || made.type === "decor") return withType(made, made.type);
  return made.control ? withControl(made, made.control) : made;
}

/** Pages to search, the one shown first, then the others in order. */
function pagesFrom(first: number): number[] {
  const start = Math.min(MAX_PAGES - 1, Math.max(0, Math.trunc(first)));
  return [start, ...Array.from({ length: MAX_PAGES }, (_, page) => page).filter((page) => page !== start)];
}

/**
 * Where an inserted widget goes. A panel laid out automatically (no widget has a place) keeps
 * flowing: null. Otherwise on `page` (the one shown in the editor), at the full size or, when only
 * a smaller place is free there, made smaller to fit it, down to half its width and height. Without
 * that, the first other page with room for the full size; then the first page with room for any
 * size down to `min`; null when every page is full.
 */
export function insertPlace(
  panel: { buttons: CockpitButton[]; grid?: GridName },
  size: { w: number; h: number },
  min: Size = ONE_CELL,
  page = 0
): WidgetPos | null {
  if (!panel.buttons.some((button) => button.pos)) return null;
  const grid = gridOf(panel);
  const scaled = cellsOn(size, grid);
  const w = Math.max(min.w, scaled.w);
  const h = Math.max(min.h, scaled.h);
  const placed = pageLayout(panel.buttons, grid).flat();
  const [shown, ...others] = pagesFrom(page);
  const half = { w: Math.max(min.w, Math.ceil(w / 2)), h: Math.max(min.h, Math.ceil(h / 2)) };
  const here = findFreePlace(placed, "", shown, w, h, grid, half);
  if (here) return here;
  for (const at of others) {
    const pos = findFreePlace(placed, "", at, w, h, grid, { w, h });
    if (pos) return pos;
  }
  for (const at of [shown, ...others]) {
    const pos = findFreePlace(placed, "", at, w, h, grid, min);
    if (pos) return pos;
  }
  return null;
}

/**
 * Where a widget goes when it moves to another panel: the same place, scaled to that panel's
 * grid, when it is free there; else the first free place, from the same page on, at the same
 * size if possible. Null when the other panel is laid out automatically (the widget flows in
 * with the others) or full. A decoration always keeps its place: it covers nothing.
 */
export function placeInPanel(
  button: CockpitButton,
  from: GridName,
  target: { buttons: CockpitButton[]; grid?: GridName }
): WidgetPos | null {
  const decor = isDecor(button);
  if (!decor && !target.buttons.some((item) => item.pos)) return null;
  const grid = gridOf(target);
  const source = GRIDS[from] ?? GRIDS[DEFAULT_GRID];
  const min = smallestSize(button, grid);
  const scale = (value: number, cells: number, toCells: number) => Math.round((value * toCells) / cells);
  const pos = button.pos;
  const size = pos
    ? {
        w: Math.min(grid.columns, Math.max(min.w, scale(pos.w, source.columns, grid.columns))),
        h: Math.min(grid.rows, Math.max(min.h, scale(pos.h, source.rows, grid.rows)))
      }
    : { w: Math.max(min.w, cellsOn({ w: 2, h: 2 }, grid).w), h: Math.max(min.h, cellsOn({ w: 2, h: 2 }, grid).h) };
  const others = target.buttons.filter((item) => item.id !== button.id);
  const placed = pageLayout(others, grid).flat();
  if (pos) {
    const same = { page: pos.page, x: scale(pos.x, source.columns, grid.columns), y: scale(pos.y, source.rows, grid.rows), ...size };
    if (canPlace(placed, button.id, same, grid, decor)) return same;
  }
  for (const page of pagesFrom(pos?.page ?? 0)) {
    const free = findFreePlace(placed, button.id, page, size.w, size.h, grid, min, decor);
    if (free) return free;
  }
  return null;
}

/**
 * Where a new decoration goes: the top left of `page` (the one shown), at its template size. It sits
 * under the widgets there, so nothing has to move; the player then drags it into place.
 */
export function decorPlace(panel: { grid?: GridName }, size: Size, page = 0): WidgetPos {
  return { page: pagesFrom(page)[0], x: 0, y: 0, ...cellsOn(size, gridOf(panel)) };
}

/**
 * Where a widget dragged in from the INSERT gallery lands: centred on the pointer (`at`, in
 * cells from the page's top left corner) and kept inside the page. When its size does not fit
 * there, it moves one cell (the closest to the pointer first), then shrinks toward `min`: the biggest
 * free place under the pointer, else the biggest one inside what it would have covered. `valid`
 * is false when even the smallest size covers a widget. A decoration always fits: it sits on its
 * own layer.
 */
export function dropPlace(
  placed: PlacedWidget[],
  at: { x: number; y: number },
  size: Size,
  min: Size,
  grid: Grid,
  page: number,
  decor = false
): { pos: WidgetPos; valid: boolean } {
  const w = Math.min(grid.columns, Math.max(min.w, size.w));
  const h = Math.min(grid.rows, Math.max(min.h, size.h));
  const clamp = (value: number, span: number, cells: number) => Math.min(cells - span, Math.max(0, value));
  const x = clamp(Math.round(at.x - w / 2), w, grid.columns);
  const y = clamp(Math.round(at.y - h / 2), h, grid.rows);
  const full: WidgetPos = { page, x, y, w, h };
  if (canPlace(placed, "", full, grid, decor)) return { pos: full, valid: true };
  const centre = { x: at.x - w / 2, y: at.y - h / 2 };
  const nearby: WidgetPos[] = [];
  for (const dy of [-1, 0, 1]) {
    for (const dx of [-1, 0, 1]) {
      const pos = { ...full, x: x + dx, y: y + dy };
      if ((dx || dy) && inside(grid, pos)) nearby.push(pos);
    }
  }
  const distance = (pos: WidgetPos) => Math.hypot(pos.x - centre.x, pos.y - centre.y);
  nearby.sort((a, b) => distance(a) - distance(b));
  for (const pos of nearby) if (canPlace(placed, "", pos, grid, decor)) return { pos, valid: true };
  const taken = placed.filter((item) => item.pos.page === page && !isDecor(item.button)).map((item) => item.pos);
  const under = freeRect(taken, grid, { w, h }, min, at);
  if (under && covers(under, at)) return { pos: { page, ...under }, valid: true };
  // The pointer is on a widget: the free part of the place asked for, measured from its corner.
  const inFull = taken.map((other) => ({ ...other, x: other.x - x, y: other.y - y }));
  const part = freeRect(inFull, { columns: w, rows: h }, { w, h }, min, { x: at.x - x, y: at.y - y });
  if (part) return { pos: { page, ...part, x: x + part.x, y: y + part.y }, valid: true };
  return { pos: full, valid: false };
}

/**
 * A ready-made panel (presets.ts, "+ PANEL"): each widget made from its INSERT template, at its
 * place on the preset's grid. `templates` is TEMPLATES (passed in: this module cannot import it);
 * `taken` holds every panel and widget id already used, so the new ones never clash.
 */
export function panelFromPreset(
  preset: PanelPreset,
  templates: readonly { id: string; widget: TemplateWidget }[],
  taken: Iterable<string>
): CockpitPanel {
  const used = new Set(taken);
  const panel: CockpitPanel = { ...newPanel(used), title: preset.title, theme: preset.theme, grid: preset.grid ?? "8x5" };
  used.add(panel.id);
  preset.pages.forEach((widgets, page) => {
    for (const { template, x, y, w, h, accent } of widgets) {
      const found = templates.find((item) => item.id === template);
      if (!found) continue;
      const button = fromTemplate(found.widget, used);
      used.add(button.id);
      button.pos = { page, x, y, w, h };
      if (accent) button.style = { ...button.style, accent };
      panel.buttons.push(button);
    }
  });
  return panel;
}

/** Most panels in a cockpit: same as controls.py. */
export const MAX_PANELS = 24;
/** Panel files (EXPORT, then + PANEL → IMPORT FROM FILE): same as panel_packs.py. */
export const PANEL_PACK_FORMAT = "citizen-telemetry-cockpit-panel";
export const MAX_PANEL_FILE_BYTES = 48 * 1024 * 1024;

/**
 * The pack in a panel file's text, or the reason it is not one. Only a first look, so a wrong
 * file gets a clear message at once: the server checks the panel itself.
 */
export function readPanelPack(text: string): { pack: Record<string, unknown> } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This file is not a Citizen Telemetry panel (it is not JSON)." };
  }
  if (typeof data !== "object" || data === null) return { error: "This file is not a Citizen Telemetry panel." };
  const format = (data as { format?: unknown }).format;
  if (format === "citizen-telemetry-cockpit-templates") {
    return { error: "This file is a template pack: import it in INSERT → MINE." };
  }
  if (format !== PANEL_PACK_FORMAT) return { error: "This file is not a Citizen Telemetry panel." };
  const panel = (data as { panel?: unknown }).panel;
  if (typeof panel !== "object" || panel === null) return { error: "This panel file is damaged." };
  return { pack: data as Record<string, unknown> };
}

/** The panel, with a new id for itself and each widget whose id is already taken. */
export function withFreshIds(panel: CockpitPanel, taken: Iterable<string>): CockpitPanel {
  const used = new Set(taken);
  const fresh = (id: string, prefix: string) => {
    const next = used.has(id) ? newId(prefix, used) : id;
    used.add(next);
    return next;
  };
  const id = fresh(panel.id, "panel");
  return { ...panel, id, buttons: panel.buttons.map((button) => ({ ...button, id: fresh(button.id, "button") })) };
}

export function newPanel(taken: Iterable<string>): CockpitPanel {
  return { id: newId("panel", taken), title: "NEW PANEL", grid: DEFAULT_GRID, theme: DEFAULT_THEME, pageShow: [], buttons: [] };
}

export function gridOf(panel: { grid?: GridName }): Grid {
  return GRIDS[panel.grid ?? DEFAULT_GRID] ?? GRIDS[DEFAULT_GRID];
}

/** Phone vibration for a press, so each kind of control feels different. */
export function vibrationFor(type: WidgetType): number[] {
  if (type === "toggle") return [8, 30, 8];
  if (type === "guarded") return [25, 40, 60];
  if (type === "display" || type === "decor") return [];
  if (type === "card") return [15];
  return [15];
}

export type PressTarget = { label: string; key: BoundKey | null; press: "tap" | "hold" | "sequence"; holdMs: number; gameAction: string | null };

/**
 * What a press of one zone sends: the widget's own key for "main", else that zone's key. Null
 * when the zone does not exist or the widget is a display (it never presses anything).
 */
export function pressTarget(button: CockpitButton, action: string = MAIN_ACTION): PressTarget | null {
  if (button.type === "display" || button.type === "decor") return null;
  if (action === MAIN_ACTION) {
    // A card or a rocker has no key of its own: only its zones press.
    if (!hasOwnKey(button)) return null;
    return { label: button.label, key: button.key, press: button.press, holdMs: button.holdMs, gameAction: button.press === "sequence" ? null : button.gameAction ?? null };
  }
  const zone = (button.actions ?? []).find((item) => item.id === action);
  if (!zone) return null;
  return { label: zone.label ? `${button.label} · ${zone.label}` : button.label, key: zone.key, press: zone.press, holdMs: zone.holdMs, gameAction: zone.gameAction ?? null };
}

export type ZonePatch = Partial<Pick<ZoneAction, "key" | "press" | "holdMs" | "label" | "gameAction">>;

/**
 * Change one zone of a widget: a patch adds the zone (named `label`) or updates it; null removes
 * it, so that part of the face only shows its state again. The widget's own key never changes.
 * Returns false when a new zone would pass MAX_ACTIONS or its id is not valid.
 */
export function setZone(button: CockpitButton, id: string, patch: ZonePatch | null, label = ""): boolean {
  const index = button.actions.findIndex((zone) => zone.id === id);
  if (patch === null) {
    if (index >= 0) button.actions = button.actions.filter((zone) => zone.id !== id);
    return true;
  }
  const clean: ZonePatch = { ...patch };
  if (clean.holdMs !== undefined) clean.holdMs = clampHold(clean.holdMs);
  if (clean.key) clean.key = { ...clean.key };
  if (clean.label !== undefined) clean.label = clean.label.trim().slice(0, MAX_LABEL_LENGTH);
  if (index >= 0) {
    button.actions[index] = { ...button.actions[index], ...clean };
    return true;
  }
  if (button.actions.length >= MAX_ACTIONS || id === MAIN_ACTION || !ACTION_ID_PATTERN.test(id)) return false;
  button.actions = [...button.actions, { id, label, key: null, press: "tap", holdMs: DEFAULT_HOLD_MS, gameAction: null, ...clean }];
  return true;
}

export function isPressable(button: CockpitButton): boolean {
  return button.type !== "display" && button.type !== "decor";
}

/** Change a widget's type, keeping what still applies. A display never keeps a key. */
export function withType(button: CockpitButton, type: WidgetType): CockpitButton {
  const card = type === "card" ? button.card : null;
  const decor = type === "decor" ? button.decor ?? "plate" : null;
  if (type === "decor") {
    const state = { field: null, activeValue: null };
    return { ...button, type, key: null, gameAction: null, press: "tap", steps: [], actions: [], card, decor, control: null, state, tile: null };
  }
  if (type === "display") return { ...button, type, key: null, gameAction: null, press: "tap", steps: [], actions: [], card, decor, control: null, tile: null };
  if (type === "button") return { ...button, type, card, decor };
  // Only a button is drawn as another control; its zones go with it.
  const actions = button.type === "button" && button.control ? [] : button.actions;
  // A card has no press of its own: only its zones send keys or game actions.
  return { ...button, type, card, decor, control: null, actions, gameAction: type === "card" ? null : button.gameAction ?? null, tile: button.tile };
}

/**
 * Draw a button as another control (null: a plain button). Zones the new control does not draw
 * are dropped, so no hidden zone can press. A zone-only control (a rocker) keeps no key of its own.
 */
export function withControl(button: CockpitButton, control: ControlKind | null): CockpitButton {
  if (button.type !== "button") return button;
  const ids = new Set((control ? CONTROL_ZONE_LIST[control] : []).map((zone) => zone.id));
  const actions = button.actions.filter((zone) => ids.has(zone.id));
  if (control && ZONE_ONLY_CONTROLS.includes(control)) {
    return { ...button, control, key: null, gameAction: null, press: "tap", steps: [], actions };
  }
  return { ...button, control, actions };
}

export type DisplayReading = {
  /** Text to show, unit included. */
  text: string;
  /** 0–100 for bars and gauges, or null when it cannot be placed on a scale. */
  percent: number | null;
  /** Lamp style: whether the value counts as "on". */
  lit: boolean;
  missing: boolean;
  /** The colour threshold the number falls in, or null (no number, or below every threshold). */
  threshold: DisplayThreshold | null;
};

/** What a display widget shows for the current telemetry value. */
export function displayReading(
  button: CockpitButton,
  values: Record<string, unknown>,
  format: (value: unknown) => string = String,
  /** Whole numbers from 10 up, one decimal below: digits that do not dance on a HUD. */
  whole = false
): DisplayReading {
  const raw = button.state.field ? values[button.state.field] : undefined;
  if (raw === undefined || raw === null) return { text: "—", percent: null, lit: false, missing: true, threshold: null };
  const display = fullDisplay(button.display);
  const unit = !display.unit ? "" : display.unit === "%" ? "%" : ` ${display.unit}`;
  const lamp = buttonState(button.state, values, format);
  // The game's "no value" float (about 3.4e38, as in instruments.ts): altitude in space, for example.
  if (typeof raw === "number" && Math.abs(raw) >= 1e30) return { text: "—", percent: null, lit: false, missing: true, threshold: null };
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return { text: lamp.text, percent: null, lit: lamp.light === "on", missing: false, threshold: null };
  }
  const { min, max } = display;
  let percent = scalePercent(display, raw);
  // With no range at all, only values from 0 to 1 fill a bar.
  if (min === null && max === null && (raw < 0 || raw > 1)) percent = null;
  if (percent !== null) percent = Math.max(0, Math.min(100, percent));
  // Values given as 0–1 read better as a percentage when the unit says so.
  const shown = shownAsPercent(display) ? raw * 100 : raw;
  const small = Math.abs(shown) < 10;
  // "|| 0": never "-0".
  const written = whole ? (small ? Math.round(shown * 10) / 10 : Math.round(shown)) || 0 : shown;
  const text = `${new Intl.NumberFormat("en-US", { maximumFractionDigits: small ? 2 : 1 }).format(written)}${unit}`;
  return { text, percent, lit: lamp.light === "on", missing: false, threshold: thresholdFor(display, shown) };
}

export function newStep(): MacroStep {
  return { key: null, press: "tap", holdMs: DEFAULT_HOLD_MS, delayMs: 500 };
}

/** How long a sequence takes, keys held and waits included (the last wait is skipped). */
export function sequenceDurationMs(steps: MacroStep[]): number {
  return steps.reduce(
    (total, step, index) =>
      total + (step.press === "hold" ? step.holdMs : step.key?.doubleTap ? 2 * TAP_MS + DOUBLE_TAP_GAP_MS : TAP_MS) + (index < steps.length - 1 ? step.delayMs : 0),
    0
  );
}

export function clampDelay(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(MAX_STEP_DELAY_MS, Math.max(0, value)));
}

/** Why a sequence cannot be saved yet, or "" when it can. */
export function sequenceProblem(button: CockpitButton): string {
  if (button.press !== "sequence") return "";
  if (button.steps.length === 0) return `${button.label}: add at least one step.`;
  const missing = button.steps.findIndex((step) => step.key === null);
  if (missing >= 0) return `${button.label}: step ${missing + 1} has no key.`;
  if (sequenceDurationMs(button.steps) > MAX_SEQUENCE_MS) return `${button.label}: a sequence can last at most ${MAX_SEQUENCE_MS / 1000} s.`;
  return "";
}

/** Why a widget cannot be saved yet, or "" when it can (same rules as controls.py). */
export function buttonProblem(button: CockpitButton): string {
  if (button.type === "card" || button.type === "decor" || zonesOnly(button)) return "";
  if (button.type !== "display") return sequenceProblem(button);
  if (!button.state.field) return `${button.label}: pick the value this display shows.`;
  const { min, max } = button.display;
  if (min !== null && max !== null && min >= max) return `${button.label}: MIN must be below MAX.`;
  const starts = fullDisplay(button.display).thresholds.map((threshold) => threshold.from);
  if (new Set(starts).size !== starts.length) return `${button.label}: two thresholds start at the same value.`;
  return "";
}

/** A number typed in the editor: empty means "not set". */
export function optionalNumber(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : null;
}

export function parseRunningMacro(raw: unknown): RunningMacro | null {
  if (typeof raw !== "object" || raw === null) return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.buttonId !== "string" || typeof data.step !== "number" || typeof data.steps !== "number") return null;
  return { buttonId: data.buttonId, step: data.step, steps: data.steps };
}

/** Whether a press sends something: a key, or a game action the server tries first (5.0). */
export const canPress = (target: { key: BoundKey | null; gameAction?: string | null }) => !!(target.key || target.gameAction);

/** What a button shows instead of its key. */
export function pressText(button: CockpitButton, running: RunningMacro | null): string {
  if (button.press === "sequence") {
    if (running?.buttonId === button.id) return `STEP ${running.step}/${running.steps} · STOP`;
    const seconds = sequenceDurationMs(button.steps) / 1000;
    return `${button.steps.length} STEP${button.steps.length === 1 ? "" : "S"} · ${seconds.toFixed(1)} S`;
  }
  // Seconds, not milliseconds: "Y · HOLD 0.8 S" fits a key chip where "HOLD 800 MS" was cut off.
  const chip = !button.key && button.gameAction ? gameActionLabel(button.gameAction) : keyText(button.key);
  return `${chip}${button.press === "hold" ? ` · HOLD ${Number((button.holdMs / 1000).toFixed(2))} S` : ""}`;
}

export function allButtonIds(controls: CockpitControls): string[] {
  return controls.panels.flatMap((panel) => panel.buttons.map((button) => button.id));
}

export function clampHold(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_HOLD_MS;
  return Math.round(Math.min(MAX_HOLD_MS, Math.max(MIN_HOLD_MS, value)));
}

/** Move an item one step within its list, returning a new list. */
export function moveItem<T>(items: T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

// --- Star Citizen keybinds: the game's defaults (read from Data.p4k, see game_data.py) with the
// player's rebinds from actionmaps.xml applied (see sc_keybinds.py) ---

export type GameBind = {
  action: string;
  label: string;
  key: BoundKey | null;
  press: "tap" | "hold";
  /** How long to hold, for an action the game fires only after a long press; null otherwise. */
  holdMs: number | null;
  /** The game's group (Options → Keybindings), e.g. "Vehicles - Cockpit"; null when unknown. */
  group: string | null;
  /** "yours": changed in the game; "default": the game's default (or the app's own list). */
  source: "yours" | "default";
  /** Why the bind cannot be sent (mouse, unbound…), or null. */
  problem: string | null;
};

export type GameBinds = {
  branches: string[];
  branch: string | null;
  file: string | null;
  defaultsVersion: string;
  /** "game": read from the game's own files; "table": the app's short list. */
  defaultsSource: "game" | "table";
  error: string | null;
  actions: GameBind[];
};

function parseKey(raw: unknown): BoundKey | null {
  if (typeof raw !== "object" || raw === null) return null;
  const key = raw as Record<string, unknown>;
  if (typeof key.code !== "string" || !SUPPORTED_KEY_CODES.has(key.code) || typeof key.label !== "string") return null;
  const bound: BoundKey = { code: key.code, label: key.label, ctrl: key.ctrl === true, shift: key.shift === true, alt: key.alt === true };
  if (bound.ctrl && key.rightCtrl === true) bound.rightCtrl = true;
  if (bound.shift && key.rightShift === true) bound.rightShift = true;
  if (bound.alt && key.rightAlt === true) bound.rightAlt = true;
  if (key.doubleTap === true) bound.doubleTap = true;
  return bound;
}

export function parseGameBinds(raw: unknown): GameBinds {
  const data = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" ? value : null);
  const actions = Array.isArray(data.actions) ? data.actions : [];
  return {
    branches: Array.isArray(data.branches) ? data.branches.filter((item): item is string => typeof item === "string") : [],
    branch: text(data.branch),
    file: text(data.file),
    defaultsVersion: text(data.defaultsVersion) ?? "",
    defaultsSource: data.defaultsSource === "game" ? "game" : "table",
    error: text(data.error),
    actions: actions.flatMap((item): GameBind[] => {
      if (typeof item !== "object" || item === null) return [];
      const entry = item as Record<string, unknown>;
      if (typeof entry.action !== "string" || typeof entry.label !== "string") return [];
      const key = parseKey(entry.key);
      const hold = entry.press === "hold" && typeof entry.holdMs === "number";
      return [
        {
          action: entry.action,
          label: entry.label,
          key,
          press: hold ? "hold" : "tap",
          holdMs: hold ? clampHold(entry.holdMs as number) : null,
          group: text(entry.group),
          source: entry.source === "yours" ? "yours" : "default",
          problem: key ? null : text(entry.problem) ?? "Cannot be sent."
        }
      ];
    })
  };
}

/** One line of the picker, e.g. "Landing mode / gear · N" or "Pitch up · Unbound in the game." */
export function bindOption(bind: GameBind): string {
  if (!bind.key) return `${bind.label} · ${bind.problem}`;
  const hold = bind.press === "hold" && bind.holdMs !== null ? ` · HOLD ${Number((bind.holdMs / 1000).toFixed(2))} S` : "";
  return `${bind.label} · ${keyText(bind.key)}${hold}`;
}

/**
 * The picker's groups: the player's own binds first, then the defaults by the game's groups, in
 * the game's order. Defaults from the app's short list share one group.
 */
export function bindGroups(binds: GameBinds): { label: string; binds: GameBind[] }[] {
  const groups: { label: string; binds: GameBind[] }[] = [];
  const yours = binds.actions.filter((bind) => bind.source === "yours");
  if (yours.length) groups.push({ label: "YOUR BINDS", binds: yours });
  const fallback = binds.defaultsSource === "game" ? `GAME DEFAULTS · ${binds.defaultsVersion}` : `GAME DEFAULTS · ${binds.defaultsVersion} · CHECK IN GAME`;
  const byName = new Map<string, GameBind[]>();
  for (const bind of binds.actions) {
    if (bind.source !== "default") continue;
    const name = bind.group ? bind.group.toUpperCase() : fallback;
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name)!.push(bind);
  }
  for (const [label, list] of byName) groups.push({ label, binds: list });
  return groups;
}

/** The hold time a picked bind gives a press: the game's long press, else what was set before. */
export function pickedHold(bind: GameBind, current: number): number {
  return bind.press === "hold" && bind.holdMs !== null ? bind.holdMs : current;
}

export type PlacedWidget = { button: CockpitButton; pos: WidgetPos };
type Cells = boolean[][];

/** Sizes tried for widgets without a place, in 8×5 cells, biggest first: the first where they all fit wins. */
const AUTO_SIZES: readonly [number, number][] = [[4, 5], [2, 5], [2, 2], [2, 1], [1, 1]];

function autoSizes(grid: Grid): [number, number][] {
  const sizes = AUTO_SIZES.map(([w, h]): [number, number] => {
    const size = cellsOn({ w, h }, grid);
    return [size.w, size.h];
  });
  // Finer grids can go down to half an 8×5 cell when space is short (1×1 on 16×10, 3×3 on 48×27).
  if (grid.columns > PAGE_COLUMNS) {
    const half = touchSize(grid);
    sizes.push([half.w, half.h]);
  }
  return sizes;
}

export type Size = { w: number; h: number };

/**
 * A size given in 8×5 cells, on another grid. Each axis scales on its own: 48×27 is ×6 across
 * but ×5.4 down. Sizes round to the nearest cell (minimums pass Math.floor), at least one cell.
 */
export function cellsOn(size: Size, grid: Grid, round: (value: number) => number = Math.round): Size {
  return {
    w: Math.min(grid.columns, Math.max(1, round((size.w * grid.columns) / PAGE_COLUMNS))),
    h: Math.min(grid.rows, Math.max(1, round((size.h * grid.rows) / PAGE_ROWS)))
  };
}

/** Half an 8×5 cell: below it, a widget is too small to tap on a phone (1×1 on 8×5 and 16×10, 3×3 on 48×27). */
export function touchSize(grid: Grid): Size {
  return cellsOn({ w: 0.5, h: 0.5 }, grid);
}

/**
 * Smallest size of a card on the phone pages, in 8×5 cells: below it, its zones get too small to
 * tap. Other widgets can be 1×1.
 */
const CARD_MIN_CELLS: Readonly<Record<CardName, Size> & Partial<Record<InstrumentName, Size>>> = {
  "ship-systems": { w: 4, h: 2 },
  "gear-vtol": { w: 2, h: 2 },
  // The DASHBOARD's own cards are scaled to fit (CardFace): 2×2 still shows the whole card. A
  // card with parts to press stays wide enough for them to be tapped.
  flight: { w: 2, h: 2 },
  ship: { w: 2, h: 2 },
  shields: { w: 2, h: 2 },
  fuel: { w: 2, h: 2 },
  power: { w: 2, h: 2 },
  weapons: { w: 3, h: 2 },
  vitals: { w: 2, h: 2 },
  environment: { w: 2, h: 2 },
  "flight-settings": { w: 3, h: 2 },
  events: { w: 2, h: 2 },
  missions: { w: 2, h: 2 },
  "foot-status": { w: 2, h: 2 },
  "ship-shields": { w: 2, h: 2 },
  map: { w: 2, h: 2 },
  "map-near": { w: 2, h: 2 },
  "hud-shields": { w: 1, h: 1 },
  "hud-weapons": { w: 1, h: 1 },
  "hud-vitals": { w: 1, h: 1 },
  "hud-quantum": { w: 1, h: 1 },
  "hud-mission": { w: 1, h: 1 }
};
/**
 * Same for controls with several zones: each part stays at least half an 8×5 cell, big enough to
 * tap. A keypad at its smallest is wider than tall, so it draws 4 keys across and 3 down.
 */
const CONTROL_MIN_CELLS: Readonly<Partial<Record<ControlKind, Size>>> = {
  rocker: { w: 1, h: 2 },
  rotary: { w: 2, h: 2 },
  selector: { w: 2, h: 1 },
  keypad: { w: 2, h: 2 }
};
const ONE_CELL: Size = { w: 1, h: 1 };

/** Smallest size a widget may take on a panel's grid (doubled on a 16×10 grid). */
type Sized = { type: WidgetType; card?: CardName | InstrumentName | null; control?: ControlKind | null };

export function minSize(button: Sized, grid: Grid = GRIDS[DEFAULT_GRID]): Size {
  const cells =
    button.type === "card" && button.card
      ? CARD_MIN_CELLS[button.card]
      : button.type === "button" && button.control
      ? CONTROL_MIN_CELLS[button.control]
      : undefined;
  if (!cells) return ONE_CELL;
  // Rounded down: a card converted from a coarser grid (edges rounded, see regrid) always keeps it.
  return cellsOn(cells, grid, Math.floor);
}

/**
 * Smallest size the editor lets a widget take by hand: a card's minimum, and for anything that
 * can be tapped, half an 8×5 cell. Decorations are never tapped, so they can be one cell thin.
 */
export function smallestSize(button: Sized, grid: Grid = GRIDS[DEFAULT_GRID]): Size {
  const card = minSize(button, grid);
  if (button.type === "decor") return card;
  const touch = touchSize(grid);
  return { w: Math.max(card.w, touch.w), h: Math.max(card.h, touch.h) };
}

const needsRoom = (button: CockpitButton, grid: Grid) => {
  const min = minSize(button, grid);
  return min.w > 1 || min.h > 1;
};

function emptyCells(grid: Grid): Cells {
  return Array.from({ length: grid.rows }, () => Array<boolean>(grid.columns).fill(false));
}

function inside(grid: Grid, { x, y, w, h }: Omit<WidgetPos, "page">): boolean {
  return x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= grid.columns && y + h <= grid.rows;
}

function fits(cells: Cells, grid: Grid, x: number, y: number, w: number, h: number): boolean {
  if (!inside(grid, { x, y, w, h })) return false;
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) if (cells[row][col]) return false;
  return true;
}

function take(cells: Cells, { x, y, w, h }: WidgetPos) {
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) cells[row][col] = true;
}

/** Puts as many widgets as fit at size w×h into the free cells of one page; returns their places. */
function flow(cells: Cells, grid: Grid, page: number, count: number, w: number, h: number): WidgetPos[] {
  const places: WidgetPos[] = [];
  for (let y = 0; y < grid.rows && places.length < count; y++) {
    for (let x = 0; x < grid.columns && places.length < count; x++) {
      if (!fits(cells, grid, x, y, w, h)) continue;
      const pos = { page, x, y, w, h };
      take(cells, pos);
      places.push(pos);
    }
  }
  return places;
}

/**
 * Phone pages for one panel: widgets with a place keep it; the others fill the free cells
 * from the first page on, as big as they can all be on that page.
 */
export function pageLayout(buttons: CockpitButton[], grid: Grid = GRIDS[DEFAULT_GRID]): PlacedWidget[][] {
  const pages: PlacedWidget[][] = [];
  const cells: Cells[] = [];
  const open = (index: number) => {
    while (pages.length <= index) {
      pages.push([]);
      cells.push(emptyCells(grid));
    }
  };
  open(0);
  const rest: CockpitButton[] = [];
  for (const button of buttons) {
    const pos = button.pos;
    if (pos && Number.isInteger(pos.page) && pos.page >= 0 && pos.page < MAX_PAGES) {
      open(pos.page);
      // A placed decoration only has to stay on the page: it takes no cell.
      if (isDecor(button) ? inside(grid, pos) : fits(cells[pos.page], grid, pos.x, pos.y, pos.w, pos.h)) {
        if (!isDecor(button)) take(cells[pos.page], pos);
        pages[pos.page].push({ button, pos });
        continue;
      }
    }
    rest.push(button);
  }
  const sizes = autoSizes(grid);
  for (let page = 0; rest.length > 0; page++) {
    open(page);
    // Cards go first, each at its smallest size, so the flow below never shrinks them. One that
    // does not fit waits for the next page (an empty page always has room for it).
    for (const button of rest.filter((item) => needsRoom(item, grid))) {
      const min = minSize(button, grid);
      const [pos] = flow(cells[page], grid, page, 1, min.w, min.h);
      if (!pos) continue;
      pages[page].push({ button, pos });
      rest.splice(rest.indexOf(button), 1);
    }
    const small = rest.filter((item) => !needsRoom(item, grid));
    if (small.length === 0) continue;
    let placed: WidgetPos[] = [];
    for (const [index, [w, h]] of sizes.entries()) {
      const trial = cells[page].map((row) => [...row]);
      placed = flow(trial, grid, page, small.length, w, h);
      if (placed.length === small.length || index === sizes.length - 1) {
        cells[page] = trial;
        break;
      }
    }
    placed.forEach((pos, index) => {
      pages[page].push({ button: small[index], pos });
      rest.splice(rest.indexOf(small[index]), 1);
    });
  }
  while (pages.length > 1 && pages[pages.length - 1].length === 0) pages.pop();
  // Decorations first: drawn first, they stay under the widgets.
  for (const page of pages) page.sort((a, b) => Number(isDecor(b.button)) - Number(isDecor(a.button)));
  return pages;
}

function overlap(a: WidgetPos, b: WidgetPos): boolean {
  return a.page === b.page && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Whether a widget can go to `pos` without leaving its page or covering another widget. */
export function canPlace(
  placed: PlacedWidget[],
  id: string,
  pos: WidgetPos,
  grid: Grid = GRIDS[DEFAULT_GRID],
  decor: boolean = placed.some((item) => item.button.id === id && isDecor(item.button))
): boolean {
  if (!Number.isInteger(pos.page) || pos.page < 0 || pos.page >= MAX_PAGES || !inside(grid, pos)) return false;
  // Decorations and widgets are on two layers: neither blocks the other, and decorations may overlap.
  if (decor) return true;
  return placed.every((item) => item.button.id === id || isDecor(item.button) || !overlap(item.pos, pos));
}

/** Places for every widget the pages show, so that moving one does not reflow the others. */
export function frozenPlaces(buttons: CockpitButton[], grid: Grid = GRIDS[DEFAULT_GRID]): Map<string, WidgetPos> {
  return new Map(pageLayout(buttons, grid).flat().map(({ button, pos }) => [button.id, { ...pos }]));
}

/** A drag of (dx, dy) cells: "move" shifts the widget, "resize" changes its size from the corner. */
export function draggedPos(
  start: WidgetPos,
  dx: number,
  dy: number,
  mode: "move" | "resize",
  grid: Grid = GRIDS[DEFAULT_GRID],
  min: Size = ONE_CELL
): WidgetPos {
  if (mode === "move") {
    return {
      ...start,
      x: Math.max(0, Math.min(grid.columns - start.w, start.x + dx)),
      y: Math.max(0, Math.min(grid.rows - start.h, start.y + dy))
    };
  }
  return {
    ...start,
    // Never below the widget's smallest size, even if that leaves the page (canPlace then refuses).
    w: Math.max(min.w, Math.min(grid.columns - start.x, start.w + dx)),
    h: Math.max(min.h, Math.min(grid.rows - start.y, start.h + dy))
  };
}

/**
 * The layers of one page, top first: widgets above, decorations below. Within each group a
 * widget later in the panel is drawn later, so it is on top.
 */
export function layerRows(page: PlacedWidget[]): { widgets: CockpitButton[]; decorations: CockpitButton[] } {
  const top = [...page].reverse().map((item) => item.button);
  return { widgets: top.filter((button) => !isDecor(button)), decorations: top.filter(isDecor) };
}

/**
 * Move one layer up (drawn later) or down among the widgets of its group on the same page:
 * it swaps places in the panel's list with its neighbour. Returns the new list.
 */
export function moveLayer(buttons: CockpitButton[], id: string, up: boolean, page: PlacedWidget[]): CockpitButton[] {
  const target = buttons.find((button) => button.id === id);
  if (!target) return buttons;
  const group = new Set(page.filter((item) => isDecor(item.button) === isDecor(target)).map((item) => item.button.id));
  const order = buttons.filter((button) => group.has(button.id));
  const neighbour = order[order.indexOf(target) + (up ? 1 : -1)];
  if (!neighbour) return buttons;
  const result = [...buttons];
  const from = result.indexOf(target);
  const to = result.indexOf(neighbour);
  [result[from], result[to]] = [result[to], result[from]];
  return result;
}

/** Lines a drag snapped to, in cells from the page's left (x) and top (y) edges. */
export type SnapGuides = { x: number[]; y: number[] };

/** How close, in cells, an edge must come to snap: only the fine grid snaps (2 cells on 48×27). */
export function snapDistance(grid: Grid): number {
  return grid.columns > 16 ? 2 : 0;
}

/**
 * Snapping for a pointer drag on a fine grid: an edge that comes within snapDistance cells of
 * the page's edge or of another widget's or decoration's edge on the same page lines up with it.
 * "move" shifts the widget (either edge may snap); "resize" moves its right and bottom edges.
 * The caller still checks the result (canPlace, smallest size) and keeps `pos` if it fails.
 */
export function snapPos(
  pos: WidgetPos,
  mode: "move" | "resize",
  placed: PlacedWidget[],
  id: string,
  grid: Grid = GRIDS[DEFAULT_GRID]
): { pos: WidgetPos; guides: SnapGuides } {
  const reach = snapDistance(grid);
  const guides: SnapGuides = { x: [], y: [] };
  if (reach === 0) return { pos, guides };
  const others = placed.filter((item) => item.button.id !== id && item.pos.page === pos.page).map((item) => item.pos);
  const lines = (start: "x" | "y", size: "w" | "h", end: number) => [
    0,
    end,
    ...others.flatMap((other) => [other[start], other[start] + other[size]])
  ];
  /** The smallest shift (within reach) that puts one of `edges` on one of `targets`. */
  const nearest = (edges: number[], targets: number[]): { shift: number; line: number } | null => {
    let best: { shift: number; line: number } | null = null;
    for (const line of targets) {
      for (const edge of edges) {
        const shift = line - edge;
        if (Math.abs(shift) <= reach && (best === null || Math.abs(shift) < Math.abs(best.shift))) best = { shift, line };
      }
    }
    return best;
  };
  const result = { ...pos };
  const across = nearest(mode === "move" ? [pos.x, pos.x + pos.w] : [pos.x + pos.w], lines("x", "w", grid.columns));
  if (across) {
    if (mode === "move") result.x += across.shift;
    else result.w += across.shift;
    guides.x.push(across.line);
  }
  const down = nearest(mode === "move" ? [pos.y, pos.y + pos.h] : [pos.y + pos.h], lines("y", "h", grid.rows));
  if (down) {
    if (mode === "move") result.y += down.shift;
    else result.h += down.shift;
    guides.y.push(down.line);
  }
  return { pos: result, guides };
}

/**
 * Positions after switching a panel to another grid, by widget id. Each edge moves on its own
 * axis (48×27 is not a multiple of 8×5). Toward a finer grid, edges that fall between cells are
 * rounded to the nearest one: widgets that did not overlap still do not, and none shrinks. Toward
 * a coarser grid every edge must fall on a cell, or null: something would have to move.
 */
export function regrid(buttons: CockpitButton[], from: GridName, to: GridName): Map<string, WidgetPos | null> | null {
  const source = GRIDS[from];
  const target = GRIDS[to];
  const finer = target.columns >= source.columns && target.rows >= source.rows;
  const edge = (value: number, cells: number, toCells: number): number | null => {
    const exact = (value * toCells) / cells;
    if (Number.isInteger(exact)) return exact;
    return finer ? Math.round(exact) : null;
  };
  const result = new Map<string, WidgetPos | null>();
  for (const button of buttons) {
    if (!button.pos) {
      result.set(button.id, null);
      continue;
    }
    const { page, x, y, w, h } = button.pos;
    const left = edge(x, source.columns, target.columns);
    const right = edge(x + w, source.columns, target.columns);
    const top = edge(y, source.rows, target.rows);
    const bottom = edge(y + h, source.rows, target.rows);
    if (left === null || right === null || top === null || bottom === null) return null;
    result.set(button.id, { page, x: left, y: top, w: right - left, h: bottom - top });
  }
  return result;
}

/**
 * First free place of size w×h on a page, scanning rows from the top; if that size does not fit,
 * the biggest free place below it, down to `min`. Null when the page is full.
 */
export function findFreePlace(
  placed: PlacedWidget[],
  id: string,
  page: number,
  w: number,
  h: number,
  grid: Grid = GRIDS[DEFAULT_GRID],
  min: Size = ONE_CELL,
  decor = false
): WidgetPos | null {
  if (page < 0 || page >= MAX_PAGES) return null;
  const want = { w: Math.max(min.w, Math.min(grid.columns, w)), h: Math.max(min.h, Math.min(grid.rows, h)) };
  const taken = decor
    ? []
    : placed.filter((item) => item.pos.page === page && item.button.id !== id && !isDecor(item.button)).map((item) => item.pos);
  const rect = freeRect(taken, grid, want, min);
  return rect && { page, ...rect };
}

// --- In-game actions (Star Citizen 5.0): sent by a press instead of the key ---

export type GameAction = { action: string; category: string; holdable: boolean };
export type GameActionList = { actions: GameAction[] | null; problem: string | null };

/** The server's answer to /api/game-actions, checked. */
export function parseGameActions(raw: unknown): GameActionList {
  const data = (raw ?? {}) as Record<string, unknown>;
  const list = Array.isArray(data.actions)
    ? data.actions.flatMap((item) => {
        const entry = item as Record<string, unknown> | null;
        if (!entry || typeof entry.action !== "string" || !/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(entry.action)) return [];
        return [{ action: entry.action, category: typeof entry.category === "string" ? entry.category : "", holdable: entry.holdable === true }];
      })
    : null;
  return { actions: list, problem: typeof data.problem === "string" ? data.problem : null };
}

const ACTION_WORDS: Record<string, string> = {
  ifcs: "", gsafe: "G-SAFE", esp: "ESP", vtol: "VTOL", qdrive: "QUANTUM DRIVE", atc: "ATC", hmd: "HEADSET",
  foip: "FOIP", pc: "", pit: "", nav: "NAV", scm: "SCM", gmeter: "G-METER", ui: "UI", pip: "PIP"
};

/** A readable name for a game action: "v_ifcs_gsafe_on" → "GSAFE ON", "toggleEquipHelmet" → "TOGGLE EQUIP HELMET". */
export function gameActionLabel(action: string): string {
  const words = action
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .split("_")
    .filter(Boolean);
  if (words[0] === "v" && words.length > 1) words.shift();
  return words
    .map((word) => (word.toLowerCase() in ACTION_WORDS ? ACTION_WORDS[word.toLowerCase()] : word.toUpperCase()))
    .filter(Boolean)
    .join(" ");
}

const CATEGORY_NAMES: Record<string, string> = {
  spaceship_movement: "FLIGHT", seat_general: "SEAT & DOORS", spaceship_power: "POWER", spaceship_weapons: "WEAPONS",
  spaceship_salvage: "SALVAGE", spaceship_mining: "MINING", spaceship_scanning: "SCANNING", spaceship_radar: "RADAR",
  spaceship_quantum: "QUANTUM", spaceship_docking: "DOCKING", spaceship_general: "SHIP", spaceship_target_hailing: "COMMS",
  lights_controller: "LIGHTS", player: "PLAYER", player_choice: "PLAYER", player_emotes: "EMOTES",
  player_input_optical_tracking: "HEAD TRACKING"
};

/** The heading of a game category ("spaceship_power" → "POWER"). */
export function gameCategoryLabel(category: string): string {
  return CATEGORY_NAMES[category] ?? (category.replace(/_/g, " ").toUpperCase() || "OTHER");
}

/** Actions grouped under their category's heading, groups in the order first met. */
export function gameActionGroups(actions: readonly GameAction[]): { label: string; actions: GameAction[] }[] {
  const groups = new Map<string, GameAction[]>();
  for (const action of actions) {
    const label = gameCategoryLabel(action.category);
    groups.set(label, [...(groups.get(label) ?? []), action]);
  }
  return [...groups].map(([label, list]) => ({ label, actions: list }));
}
