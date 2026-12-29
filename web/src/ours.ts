/**
 * Everything of ours in the GALLERY: panels, HUDs, dashboards, widgets and themes made with the app's own parts. They come with the app, so
 * they are there when the server is not. gallery/make-ours.mjs gives the server those it shows too. Data only (Node tests load this file).
 */
import { fromTemplate, panelFromPreset, type CockpitButton, type TemplateWidget, type ThemeName } from "./cockpit.ts";
import { pressesOf, OUR_DASHBOARDS, shapeOfHud, themeKind, whatOf, widgetKind, type Kind, type RiskId, type Shape, type SharedPanel } from "./gallery.ts";
import { HUD_PRESETS, hudFromPreset, type HudPreset, type HudShow } from "./huds.ts";
import { PRESETS, type PanelPreset } from "./presets.ts";
import { TEMPLATES } from "./templates.ts";
import { derive } from "./themeMaker.ts";
import type { Look } from "./themeShapes.ts";

/** An unknown part is an error here, never one left out. */
function template(id: string): TemplateWidget {
  const found = TEMPLATES.find((one) => one.id === id);
  if (!found) throw new Error(`no template ${id}`);
  return found.widget;
}
type ButtonStyle = CockpitButton["style"];
const ready = (id: string): PanelPreset => PRESETS.find((one) => one.id === id)!;
const at = (template: string, x: number, y: number, w: number, h: number, accent?: string) => ({ template, x, y, w, h, ...(accent ? { accent } : {}) });
const [ATTACK, DEFENCE] = ["#ff5a4a", "#5dd39e"];


/** Each for one moment of play, no command twice on a page. The first ones are the app's own (presets.ts). */
const PANELS: readonly { preset: PanelPreset; kind: Kind; about: string }[] = [
  { preset: ready("complete"), kind: "FLYING", about: "The whole ship in two pages: fly, travel and land, then fight and survive." },
  { preset: ready("starfighter"), kind: "FLYING", about: "Your ship in the middle, what you press around it. A page to fly, a page to fight." },
  { preset: ready("fast-jet"), kind: "COMBAT", about: "Two screens and the keys between them. A page to fly, a page to fight." },
  { preset: ready("salvage"), kind: "MINING & SALVAGE", about: "Aim the heads, space the beams, change module, then fracture and disintegrate." },
  { preset: ready("mining"), kind: "MINING & SALVAGE", about: "Scan, pick the laser, use the modules, then bring the ore home." },
  {
    kind: "HAULING", about: "Everything for a delivery: the map, the fuel, landing, doors and cargo loading.",
    preset: { id: "cargo-run", title: "CARGO RUN", theme: "industrial", grid: "16x10", pages: [[
      at("card-map", 0, 0, 6, 6), at("card-fuel", 0, 6, 6, 4),
      at("atc", 6, 0, 5, 2), at("cargo-loading", 11, 0, 5, 2), at("doors", 6, 2, 5, 2), at("door-locks", 11, 2, 5, 2),
      at("gear", 6, 4, 3, 2), at("vtol", 9, 4, 4, 2), at("lights", 13, 4, 3, 2),
      at("star-map", 6, 6, 5, 2), at("quantum", 11, 6, 5, 2), at("flight-ready", 6, 8, 5, 2), at("cruise", 11, 8, 5, 2)]] }
  },
  {
    kind: "COMBAT", about: "Targets under the left thumb, decoys under the right, power in the middle.",
    preset: { id: "dogfight", title: "DOGFIGHT", theme: "military", grid: "16x10", pages: [[
      at("target-pad", 0, 0, 5, 6, ATTACK), at("missiles-arm", 0, 6, 2, 4, ATTACK), at("gimbal-lock", 2, 6, 3, 2), at("coupled", 2, 8, 3, 2),
      at("card-ship-shields", 5, 0, 6, 6), at("weapons-level", 5, 6, 2, 4), at("engines-level", 7, 6, 2, 4), at("shields-level", 9, 6, 2, 4),
      at("decoy", 11, 0, 5, 3, DEFENCE), at("noise", 11, 3, 5, 3, DEFENCE), at("power-reset", 11, 6, 5, 2), at("eject", 11, 8, 5, 2)]] }
  },
  {
    kind: "FLYING", about: "Land in the dark: lights, night vision, VTOL and what the air outside is like.",
    preset: { id: "night-drop", title: "NIGHT DROP", theme: "holo", grid: "16x10", pages: [[
      at("card-flight", 0, 0, 7, 5), at("card-environment", 0, 5, 7, 5),
      at("lights", 7, 0, 5, 2), at("night-vision", 12, 0, 4, 2), at("vtol", 7, 2, 5, 2), at("gear", 12, 2, 4, 2),
      at("doors", 7, 4, 5, 2), at("door-locks", 12, 4, 4, 2), at("engines-power", 7, 6, 3, 2), at("shields-power", 10, 6, 3, 2), at("weapons-power", 13, 6, 3, 2),
      at("power", 7, 8, 9, 2)]] }
  },
  {
    kind: "FLYING", about: "For long trips: a big map, both tanks and few buttons.",
    preset: { id: "long-way", title: "THE LONG WAY", theme: "luxury", grid: "16x10", pages: [[
      at("card-map", 0, 0, 9, 7), at("hydrogen-bar", 0, 7, 9, 1), at("quantum-bar", 0, 8, 9, 2),
      at("star-map", 9, 0, 7, 2), at("quantum", 9, 2, 4, 2), at("cruise", 13, 2, 3, 2), at("scan-mode", 9, 4, 4, 2), at("scan-ping", 13, 4, 3, 2),
      at("hail", 9, 6, 4, 2), at("atc", 13, 6, 3, 2), at("lights", 9, 8, 4, 2), at("night-vision", 13, 8, 3, 2)]] }
  },
  {
    kind: "PHONE", about: "Eight big buttons and the fuel, easy to press on a phone.",
    preset: { id: "phone-basics", title: "PHONE BASICS", theme: "standard", grid: "8x5", pages: [[
      at("flight-ready", 0, 0, 4, 1), at("atc", 4, 0, 4, 1), at("gear", 0, 1, 4, 1), at("vtol", 4, 1, 4, 1), at("lights", 0, 2, 4, 1),
      at("doors", 4, 2, 4, 1), at("quantum", 0, 3, 4, 1), at("star-map", 4, 3, 4, 1), at("hydrogen-bar", 0, 4, 4, 1), at("quantum-bar", 4, 4, 4, 1)]] }
  }
];

