import { CHOICES, TOKENS } from "./theme.mjs";

/**
 * What a shared panel, HUD, dashboard or widget may be. The app checks them too (`src-tauri/src/controls.rs`, `huds.rs`), but anyone can write
 * to this server without the app: everything is checked again here, and whatever is not in this list is refused. All is data:
 * nothing in it is ever run.
 *
 * All have the shape of a panel, so that everything else here works for them: a HUD is one page of the fine grid with its
 * window in `hud`; a dashboard is such a page too, with what it is for, its theme and what is behind it in `dash`; a widget is
 * alone on its page, with its `size` in cells of the 8×5 grid. A theme of the whole app is a panel without a button, with its
 * colours and its choices in `look`.
 */
export const WHATS = ["panel", "hud", "dashboard", "widget", "theme"];
export const whatOf = (panel) => (panel.look ? "theme" : panel.dash ? "dashboard" : panel.hud ? "hud" : panel.size ? "widget" : "panel");

/** The same lists and limits as `controls.rs` (a test compares them). */
export const TYPES = ["button", "toggle", "guarded", "display", "card", "decor"];
export const CARDS = [
  "ship-systems", "gear-vtol", "flight", "ship", "shields", "fuel", "power", "weapons", "vitals", "environment",
  "flight-settings", "events", "missions", "foot-status", "ship-shields", "map",
  "map-near", "hud-shields", "hud-weapons", "hud-vitals", "hud-quantum", "hud-mission"
];
export const CONTROLS = ["hold-ring", "rocker", "rotary", "selector", "keypad"];
export const DECORS = ["frame", "divider", "text", "stripe", "plate", "image"];
export const DISPLAYS = ["number", "bar", "gauge", "lamp", "strip"];
export const GRIDS = { "8x5": [8, 5], "16x10": [16, 10], "48x27": [48, 27] };
export const THEMES = ["standard", "industrial", "luxury", "military", "holo", "clear", "starfighter", "fast-jet"];
export const SHOW = ["foot", "ship", "turret", "nav", "scm"];
/** The same lists and limits as `dashboards.rs` (a test compares them). */
export const DASH = {
  instruments: [
    "dash-jet-screen", "dash-jet-lamps", "dash-jet-ufc", "dash-jet-advisory", "dash-jet-ifei",
    "dash-sc-screen", "dash-sc-disc", "dash-sc-core", "dash-sc-gauge", "dash-sc-tape", "dash-sc-lamps", "dash-sc-keys",
    "dash-place", "dash-heading", "dash-speed", "dash-ground", "dash-tactical", "dash-ring", "dash-sides", "dash-guns", "dash-g",
    "dash-warnings", "dash-energy", "dash-route", "dash-mission", "dash-vitals", "dash-air", "dash-body", "dash-title", "dash-vsi",
    "dash-money", "dash-clock", "dash-numbers", "dash-strip"
  ],
  pages: ["FLT", "WPN", "DEF", "FUEL", "SYS", "NAV", "LDG", "MSN", "PLT"],
  numbers: ["SPEED", "GROUND", "G-FORCE", "BOOST", "HYDROGEN", "QUANTUM", "SHIELDS", "HULL", "HEART"],
  views: ["ship", "foot"],
  backs: ["planet", "photo", "map", "stars", "plain", "metal"],
  shades: ["none", "left", "bottom"],
  /** The app's own: a theme the player made stays with them. */
  themes: ["brass", "salvage", "frontline", "strike", "explorer", "hauler", "prestige", "crimson", "christmas", "hologram", "radar", "amber"],
  size: [300, 2400], x: [-20, 120], y: [-20, 190], light: [-1, 1]
};
const SIZES = ["small", "normal", "large", "huge"];
const SHAPES = ["rounded", "square", "round"];
const PATTERNS = ["none", "brushed", "dots", "scanlines", "carbon", "stripes", "grid"];
const FONTS = ["sans", "condensed", "light", "mono", "serif"];
const ALIGNS = ["left", "center", "right"];
export const MAX_BUTTONS = 48;
export const MAX_PAGES = 6;
const MAX_SEQUENCE_MS = 10_000;

