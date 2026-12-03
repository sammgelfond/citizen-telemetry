/** Cockpit tab: buttons that press the player's Star Citizen keybinds and show the matching state. */

export type BoundKey = { code: string; label: string; ctrl: boolean; shift: boolean; alt: boolean };
export type StateSource = { field: string | null; activeValue: string | null };
/** One key of a sequence, then a wait before the next one. */
export type MacroStep = { key: BoundKey | null; press: "tap" | "hold"; holdMs: number; delayMs: number };
/**
 * Widget types: "button" presses a key; "toggle" is a switch that follows the game state;
 * "guarded" has a cover to lift before pressing; "display" only shows a value, never presses.
 */
export type WidgetType = "button" | "toggle" | "guarded" | "display";
export type DisplayStyle = "number" | "bar" | "gauge" | "lamp";
export type DisplaySettings = { style: DisplayStyle; min: number | null; max: number | null; unit: string };
/** Place on the page grid (PAGE_COLUMNS × PAGE_ROWS); null flows in order. */
export type WidgetPos = { x: number; y: number; w: number; h: number };
export type CockpitButton = {
  id: string;
  type: WidgetType;
  label: string;
  key: BoundKey | null;
  press: "tap" | "hold" | "sequence";
  holdMs: number;
  /** Only used with press "sequence". */
  steps: MacroStep[];
  state: StateSource;
  display: DisplaySettings;
  pos: WidgetPos | null;
};
/** Sequence running now (from the live state). */
export type RunningMacro = { buttonId: string; step: number; steps: number };
export type CockpitPanel = { id: string; title: string; buttons: CockpitButton[] };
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
export const WIDGET_TYPES: readonly WidgetType[] = ["button", "toggle", "guarded", "display"];
export const DISPLAY_STYLES: readonly DisplayStyle[] = ["number", "bar", "gauge", "lamp"];
export const MAX_UNIT_LENGTH = 8;
/** A page is a grid shaped like a phone held sideways (same as controls.py). */
export const PAGE_COLUMNS = 8;
export const PAGE_ROWS = 5;
export const DEFAULT_DISPLAY: DisplaySettings = { style: "number", min: null, max: null, unit: "" };
const TAP_MS = 80;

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

/** Turn a keydown into a binding. A lone modifier keeps waiting for the main key. */
export function captureKey(event: {
  code: string;
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): KeyCapture {
  if (MODIFIER_CODES.has(event.code)) return { kind: "waiting" };
  if (!SUPPORTED_KEY_CODES.has(event.code)) return { kind: "unsupported", code: event.code };
  return {
    kind: "key",
    key: {
      code: event.code,
      label: keyCapLabel(event.code, event.key),
      ctrl: event.ctrlKey,
      shift: event.shiftKey,
      alt: event.altKey
    }
  };
}

export function keyText(key: BoundKey | null): string {
  if (!key) return "NO KEY";
  return [key.ctrl && "CTRL", key.shift && "SHIFT", key.alt && "ALT", key.label].filter(Boolean).join(" + ");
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
    steps: [],
    state: { field: null, activeValue: null },
    type: "button",
    display: { ...DEFAULT_DISPLAY },
    pos: null
  };
}

export function isPressable(button: CockpitButton): boolean {
  return button.type !== "display";
}

/** Change a widget's type, keeping what still applies. A display never keeps a key. */
export function withType(button: CockpitButton, type: WidgetType): CockpitButton {
  if (type !== "display") return { ...button, type };
  return { ...button, type, key: null, press: "tap", steps: [] };
}

export type DisplayReading = {
  /** Text to show, unit included. */
  text: string;
  /** 0–100 for bars and gauges, or null when it cannot be placed on a scale. */
  percent: number | null;
  /** Lamp style: whether the value counts as "on". */
  lit: boolean;
  missing: boolean;
};