const whenever = (when: HudShow["when"]): HudShow => ({ when, field: null, equals: null });
const [IN_A_SHIP, ON_FOOT, ALWAYS] = [whenever("ship"), whenever("foot"), whenever("always")];
const IN_A_JUMP: HudShow = { when: "value", field: "vehicle.state.quantum_travel.state", equals: "QUANTUM_TRAVEL_STATE_TRAVELING" };
const on = (template: string, x: number, y: number, w: number, h: number, label?: string) => ({ template, x, y, w, h, ...(label ? { label } : {}) });
/** On the fine grid, 48×27. None is one of `HUD_PRESETS` with another name. */
const HUDS: readonly { id: string; kind: Kind; about: string; hud: Omit<HudPreset, "id" | "kind"> & { theme?: ThemeName } }[] = [
  {
    id: "top-line", kind: "FLYING", about: "The whole flight in one thin line, for the very top of the screen.",
    hud: { name: "TOP LINE", width: 980, height: 62, background: "glass", show: IN_A_SHIP, widgets: [
      on("speed", 0, 0, 8, 27), on("altitude", 8, 0, 9, 27), on("vertical-speed", 17, 0, 8, 27), on("g-number", 25, 0, 6, 27), on("heading", 31, 0, 6, 27),
      on("hydrogen-blocks", 37, 0, 11, 13), on("quantum-blocks", 37, 14, 11, 13)] }
  },
  {
    id: "second-screen", kind: "FLYING", about: "A big one for another screen: the map of the system, the jump and both tanks.",
    hud: { name: "SECOND SCREEN", width: 620, height: 460, background: "solid", show: ALWAYS, widgets: [
      on("card-map", 0, 0, 48, 17), on("hud-quantum", 0, 17, 30, 10), on("hydrogen-blocks", 30, 17, 18, 5), on("quantum-blocks", 30, 22, 18, 5)] }
  },
  {
    id: "shield-eye", kind: "COMBAT", about: "Only the four shields and the hull, big, without a frame. Put it next to your crosshair.",
    hud: { name: "SHIELD EYE", width: 220, height: 220, background: "none", show: IN_A_SHIP, widgets: [on("hud-shields", 0, 0, 48, 27)] }
  },
  {
    id: "g-watch", kind: "COMBAT", about: "For tight turns: the G-force on a dial, your heart rate and your speed, before you black out.",
    hud: { name: "G WATCH", width: 340, height: 150, background: "glass", show: IN_A_SHIP, widgets: [
      on("g-gauge", 0, 0, 24, 27), on("heart-rate", 24, 0, 24, 14, "HEART"), on("speed", 24, 14, 24, 13)] }
  },
  {
    id: "low-and-slow", kind: "MINING & SALVAGE", about: "Close to the ground: the height in big digits, the descent, the speed and the fuel left.",
    hud: { name: "LOW AND SLOW", theme: "industrial", width: 460, height: 170, background: "glass", show: IN_A_SHIP, widgets: [
      on("radar-altitude", 0, 0, 24, 18, "ABOVE GROUND"), on("descent", 24, 0, 24, 9), on("speed", 24, 9, 24, 9), on("hydrogen-bar", 0, 18, 48, 9)] }
  },
  {
    id: "delivery", kind: "HAULING", about: "During a jump: where you are going, and the mission waiting there with its time left.",
    hud: { name: "DELIVERY", width: 380, height: 260, background: "glass", show: IN_A_JUMP, widgets: [on("hud-quantum", 0, 0, 48, 11), on("hud-mission", 0, 11, 48, 16)] }
  },
  {
    id: "bunker-run", kind: "ON FOOT", about: "Your health and your objective side by side: no need for the mobiGlas in a bunker.",
    hud: { name: "BUNKER RUN", width: 600, height: 150, background: "glass", show: ON_FOOT, widgets: [on("hud-vitals", 0, 0, 22, 27), on("hud-mission", 22, 0, 26, 27)] }
  },
  {
    id: "cold-world", kind: "ON FOOT", about: "For planets that kill: temperature outside and in your body, radiation, pressure, gravity and air.",
    hud: { name: "COLD WORLD", theme: "holo", width: 420, height: 130, background: "glass", show: ON_FOOT, widgets: [
      on("outside-temp", 0, 0, 16, 14), on("body-temp", 16, 0, 16, 14, "BODY"), on("radiation", 32, 0, 16, 14),
      on("pressure", 0, 14, 16, 13), on("gravity", 16, 14, 16, 13), on("breathable", 32, 14, 16, 13)] }
  },
  // In the looks of the STARFIGHTER and FAST JET dashboards: one to fly, one to fight.
  {
    id: "starfighter-flight", kind: "FLYING", about: "Goes with the STARFIGHTER dashboard: heading, speed, altitude, G-force and boost, with both fuels under them.",
    hud: { name: "STARFIGHTER FLIGHT", theme: "starfighter", width: 500, height: 280, background: "glass", show: IN_A_SHIP, widgets: [
      on("card-flight", 0, 0, 48, 20), on("hydrogen-bar", 0, 20, 24, 7), on("quantum-bar", 24, 20, 24, 7, "QUANTUM")] }
  },
  {
    id: "starfighter-fight", kind: "COMBAT", about: "Goes with the STARFIGHTER dashboard: your ship in its four shields, the hull, weapons, decoys and noise.",
    hud: { name: "STARFIGHTER FIGHT", theme: "starfighter", width: 560, height: 230, background: "glass", show: IN_A_SHIP, widgets: [
      on("card-ship-shields", 0, 0, 22, 27), on("hud-weapons", 22, 0, 26, 18), on("speed", 22, 18, 14, 9), on("g-number", 36, 18, 12, 9)] }
  },
  {
    id: "fast-jet-flight", kind: "FLYING", about: "Goes with the FAST JET dashboard: heading, speed, altitude, G-force and boost in jet digits, with both fuels in blocks.",
    hud: { name: "FAST JET FLIGHT", theme: "fast-jet", width: 500, height: 280, background: "glass", show: IN_A_SHIP, widgets: [
      on("card-flight", 0, 0, 48, 20), on("hydrogen-blocks", 0, 20, 24, 7), on("quantum-blocks", 24, 20, 24, 7)] }
  },
  {
    id: "fast-jet-fight", kind: "COMBAT", about: "Goes with the FAST JET dashboard: shields and hull, weapons, decoys, noise, speed and G-force.",
    hud: { name: "FAST JET FIGHT", theme: "fast-jet", width: 560, height: 230, background: "glass", show: IN_A_SHIP, widgets: [
      on("card-ship-shields", 0, 0, 22, 27), on("hud-weapons", 22, 0, 26, 18), on("speed", 22, 18, 14, 9), on("g-number", 36, 18, 12, 9)] }
  }
];
/** Looks the apps before 2.12.0 cannot draw: the server leaves them to this app. */
const NEW_LOOKS = HUDS.filter(({ hud }) => hud.theme === "starfighter" || hud.theme === "fast-jet").map(({ id }) => `ours-hud-${id}`);