const NAMED = {
  Escape: "ESC", Backspace: "BKSP", Tab: "TAB", Enter: "ENTER", Space: "SPACE", CapsLock: "CAPS", ScrollLock: "SCRLK",
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Backquote: "`", Backslash: "\\",
  IntlBackslash: "<", Comma: ",", Period: ".", Slash: "/", NumpadMultiply: "NUM *", NumpadSubtract: "NUM -", NumpadAdd: "NUM +",
  NumpadDecimal: "NUM .", NumpadEnter: "NUM ENTER", NumpadDivide: "NUM /", Home: "HOME", End: "END", PageUp: "PGUP",
  PageDown: "PGDN", Insert: "INS", Delete: "DEL", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→"
};
/** A key's own name, or null when the app has no such key. The name a panel came with is not trusted: it could lie. */
export function keyName(code) {
  if (typeof code !== "string") return null;
  const plain = /^(?:Key([A-Z])|Digit([0-9])|(F(?:[1-9]|1[0-2])))$/.exec(code);
  if (plain) return plain[1] ?? plain[2] ?? plain[3];
  const pad = /^Numpad([0-9])$/.exec(code);
  return pad ? `NUM ${pad[1]}` : Object.hasOwn(NAMED, code) ? NAMED[code] : null;
}

/** Why something is not a panel: for the player, never with their own text in it. */
export class NotAPanel extends Error {}
const no = (what) => {
  throw new NotAPanel(what);
};

// --- small checks: each returns the clean value ------------------------------------------------------------------------

