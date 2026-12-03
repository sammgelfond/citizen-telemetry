/**
 * Widgets the INSERT gallery offers. Each one is only a starting point: once inserted, the
 * widget is the player's own and every setting can change. Data only: cockpit.ts builds the
 * widget (fromTemplate) and finds its place (insertPlace).
 */
import type { TemplateWidget } from "./cockpit";

export type GalleryTab = "buttons" | "switches" | "screens" | "dashboard" | "decor";

export const GALLERY_TABS: readonly { id: GalleryTab; label: string; empty: string }[] = [
  { id: "buttons", label: "BUTTONS", empty: "No button yet." },
  { id: "switches", label: "SWITCHES", empty: "No switch yet." },
  { id: "screens", label: "SCREENS", empty: "No screen yet." },
  { id: "dashboard", label: "DASHBOARD", empty: "No dashboard card yet." },
  { id: "decor", label: "DECOR", empty: "No decoration yet." }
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
const show = (field: string, style: "number" | "bar" | "gauge" | "lamp", min: number | null, max: number | null, unit: string) => ({
  type: "display" as const,
  key: null,
  state: watch(field),
  display: { style, min, max, unit }
});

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
  { id: "screen-number", tab: "screens", name: "Number", size: { w: 2, h: 1 }, widget: { label: "VALUE", type: "display", key: null, display: { ...NO_DISPLAY } } },
  { id: "screen-bar", tab: "screens", name: "Bar", size: { w: 4, h: 1 }, widget: { label: "LEVEL", type: "display", key: null, display: { ...NO_DISPLAY, style: "bar" } } },
  { id: "screen-gauge", tab: "screens", name: "Gauge", size: { w: 2, h: 2 }, widget: { label: "GAUGE", type: "display", key: null, display: { ...NO_DISPLAY, style: "gauge" } } },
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
  { id: "power", tab: "switches", name: "Main power", size: { w: 2, h: 2 }, widget: { label: "POWER", type: "guarded", key: key("KeyU", "U"), state: watch("vehicle.state.power.powerplants") } },
  { id: "shields-bar", tab: "screens", name: "Shields", size: { w: 4, h: 1 }, widget: { label: "SHIELDS", ...show("vehicle.state.shields.level", "bar", 0, 1, "%") } },
  { id: "hull-bar", tab: "screens", name: "Hull", size: { w: 4, h: 1 }, widget: { label: "HULL", ...show("vehicle.state.health", "bar", 0, 1, "%") } },
  { id: "hydrogen-bar", tab: "screens", name: "Hydrogen fuel", size: { w: 4, h: 1 }, widget: { label: "HYDROGEN", ...show(`${INSTRUMENTS}.hydrogen_fuel`, "bar", 0, 1, "%") } },
  { id: "quantum-bar", tab: "screens", name: "Quantum fuel", size: { w: 4, h: 1 }, widget: { label: "QUANTUM FUEL", ...show(`${INSTRUMENTS}.quantum_fuel`, "bar", 0, 1, "%") } },
  { id: "speed", tab: "screens", name: "Speed", size: { w: 2, h: 1 }, widget: { label: "SPEED", ...show(`${INSTRUMENTS}.speed`, "number", null, null, "m/s") } },
  { id: "g-gauge", tab: "screens", name: "G-force", size: { w: 2, h: 2 }, widget: { label: "G-FORCE", ...show(`${INSTRUMENTS}.g_meter.current`, "gauge", 0, 9, "G") } },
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