/** What each of `HUD_PRESETS` is for; the others are for FLYING. */
const HUD_KINDS: Readonly<Record<string, Kind>> = { combat: "COMBAT", "on-foot": "ON FOOT" };

const [RED, AMBER, GREEN, GREY] = ["#ff5a4a", "#ffb347", "#5dd39e", "#96958c"];
const wears = (accent: string | null, textSize: ButtonStyle["textSize"] = "normal"): ButtonStyle => ({ accent, backlight: null, textSize, shape: "rounded" });
const band = (from: number, color: string, label: string, blink = false) => ({ from, color, label, blink });
const screen = (label: string, field: string, display: Partial<TemplateWidget["display"]>, style?: ButtonStyle): TemplateWidget => ({ label, type: "display", key: null, state: { field, activeValue: null }, display: { style: "number", min: null, max: null, unit: "", ...display }, ...(style ? { style } : {}) });
const FLIGHT = "vehicle.state.flight.instruments.";
/** A template of INSERT, changed: the same one again would be refused. */
const from = (id: string, change: Partial<TemplateWidget>): TemplateWidget => ({ ...template(id), ...change });
/** `size`: in cells of the 8×5 grid. */
const WIDGETS: readonly { id: string; title: string; size: { w: number; h: number }; about: string; widget: TemplateWidget }[] = [
  { id: "speed-dial", title: "SPEED DIAL", size: { w: 3, h: 2 }, about: "The speed on a dial: green around a station, amber in a fight, red at full speed in NAV.",
    widget: screen("SPEED", `${FLIGHT}speed`, { style: "gauge", min: 0, max: 1200, unit: "m/s", thresholds: [band(0, GREEN, "SLOW"), band(150, AMBER, "FAST"), band(600, RED, "VERY FAST")] }) },
  { id: "jump-fuel", title: "JUMP FUEL DIAL", size: { w: 2, h: 2 }, about: "The quantum fuel on a dial: look at it before a long jump.",
    widget: screen("JUMP FUEL", `${FLIGHT}quantum_fuel`, { style: "gauge", min: 0, max: 1, unit: "%", thresholds: [band(0, RED, "REFUEL", true), band(25, AMBER, "SHORT"), band(50, GREEN, "GO")] }) },
  { id: "fuel-alarm", title: "FUEL THAT SHOUTS", size: { w: 4, h: 1 }, about: "Hydrogen in blocks. It blinks red under 30 %, early enough to turn back.",
    widget: screen("HYDROGEN", `${FLIGHT}hydrogen_fuel`, { style: "bar", segments: 14, min: 0, max: 1, unit: "%", thresholds: [band(0, RED, "TURN BACK", true), band(30, AMBER, "LOW"), band(60, GREEN, "OK")] }) },
  // The game says 0 when the ground is too far: grey, not an alarm.
  { id: "ground", title: "GROUND CLOSE", size: { w: 3, h: 2 }, about: "The height above the ground in huge digits, red under 20 m. Grey: the ground is too far.",
    widget: screen("ABOVE GROUND", `${FLIGHT}radar_altitude`, { unit: "m", thresholds: [band(0, GREY, "TOO FAR"), band(0.1, RED, "CLOSE"), band(20, AMBER, "NEAR"), band(100, GREEN, "OK")] }, wears(null, "huge")) },
  { id: "heartbeat", title: "HEARTBEAT", size: { w: 2, h: 2 }, about: "Your heart rate on a dial, for long runs on foot and hard turns.",
    widget: screen("HEART", "actor.vitals.heart_rate", { style: "gauge", min: 0, max: 220, unit: "bpm", thresholds: [band(0, AMBER, "LOW"), band(40, GREEN, "OK"), band(130, AMBER, "HIGH"), band(160, RED, "TOO HIGH")] }) },
  { id: "red-targets", title: "TARGETS IN RED", size: { w: 4, h: 3 }, about: "Every target key on one pad, with the keys written in red.", widget: from("target-pad", { label: "TARGETS", style: wears(RED) }) },
  { id: "landing-call", title: "BIG LANDING CALL", size: { w: 2, h: 2 }, about: "Asks for a landing pad. One big button, easy to hit without looking.", widget: from("atc", { label: "ASK TO LAND", style: wears(GREEN, "large") }) },
  { id: "eject-cover", title: "EJECT, IN RED", size: { w: 2, h: 2 }, about: "Lift the cover, then press. Red and big enough for a phone.", widget: from("eject", { style: wears(RED, "large") }) },
  { id: "ship-lights", title: "SHIP LIGHTS, WIDE", size: { w: 3, h: 1 }, about: "The ship's lights on a wide switch: it turns green while they are on.", widget: from("lights", { label: "SHIP LIGHTS", style: wears(GREEN, "large") }) },
  { id: "salvage-knob", title: "SALVAGE KNOB", size: { w: 2, h: 2 }, about: "Left head, right head or both, by turning one knob.", widget: from("head-focus", { label: "SALVAGE HEADS", style: wears(AMBER) }) },
  { id: "decoys-at-hand", title: "DECOYS AT HAND", size: { w: 4, h: 3 }, about: "Your weapons, and the decoys and noise you have left: press DECOYS or NOISE to launch one.", widget: from("card-weapons", { label: "WEAPONS & DECOYS", style: wears(RED) }) },
  { id: "do-not-touch", title: "DO NOT TOUCH", size: { w: 4, h: 1 }, about: "A hazard stripe to put above the buttons you regret.", widget: from("decor-stripe-caution", { label: "DO NOT TOUCH" }) }
];

