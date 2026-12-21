/** What a key can be, from the player's cockpit: read with the interface's own code, so both say the same. */
import {
  buttonState,
  canPress,
  CONTROL_ZONE_LIST,
  displayReading,
  fullDisplay,
  MAIN_ACTION,
  pressTarget,
  sequenceProblem,
  type ButtonState,
  type CockpitButton,
  type CockpitPanel,
  type RunningMacro
} from "../../web/src/cockpit.ts";
import { CARD_ZONE_LIST } from "../../web/src/cards.ts";
import { TEMPLATES } from "../../web/src/templates.ts";
import { iconPaths, tileDetail } from "../../web/src/tiles.ts";
import { formatValue } from "../../web/src/valueText.ts";
import { ACCENT, AMBER, type Face } from "./face.ts";

export type Values = Record<string, unknown>;
export type Readings = { connected: boolean; values: Values; running: RunningMacro | null };
/** Kept by the Stream Deck software: what was picked, and its name, for a ship whose panels have other identifiers. */
export type Settings = { pick?: string; name?: string };
export type Choice = { id: string; name: string };
export type Group = { label: string; choices: Choice[] };

const format = (value: unknown) => formatValue(value as string | number | boolean | null | undefined);
const FLIGHT = "vehicle.state.flight";
/** The states of a card's parts that are plain values. */
const ZONE_FIELDS: Record<string, string> = {
  "gear-vtol/gear": `${FLIGHT}.state.gear`,
  "gear-vtol/vtol": `${FLIGHT}.state.vtol`,
  "flight-settings/coupled": `${FLIGHT}.settings.ifcs_coupled.enabled`,
  "flight-settings/g-safe": `${FLIGHT}.settings.ifcs_g_safe.enabled`,
  "flight-settings/cruise": `${FLIGHT}.settings.ifcs_cruise_mode.enabled`
};
/** The game lists the countermeasures in no fixed order: their kind and amount are asked for all. */
const COUNTERMEASURES = Array.from({ length: 8 }, (_, index) => ["type", "amount"].map((leaf) => `weapons.countermeasures.${index}.${leaf}`)).flat();

// --- COCKPIT BUTTON -----------------------------------------------------------------------------------------

/** One key of the deck: a button's own press, or one of its zones. */
export type Pressable = Choice & { button: CockpitButton; action: string };

function pressables(button: CockpitButton): Pressable[] {
  if (button.hidden || button.type === "display" || button.type === "decor") return [];
  const found: Pressable[] = [];
  const own = pressTarget(button);
  if (own && (button.press === "sequence" ? !sequenceProblem(button) : canPress(own))) {
    found.push({ id: button.id, name: button.label, button, action: MAIN_ACTION });
  }
  const parts = button.type === "card" ? (button.card ? CARD_ZONE_LIST[button.card] : []) : button.control ? CONTROL_ZONE_LIST[button.control] : [];
  for (const zone of button.actions ?? []) {
    if (!canPress(zone)) continue;
    const part = zone.label || parts.find((item) => item.id === zone.id)?.label || zone.id.toUpperCase();
    found.push({ id: `${button.id}/${zone.id}`, name: `${button.label} · ${part}`, button, action: zone.id });
  }
  return found;
}

export function buttonGroups(panels: readonly CockpitPanel[]): Group[] {
  const groups = panels.map((panel) => ({ label: panel.title, choices: panel.buttons.flatMap(pressables).map(({ id, name }) => ({ id, name })) }));
  return groups.filter((group) => group.choices.length > 0);
}

/** The one picked, else the one with the same name: a ship's own panels have other identifiers. */
function picked<T extends Choice>(all: readonly T[], settings: Settings): T | null {
  return all.find((item) => item.id === settings.pick) ?? all.find((item) => item.name === settings.name) ?? null;
}

export function findPressable(panels: readonly CockpitPanel[], settings: Settings): Pressable | null {
  return picked(panels.flatMap((panel) => panel.buttons.flatMap(pressables)), settings);
}

/** How the key is pressed, as in the cockpit: a cover to lift first, a ring to hold, or at once. */
export function pressStyle({ button, action }: Pressable): "guarded" | "hold" | "press" {
  if (action !== MAIN_ACTION) return "press";
  if (button.type === "guarded") return "guarded";
  return button.type === "button" && button.control === "hold-ring" ? "hold" : "press";
}

