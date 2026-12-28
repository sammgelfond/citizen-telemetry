/**
 * Widgets the INSERT gallery offers. Each one is only a starting point: once inserted, the
 * widget is the player's own and every setting can change. Data only: cockpit.ts builds the
 * widget (fromTemplate) and finds its place (insertPlace).
 */
import type { CardName } from "./cards";
import type { CockpitButton, DisplaySettings, DisplayThreshold, Grid, TemplateWidget, WidgetPos } from "./cockpit";
import { isHudCard } from "./cards.ts";
import { canBeTile } from "./tiles.ts";

export type GalleryTab = "buttons" | "switches" | "screens" | "dashboard" | "decor" | "hud" | "pieces" | "mine";

export const GALLERY_TABS: readonly { id: GalleryTab; label: string; empty: string }[] = [
  // Only in the editor of a dashboard, which hands them over (dashboards/pieces.ts).
  { id: "pieces", label: "INSTRUMENTS", empty: "No instrument yet." },
  { id: "hud", label: "HUD", empty: "No HUD part yet." },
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
const key = (code: string, label: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; rightAlt?: boolean } = {}) => ({
  code,
  label,
  ctrl: mods.ctrl ?? false,
  shift: mods.shift ?? false,
  alt: (mods.alt || mods.rightAlt) ?? false,
  ...(mods.rightAlt ? { rightAlt: true } : {})
});
const watch = (field: string, activeValue: string | null = null) => ({ field, activeValue });
const show = (
  field: string,
  style: DisplaySettings["style"],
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
/** Heart rate in bpm: slow, normal, racing (as on the PILOT STATUS card). */
const HEART = [band(0, AMBER, "LOW"), band(40, GREEN, "OK"), band(160, RED, "HIGH")];
/** Radiation: none, then any (amber, as on the ENVIRONMENT card). */
const RADIATION = [band(0, GREEN, "NONE"), band(0.001, AMBER, "EXPOSED")];
/** Metres a second towards the ground (negative: going down). A rough guide, not the game's own limits. */
const DESCENT = [band(-1000, RED, "TOO FAST", true), band(-10, AMBER, "FAST"), band(-5, GREEN, "OK")];
type Key = ReturnType<typeof key>;
/** A zone of a card: one part, one key (null: the player picks it). */
const zone = (id: string, label: string, zoneKey: Key | null) => ({ id, label, key: zoneKey, press: "tap" as const, holdMs: 500 });
/** A zone the game has no default key for: it asks the game itself (5.0). */
const gameZone = (id: string, label: string, gameAction: string) => ({ ...zone(id, label, null), gameAction });
/** A dashboard card: no key of its own, only its zones press. */
const card = (name: CardName, label: string, actions: ReturnType<typeof zone>[] = []) => ({
  label,
  type: "card" as const,
  card: name,
  key: null,
  actions
});
/** A widget style coloured with one accent. */
const tint = (accent: string) => ({ accent, backlight: null, textSize: "normal" as const, shape: "rounded" as const });

/** A decoration: it never presses anything and sits under the widgets. */
const decor = (kind: "frame" | "divider" | "text" | "stripe" | "plate" | "image", label: string) => ({
  label,
  type: "decor" as const,
  decor: kind,
  key: null
});

const FLIGHT = "vehicle.state.flight";
const INSTRUMENTS = `${FLIGHT}.instruments`;

/** The icon of each button, and its second reading (tiles.ts). A button not listed is a tile without an icon. */
const TILES: Readonly<Record<string, readonly [icon: string, detail?: string]>> = {
  "flight-ready": ["bolt"],
  quantum: ["quantum", `${INSTRUMENTS}.quantum_fuel`],
  atc: ["landing"],
  decoy: ["decoy", "decoys"],
  noise: ["noise", "noise"],
  gear: ["gear", `${FLIGHT}.state.is_landed`],
  vtol: ["vtol", `${INSTRUMENTS}.radar_altitude`],
  lights: ["lights"],
  doors: ["doors"],
  "door-locks": ["lock"],
  coupled: ["link"],
  power: ["power"],
  "target-cycle": ["target"],
  "target-lock": ["target"],
  "missile-launch": ["missile"],
  "missile-next": ["missile"],
  "missile-mode": ["missile"],
  "scan-ping": ["ping"],
  "scan-mode": ["scan"],
  "doors-open-all": ["doors"],
  esp: ["crosshair"],
  "g-safe": ["person"],
  "speed-limiter": ["speed"],
  cruise: ["speed"],
  "master-mode": ["quantum", `${INSTRUMENTS}.quantum_fuel`],
  "engines-power": ["thrust"],
  "shields-power": ["shield"],
  "weapons-power": ["crosshair"],
  "mining-mode": ["mining"],
  "salvage-mode": ["salvage"],
  eject: ["eject"],
  spacebrake: ["brake", `${INSTRUMENTS}.speed`],
  "star-map": ["map"],
  "port-locks": ["lock"],
  "visor-wipe": ["wiper"],
  "cargo-loading": ["cargo"],
  hail: ["radio"],
  "aim-mode": ["crosshair"],
  "power-reset": ["reset"],
  "module-1": ["module-1"],
  "module-2": ["module-2"],
  "module-3": ["module-3"],
  "focus-fracture": ["focus-fracture"],
  "focus-disintegrate": ["focus-disintegrate"],
  "salvage-module": ["module"],
  "salvage-gimbal": ["target"],
  "salvage-gimbal-reset": ["reset"],
  "night-vision": ["night"],
  "emergency-exit": ["exit"],
  "gimbal-lock": ["target"],
  "mining-beam": ["beam"],
  "laser-type": ["laser-swap"],
  jettison: ["cargo"],
  "salvage-left": ["salvage"],
  "salvage-right": ["salvage"],
  "salvage-fracture": ["fracture"],
  "salvage-disintegrate": ["disintegrate"]
};

/** Everything inserted that presses, and every dashboard card, is a tile; the player can put the classic look back (STYLE). */
const tiled = (template: WidgetTemplate): WidgetTemplate => {
  // The HUDs' cards draw their own strip.
  if (isHudCard(template.widget.card) || !canBeTile({ type: template.widget.type ?? "button" })) return template;
  const [icon = null, detail = null] = TILES[template.id] ?? [];
  return { ...template, widget: { ...template.widget, tile: { icon, detail } } };
};

const ALL_TEMPLATES: readonly WidgetTemplate[] = [
  // Blank widgets: pick the key and the state light yourself.
  { id: "push", tab: "buttons", name: "Push button", size: { w: 2, h: 1 }, widget: { label: "BUTTON" } },
  { id: "push-big", tab: "buttons", name: "Big button", size: { w: 2, h: 2 }, widget: { label: "BUTTON", style: BIG } },
  { id: "push-round", tab: "buttons", name: "Round button", size: { w: 1, h: 1 }, widget: { label: "BTN", style: ROUND } },
  { id: "push-hold", tab: "buttons", name: "Hold button", size: { w: 2, h: 1 }, widget: { label: "HOLD", press: "hold" } },
  { id: "toggle", tab: "switches", name: "Toggle switch", size: { w: 2, h: 1 }, widget: { label: "SWITCH", type: "toggle" } },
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
  // Right Alt + R in the game (AltGr + R on AZERTY).
  { id: "flight-ready", tab: "buttons", name: "Flight ready", size: { w: 2, h: 1 }, widget: { label: "FLIGHT READY", key: key("KeyR", "R", { rightAlt: true }) } },
  // A long press on B switches between NAV (quantum) and SCM; a short one does nothing by default.
  { id: "quantum", tab: "buttons", name: "NAV / SCM mode", size: { w: 2, h: 1 }, widget: { label: "NAV / SCM", key: key("KeyB", "B"), press: "hold", holdMs: 500, state: watch("vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_NAVIGATION") } },
  { id: "atc", tab: "buttons", name: "Request landing", size: { w: 2, h: 1 }, widget: { label: "REQUEST LANDING", key: key("KeyN", "N", { alt: true }) } },
  { id: "decoy", tab: "buttons", name: "Decoy", size: { w: 1, h: 1 }, widget: { label: "DECOY", key: key("KeyH", "H") } },
  { id: "noise", tab: "buttons", name: "Noise", size: { w: 1, h: 1 }, widget: { label: "NOISE", key: key("KeyJ", "J") } },
  { id: "gear", tab: "switches", name: "Landing gear", size: { w: 2, h: 1 }, widget: { label: "LANDING GEAR", type: "toggle", key: key("KeyN", "N"), state: watch(`${FLIGHT}.state.gear`) } },
  { id: "vtol", tab: "switches", name: "VTOL", size: { w: 2, h: 1 }, widget: { label: "VTOL", type: "toggle", key: key("KeyK", "K"), state: watch(`${FLIGHT}.state.vtol`) } },
  { id: "lights", tab: "switches", name: "Lights", size: { w: 2, h: 1 }, widget: { label: "LIGHTS", type: "toggle", key: key("KeyL", "L"), state: watch("vehicle.state.lights_enabled") } },
  // The game has no default key for the doors: the button asks the game itself (a game action, 5.0).
  { id: "doors", tab: "switches", name: "Doors", size: { w: 2, h: 1 }, widget: { label: "DOORS", type: "toggle", key: null, gameAction: "v_toggle_all_doors", state: watch("vehicle.state.doors.open_state", "DOOR_OPEN_STATE_OPENED") } },
  { id: "door-locks", tab: "switches", name: "Door locks", size: { w: 2, h: 1 }, widget: { label: "DOOR LOCKS", type: "toggle", key: null, gameAction: "v_toggle_all_doorlocks", state: watch("vehicle.state.doors.lock_state", "DOOR_LOCK_STATE_LOCKED") } },
  { id: "coupled", tab: "switches", name: "Coupled mode", size: { w: 2, h: 1 }, widget: { label: "COUPLED", type: "toggle", key: key("KeyC", "C"), state: watch(`${FLIGHT}.settings.ifcs_coupled.enabled`) } },
  { id: "power-hold", tab: "switches", name: "Main power (hold)", size: { w: 2, h: 2 }, widget: { label: "POWER", control: "hold-ring", key: key("KeyU", "U"), state: watch("vehicle.state.power.powerplants") } },
  { id: "power", tab: "switches", name: "Main power", size: { w: 2, h: 2 }, widget: { label: "POWER", type: "guarded", key: key("KeyU", "U"), state: watch("vehicle.state.power.powerplants") } },
  { id: "shields-bar", tab: "screens", name: "Shields", size: { w: 4, h: 1 }, widget: { label: "SHIELDS", ...show("vehicle.state.shields.level", "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "hull-bar", tab: "screens", name: "Hull", size: { w: 4, h: 1 }, widget: { label: "HULL", ...show("vehicle.state.health", "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "hydrogen-bar", tab: "screens", name: "Hydrogen fuel", size: { w: 4, h: 1 }, widget: { label: "HYDROGEN", ...show(`${INSTRUMENTS}.hydrogen_fuel`, "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "quantum-bar", tab: "screens", name: "Quantum fuel", size: { w: 4, h: 1 }, widget: { label: "QUANTUM FUEL", ...show(`${INSTRUMENTS}.quantum_fuel`, "bar", 0, 1, "%", { thresholds: LEVEL }) } },
  { id: "shields-segments", tab: "screens", name: "Shield blocks", size: { w: 4, h: 1 }, widget: { label: "SHIELDS", ...show("vehicle.state.shields.level", "bar", 0, 1, "%", { segments: 12, thresholds: LEVEL }) } },
  { id: "hydrogen-blocks", tab: "screens", name: "Hydrogen blocks", size: { w: 4, h: 1 }, widget: { label: "HYDROGEN", ...show(`${INSTRUMENTS}.hydrogen_fuel`, "bar", 0, 1, "%", { segments: 10, thresholds: LEVEL }) } },
  { id: "quantum-blocks", tab: "screens", name: "Quantum blocks", size: { w: 4, h: 1 }, widget: { label: "QUANTUM", ...show(`${INSTRUMENTS}.quantum_fuel`, "bar", 0, 1, "%", { segments: 10, thresholds: LEVEL }) } },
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
        { id: "qdrv", label: "QUANTUM", key: key("KeyB", "B"), press: "hold", holdMs: 500 }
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
  // The DASHBOARD tab's own cards, drawn the same way. Only WEAPONS and FLIGHT SETTINGS press.
  { id: "card-flight", tab: "dashboard", name: "Flight & instruments", size: { w: 4, h: 3 }, widget: card("flight", "FLIGHT") },
  { id: "card-ship", tab: "dashboard", name: "Ship", size: { w: 4, h: 3 }, widget: card("ship", "SHIP") },
  { id: "card-shields", tab: "dashboard", name: "Shield quadrants", size: { w: 2, h: 2 }, widget: card("shields", "SHIELDS") },
  { id: "card-ship-shields", tab: "dashboard", name: "Ship & shields", size: { w: 3, h: 3 }, widget: card("ship-shields", "SHIP & SHIELDS") },
  { id: "card-fuel", tab: "dashboard", name: "Fuel", size: { w: 2, h: 2 }, widget: card("fuel", "FUEL") },
  { id: "card-power", tab: "dashboard", name: "Power", size: { w: 3, h: 2 }, widget: card("power", "POWER") },
  {
    id: "card-weapons",
    tab: "dashboard",
    name: "Weapons & countermeasures",
    size: { w: 4, h: 3 },
    widget: card("weapons", "WEAPONS", [zone("decoy", "DECOYS", key("KeyH", "H")), zone("noise", "NOISE", key("KeyJ", "J"))])
  },
  { id: "card-vitals", tab: "dashboard", name: "Pilot status", size: { w: 3, h: 2 }, widget: card("vitals", "PILOT") },
  { id: "card-foot-status", tab: "dashboard", name: "On foot status", size: { w: 3, h: 3 }, widget: card("foot-status", "ON FOOT") },
  { id: "card-environment", tab: "dashboard", name: "Environment", size: { w: 2, h: 2 }, widget: card("environment", "ENVIRONMENT") },
  {
    id: "card-flight-settings",
    tab: "dashboard",
    name: "Flight settings",
    size: { w: 3, h: 2 },
    // G-safe has no default key the app knows: set it in ZONES.
    widget: card("flight-settings", "FLIGHT SETTINGS", [
      zone("coupled", "FLIGHT MODE", key("KeyC", "C")),
      zone("g-safe", "G-SAFE", null),
      zone("cruise", "CRUISE", key("KeyC", "C", { alt: true }))
    ])
  },
  { id: "card-events", tab: "dashboard", name: "Events", size: { w: 3, h: 2 }, widget: card("events", "EVENTS") },
  { id: "card-missions", tab: "dashboard", name: "Missions", size: { w: 3, h: 3 }, widget: card("missions", "MISSIONS") },
  { id: "card-map", tab: "dashboard", name: "Map of the system", size: { w: 4, h: 3 }, widget: card("map", "MAP") },
  { id: "card-map-near", tab: "dashboard", name: "Map around me", size: { w: 3, h: 3 }, widget: card("map-near", "NEAR ME") },
  { id: "decor-frame", tab: "decor", name: "Frame with title", size: { w: 4, h: 3 }, widget: decor("frame", "FLIGHT") },
  { id: "decor-divider", tab: "decor", name: "Divider", size: { w: 4, h: 1 }, widget: decor("divider", "") },
  { id: "decor-divider-title", tab: "decor", name: "Titled divider", size: { w: 4, h: 1 }, widget: decor("divider", "SYSTEMS") },
  { id: "decor-text", tab: "decor", name: "Text", size: { w: 2, h: 1 }, widget: decor("text", "TEXT") },
  { id: "decor-stripe", tab: "decor", name: "Hazard stripe", size: { w: 4, h: 1 }, widget: decor("stripe", "") },
  { id: "decor-plate", tab: "decor", name: "Plate", size: { w: 2, h: 2 }, widget: decor("plate", "") },
  { id: "decor-image", tab: "decor", name: "Picture", size: { w: 2, h: 2 }, widget: decor("image", "") },
  { id: "landed", tab: "screens", name: "Landed", size: { w: 1, h: 1 }, widget: { label: "LANDED", ...show(`${FLIGHT}.state.is_landed`, "lamp", null, null, "") } },

  // More buttons. The game has no default key the app knows for these: pick yours with FROM GAME.
  { id: "target-cycle", tab: "buttons", name: "Cycle target", size: { w: 2, h: 1 }, widget: { label: "CYCLE TARGET", key: key("KeyT", "T") } },
  { id: "target-lock", tab: "buttons", name: "Lock target", size: { w: 2, h: 1 }, widget: { label: "LOCK TARGET", key: null } },
  { id: "missile-launch", tab: "buttons", name: "Launch missile", size: { w: 2, h: 2 }, widget: { label: "LAUNCH MISSILE", key: null, style: BIG } },
  { id: "missile-next", tab: "buttons", name: "Next missile", size: { w: 2, h: 1 }, widget: { label: "NEXT MISSILE", key: null } },
  { id: "scan-ping", tab: "buttons", name: "Scan ping", size: { w: 1, h: 1 }, widget: { label: "PING", key: key("Tab", "TAB") } },
  { id: "doors-open-all", tab: "buttons", name: "Open all doors", size: { w: 2, h: 1 }, widget: { label: "OPEN ALL DOORS", key: null } },

  // More switches: flight assists watch the setting the player turns on ("enabled").
  { id: "esp", tab: "switches", name: "ESP", size: { w: 2, h: 1 }, widget: { label: "ESP", type: "toggle", key: null, state: watch(`${FLIGHT}.settings.ifcs_esp.enabled`) } },
  { id: "g-safe", tab: "switches", name: "G-safe", size: { w: 2, h: 1 }, widget: { label: "G-SAFE", type: "toggle", key: null, state: watch(`${FLIGHT}.settings.ifcs_g_safe.enabled`) } },
  { id: "speed-limiter", tab: "switches", name: "Speed limiter", size: { w: 2, h: 1 }, widget: { label: "SPEED LIMITER", type: "toggle", key: null, state: watch(`${FLIGHT}.settings.ifcs_speed_limiter.enabled`) } },
  { id: "cruise", tab: "switches", name: "Cruise control", size: { w: 2, h: 1 }, widget: { label: "CRUISE", type: "toggle", key: key("KeyC", "C", { alt: true }), state: watch(`${FLIGHT}.settings.ifcs_cruise_mode.enabled`) } },
  { id: "master-mode", tab: "switches", name: "Master mode NAV / SCM", size: { w: 2, h: 1 }, widget: { label: "NAV MODE", type: "toggle", key: null, state: watch("vehicle.state.master_mode.mode", "VEHICLE_MASTER_MODE_NAVIGATION") } },
  { id: "engines-power", tab: "switches", name: "Engines power", size: { w: 2, h: 1 }, widget: { label: "ENGINES", type: "toggle", key: key("KeyI", "I"), state: watch("vehicle.state.power.engines") } },
  { id: "shields-power", tab: "switches", name: "Shields power", size: { w: 2, h: 1 }, widget: { label: "SHIELDS", type: "toggle", key: key("KeyO", "O"), state: watch("vehicle.state.power.shield_generators") } },
  { id: "weapons-power", tab: "switches", name: "Weapons power", size: { w: 2, h: 1 }, widget: { label: "WEAPONS", type: "toggle", key: key("KeyP", "P"), state: watch("vehicle.state.power.weapons") } },
  // The game does not report these modes: the switch has no state light.
  { id: "mining-mode", tab: "switches", name: "Mining mode", size: { w: 2, h: 1 }, widget: { label: "MINING MODE", type: "toggle", key: key("KeyM", "M") } },
  { id: "scan-mode", tab: "switches", name: "Scanning mode", size: { w: 2, h: 1 }, widget: { label: "SCAN", type: "toggle", key: key("KeyV", "V") } },
  { id: "missile-mode", tab: "switches", name: "Missile mode", size: { w: 2, h: 1 }, widget: { label: "MISSILES", type: "toggle", key: null } },
  { id: "salvage-mode", tab: "switches", name: "Salvage mode", size: { w: 2, h: 1 }, widget: { label: "SALVAGE MODE", type: "toggle", key: key("KeyM", "M") } },
  { id: "eject", tab: "switches", name: "Eject (guarded)", size: { w: 2, h: 2 }, widget: { label: "EJECT", type: "guarded", key: key("KeyY", "Y", { rightAlt: true }) } },
  // The game wants Backspace held 0.75 s: the ring's own hold, then a long press.
  { id: "self-destruct", tab: "switches", name: "Self-destruct (hold)", size: { w: 2, h: 2 }, widget: { label: "SELF-DESTRUCT", control: "hold-ring", key: key("Backspace", "BKSP"), press: "hold", holdMs: 1000 } },
  { id: "speed-rocker", tab: "switches", name: "Speed rocker", size: { w: 1, h: 2 }, widget: { label: "SPEED", control: "rocker", key: null } },

  // More screens: values the game sends (vehicle.state.flight.instruments, actor.*).
  { id: "altitude", tab: "screens", name: "Altitude", size: { w: 2, h: 1 }, widget: { label: "ALTITUDE", ...show(`${INSTRUMENTS}.altitude`, "number", null, null, "m") } },
  { id: "radar-altitude", tab: "screens", name: "Height above ground", size: { w: 2, h: 1 }, widget: { label: "GROUND", ...show(`${INSTRUMENTS}.radar_altitude`, "number", null, null, "m") } },
  { id: "vertical-speed", tab: "screens", name: "Vertical speed", size: { w: 2, h: 1 }, widget: { label: "V/S", ...show(`${INSTRUMENTS}.vertical_speed_indicator`, "number", null, null, "m/s") } },
  { id: "descent", tab: "screens", name: "Descent, coloured", size: { w: 2, h: 1 }, widget: { label: "DESCENT", ...show(`${INSTRUMENTS}.vertical_speed_indicator`, "number", null, null, "m/s", { thresholds: DESCENT }) } },
  { id: "g-number", tab: "screens", name: "G-force, number", size: { w: 2, h: 1 }, widget: { label: "G-FORCE", ...show(`${INSTRUMENTS}.g_meter.current`, "number", null, null, "G", { thresholds: G_LOAD }) } },
  // The HUDs' own parts: the title strips, then the cards of cards/HudCard.svelte.
  { id: "strip-flight", tab: "hud", name: "Title and flight mode", size: { w: 6, h: 1 }, widget: { label: "FLIGHT", ...show(`${FLIGHT}.settings.ifcs_coupled.enabled`, "strip", null, null, "") } },
  { id: "strip-shields", tab: "hud", name: "Title and shields", size: { w: 6, h: 1 }, widget: { label: "COMBAT", ...show("vehicle.state.shields.level", "strip", null, null, "") } },
  { id: "strip-gear", tab: "hud", name: "Title and landing gear", size: { w: 6, h: 1 }, widget: { label: "LANDING", ...show(`${FLIGHT}.state.gear`, "strip", null, null, "") } },
  { id: "strip-air", tab: "hud", name: "Title and air", size: { w: 6, h: 1 }, widget: { label: "ON FOOT", ...show("actor.environment.breathable_atmosphere", "strip", null, null, "") } },
  { id: "hud-shields", tab: "hud", name: "Shields and hull", size: { w: 2, h: 2 }, widget: card("hud-shields", "SHIELDS") },
  { id: "hud-weapons", tab: "hud", name: "Weapons and decoys", size: { w: 4, h: 2 }, widget: card("hud-weapons", "WEAPONS") },
  { id: "hud-vitals", tab: "hud", name: "Health, oxygen, food, water", size: { w: 4, h: 2 }, widget: card("hud-vitals", "VITALS") },
  { id: "hud-quantum", tab: "hud", name: "Quantum jump", size: { w: 5, h: 2 }, widget: card("hud-quantum", "QUANTUM JUMP") },
  { id: "hud-mission", tab: "hud", name: "Mission", size: { w: 4, h: 3 }, widget: card("hud-mission", "MISSION") },
  { id: "heading", tab: "screens", name: "Heading", size: { w: 2, h: 1 }, widget: { label: "HEADING", ...show(`${INSTRUMENTS}.heading`, "number", null, null, "°") } },
  { id: "air-density", tab: "screens", name: "Air density", size: { w: 2, h: 1 }, widget: { label: "AIR DENSITY", ...show(`${INSTRUMENTS}.atmospheric_density`, "number", null, null, "") } },
  { id: "boost", tab: "screens", name: "Boost engaged", size: { w: 1, h: 1 }, widget: { label: "BOOST", ...show(`${INSTRUMENTS}.boost.engaged`, "lamp", null, null, "") } },
  { id: "quantum-spooled", tab: "screens", name: "Mode ready (SCM / NAV spooled)", size: { w: 1, h: 1 }, widget: { label: "MODE READY", ...show("vehicle.state.master_mode.spooled", "lamp", null, null, "") } },
  { id: "pilot-health", tab: "screens", name: "Pilot health", size: { w: 2, h: 1 }, widget: { label: "HEALTH", ...show("actor.vitals.health.current", "number", null, null, "") } },
  { id: "oxygen", tab: "screens", name: "Oxygen", size: { w: 2, h: 1 }, widget: { label: "OXYGEN", ...show("actor.vitals.oxygen.current", "number", null, null, "") } },
  { id: "heart-rate", tab: "screens", name: "Heart rate", size: { w: 2, h: 1 }, widget: { label: "HEART RATE", ...show("actor.vitals.heart_rate", "number", null, null, "bpm", { thresholds: HEART }) } },
  { id: "body-temp", tab: "screens", name: "Body temperature", size: { w: 2, h: 1 }, widget: { label: "BODY TEMP", ...show("actor.vitals.body_temperature.current", "number", null, null, "°C") } },
  { id: "outside-temp", tab: "screens", name: "Outside temperature", size: { w: 2, h: 1 }, widget: { label: "OUTSIDE", ...show("actor.environment.external_temperature", "number", null, null, "°C") } },
  { id: "radiation", tab: "screens", name: "Radiation", size: { w: 2, h: 1 }, widget: { label: "RADIATION", ...show("actor.environment.ambient_radiation_rate", "number", null, null, "", { thresholds: RADIATION }) } },
  { id: "breathable", tab: "screens", name: "Breathable air", size: { w: 1, h: 1 }, widget: { label: "AIR", ...show("actor.environment.breathable_atmosphere", "lamp", null, null, "") } },
  { id: "pressure", tab: "screens", name: "Pressure", size: { w: 2, h: 1 }, widget: { label: "PRESSURE", ...show("actor.vitals.pressure", "number", null, null, "") } },
  { id: "gravity", tab: "screens", name: "Gravity", size: { w: 2, h: 1 }, widget: { label: "GRAVITY", ...show("actor.vitals.gravity", "number", null, null, "G") } },

  // Game actions with a default key in 4.10 (keyboard only: the app never presses mouse buttons).
  { id: "spacebrake", tab: "buttons", name: "Spacebrake", size: { w: 2, h: 1 }, widget: { label: "SPACEBRAKE", key: key("KeyX", "X") } },
  { id: "star-map", tab: "buttons", name: "Star map", size: { w: 2, h: 1 }, widget: { label: "STAR MAP", key: key("F2", "F2") } },
  { id: "port-locks", tab: "buttons", name: "Port locks", size: { w: 2, h: 1 }, widget: { label: "PORT LOCKS", key: key("KeyK", "K", { rightAlt: true }) } },
  { id: "visor-wipe", tab: "buttons", name: "Wipe visor", size: { w: 2, h: 1 }, widget: { label: "WIPE VISOR", key: key("KeyX", "X", { alt: true }) } },
  { id: "cargo-loading", tab: "buttons", name: "Request cargo loading", size: { w: 2, h: 1 }, widget: { label: "CARGO LOADING", key: key("KeyN", "N", { rightAlt: true }) } },
  { id: "hail", tab: "buttons", name: "Hail target", size: { w: 1, h: 1 }, widget: { label: "HAIL", key: key("Digit9", "9") } },
  { id: "aim-mode", tab: "buttons", name: "Aim mode", size: { w: 2, h: 1 }, widget: { label: "AIM MODE", key: key("KeyG", "G", { rightAlt: true }) } },
  { id: "power-reset", tab: "buttons", name: "Reset power", size: { w: 2, h: 1 }, widget: { label: "RESET POWER", key: key("F8", "F8") } },
  { id: "module-1", tab: "buttons", name: "Mining module 1", size: { w: 2, h: 1 }, widget: { label: "MODULE 1", key: key("Digit1", "1", { alt: true }) } },
  { id: "module-2", tab: "buttons", name: "Mining module 2", size: { w: 2, h: 1 }, widget: { label: "MODULE 2", key: key("Digit2", "2", { alt: true }) } },
  { id: "module-3", tab: "buttons", name: "Mining module 3", size: { w: 2, h: 1 }, widget: { label: "MODULE 3", key: key("Digit3", "3", { alt: true }) } },
  { id: "focus-fracture", tab: "buttons", name: "Focus fracture tool", size: { w: 2, h: 1 }, widget: { label: "FOCUS FRACTURE", key: key("KeyW", "W", { alt: true }) } },
  { id: "salvage-gimbal-reset", tab: "buttons", name: "Reset salvage gimbal", size: { w: 2, h: 1 }, widget: { label: "GIMBAL RESET", key: key("KeyG", "G", { alt: true }) } },
  { id: "night-vision", tab: "switches", name: "Night vision", size: { w: 2, h: 1 }, widget: { label: "NIGHT VISION", type: "toggle", key: key("KeyL", "L", { rightAlt: true }) } },
  { id: "emergency-exit", tab: "switches", name: "Emergency exit (guarded)", size: { w: 2, h: 2 }, widget: { label: "EMERGENCY EXIT", type: "guarded", key: key("KeyU", "U", { shift: true }) } },
  { id: "gimbal-lock", tab: "switches", name: "Gimbal lock", size: { w: 2, h: 1 }, widget: { label: "GIMBAL LOCK", type: "toggle", key: key("KeyG", "G"), state: watch("weapons.settings.gimbals_locked") } },
  { id: "mining-beam", tab: "switches", name: "Mining beam high / low", size: { w: 2, h: 1 }, widget: { label: "BEAM HIGH / LOW", type: "toggle", key: key("Digit4", "4", { alt: true }) } },
  { id: "salvage-left", tab: "switches", name: "Salvage left head", size: { w: 2, h: 1 }, widget: { label: "LEFT HEAD", type: "toggle", key: key("KeyA", "A", { rightAlt: true }) } },
  { id: "salvage-right", tab: "switches", name: "Salvage right head", size: { w: 2, h: 1 }, widget: { label: "RIGHT HEAD", type: "toggle", key: key("KeyD", "D", { rightAlt: true }) } },
  { id: "salvage-fracture", tab: "switches", name: "Fracture tool", size: { w: 2, h: 1 }, widget: { label: "FRACTURE", type: "toggle", key: key("KeyW", "W", { rightAlt: true }) } },
  { id: "salvage-disintegrate", tab: "switches", name: "Disintegrate tool", size: { w: 2, h: 1 }, widget: { label: "DISINTEGRATE", type: "toggle", key: key("KeyS", "S", { rightAlt: true }) } },
  { id: "salvage-gimbal", tab: "switches", name: "Salvage gimbal", size: { w: 2, h: 1 }, widget: { label: "SALVAGE GIMBAL", type: "toggle", key: key("KeyG", "G") } },
  // No default key in the game: these ask the game itself (5.0).
  { id: "focus-disintegrate", tab: "buttons", name: "Focus disintegrate tool", size: { w: 2, h: 1 }, widget: { label: "FOCUS DISINTEGRATE", key: null, gameAction: "v_salvage_focus_disintegrate" } },
  { id: "salvage-module", tab: "buttons", name: "Change salvage module", size: { w: 2, h: 1 }, widget: { label: "CHANGE MODULE", key: null, gameAction: "v_salvage_cycle_modifiers_focused" } },
  { id: "beam-spacing", tab: "switches", name: "Salvage beam spacing", size: { w: 1, h: 2 }, widget: { label: "BEAMS", control: "rocker", key: null, actions: [gameZone("up", "WIDER", "v_salvage_increase_beam_spacing"), gameZone("down", "CLOSER", "v_salvage_decrease_beam_spacing")] } },
  { id: "laser-type", tab: "buttons", name: "Switch mining laser", size: { w: 2, h: 1 }, widget: { label: "SWITCH LASER", key: null, gameAction: "v_toggle_mining_laser_type" } },
  { id: "scan-angle", tab: "switches", name: "Scan angle", size: { w: 1, h: 2 }, widget: { label: "SCAN ANGLE", control: "rocker", key: null, actions: [gameZone("up", "WIDER", "v_inc_scan_focus_level"), gameZone("down", "CLOSER", "v_dec_scan_focus_level")] } },
  // The volatile ore explodes: out of the ship in one press, under a cover.
  { id: "jettison", tab: "switches", name: "Jettison cargo (guarded)", size: { w: 2, h: 2 }, widget: { label: "JETTISON CARGO", type: "guarded", key: key("KeyJ", "J", { alt: true }) } },
  // Controls whose parts each press one game key.
  {
    id: "target-pad",
    tab: "buttons",
    name: "Targeting keypad",
    size: { w: 4, h: 3 },
    widget: {
      label: "TARGETING",
      control: "keypad",
      key: null,
      actions: [
        zone("key-1", "HOSTILE", key("Digit5", "5")),
        zone("key-2", "ATTACK", key("Digit4", "4")),
        zone("key-3", "FRIEND", key("Digit6", "6")),
        zone("key-4", "ALL", key("Digit7", "7")),
        zone("key-5", "IN VIEW", key("KeyT", "T")),
        zone("key-6", "SUB", key("KeyR", "R")),
        zone("key-7", "LOCK 1", key("Digit1", "1")),
        zone("key-8", "LOCK 2", key("Digit2", "2")),
        zone("key-9", "LOCK 3", key("Digit3", "3")),
        zone("key-10", "PIN 1", key("Digit1", "1", { alt: true })),
        zone("key-11", "UNLOCK", key("KeyT", "T", { alt: true })),
        zone("key-12", "CLEAR", key("Digit0", "0"))
      ]
    }
  },
  { id: "missiles-arm", tab: "switches", name: "Armed missiles", size: { w: 1, h: 2 }, widget: { label: "MISSILES", control: "rocker", key: null, actions: [zone("up", "ARM +1", key("KeyG", "G")), zone("down", "RESET", key("KeyG", "G", { alt: true }))] } },
  { id: "decoy-burst", tab: "switches", name: "Decoy burst size", size: { w: 1, h: 2 }, widget: { label: "DECOY BURST", control: "rocker", key: null, actions: [zone("up", "MORE", key("KeyH", "H", { rightAlt: true })), zone("down", "LESS", key("KeyH", "H", { alt: true }))] } },
  { id: "weapons-level", tab: "switches", name: "Weapons power level", size: { w: 1, h: 2 }, widget: { label: "WEAPONS", control: "rocker", key: null, style: tint(RED), actions: [zone("up", "MORE", key("F5", "F5")), zone("down", "LESS", key("F5", "F5", { alt: true }))] } },
  { id: "engines-level", tab: "switches", name: "Engines power level", size: { w: 1, h: 2 }, widget: { label: "ENGINES", control: "rocker", key: null, style: tint(AMBER), actions: [zone("up", "MORE", key("F6", "F6")), zone("down", "LESS", key("F6", "F6", { alt: true }))] } },
  { id: "shields-level", tab: "switches", name: "Shields power level", size: { w: 1, h: 2 }, widget: { label: "SHIELDS", control: "rocker", key: null, style: tint(GREEN), actions: [zone("up", "MORE", key("F7", "F7")), zone("down", "LESS", key("F7", "F7", { alt: true }))] } },
  {
    id: "head-focus",
    tab: "switches",
    name: "Salvage head focus",
    size: { w: 2, h: 2 },
    widget: { label: "HEAD FOCUS", control: "rotary", key: null, actions: [zone("left", "LEFT", key("KeyA", "A", { alt: true })), zone("push", "ALL", key("KeyS", "S", { alt: true })), zone("right", "RIGHT", key("KeyD", "D", { alt: true }))] }
  },

  // More decorations.
  { id: "decor-frame-weapons", tab: "decor", name: "Weapons frame", size: { w: 4, h: 3 }, widget: { ...decor("frame", "WEAPONS"), style: tint(RED) } },
  { id: "decor-frame-power", tab: "decor", name: "Power frame", size: { w: 4, h: 3 }, widget: { ...decor("frame", "POWER"), style: tint(AMBER) } },
  { id: "decor-frame-landing", tab: "decor", name: "Landing frame", size: { w: 4, h: 3 }, widget: { ...decor("frame", "LANDING"), style: tint(GREEN) } },
  { id: "decor-stripe-caution", tab: "decor", name: "Caution stripe", size: { w: 4, h: 1 }, widget: decor("stripe", "CAUTION") },
  { id: "decor-stripe-vertical", tab: "decor", name: "Upright stripe", size: { w: 1, h: 4 }, widget: decor("stripe", "") },
  { id: "decor-plate-danger", tab: "decor", name: "Danger plate", size: { w: 2, h: 1 }, widget: { ...decor("plate", "DANGER"), style: tint(RED) } },
  { id: "decor-plate-name", tab: "decor", name: "Name plate", size: { w: 3, h: 1 }, widget: decor("plate", "CALLSIGN") },
  { id: "decor-title", tab: "decor", name: "Big title", size: { w: 4, h: 1 }, widget: { ...decor("text", "COCKPIT"), style: { ...BIG, textSize: "huge" as const, shape: "square" as const } } }
];

export const TEMPLATES: readonly WidgetTemplate[] = ALL_TEMPLATES.map(tiled);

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
