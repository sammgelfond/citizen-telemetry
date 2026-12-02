import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  buttonState,
  captureKey,
  clampHold,
  keyText,
  moveItem,
  newButton,
  SUPPORTED_KEY_CODES
} from "../src/cockpit.ts";

const NONE = { ctrlKey: false, shiftKey: false, altKey: false };

test("frontend key list matches the scan-code table in game_input.py", () => {
  const python = readFileSync(new URL("../../game_input.py", import.meta.url), "utf-8");
  const table = python.slice(python.indexOf("SCAN_CODES"), python.indexOf("MODIFIER_CODES"));
  const codes = new Set([...table.matchAll(/"([A-Za-z0-9]+)": \(0x/g)].map((match) => match[1]));
  assert.ok(codes.size > 90);
  assert.deepEqual([...SUPPORTED_KEY_CODES].sort(), [...codes].sort());
});

test("captures the physical key and shows the character of the player's layout", () => {
  // AZERTY: the physical KeyQ prints "a".
  assert.deepEqual(captureKey({ code: "KeyQ", key: "a", ...NONE }), {
    kind: "key",
    key: { code: "KeyQ", label: "A", ctrl: false, shift: false, alt: false }
  });
  const combo = captureKey({ code: "Digit1", key: "&", ctrlKey: false, shiftKey: true, altKey: true });
  assert.equal(combo.kind, "key");
  assert.equal(keyText(combo.key), "SHIFT + ALT + &");
  assert.equal(captureKey({ code: "ArrowUp", key: "ArrowUp", ...NONE }).key.label, "↑");
  assert.equal(captureKey({ code: "Numpad5", key: "5", ...NONE }).key.label, "NUM 5");
  assert.deepEqual(captureKey({ code: "ShiftLeft", key: "Shift", ...NONE, shiftKey: true }), { kind: "waiting" });
  assert.equal(captureKey({ code: "MediaPlayPause", key: "", ...NONE }).kind, "unsupported");
  assert.equal(keyText(null), "NO KEY");
});

test("button light follows gear, booleans and chosen values", () => {
  const gear = { field: "vehicle.state.flight.state.gear", activeValue: null };
  const prefix = "VEHICLE_COMPONENT_DEPLOYMENT_STATE_";
  assert.deepEqual(buttonState(gear, { [gear.field]: `${prefix}DEPLOYED` }), { light: "on", text: "DEPLOYED" });
  assert.deepEqual(buttonState(gear, { [gear.field]: `${prefix}RETRACTED` }), { light: "off", text: "RETRACTED" });
  assert.equal(buttonState(gear, { [gear.field]: `${prefix}DEPLOYING` }).light, "moving");
  assert.equal(buttonState(gear, { [gear.field]: `${prefix}RETRACTING` }).light, "moving");
  assert.deepEqual(buttonState(gear, {}), { light: "unknown", text: "NO DATA" });

  const lights = { field: "vehicle.state.lights_enabled", activeValue: null };
  assert.deepEqual(buttonState(lights, { [lights.field]: true }), { light: "on", text: "ON" });
  assert.equal(buttonState(lights, { [lights.field]: false }).light, "off");

  const doors = { field: "vehicle.state.doors.open_state", activeValue: "DOOR_OPEN_STATE_OPENED" };
  assert.equal(buttonState(doors, { [doors.field]: "DOOR_OPEN_STATE_OPENED" }).light, "on");
  assert.equal(buttonState(doors, { [doors.field]: "DOOR_OPEN_STATE_CLOSED" }).light, "off");

  assert.deepEqual(buttonState({ field: null, activeValue: null }, {}), { light: "none", text: "" });
});

test("editing helpers", () => {
  assert.equal(clampHold(10), 50);
  assert.equal(clampHold(99999), 3000);
  assert.equal(clampHold(Number.NaN), 500);
  assert.deepEqual(moveItem([1, 2, 3], 0, 1), [2, 1, 3]);
  assert.deepEqual(moveItem([1, 2, 3], 0, -1), [1, 2, 3]);
  const button = newButton(["button-abc"]);
  assert.match(button.id, /^button-[a-z0-9]+$/);
  assert.equal(button.key, null);
});

test("sequences: duration, problems and what the button shows", async () => {
  const { newButton: make, newStep, sequenceDurationMs, sequenceProblem, pressText, parseRunningMacro } = await import("../src/cockpit.ts");
  const key = { code: "KeyU", label: "U", ctrl: false, shift: false, alt: false };
  const button = { ...make([]), label: "TAKEOFF", press: "sequence" };
  assert.equal(sequenceProblem(button), "TAKEOFF: add at least one step.");
  button.steps = [{ ...newStep(), key, delayMs: 2000 }, newStep()];
  assert.equal(sequenceProblem(button), "TAKEOFF: step 2 has no key.");
  button.steps[1] = { ...button.steps[1], key, press: "hold", holdMs: 1000, delayMs: 4000 };
  assert.equal(sequenceDurationMs(button.steps), 80 + 2000 + 1000); // no wait after the last step
  assert.equal(sequenceProblem(button), "");
  assert.equal(pressText(button, null), "2 STEPS · 3.1 S");
  const running = parseRunningMacro({ buttonId: button.id, step: 1, steps: 2 });
  assert.equal(pressText(button, running), "STEP 1/2 · STOP");
  assert.equal(parseRunningMacro({ buttonId: 3 }), null);
  button.steps = Array.from({ length: 3 }, () => ({ ...newStep(), key, delayMs: 5000 }));
  assert.match(sequenceProblem(button), /at most 10 s/);
});