/** The background, the main colour and the text; what is well, what needs a look and what is a danger; the shape. */
type Three = readonly [string, string, string];
const theme = (
  id: string, title: string, about: string, [background, accent, text]: Three, [signal, warning, error]: Three,
  letters: Look["letters"], corners: Look["corners"], ground: Look["ground"], band: Look["band"], bars: Look["bars"] = "subtle"
): { id: string; title: string; about: string; look: Look } =>
  ({ id, title, about, look: { letters, corners, ground, band, bars, colors: derive({ background, accent, text, signal, warning, error }) } });
const THEMES = [
  theme("midnight-neon", "MIDNIGHT NEON", "Pink on deep violet, for flying at three in the morning.", ["#0d0818", "#ff5fb8", "#f1e8ff"], ["#54e0c8", "#ffc35c", "#ff5a5a"], "exo", "round", "glow", "fade"),
  theme("ice-field", "ICE FIELD", "Cold white and pale blue, nothing that shouts.", ["#0b1217", "#a9dcf0", "#eef6fa"], ["#7fd6b4", "#f0c070", "#f27d80"], "rajdhani", "square", "grid", "line"),
  theme("rust-bucket", "RUST BUCKET", "Old paint, oil and rust. It still flies.", ["#140e0a", "#d9793a", "#efe2d3"], ["#9dbb72", "#f2c14b", "#f2503f"], "stencil", "square", "lines", "hazard", "filled"),
  theme("deep-forest", "DEEP FOREST", "Dark greens, easy on the eyes for long hauls.", ["#0a120d", "#9ccf7a", "#e6efe2"], ["#6fd0b0", "#e9b659", "#ee7265"], "nunito", "soft", "plain", "none"),
  theme("old-terminal", "OLD TERMINAL", "One green screen, as in the old days.", ["#050a06", "#5df08a", "#cfeed7"], ["#5df08a", "#e6d25a", "#ff6a55"], "saira", "square", "lines", "dashes"),
  theme("violet-hour", "VIOLET HOUR", "Lavender and gold, very calm.", ["#12101c", "#b9a2f2", "#ece8f6"], ["#86d3b2", "#ecc26a", "#ef7384"], "jost", "round", "stars", "fade"),
  theme("night-watch", "NIGHT WATCH", "All red, so your eyes stay used to the dark.", ["#0c0505", "#e2574c", "#f2d9d3"], ["#dcb48c", "#f5a93a", "#ff3b30"], "rajdhani", "square", "plain", "line"),
  theme("paper", "PAPER", "A light one: ink on cream, for a bright room.", ["#efe9dc", "#8a4b1f", "#2a241d"], ["#22684a", "#8f5a00", "#b3261e"], "nunito", "soft", "plain", "line")
];