/** What a display widget shows for the current telemetry value. */
export function displayReading(
  button: CockpitButton,
  values: Record<string, unknown>,
  format: (value: unknown) => string = String
): DisplayReading {
  const raw = button.state.field ? values[button.state.field] : undefined;
  if (raw === undefined || raw === null) return { text: "—", percent: null, lit: false, missing: true };
  const unit = !button.display.unit ? "" : button.display.unit === "%" ? "%" : ` ${button.display.unit}`;
  const lamp = buttonState(button.state, values, format);
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return { text: lamp.text, percent: null, lit: lamp.light === "on", missing: false };
  }
  const { min, max } = button.display;
  let percent: number | null = null;
  if (min !== null && max !== null && max > min) percent = ((raw - min) / (max - min)) * 100;
  else if (min === null && max !== null && max > 0) percent = (raw / max) * 100;
  else if (min === null && max === null && raw >= 0 && raw <= 1) percent = raw * 100;
  if (percent !== null) percent = Math.max(0, Math.min(100, percent));
  // Values given as 0–1 read better as a percentage when the unit says so.
  const shown = unit.trim() === "%" && max === 1 ? raw * 100 : raw;
  const text = `${new Intl.NumberFormat("en-US", { maximumFractionDigits: Math.abs(shown) < 10 ? 2 : 1 }).format(shown)}${unit}`;
  return { text, percent, lit: lamp.light === "on", missing: false };
}

export function newStep(): MacroStep {
  return { key: null, press: "tap", holdMs: DEFAULT_HOLD_MS, delayMs: 500 };
}

/** How long a sequence takes, keys held and waits included (the last wait is skipped). */
export function sequenceDurationMs(steps: MacroStep[]): number {
  return steps.reduce(
    (total, step, index) =>
      total + (step.press === "hold" ? step.holdMs : TAP_MS) + (index < steps.length - 1 ? step.delayMs : 0),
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
  if (button.type !== "display") return sequenceProblem(button);
  if (!button.state.field) return `${button.label}: pick the value this display shows.`;
  const { min, max } = button.display;
  if (min !== null && max !== null && min >= max) return `${button.label}: MIN must be below MAX.`;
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

/** What a button shows instead of its key. */
export function pressText(button: CockpitButton, running: RunningMacro | null): string {
  if (button.press === "sequence") {
    if (running?.buttonId === button.id) return `STEP ${running.step}/${running.steps} · STOP`;
    const seconds = sequenceDurationMs(button.steps) / 1000;
    return `${button.steps.length} STEP${button.steps.length === 1 ? "" : "S"} · ${seconds.toFixed(1)} S`;
  }
  return `${keyText(button.key)}${button.press === "hold" ? ` · HOLD ${button.holdMs} MS` : ""}`;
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

// --- Star Citizen keybinds, read by the app from the game's actionmaps.xml (see sc_keybinds.py) ---

export type GameBind = {
  action: string;
  label: string;
  key: BoundKey | null;
  press: "tap" | "hold";
  /** "yours": changed in the game; "default": from the app's table of game defaults. */
  source: "yours" | "default";
  /** Why the bind cannot be sent (mouse, double tap, unbound…), or null. */
  problem: string | null;
};

export type GameBinds = {
  branches: string[];
  branch: string | null;
  file: string | null;
  defaultsVersion: string;
  error: string | null;
  actions: GameBind[];
};

function parseKey(raw: unknown): BoundKey | null {
  if (typeof raw !== "object" || raw === null) return null;
  const key = raw as Record<string, unknown>;
  if (typeof key.code !== "string" || !SUPPORTED_KEY_CODES.has(key.code) || typeof key.label !== "string") return null;
  return { code: key.code, label: key.label, ctrl: key.ctrl === true, shift: key.shift === true, alt: key.alt === true };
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
    error: text(data.error),
    actions: actions.flatMap((item): GameBind[] => {
      if (typeof item !== "object" || item === null) return [];
      const entry = item as Record<string, unknown>;
      if (typeof entry.action !== "string" || typeof entry.label !== "string") return [];
      const key = parseKey(entry.key);
      return [
        {
          action: entry.action,
          label: entry.label,
          key,
          press: entry.press === "hold" ? "hold" : "tap",
          source: entry.source === "yours" ? "yours" : "default",
          problem: key ? null : text(entry.problem) ?? "Cannot be sent."
        }
      ];
    })
  };
}

/** One line of the picker, e.g. "Landing mode / gear · N" or "Pitch up · Unbound in the game." */
export function bindOption(bind: GameBind): string {
  return `${bind.label} · ${bind.key ? keyText(bind.key) : bind.problem}`;
}

export type PlacedWidget = { button: CockpitButton; pos: WidgetPos };

/** Sizes tried for widgets without a place, biggest first: the first one where they all fit wins. */
const AUTO_SIZES: readonly [number, number][] = [[4, 5], [2, 5], [2, 2], [2, 1], [1, 1]];

function fits(taken: boolean[][], x: number, y: number, w: number, h: number): boolean {
  if (x + w > PAGE_COLUMNS || y + h > PAGE_ROWS) return false;
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) if (taken[row][col]) return false;
  return true;
}

function take(taken: boolean[][], { x, y, w, h }: WidgetPos) {
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) taken[row][col] = true;
}