/** An object with these fields and no other. A missing field counts as null. */
function fields(data, checks, what) {
  if (!data || typeof data !== "object" || Array.isArray(data)) no(what);
  for (const name of Object.keys(data)) if (!Object.hasOwn(checks, name)) no(`${what}: something unknown is in it`);
  return Object.fromEntries(Object.entries(checks).map(([name, check]) => [name, check(data[name] ?? null, `${what}, ${name}`)]));
}
const or = (check, otherwise = null) => (value, what) => (value === null ? otherwise : check(value, what));
const one = (choices) => (value, what) => (choices.includes(value) ? value : no(what));
const flag = (value, what) => (value === null ? false : typeof value === "boolean" ? value : no(what));
const whole = (from, to) => (value, what) => (Number.isInteger(value) && value >= from && value <= to ? value : no(what));
const real = (value, what) => (typeof value === "number" && Math.abs(value) <= 1e9 ? value : no(what));
const like = (pattern) => (value, what) => (typeof value === "string" && pattern.test(value) ? value : no(what));
const list = (check, most) => (value, what) => {
  if (value === null) return [];
  if (!Array.isArray(value) || value.length > most) no(what);
  return value.map((item) => check(item, what));
};
/** Words on the screen: no control character, none that is invisible or turns the text's direction. */
export const words = (most, empty = false) => (value, what) => {
  if (typeof value !== "string" || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) no(what);
  const text = value.trim();
  return [...text].length <= most && (empty || text) ? text : no(what);
};
const color = like(/^#[0-9a-fA-F]{6}$/);
const field = like(/^[A-Za-z0-9_.]{1,160}$/);
const action = like(/^[A-Za-z][A-Za-z0-9_]{0,95}$/);

function key(value, what) {
  if (value === null) return null;
  const read = fields(value, {
    code: (code, what) => (keyName(code) ? code : no(what)), label: (label) => label,
    ctrl: flag, shift: flag, alt: flag, rightCtrl: flag, rightShift: flag, rightAlt: flag, doubleTap: flag
  }, what);
  // The label is ours, whatever came.
  const clean = { code: read.code, ctrl: read.ctrl, shift: read.shift, alt: read.alt };
  for (const [side, name] of [["rightCtrl", "ctrl"], ["rightShift", "shift"], ["rightAlt", "alt"]]) if (read[side] && read[name]) clean[side] = true;
  if (read.doubleTap) clean.doubleTap = true;
  return { ...clean, label: keyName(read.code) };
}
const press = or(one(["tap", "hold"]), "tap");
const held = or(whole(50, 3000), 500);
const step = (value, what) => {
  const read = fields(value, { key, press, holdMs: held, delayMs: or(whole(0, 5000), 0) }, what);
  return read.key ? read : no(what);
};
const zone = (value, what) => fields(value, {
  id: like(/^(?!main$)[a-z0-9-]{1,24}$/), label: or(words(40, true), ""), key, press, holdMs: held, gameAction: or(action)
}, what);
const noPicture = (value, what) => (value === null ? null : no(`${what}: nothing is shared with a picture`));
const lookState = (value, what) => value === null ? null : fields(value, {
  background: or((v, w) => fields(v, { color: or(color), opacity: or(whole(0, 100)), pattern: or(one(PATTERNS)), image: noPicture }, w)),
  border: or((v, w) => fields(v, { color: or(color), width: or(whole(0, 8)), corners: or(whole(0, 999)), glow: or(whole(0, 24)) }, w)),
  text: or((v, w) => fields(v, { content: or(words(40, true)), font: or(one(FONTS)), size: or(one(SIZES)), align: or(one(ALIGNS)), color: or(color), glow: or(whole(0, 24)) }, w))
}, what);
const threshold = (value, what) => fields(value, { from: real, color, label: or(words(12, true), ""), blink: flag }, what);

const WIDGET = {
  id: (id) => id,
  type: or(one(TYPES), "button"), label: or(words(40, true), ""), key, press: or(one(["tap", "hold", "sequence"]), "tap"), holdMs: held,
  gameAction: or(action), steps: list(step, 10), actions: list(zone, 12),
  state: or((v, w) => fields(v, { field: or(field), activeValue: or(like(/^[A-Za-z0-9_.-]{1,80}$/)) }, w), { field: null, activeValue: null }),
  display: or((v, w) => fields(v, {
    style: or(one(DISPLAYS), "number"), min: or(real), max: or(real), unit: or(words(8, true), ""), status: flag,
    thresholds: list(threshold, 6), segments: or(whole(3, 20))
  }, w)),
  pos: (v, w) => fields(v, { page: or(whole(0, MAX_PAGES - 1), 0), x: whole(0, 47), y: whole(0, 26), w: whole(1, 48), h: whole(1, 27) }, w),
  style: or((v, w) => fields(v, { accent: or(color), backlight: or(color), textSize: or(one(SIZES), "normal"), shape: or(one(SHAPES), "rounded") }, w)),
  look: or((v, w) => fields(v, { idle: lookState, active: lookState }, w)),
  tile: or((v, w) => fields(v, { icon: or(like(/^[A-Za-z0-9-]{1,24}$/)), detail: or(field) }, w)),
  card: or(one(CARDS)), decor: or(one(DECORS)), control: or(one(CONTROLS)),
  hidden: (value, what) => (value === true ? no(`${what}: a hidden button`) : false), locked: () => false
};

/** `more`: what a dashboard's have beside. */
function widget(value, index, what, more) {
  const made = fields(value, { ...WIDGET, ...more }, what);
  const presses = made.key || made.gameAction || made.press !== "tap";
  if (!made.label && made.type !== "decor") no(`${what} has no name`);
  if (["display", "card", "decor"].includes(made.type) && presses) no(`${what} cannot press a key`);
  if (["display", "decor"].includes(made.type) && made.actions.length) no(`${what} cannot press a key`);
  if (made.type === "display" && !made.state.field) no(`${what} shows nothing`);
  if ((made.type === "card") !== (made.card !== null) || (made.type === "decor") !== (made.decor !== null)) no(what);
  if (made.control && made.type !== "button") no(what);
  if ((made.press === "sequence") !== made.steps.length > 0) no(`${what}: its sequence`);
  const time = made.steps.reduce((sum, one, i) => sum + (one.press === "hold" ? one.holdMs : one.key.doubleTap ? 240 : 80) + (i < made.steps.length - 1 ? one.delayMs : 0), 0);
  if (time > MAX_SEQUENCE_MS) no(`${what}: its sequence is too long`);
  if (new Set(made.actions.map((one) => one.id)).size !== made.actions.length) no(what);
  if (made.tile === null) delete made.tile;
  if (made.piece === null) delete made.piece;
  if (made.piece && !DASH.instruments.includes(made.card)) no(what);
  return { ...made, id: `b${index + 1}` };
}

/** The panel with only what we know, or NotAPanel. `what` and `part`: how the player calls it, and each thing on it. */
export function cleanPanel(data, what = "This panel", part = (number) => `Button ${number}`, more = {}) {
  const { buttons, ...panel } = fields(data, {
    id: () => "panel", title: words(40), grid: or(one(Object.keys(GRIDS)), "8x5"), theme: or(one(THEMES), "standard"),
    pageShow: list(or(one(SHOW)), MAX_PAGES), buttons: (value) => value
  }, what);
  if (!Array.isArray(buttons) || buttons.length > MAX_BUTTONS) no(`${what} has too many buttons`);
  const made = buttons.map((one, index) => widget(one, index, part(index + 1), more));
  const [columns, rows] = GRIDS[panel.grid];
  const placed = [];
  for (const { pos, type } of made) {
    if (pos.x + pos.w > columns || pos.y + pos.h > rows) no("A button is outside its page");
    if (type === "decor") continue;
    if (placed.some((other) => other.page === pos.page && pos.x < other.x + other.w && other.x < pos.x + pos.w && pos.y < other.y + other.h && other.y < pos.y + pos.h)) no("Two buttons overlap");
    placed.push(pos);
  }
  return { ...panel, buttons: made };
}

/** The limits of `huds.rs` (a test compares them). */
export const HUD = { width: [80, 3840], height: [40, 2160], opacity: [30, 100], backgrounds: ["none", "glass", "solid"], show: ["always", "ship", "foot", "value"] };
const showRule = (value, what) => {
  const { when, field: path, equals } = fields(value, { when: one(HUD.show), field: or(field), equals: or(words(80)) }, what);
  if (when !== "value") return { when, field: null, equals: null };
  return path ? { when, field: path, equals } : no(what);
};

/** A HUD only shows: whatever could press a key is refused, not taken out. */
export function cleanHud(data) {
  if (!data || typeof data !== "object") no("This HUD");
  const { hud, ...rest } = data;
  const panel = cleanPanel(rest, "This HUD", (number) => `Part ${number}`);
  if (panel.grid !== "48x27" || panel.buttons.some((one) => one.pos.page !== 0)) no("A HUD has one page");
  if (panel.buttons.some((one) => !["display", "card", "decor"].includes(one.type) || one.actions.length)) no("A HUD cannot press a key");
  return { ...panel, pageShow: [], hud: fields(hud, {
    width: whole(...HUD.width), height: whole(...HUD.height), background: one(HUD.backgrounds), opacity: whole(...HUD.opacity), show: showRule
  }, "This HUD, its window") };
}

const between = ([from, to]) => (value, what) => (real(value, what) >= from && value <= to ? value : no(what));
/** The choices of an instrument, those it has. */
const piece = (value, what) => {
  if (value === null) return null;
  const read = fields(value, {
    page: or(one(DASH.pages)), side: or(one(["left", "right"])), glass: or(flag),
    numbers: or((v, w) => [...new Set(list(one(DASH.numbers), DASH.numbers.length)(v, w))])
  }, what);
  const made = Object.fromEntries(Object.entries(read).filter(([, choice]) => choice !== null));
  return Object.keys(made).length ? made : null;
};
const INSTRUMENT = { card: or(one([...CARDS, ...DASH.instruments])), piece };
const back = (value, what) => fields(value, {
  kind: one(DASH.backs), world: or(like(/^[A-Za-z0-9 -]{1,30}$/)), size: between(DASH.size), x: between(DASH.x), y: between(DASH.y),
  light: (v, w) => (Array.isArray(v) && v.length === 3 ? v.map((part) => between(DASH.light)(part, w)) : no(w)), shade: one(DASH.shades)
}, what);

/** A dashboard only shows, like a HUD. Its screens never change by themselves until the player asks for it: that is not shared. */
export function cleanDashboard(data) {
  if (!data || typeof data !== "object") no("This dashboard");
  const { dash, ...rest } = data;
  const panel = cleanPanel(rest, "This dashboard", (number) => `Instrument ${number}`, INSTRUMENT);
  if (panel.grid !== "48x27" || panel.buttons.some((one) => one.pos.page !== 0)) no("A dashboard has one page");
  if (panel.buttons.some((one) => !["display", "card", "decor"].includes(one.type) || one.actions.length)) no("A dashboard cannot press a key");
  return { ...panel, theme: "clear", pageShow: [], dash: fields(dash, { view: one(DASH.views), theme: or(one(DASH.themes)), back }, "This dashboard, its look") };
}

const cells = (most) => (value, what) => (real(value, what) > 0 && value <= most ? Math.round(value * 1000) / 1000 : no(what));
export function cleanWidget(data) {
  if (!data || typeof data !== "object") no("This widget");
  const { size, buttons, title } = data;
  if (!Array.isArray(buttons) || buttons.length !== 1) no("This widget is not one widget");
  const panel = cleanPanel({ title, buttons: [{ ...buttons[0], pos: { page: 0, x: 0, y: 0, w: 8, h: 5 } }] }, "This widget", () => "This widget");
  if (panel.buttons[0].decor === "image") no("This widget is only a picture");
  return { ...panel, size: fields(size, { w: cells(8), h: cells(5) }, "This widget, its size") };
}

const themeColor = like(/^#[0-9a-f]{6}$/);
const LOOK = {
  ...Object.fromEntries(Object.entries(CHOICES).map(([name, known]) => [name, one(known)])),
  colors: (value, what) => fields(value, Object.fromEntries(TOKENS.map((token) => [token, themeColor])), what)
};
/** Nothing of a panel is left in it but its title. */
export function cleanTheme(data) {
  if (!data || typeof data !== "object") no("This theme");
  const { title, look, buttons = [] } = data;
  if (!Array.isArray(buttons) || buttons.length) no("A theme has no button");
  const panel = cleanPanel({ title: words(24)(title, "This theme, its name"), buttons: [] }, "This theme");
  return { ...panel, look: fields(look, LOOK, "This theme") };
}
export const cleaners = { panel: (data) => cleanPanel(data), hud: cleanHud, dashboard: cleanDashboard, widget: cleanWidget, theme: cleanTheme };

/** A key as the app writes it: "R ALT + Y". */
export const keyText = (key) => [
  key.ctrl && (key.rightCtrl ? "R CTRL" : "CTRL"), key.shift && (key.rightShift ? "R SHIFT" : "SHIFT"), key.alt && (key.rightAlt ? "R ALT" : "ALT"), key.label
].filter(Boolean).join(" + ") + (key.doubleTap ? " ×2" : "");

/** Everything a panel can press, with the name the player reads. */
export function presses(panel) {
  return panel.buttons.flatMap((one) => [
    ...(one.press === "sequence" ? one.steps.map((step, i) => ({ name: `${one.label} · ${i + 1}`, key: step.key, action: null })) : []),
    ...(one.key || one.gameAction ? [{ name: one.label, key: one.key, action: one.gameAction }] : []),
    ...one.actions.filter((zone) => zone.key || zone.gameAction).map((zone) => ({ name: `${one.label} · ${zone.label || zone.id}`, key: zone.key, action: zone.gameAction }))
  ]);
}
/** Every word a panel shows. */
export const texts = (panel) => [
  panel.title, panel.hud?.show.equals,
  ...panel.buttons.flatMap((one) => [one.label, one.look?.idle?.text?.content, one.look?.active?.text?.content, one.display?.unit, ...(one.display?.thresholds ?? []).map((limit) => limit.label), ...one.actions.map((zone) => zone.label)])
].filter(Boolean);
