/**
 * Widgets the INSERT gallery offers. Each one is only a starting point: once inserted, the
 * widget is the player's own and every setting can change. Data only: cockpit.ts builds the
 * widget (fromTemplate) and finds its place (insertPlace).
 */
import type { CockpitButton, DisplaySettings, DisplayThreshold, Grid, TemplateWidget, WidgetPos } from "./cockpit";

export type GalleryTab = "buttons" | "switches" | "screens" | "dashboard" | "decor" | "mine";

export const GALLERY_TABS: readonly { id: GalleryTab; label: string; empty: string }[] = [
  { id: "buttons", label: "BUTTONS", empty: "No button yet." },
  { id: "switches", label: "SWITCHES", empty: "No switch yet." },
  { id: "screens", label: "SCREENS", empty: "No screen yet." },
  { id: "dashboard", label: "DASHBOARD", empty: "No dashboard card yet." },
  { id: "decor", label: "DECOR", empty: "No decoration yet." },
  { id: "mine", label: "MINE", empty: "No template of yours yet. Pick a widget, then SAVE AS TEMPLATE on the right." }
];

export type WidgetTemplate = {
  id: string;
  tab: GalleryTab;
  /** Name in the gallery. */
  name: string;
  /** Size in cells of the 8×5 grid (doubled on a 16×10 panel). */
  size: { w: number; h: number };
  /** What the widget starts with; everything else takes the defaults of a new button. */
  widget: TemplateWidget;
};

const NO_DISPLAY = { style: "number" as const, min: null, max: null, unit: "" };
const ROUND = { accent: null, backlight: null, textSize: "normal" as const, shape: "round" as const };
const BIG = { accent: null, backlight: null, textSize: "large" as const, shape: "rounded" as const };

/** A key as the game binds it by default (sc_keybinds.py, DEFAULT_BINDS). */
const key = (code: string, label: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  code,
  label,
  ctrl: mods.ctrl ?? false,
  shift: mods.shift ?? false,
  alt: mods.alt ?? false
});
const watch = (field: string, activeValue: string | null = null) => ({ field, activeValue });
const show = (
  field: string,
  style: "number" | "bar" | "gauge" | "lamp",
  min: number | null,
  max: number | null,
  unit: string,
  extra: Partial<DisplaySettings> = {}
) => ({
  type: "display" as const,
  key: null,
  state: watch(field),
  display: { style, min, max, unit, ...extra }
});

/** Colour thresholds, from the lowest value up (in the number as shown: 25 is 25 %). */
const band = (from: number, color: string, label: string, blink = false): DisplayThreshold => ({ from, color, label, blink });
const GREEN = "#5dd39e";
const AMBER = "#ffb347";
const RED = "#ff5a4a";
/** A level that runs out: red and blinking near empty, amber when low, green otherwise. */
const LEVEL = [band(0, RED, "CRITICAL", true), band(25, AMBER, "LOW"), band(50, GREEN, "OK")];
/** G-force: fine, then heavy, then blackout territory. */
/** LEVEL is written in percent: it fits values from 0 to 1 shown as 0–100 %. */
const PERCENT = { min: 0, max: 1, unit: "%" };
const G_LOAD = [band(0, GREEN, "OK"), band(5, AMBER, "HIGH"), band(7.5, RED, "DANGER", true)];

/** A decoration: it never presses anything and sits under the widgets. */
const decor = (kind: "frame" | "divider" | "text" | "stripe" | "plate" | "image", label: string) => ({
  label,
  type: "decor" as const,
  decor: kind,
  key: null
});

const FLIGHT = "vehicle.state.flight";
const INSTRUMENTS = `${FLIGHT}.instruments`;