/** Puts as many widgets as fit at size w×h into the free cells; returns their places. */
function flow(taken: boolean[][], count: number, w: number, h: number): WidgetPos[] {
  const places: WidgetPos[] = [];
  for (let y = 0; y < PAGE_ROWS && places.length < count; y++) {
    for (let x = 0; x < PAGE_COLUMNS && places.length < count; x++) {
      if (!fits(taken, x, y, w, h)) continue;
      const pos = { x, y, w, h };
      take(taken, pos);
      places.push(pos);
    }
  }
  return places;
}

/**
 * Phone pages for one panel: widgets with a place keep it; the others fill the free cells,
 * as big as they can all be. When they do not fit on one page, they go on to the next.
 */
export function pageLayout(buttons: CockpitButton[]): PlacedWidget[][] {
  const empty = () => Array.from({ length: PAGE_ROWS }, () => Array<boolean>(PAGE_COLUMNS).fill(false));
  const first = empty();
  const page: PlacedWidget[] = [];
  for (const button of buttons) {
    if (button.pos && fits(first, button.pos.x, button.pos.y, button.pos.w, button.pos.h)) {
      take(first, button.pos);
      page.push({ button, pos: button.pos });
    }
  }
  let rest = buttons.filter((button) => !page.some((placed) => placed.button === button));
  const pages: PlacedWidget[][] = [page];
  let taken = first;
  while (rest.length > 0) {
    let placed: WidgetPos[] = [];
    for (const [w, h] of AUTO_SIZES) {
      const trial = taken.map((row) => [...row]);
      placed = flow(trial, rest.length, w, h);
      if (placed.length === rest.length || (w === 1 && h === 1)) {
        taken = trial;
        break;
      }
    }
    if (placed.length === 0) {
      // Page full: start the next one.
      taken = empty();
      pages.push([]);
      continue;
    }
    const current = pages[pages.length - 1];
    placed.forEach((pos, index) => current.push({ button: rest[index], pos }));
    rest = rest.slice(placed.length);
  }
  return pages.filter((items, index) => items.length > 0 || index === 0);
}

function overlap(a: WidgetPos, b: WidgetPos): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Whether a widget can go to `pos` on the first page without leaving it or covering another. */
export function canPlace(placed: PlacedWidget[], id: string, pos: WidgetPos): boolean {
  if (pos.w < 1 || pos.h < 1 || pos.x < 0 || pos.y < 0) return false;
  if (pos.x + pos.w > PAGE_COLUMNS || pos.y + pos.h > PAGE_ROWS) return false;
  return placed.every((item) => item.button.id === id || !overlap(item.pos, pos));
}

/**
 * Places for every widget the first page shows, so that moving one does not reflow the others.
 * Widgets that only fit on a later page keep no place.
 */
export function frozenPlaces(buttons: CockpitButton[]): Map<string, WidgetPos> {
  return new Map(pageLayout(buttons)[0].map(({ button, pos }) => [button.id, { ...pos }]));
}

/** A drag of (dx, dy) cells: "move" shifts the widget, "resize" changes its size from the corner. */
export function draggedPos(start: WidgetPos, dx: number, dy: number, mode: "move" | "resize"): WidgetPos {
  if (mode === "move") {
    return {
      ...start,
      x: Math.max(0, Math.min(PAGE_COLUMNS - start.w, start.x + dx)),
      y: Math.max(0, Math.min(PAGE_ROWS - start.h, start.y + dy))
    };
  }
  return {
    ...start,
    w: Math.max(1, Math.min(PAGE_COLUMNS - start.x, start.w + dx)),
    h: Math.max(1, Math.min(PAGE_ROWS - start.y, start.h + dy))
  };
}
