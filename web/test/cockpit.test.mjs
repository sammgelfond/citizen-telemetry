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

test("widgets: defaults match the server, types and display readings", async () => {
  const { newButton: make, withType, isPressable, displayReading, PAGE_COLUMNS, PAGE_ROWS } = await import("../src/cockpit.ts");
  const button = make([]);
  // Same defaults as controls.py, or a freshly loaded panel would look edited.
  assert.equal(button.type, "button");
  assert.deepEqual(button.display, { style: "number", min: null, max: null, unit: "" });
  assert.equal(button.pos, null);
  assert.deepEqual([PAGE_COLUMNS, PAGE_ROWS], [8, 5]);

  const key = { code: "KeyN", label: "N", ctrl: false, shift: false, alt: false };
  const display = withType({ ...button, key, press: "hold" }, "display");
  assert.deepEqual([display.key, display.press, isPressable(display)], [null, "tap", false]);
  assert.equal(withType({ ...button, key }, "toggle").key, key);

  const shields = {
    ...display,
    state: { field: "shields", activeValue: null },
    display: { style: "bar", min: 0, max: 1, unit: "%" }
  };
  assert.deepEqual(displayReading(shields, { shields: 0.5 }), { text: "50%", percent: 50, lit: true, missing: false });
  assert.equal(displayReading(shields, { shields: 3 }).percent, 100);
  assert.equal(displayReading(shields, {}).missing, true);
  const speed = { ...shields, state: { field: "speed", activeValue: null }, display: { style: "number", min: null, max: null, unit: "m/s" } };
  assert.deepEqual(displayReading(speed, { speed: 212.34 }), { text: "212.3 m/s", percent: null, lit: true, missing: false });
  const gear = { ...shields, state: { field: "gear", activeValue: null }, display: { style: "lamp", min: null, max: null, unit: "" } };
  const reading = displayReading(gear, { gear: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED" });
  assert.deepEqual([reading.text, reading.lit], ["DEPLOYED", true]);
});

test("widgets: a display needs a value and a valid range before saving", async () => {
  const { newButton: make, withType, buttonProblem, optionalNumber } = await import("../src/cockpit.ts");
  const display = { ...withType(make([]), "display"), label: "SHIELDS" };
  assert.match(buttonProblem(display), /pick the value/);
  display.state = { field: "shields", activeValue: null };
  assert.equal(buttonProblem(display), "");
  display.display = { style: "bar", min: 5, max: 1, unit: "" };
  assert.match(buttonProblem(display), /MIN must be below MAX/);
  assert.deepEqual([optionalNumber(""), optionalNumber("12.5"), optionalNumber("abc")], [null, 12.5, null]);
});

test("phone pages: placed widgets stay, the others fill the page as big as they can", async () => {
  const { newButton: make, pageLayout, PAGE_COLUMNS, PAGE_ROWS } = await import("../src/cockpit.ts");
  const widgets = (count) => Array.from({ length: count }, (_, index) => ({ ...make([]), id: `w${index}` }));
  const sizes = (pages) => pages.map((page) => page.map(({ pos }) => `${pos.w}x${pos.h}`));

  assert.deepEqual(sizes(pageLayout(widgets(2))), [["4x5", "4x5"]]);
  assert.deepEqual(sizes(pageLayout(widgets(4))), [["2x5", "2x5", "2x5", "2x5"]]);
  assert.deepEqual(sizes(pageLayout(widgets(6)))[0], Array(6).fill("2x2"));
  assert.deepEqual(pageLayout([]), [[]]);

  // More than 40 cells' worth goes on a second page; nothing is lost and nothing overlaps.
  const many = widgets(45);
  const pages = pageLayout(many);
  assert.equal(pages.length, 2);
  assert.equal(pages.flat().length, 45);
  for (const page of pages) {
    const cells = new Set();
    for (const { pos } of page) {
      assert.ok(pos.x + pos.w <= PAGE_COLUMNS && pos.y + pos.h <= PAGE_ROWS);
      for (let y = pos.y; y < pos.y + pos.h; y++) for (let x = pos.x; x < pos.x + pos.w; x++) {
        assert.ok(!cells.has(`${x},${y}`), "overlap");
        cells.add(`${x},${y}`);
      }
    }
  }

  // A widget with a place keeps it; the others flow around it.
  const [fixed, ...others] = widgets(3);
  fixed.pos = { x: 0, y: 0, w: 4, h: 5 };
  const placed = pageLayout([fixed, ...others])[0];
  assert.deepEqual(placed[0].pos, fixed.pos);
  assert.deepEqual(placed.slice(1).map(({ pos }) => pos.x), [4, 6]);
});

test("free layout: placing, freezing and dragging widgets", async () => {
  const { newButton: make, pageLayout, canPlace, frozenPlaces, draggedPos } = await import("../src/cockpit.ts");
  const a = { ...make([]), id: "a", pos: { x: 0, y: 0, w: 2, h: 2 } };
  const b = { ...make([]), id: "b", pos: { x: 2, y: 0, w: 2, h: 2 } };
  const placed = pageLayout([a, b])[0];
  assert.equal(canPlace(placed, "a", { x: 1, y: 0, w: 2, h: 2 }), false); // covers b
  assert.equal(canPlace(placed, "a", { x: 0, y: 2, w: 2, h: 2 }), true);
  assert.equal(canPlace(placed, "a", { x: 0, y: 0, w: 2, h: 2 }), true); // its own place
  assert.equal(canPlace(placed, "a", { x: 7, y: 0, w: 2, h: 1 }), false); // past the edge

  const free = [{ ...make([]), id: "c" }, { ...make([]), id: "d" }];
  const places = frozenPlaces(free);
  assert.deepEqual([...places.keys()], ["c", "d"]);
  assert.deepEqual(places.get("c"), { x: 0, y: 0, w: 4, h: 5 });

  const start = { x: 6, y: 3, w: 2, h: 2 };
  assert.deepEqual(draggedPos(start, 5, 5, "move"), start); // stays on the page
  assert.deepEqual(draggedPos(start, -2, -1, "move"), { x: 4, y: 2, w: 2, h: 2 });
  assert.deepEqual(draggedPos(start, 3, -4, "resize"), { x: 6, y: 3, w: 2, h: 1 });
});