const stateOf = ({ button, action }: Pressable) =>
  action === MAIN_ACTION ? button.state : { field: (button.card && ZONE_FIELDS[`${button.card}/${action}`]) || null, activeValue: null };

function buttonFields(key: Pressable): string[] {
  const detail = key.action === MAIN_ACTION ? key.button.tile?.detail : null;
  return [stateOf(key).field, ...(detail === "decoys" || detail === "noise" ? COUNTERMEASURES : [detail])].filter((field) => !!field) as string[];
}

export type Mark = "lifted" | "holding" | "sent" | null;

export function buttonFace(key: Pressable, readings: Readings, mark: Mark): Face {
  const { button, action } = key;
  const { connected, values, running } = readings;
  const main = action === MAIN_ACTION;
  const state: ButtonState = connected ? buttonState(stateOf(key), values, format) : { light: "none", text: "" };
  const face: Face = {
    ...(main ? { name: button.label } : { over: button.label, name: key.name.slice(button.label.length + 3) }),
    icon: main ? iconPaths(button.tile?.icon) : [],
    text: (state.light === "unknown" ? "" : state.text.toUpperCase()) || (connected && main ? tileDetail(button.tile, values, format) : ""),
    tone: state.light === "unknown" ? "none" : state.light,
    color: button.style?.backlight,
    dim: running !== null && !(main && running.buttonId === button.id)
  };
  if (main && running?.buttonId === button.id) return { ...face, text: `STEP ${running.step}/${running.steps}`, tone: "moving" };
  if (mark === "lifted") return { ...face, text: "PRESS AGAIN", tone: "moving", frame: AMBER };
  if (mark === "holding") return { ...face, text: "HOLD…", tone: "moving", frame: AMBER };
  return mark === "sent" ? { ...face, frame: ACCENT } : face;
}

// --- VALUE --------------------------------------------------------------------------------------------------

type Display = Choice & { button: CockpitButton };

/** The app's ready-made screens, once per value, in the order of its INSERT gallery. */
const READY: readonly Display[] = TEMPLATES.filter(
  ({ widget }, index) => widget.type === "display" && widget.state?.field && TEMPLATES.findIndex((other) => other.widget.type === "display" && other.widget.state?.field === widget.state?.field) === index
).map(({ id, name, widget }) => ({
  id: `ready:${id}`,
  name,
  button: { ...widget, id, type: "display", display: fullDisplay(widget.display) } as CockpitButton
}));

function displays(panel: CockpitPanel): Display[] {
  return panel.buttons.filter((button) => button.type === "display" && button.state.field && !button.hidden).map((button) => ({ id: button.id, name: button.label, button }));
}

export function valueGroups(panels: readonly CockpitPanel[]): Group[] {
  const groups = [{ label: "READY-MADE", choices: [...READY] }, ...panels.map((panel) => ({ label: panel.title, choices: displays(panel) }))];
  return groups.filter((group) => group.choices.length > 0).map(({ label, choices }) => ({ label, choices: choices.map(({ id, name }) => ({ id, name })) }));
}

export const findDisplay = (panels: readonly CockpitPanel[], settings: Settings): Display | null =>
  READY.find((item) => item.id === settings.pick) ?? picked(panels.flatMap(displays), settings);

export function valueFace({ button }: Display, { connected, values }: Readings): Face {
  const reading = displayReading(button, connected ? values : {}, format);
  if (button.display.style === "lamp" && !reading.missing) return { name: button.label, text: reading.text.toUpperCase(), tone: reading.lit ? "on" : "off", color: button.style?.backlight };
  const named = button.display.status && reading.threshold?.label;
  const scaled = !reading.missing && (button.display.style !== "number" || button.display.max !== null) ? reading.percent : null;
  return { name: button.label, value: { text: named || reading.text, percent: scaled, color: reading.threshold?.color ?? null }, dim: reading.missing };
}

// --- both ---------------------------------------------------------------------------------------------------

export type Kind = "button" | "value";

/** The values these keys show: the app sends no other. */
export function fieldsOf(keys: Iterable<{ kind: Kind; settings: Settings }>, panels: readonly CockpitPanel[]): string[] {
  const fields = new Set<string>();
  for (const { kind, settings } of keys) {
    if (kind === "value") {
      const field = findDisplay(panels, settings)?.button.state.field;
      if (field) fields.add(field);
    } else {
      const key = findPressable(panels, settings);
      if (key) buttonFields(key).forEach((field) => fields.add(field));
    }
  }
  return [...fields].sort();
}
