/** Cockpit tab: buttons that press the player's Star Citizen keybinds and show the matching state. */

export type BoundKey = { code: string; label: string; ctrl: boolean; shift: boolean; alt: boolean };
export type StateSource = { field: string | null; activeValue: string | null };
export type CockpitButton = {
  id: string;
  label: string;
  key: BoundKey | null;
  press: "tap" | "hold";
  holdMs: number;
  state: StateSource;
};
export type CockpitPanel = { id: string; title: string; buttons: CockpitButton[] };
export type CockpitControls = { version: 1; panels: CockpitPanel[] };

export type Light = "on" | "off" | "moving" | "unknown" | "none";
export type ButtonState = { light: Light; text: string };

export const MIN_HOLD_MS = 50;
export const MAX_HOLD_MS = 3000;
export const DEFAULT_HOLD_MS = 500;
export const MAX_LABEL_LENGTH = 40;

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
    state: { field: null, activeValue: null }
  };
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