// --- in the gallery's shape ------------------------------------------------------------------------

export type Ours = { panel: SharedPanel; shape: Shape };

const BY = "Citizen Telemetry";
function entry(id: string, kind: Kind, about: string, at: number, shape: Shape): Ours {
  const risks = [...new Set(pressesOf(shape).map(({ risk }) => risk))].filter((risk): risk is RiskId => risk !== null);
  return { panel: { id, what: whatOf(shape), title: shape.title, by: BY, kind, about, at, added: 0, risks, version: 0, ours: true }, shape: { ...shape, id } };
}
function asHud(preset: Omit<HudPreset, "id" | "kind"> & { theme?: ThemeName }): Shape {
  const hud = hudFromPreset({ ...preset, id: "", kind: "activity" }, (id) => fromTemplate(template(id), []), new Set());
  return shapeOfHud({ ...hud, theme: preset.theme ?? hud.theme });
}
const PANELS_SINCE = Date.UTC(2026, 11, 26);
const HUDS_SINCE = Date.UTC(2026, 11, 27);

/** In the order the gallery shows them. */
export const OURS: readonly Ours[] = [
  ...PANELS.map(({ preset, kind, about }) => {
    preset.pages.flat().forEach((part) => template(part.template));
    return entry(`ours-${preset.id}`, kind, about, PANELS_SINCE, panelFromPreset(preset, TEMPLATES, []));
  }),
  ...HUD_PRESETS.filter((preset) => preset.kind === "activity").map((preset) =>
    entry(`ours-hud-${preset.id}`, HUD_KINDS[preset.id] ?? "FLYING", preset.hint ?? "", HUDS_SINCE, asHud({ ...preset, name: preset.name.replace(/ HUD$/, "") }))),
  ...HUDS.map(({ id, kind, about, hud }) => entry(`ours-hud-${id}`, kind, about, HUDS_SINCE, asHud(hud))),
  ...WIDGETS.map(({ id, title, size, about, widget }) => {
    const button = { ...fromTemplate(widget, []), id: "one", pos: { page: 0, x: 0, y: 0, w: 8, h: 5 } };
    return entry(`ours-widget-${id}`, widgetKind(button), about, HUDS_SINCE, { id, title, grid: "8x5", theme: "standard", buttons: [button], size });
  }),
  ...OUR_DASHBOARDS,
  ...THEMES.map(({ id, title, about, look }) => entry(`ours-theme-${id}`, themeKind(look), about, HUDS_SINCE, { id, title, grid: "8x5", theme: "standard", pageShow: [], buttons: [], look }))
];
/** The app has these since before the gallery, or alone: the server does not show them, and refuses the very same from a player. */
export const APP_ONLY: ReadonlySet<string> = new Set(["ours-starfighter", "ours-fast-jet", ...HUD_PRESETS.map((preset) => `ours-hud-${preset.id}`), ...NEW_LOOKS]);