export const TEMPLATES: readonly WidgetTemplate[] = [
  // Blank widgets: pick the key and the state light yourself.
  { id: "push", tab: "buttons", name: "Push button", size: { w: 2, h: 1 }, widget: { label: "BUTTON" } },
  { id: "push-big", tab: "buttons", name: "Big button", size: { w: 2, h: 2 }, widget: { label: "BUTTON", style: BIG } },
  { id: "push-round", tab: "buttons", name: "Round button", size: { w: 1, h: 1 }, widget: { label: "BTN", style: ROUND } },
  { id: "push-hold", tab: "buttons", name: "Hold button", size: { w: 2, h: 1 }, widget: { label: "HOLD", press: "hold" } },
  { id: "toggle", tab: "switches", name: "Toggle switch", size: { w: 2, h: 2 }, widget: { label: "SWITCH", type: "toggle" } },
  { id: "guarded", tab: "switches", name: "Guarded switch", size: { w: 2, h: 2 }, widget: { label: "GUARDED", type: "guarded" } },
  { id: "hold-ring", tab: "switches", name: "Hold ring", size: { w: 2, h: 2 }, widget: { label: "HOLD", control: "hold-ring" } },
  { id: "rocker", tab: "switches", name: "Rocker", size: { w: 1, h: 2 }, widget: { label: "ROCKER", control: "rocker", key: null } },
  { id: "rotary", tab: "switches", name: "Rotary knob", size: { w: 2, h: 2 }, widget: { label: "ROTARY", control: "rotary", key: null } },
  { id: "selector", tab: "switches", name: "3-position selector", size: { w: 3, h: 2 }, widget: { label: "SELECTOR", control: "selector", key: null } },
  { id: "keypad", tab: "buttons", name: "Keypad", size: { w: 3, h: 3 }, widget: { label: "KEYPAD", control: "keypad", key: null } },
  { id: "screen-number", tab: "screens", name: "Number", size: { w: 2, h: 1 }, widget: { label: "VALUE", type: "display", key: null, display: { ...NO_DISPLAY } } },
  { id: "screen-bar", tab: "screens", name: "Bar", size: { w: 4, h: 1 }, widget: { label: "LEVEL", type: "display", key: null, display: { ...NO_DISPLAY, style: "bar" } } },
  { id: "screen-gauge", tab: "screens", name: "Gauge", size: { w: 2, h: 2 }, widget: { label: "GAUGE", type: "display", key: null, display: { ...NO_DISPLAY, style: "gauge" } } },
  { id: "screen-status", tab: "screens", name: "Status", size: { w: 2, h: 1 }, widget: { label: "STATUS", type: "display", key: null, display: { ...NO_DISPLAY, ...PERCENT, status: true, thresholds: LEVEL } } },
  { id: "screen-segments", tab: "screens", name: "Segments", size: { w: 4, h: 1 }, widget: { label: "LEVEL", type: "display", key: null, display: { ...NO_DISPLAY, ...PERCENT, style: "bar", segments: 10, thresholds: LEVEL } } },
  { id: "screen-lamp", tab: "screens", name: "Lamp", size: { w: 1, h: 1 }, widget: { label: "LAMP", type: "display", key: null, display: { ...NO_DISPLAY, style: "lamp" } } },

  // Ready to use: the game's default key and the matching state.
  { id: "flight-ready", tab: "buttons", name: "Flight ready", size: { w: 2, h: 1 }, widget: { label: "FLIGHT READY", key: key("KeyR", "R") } },
  { id: "quantum", tab: "buttons", name: "Quantum mode", size: { w: 2, h: 1 }, widget: { label: "QUANTUM", key: key("KeyB", "B") } },
  { id: "atc", tab: "buttons", name: "Request landing", size: { w: 2, h: 1 }, widget: { label: "REQUEST LANDING", key: key("KeyN", "N", { alt: true }) } },
  { id: "decoy", tab: "buttons", name: "Decoy", size: { w: 1, h: 1 }, widget: { label: "DECOY", key: key("KeyH", "H"), style: ROUND } },
  { id: "noise", tab: "buttons", name: "Noise", size: { w: 1, h: 1 }, widget: { label: "NOISE", key: key("KeyJ", "J"), style: ROUND } },
  { id: "gear", tab: "switches", name: "Landing gear", size: { w: 2, h: 2 }, widget: { label: "LANDING GEAR", type: "toggle", key: key("KeyN", "N"), state: watch(`${FLIGHT}.state.gear`) } },
  { id: "vtol", tab: "switches", name: "VTOL", size: { w: 2, h: 2 }, widget: { label: "VTOL", type: "toggle", key: key("KeyK", "K"), state: watch(`${FLIGHT}.state.vtol`) } },
  { id: "lights", tab: "switches", name: "Lights", size: { w: 2, h: 2 }, widget: { label: "LIGHTS", type: "toggle", key: key("KeyL", "L"), state: watch("vehicle.state.lights_enabled") } },
  // The game has no default key for the doors: pick yours with FROM GAME.
  { id: "doors", tab: "switches", name: "Doors", size: { w: 2, h: 2 }, widget: { label: "DOORS", type: "toggle", key: null, state: watch("vehicle.state.doors.open_state", "DOOR_OPEN_STATE_OPENED") } },
  { id: "coupled", tab: "switches", name: "Coupled mode", size: { w: 2, h: 2 }, widget: { label: "COUPLED", type: "toggle", key: key("KeyC", "C", { alt: true }), state: watch(`${FLIGHT}.settings.ifcs_coupled.enabled`) } },
  { id: "power-hold", tab: "switches", name: "Main power (hold)", size: { w: 2, h: 2 }, widget: { label: "POWER", control: "hold-ring", key: key("KeyU", "U"), state: watch("vehicle.state.power.powerplants") } },
  { id: "power", tab: "switches", name: "Main power", size: { w: 2, h: 2 }, widget: { label: "POWER", type: "guarded", key: key("KeyU", "U"), state: watch("vehicle.state.power.powerplants") } },
  { id: "shields-bar", tab: "screens", name: "Shields", size: { w: 4, h: 1 }, widget: { label: "SHIELDS", ...show("vehicle.state.shields.level", "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "hull-bar", tab: "screens", name: "Hull", size: { w: 4, h: 1 }, widget: { label: "HULL", ...show("vehicle.state.health", "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "hydrogen-bar", tab: "screens", name: "Hydrogen fuel", size: { w: 4, h: 1 }, widget: { label: "HYDROGEN", ...show(`${INSTRUMENTS}.hydrogen_fuel`, "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "quantum-bar", tab: "screens", name: "Quantum fuel", size: { w: 4, h: 1 }, widget: { label: "QUANTUM FUEL", ...show(`${INSTRUMENTS}.quantum_fuel`, "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "shields-segments", tab: "screens", name: "Shield blocks", size: { w: 4, h: 1 }, widget: { label: "SHIELDS", ...show("vehicle.state.shields.level", "bar", 0, 1, "%", { segments: 12, thresholds: LEVEL }) } },
  { id: "hydrogen-status", tab: "screens", name: "Fuel status", size: { w: 2, h: 1 }, widget: { label: "FUEL", ...show(`${INSTRUMENTS}.hydrogen_fuel`, "number", 0, 1, "%", { status: true, thresholds: LEVEL }) } },
  { id: "speed", tab: "screens", name: "Speed", size: { w: 2, h: 1 }, widget: { label: "SPEED", ...show(`${INSTRUMENTS}.speed`, "number", null, null, "m/s") } },
  { id: "g-gauge", tab: "screens", name: "G-force", size: { w: 2, h: 2 }, widget: { label: "G-FORCE", ...show(`${INSTRUMENTS}.g_meter.current`, "gauge", 0, 9, "G", { thresholds: G_LOAD }) } },
  // Dashboard cards: the tiles with a zone press its key; the others only show their state.
  {
    id: "ship-systems",
    tab: "dashboard",
    name: "Ship systems",
    size: { w: 4, h: 2 },
    widget: {
      label: "SHIP SYSTEMS",
      type: "card",
      card: "ship-systems",
      key: null,
      actions: [
        { id: "pwr", label: "POWER", key: key("KeyU", "U"), press: "tap", holdMs: 500 },
        { id: "wpn", label: "WEAPONS", key: key("KeyP", "P"), press: "tap", holdMs: 500 },
        { id: "thr", label: "THRUST", key: key("KeyI", "I"), press: "tap", holdMs: 500 },
        { id: "shld", label: "SHIELDS", key: key("KeyO", "O"), press: "tap", holdMs: 500 },
        { id: "qdrv", label: "QUANTUM", key: key("KeyB", "B"), press: "tap", holdMs: 500 }
      ]
    }
  },
  {
    id: "gear-vtol",
    tab: "dashboard",
    name: "Gear & VTOL",
    size: { w: 3, h: 2 },
    widget: {
      label: "GEAR & VTOL",
      type: "card",
      card: "gear-vtol",
      key: null,
      actions: [
        { id: "gear", label: "LANDING GEAR", key: key("KeyN", "N"), press: "tap", holdMs: 500 },
        { id: "vtol", label: "VTOL", key: key("KeyK", "K"), press: "tap", holdMs: 500 }
      ]
    }
  },
  { id: "decor-frame", tab: "decor", name: "Frame with title", size: { w: 4, h: 3 }, widget: decor("frame", "FLIGHT") },
  { id: "decor-divider", tab: "decor", name: "Divider", size: { w: 4, h: 1 }, widget: decor("divider", "") },
  { id: "decor-divider-title", tab: "decor", name: "Titled divider", size: { w: 4, h: 1 }, widget: decor("divider", "SYSTEMS") },
  { id: "decor-text", tab: "decor", name: "Text", size: { w: 2, h: 1 }, widget: decor("text", "TEXT") },
  { id: "decor-stripe", tab: "decor", name: "Hazard stripe", size: { w: 4, h: 1 }, widget: decor("stripe", "") },
  { id: "decor-plate", tab: "decor", name: "Plate", size: { w: 2, h: 2 }, widget: decor("plate", "") },
  { id: "decor-image", tab: "decor", name: "Picture", size: { w: 2, h: 2 }, widget: decor("image", "") },
  { id: "landed", tab: "screens", name: "Landed", size: { w: 1, h: 1 }, widget: { label: "LANDED", ...show(`${FLIGHT}.state.is_landed`, "lamp", null, null, "") } }
];

// --- The player's own templates (SAVE AS TEMPLATE), stored by the app (user_templates.py) ---

/** Same limits as user_templates.py. */
export const MAX_TEMPLATE_NAME = 40;
export const MAX_USER_TEMPLATES = 100;
/** An 8×5 page (PAGE_COLUMNS × PAGE_ROWS in cockpit.ts): template sizes are given in its cells. */
const PAGE = { columns: 8, rows: 5 };

export type UserTemplate = { id: string; name: string; size: { w: number; h: number }; widget: TemplateWidget };

/** A saved template as the INSERT gallery shows it, in the MINE tab. */
export function asGalleryTemplate(template: UserTemplate): WidgetTemplate {
  return { ...template, tab: "mine" };
}

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * A template made from a widget: all of its settings, but not its id, place, or layer state
 * (hidden, locked). Its size is the place it takes now, in 8×5 cells, so it keeps its shape on
 * any grid; a widget without a place gets 2×2.
 */
export function templateFrom(button: CockpitButton, place: WidgetPos | null, grid: Grid, name: string, id: string): UserTemplate {
  const { id: _id, pos: _pos, hidden: _hidden, locked: _locked, ...settings } = structuredClone(button);
  const size = place
    ? {
        w: Math.min(PAGE.columns, Math.max(0.001, round3((place.w * PAGE.columns) / grid.columns))),
        h: Math.min(PAGE.rows, Math.max(0.001, round3((place.h * PAGE.rows) / grid.rows)))
      }
    : { w: 2, h: 2 };
  return { id, name: name.trim().slice(0, MAX_TEMPLATE_NAME), size, widget: settings };
}

/** Templates from the app's answer; anything malformed is left out. */
export function parseUserTemplates(raw: unknown): UserTemplate[] {
  const list = typeof raw === "object" && raw !== null ? (raw as { templates?: unknown }).templates : null;
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is UserTemplate => {
    if (typeof item !== "object" || item === null) return false;
    const entry = item as Record<string, unknown>;
    const size = entry.size as Record<string, unknown> | undefined;
    const widget = entry.widget as Record<string, unknown> | undefined;
    return (
      typeof entry.id === "string" &&
      typeof entry.name === "string" &&
      typeof size?.w === "number" &&
      typeof size?.h === "number" &&
      typeof widget === "object" &&
      widget !== null &&
      typeof widget.label === "string"
    );
  });
}

/** The "format" of a template pack file (user_templates.py writes and checks the same). */
export const PACK_FORMAT = "citizen-telemetry-cockpit-templates";
/** Largest pack file IMPORT reads (the PC server takes 64 MiB at most). */
export const MAX_PACK_BYTES = 48 * 1024 * 1024;

/**
 * The pack in a file's text, or the reason it is not one. Only a first look, so a wrong file gets
 * a clear message before it is sent: the server checks every template and picture again.
 */
export function readPack(text: string): { pack: Record<string, unknown> } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This file is not a Citizen Telemetry template pack (it is not JSON)." };
  }
  if (typeof data !== "object" || data === null || (data as { format?: unknown }).format !== PACK_FORMAT) {
    return { error: "This file is not a Citizen Telemetry template pack." };
  }
  const templates = (data as { templates?: unknown }).templates;
  if (!Array.isArray(templates) || templates.length === 0) return { error: "This template pack is empty." };
  return { pack: data as Record<string, unknown> };
}
