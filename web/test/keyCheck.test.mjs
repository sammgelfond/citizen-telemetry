import assert from "node:assert/strict";
import test from "node:test";

import { newPanel, panelFromPreset, parseGameBinds } from "../src/cockpit.ts";
import { leftId, TEMPLATE_ACTIONS, withMyKeys, wrongKeys, wrongKeyText } from "../src/keyCheck.ts";
import { PRESETS } from "../src/presets.ts";
import { TEMPLATES } from "../src/templates.ts";
import { source } from "./server.mjs";

/** The app's own list of the game's default keys (keybinds.rs), as GET /api/keybinds gives it. */
const CODES = { tab: ["Tab", "TAB"], backspace: ["Backspace", "BKSP"] };
const boundKey = (text) => {
  const names = text.split("+");
  const name = names.pop();
  const code = CODES[name]?.[0] ?? (/^[a-z]$/.test(name) ? `Key${name.toUpperCase()}` : /^\d$/.test(name) ? `Digit${name}` : name.toUpperCase());
  const key = { code, label: CODES[name]?.[1] ?? name.toUpperCase(), ctrl: false, shift: names.includes("lshift"), alt: names.some((mod) => mod.endsWith("alt")) };
  return names.includes("ralt") ? { ...key, rightAlt: true } : key;
};
const DEFAULTS = [...source("keybinds").matchAll(/\("(\w+)", "([^"]+)", "([^"]+)", "(?:tap|hold)"\)/g)].map(([, action, label, key]) => ({
  action, label, key: boundKey(key), press: "tap", source: "default"
}));
const binds = (changes = {}) =>
  parseGameBinds({ actions: DEFAULTS.map((bind) => (bind.action in changes ? { ...bind, source: "yours", ...changes[bind.action] } : bind)) });
/** Three panels, each command in one of them only. */
const ONCE = PRESETS.filter(({ id }) => ["complete", "salvage", "mining"].includes(id));
const complete = () => ({ version: 1, panels: ONCE.map((preset) => panelFromPreset(preset, TEMPLATES, [])) });
const key = (code, more = {}) => ({ code, label: code.replace(/^Key/, ""), ctrl: false, shift: false, alt: false, ...more });

test("every template with a key names the game action it is the default key of", () => {
  assert.ok(DEFAULTS.length > 50);
  const all = { version: 1, panels: [{ ...newPanel([]), buttons: TEMPLATES.map(({ id, widget }) => ({ label: "", press: "tap", key: null, actions: [], ...widget, id })) }] };
  assert.deepEqual(wrongKeys(all, binds(), TEMPLATES), [], "the default keys are the player's");
  for (const { id, widget } of TEMPLATES) {
    const known = TEMPLATE_ACTIONS[id];
    const names = widget.key ? [known] : (widget.actions ?? []).filter((part) => part.key).map((part) => known?.[part.id]);
    for (const name of names) assert.ok(DEFAULTS.some((bind) => bind.action === name), `${id}: ${name}`);
  }
  // Each one is really looked at: with every key changed, every key is wrong.
  const moved = binds(Object.fromEntries(DEFAULTS.map((bind) => [bind.action, { key: key("F12", { ctrl: true }) }])));
  const keys = TEMPLATES.reduce((sum, { widget }) => sum + (widget.key ? 1 : 0) + (widget.actions ?? []).filter((part) => part.key).length, 0);
  assert.equal(wrongKeys(all, moved, TEMPLATES).length, keys);
});

test("a key changed in the game is found everywhere, and put right", () => {
  const changed = binds({ v_toggle_landing_system: { key: key("KeyG") }, v_power_toggle_weapons: { key: key("KeyP", { alt: true, rightAlt: true }) } });
  const controls = complete();
  const before = structuredClone(controls);
  const wrong = wrongKeys(controls, changed, TEMPLATES);
  assert.deepEqual(wrong.map(wrongKeyText), ["LANDING GEAR N → G", "WEAPONS (SHIP SYSTEMS) P → R ALT + P"]);
  const fixed = withMyKeys(controls, changed, TEMPLATES);
  assert.deepEqual(controls, before, "what is shown is not changed");
  assert.deepEqual(wrongKeys(fixed, changed, TEMPLATES), []);
  const gear = fixed.panels[0].buttons.find((button) => button.label === "LANDING GEAR");
  assert.equal(gear.key.code, "KeyG");
  const count = (cockpit) => cockpit.panels.flatMap((panel) => panel.buttons).filter((button, index) => JSON.stringify(button) !== JSON.stringify(before.panels.flatMap((panel) => panel.buttons)[index])).length;
  assert.equal(count(fixed), 2, "nothing else moves");
});

test("a double tap in the game is put on the button", () => {
  const changed = binds({ v_ifcs_vector_decoupling_toggle: { key: key("KeyC", { doubleTap: true }) } });
  assert.deepEqual(wrongKeys(complete(), changed, TEMPLATES).map(wrongKeyText), ["COUPLED C → C ×2"]);
  const fixed = withMyKeys(complete(), changed, TEMPLATES);
  assert.equal(fixed.panels.flatMap((panel) => panel.buttons).find((button) => button.label === "COUPLED").key.doubleTap, true);
  assert.deepEqual(wrongKeys(fixed, changed, TEMPLATES), []);
});

test("a key the app cannot send is told, not replaced", () => {
  const changed = binds({ v_eject: { key: null, problem: "Unbound in the game." } });
  const wrong = wrongKeys(complete(), changed, TEMPLATES);
  assert.deepEqual(wrong.map(wrongKeyText), ["EJECT: Unbound in the game."]);
  assert.deepEqual(withMyKeys(complete(), changed, TEMPLATES).panels[0].buttons.map((button) => button.key), complete().panels[0].buttons.map((button) => button.key));
});

test("what the player chose is never questioned", () => {
  const changed = binds({ v_lights: { key: key("KeyG") } });
  const lights = complete().panels[0].buttons.find((button) => button.label === "LIGHTS");
  const cockpit = (more) => ({ version: 1, panels: [{ ...newPanel([]), buttons: [{ ...lights, ...more }] }] });
  assert.equal(wrongKeys(cockpit({}), changed, TEMPLATES).length, 1);
  for (const more of [{ key: key("KeyZ") }, { key: key("KeyG") }, { label: "MY LAMP" }, { key: null }, { gameAction: "v_lights" }, { press: "sequence" }]) {
    assert.deepEqual(wrongKeys(cockpit(more), changed, TEMPLATES), [], JSON.stringify(more));
  }
  // INDUSTRIAL is what 2.0.0 called MINING MODE.
  const old = cockpit({ label: "INDUSTRIAL", key: key("KeyM") });
  assert.equal(wrongKeys(old, binds({ v_cycle_industrial_mode: { key: key("KeyJ") } }), TEMPLATES).length, 1);
});

test("LEAVE holds until the key changes again in the game", () => {
  const changed = binds({ v_lights: { key: key("KeyG") } });
  const left = wrongKeys(complete(), changed, TEMPLATES).map(leftId);
  assert.deepEqual(left, ["v_lights=KeyG"]);
  assert.deepEqual(wrongKeys(complete(), changed, TEMPLATES, left), []);
  assert.deepEqual(withMyKeys(complete(), changed, TEMPLATES, left).panels[0].buttons.find((button) => button.label === "LIGHTS").key.code, "KeyL");
  assert.equal(wrongKeys(complete(), binds({ v_lights: { key: key("KeyH") } }), TEMPLATES, left).length, 1);
});
