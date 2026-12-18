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
  SUPPORTED_KEY_CODES,
  autoPage,
  panelRules,
  withPageRule,
  newPanel,
  PANEL_SHOW,
  playContext
} from "../src/cockpit.ts";

const NONE = { ctrlKey: false, shiftKey: false, altKey: false };

test("frontend key list matches the scan-code table in game_input.py", () => {
  const python = readFileSync(new URL("../../app/game_input.py", import.meta.url), "utf-8");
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
  assert.deepEqual(button.display, { style: "number", min: null, max: null, unit: "", thresholds: [], status: false, segments: null });
  assert.equal(button.pos, null);
  assert.deepEqual(button.style, { accent: null, backlight: null, textSize: "normal", shape: "rounded" });
  assert.deepEqual([PAGE_COLUMNS, PAGE_ROWS], [8, 5]);

  const key = { code: "KeyN", label: "N", ctrl: false, shift: false, alt: false };
  const display = withType({ ...button, key, press: "hold" }, "display");
  assert.deepEqual([display.key, display.press, isPressable(display)], [null, "tap", false]);
  const { vibrationFor } = await import("../src/cockpit.ts");
  assert.deepEqual([vibrationFor("button"), vibrationFor("display")], [[15], []]);
  assert.notDeepEqual(vibrationFor("toggle"), vibrationFor("guarded"));
  assert.equal(withType({ ...button, key }, "toggle").key, key);

  const shields = {
    ...display,
    state: { field: "shields", activeValue: null },
    display: { style: "bar", min: 0, max: 1, unit: "%" }
  };
  assert.deepEqual(displayReading(shields, { shields: 0.5 }), { text: "50%", percent: 50, lit: true, missing: false, threshold: null });
  assert.equal(displayReading(shields, { shields: 3 }).percent, 100);
  assert.equal(displayReading(shields, {}).missing, true);
  const speed = { ...shields, state: { field: "speed", activeValue: null }, display: { style: "number", min: null, max: null, unit: "m/s" } };
  assert.deepEqual(displayReading(speed, { speed: 212.34 }), { text: "212.3 m/s", percent: null, lit: true, missing: false, threshold: null });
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
  fixed.pos = { page: 0, x: 0, y: 0, w: 4, h: 5 };
  const placed = pageLayout([fixed, ...others])[0];
  assert.deepEqual(placed[0].pos, fixed.pos);
  assert.deepEqual(placed.slice(1).map(({ pos }) => pos.x), [4, 6]);
});

test("free layout: placing, freezing and dragging widgets", async () => {
  const { newButton: make, pageLayout, canPlace, frozenPlaces, draggedPos } = await import("../src/cockpit.ts");
  const a = { ...make([]), id: "a", pos: { page: 0, x: 0, y: 0, w: 2, h: 2 } };
  const b = { ...make([]), id: "b", pos: { page: 0, x: 2, y: 0, w: 2, h: 2 } };
  const placed = pageLayout([a, b])[0];
  assert.equal(canPlace(placed, "a", { page: 0, x: 1, y: 0, w: 2, h: 2 }), false); // covers b
  assert.equal(canPlace(placed, "a", { page: 1, x: 1, y: 0, w: 2, h: 2 }), true); // same cells, next page
  assert.equal(canPlace(placed, "a", { page: 0, x: 0, y: 2, w: 2, h: 2 }), true);
  assert.equal(canPlace(placed, "a", { page: 0, x: 0, y: 0, w: 2, h: 2 }), true); // its own place
  assert.equal(canPlace(placed, "a", { page: 0, x: 7, y: 0, w: 2, h: 1 }), false); // past the edge
  assert.equal(canPlace(placed, "a", { page: 6, x: 0, y: 0, w: 1, h: 1 }), false); // too many pages

  const free = [{ ...make([]), id: "c" }, { ...make([]), id: "d" }];
  const places = frozenPlaces(free);
  assert.deepEqual([...places.keys()], ["c", "d"]);
  assert.deepEqual(places.get("c"), { page: 0, x: 0, y: 0, w: 4, h: 5 });

  const start = { page: 1, x: 6, y: 3, w: 2, h: 2 };
  assert.deepEqual(draggedPos(start, 5, 5, "move"), start); // stays on the page
  assert.deepEqual(draggedPos(start, -2, -1, "move"), { page: 1, x: 4, y: 2, w: 2, h: 2 });
  assert.deepEqual(draggedPos(start, 3, -4, "resize"), { page: 1, x: 6, y: 3, w: 2, h: 1 });
});

test("pages and grids: widgets keep their page, fine grids, switching grids", async () => {
  const { newButton: make, newPanel, pageLayout, frozenPlaces, regrid, gridOf, GRIDS } = await import("../src/cockpit.ts");
  const widget = (id, pos = null) => ({ ...make([]), id, pos });
  assert.equal(newPanel([]).grid, "8x5");
  assert.equal(newPanel([]).theme, "standard");
  assert.deepEqual(gridOf({ grid: "16x10" }), { columns: 16, rows: 10 });

  // A widget placed on page 3 opens the pages before it; free widgets fill page 1 first.
  const pages = pageLayout([widget("far", { page: 2, x: 0, y: 0, w: 8, h: 5 }), widget("a"), widget("b")]);
  assert.equal(pages.length, 3);
  assert.deepEqual(pages.map((page) => page.map(({ button }) => button.id)), [["a", "b"], [], ["far"]]);
  const frozen = frozenPlaces([widget("far", { page: 2, x: 0, y: 0, w: 8, h: 5 }), widget("a")]);
  assert.deepEqual([frozen.get("far").page, frozen.get("a").page], [2, 0]); // every page is frozen

  // A fine grid: twice the cells, the same automatic shapes, and 1×1 when space is short.
  const fine = GRIDS["16x10"];
  assert.deepEqual(pageLayout([widget("a"), widget("b")], fine)[0].map(({ pos }) => `${pos.w}x${pos.h}`), ["8x10", "8x10"]);
  assert.deepEqual(pageLayout([widget("x", { page: 0, x: 15, y: 9, w: 1, h: 1 })], fine)[0][0].pos.x, 15);
  assert.equal(pageLayout([widget("x", { page: 0, x: 15, y: 9, w: 1, h: 1 })])[0][0].pos.w, 4); // too far for 8×5: placed automatically

  // Coarse to fine always works; fine to coarse only when every edge falls on a coarse cell.
  const coarse = [widget("a", { page: 1, x: 1, y: 2, w: 3, h: 1 }), widget("b")];
  assert.deepEqual(regrid(coarse, "8x5", "16x10").get("a"), { page: 1, x: 2, y: 4, w: 6, h: 2 });
  assert.equal(regrid(coarse, "8x5", "16x10").get("b"), null);
  assert.deepEqual(regrid([widget("a", { page: 0, x: 2, y: 4, w: 6, h: 2 })], "16x10", "8x5").get("a"), { page: 0, x: 1, y: 2, w: 3, h: 1 });
  assert.equal(regrid([widget("a", { page: 0, x: 1, y: 0, w: 2, h: 2 })], "16x10", "8x5"), null);
});

test("free places: same size when it fits, smaller when not, null when the page is full", async () => {
  const { newButton: make, pageLayout, findFreePlace } = await import("../src/cockpit.ts");
  const widget = (id, pos) => ({ ...make([]), id, pos });
  const placed = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 6, h: 5 })]).flat();
  assert.deepEqual(findFreePlace(placed, "new", 0, 2, 2), { page: 0, x: 6, y: 0, w: 2, h: 2 });
  assert.deepEqual(findFreePlace(placed, "new", 0, 3, 3), { page: 0, x: 6, y: 0, w: 2, h: 2 });
  assert.deepEqual(findFreePlace(placed, "new", 1, 3, 3), { page: 1, x: 0, y: 0, w: 3, h: 3 });
  const full = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 8, h: 5 })]).flat();
  assert.equal(findFreePlace(full, "new", 0, 1, 1), null);
  assert.deepEqual(findFreePlace(full, "a", 0, 2, 2), { page: 0, x: 0, y: 0, w: 2, h: 2 }); // its own cells are free to it
});

test("looks: same lists and limits as controls.py, and new widgets have none", async () => {
  const look = await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const tuple = (name) => {
    const match = python.match(new RegExp(`^${name} = \\(([^)]*)\\)`, "m"));
    assert.ok(match, name);
    return [...match[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  };
  const number = (name) => Number(python.match(new RegExp(`^${name} = (\\d+)`, "m"))[1]);
  assert.deepEqual([...look.LOOK_STATES], tuple("LOOK_STATES"));
  assert.deepEqual([...look.PATTERNS], tuple("PATTERNS"));
  assert.deepEqual([...look.FONTS], tuple("FONTS"));
  assert.deepEqual([...look.ALIGNS], tuple("ALIGNS"));
  assert.deepEqual([...look.TEXT_SIZES], tuple("TEXT_SIZES"));
  assert.equal(look.MAX_BORDER_WIDTH, number("MAX_BORDER_WIDTH"));
  assert.equal(look.MAX_CORNERS, number("MAX_CORNERS"));
  assert.equal(look.MAX_GLOW, number("MAX_GLOW"));
  const pattern = python.match(/^IMAGE_NAME_PATTERN = re\.compile\(r"([^"]+)"\)/m)[1];
  assert.equal(look.IMAGE_NAME_PATTERN.source, pattern);
  // Same default as controls.py: no look of its own.
  assert.equal(look.newButton([]).look, null);
});

test("looks: active inherits from idle, and an emptied look goes back to none", async () => {
  const { emptyLook, lookValue, withLookValue, isInheritedLook } = await import("../src/cockpit.ts");
  assert.equal(lookValue(null, "active", "border", "color"), null);
  let look = withLookValue(null, "idle", "border", "color", "#aabbcc");
  assert.equal(lookValue(look, "idle", "border", "color"), "#aabbcc");
  assert.equal(lookValue(look, "active", "border", "color"), "#aabbcc");
  look = withLookValue(look, "active", "border", "color", "#ff0000");
  assert.equal(lookValue(look, "active", "border", "color"), "#ff0000");
  assert.equal(lookValue(look, "idle", "border", "color"), "#aabbcc");
  // An empty text is a choice ("no text"), not "inherit".
  look = withLookValue(look, "active", "text", "content", "");
  assert.equal(lookValue(look, "active", "text", "content"), "");
  assert.equal(lookValue(look, "idle", "text", "content"), null);

  look = withLookValue(look, "idle", "border", "color", null);
  look = withLookValue(look, "active", "border", "color", null);
  look = withLookValue(look, "active", "text", "content", null);
  assert.equal(look, null);
  assert.ok(isInheritedLook(emptyLook()));
  const before = emptyLook();
  withLookValue(before, "idle", "text", "glow", 4);
  assert.deepEqual(before, emptyLook(), "the old look is not changed");
});

test("looks: which state a widget shows", async () => {
  const { lookStateFor, newButton: make } = await import("../src/cockpit.ts");
  const button = make([]);
  assert.equal(lookStateFor(button, "on"), "active");
  for (const light of ["off", "moving", "unknown", "none"]) assert.equal(lookStateFor(button, light), "idle");
  const display = { ...button, type: "display", display: { style: "number", min: null, max: null, unit: "" } };
  assert.equal(lookStateFor(display, "on"), "idle", "a number above zero is not 'active'");
  assert.equal(lookStateFor({ ...display, display: { ...display.display, style: "lamp" } }, "on"), "active");
});

test("looks: CSS for the widget shell", async () => {
  const { lookCss, withLookValue, PATTERN_CSS, FONT_CSS } = await import("../src/cockpit.ts");
  // No look: nothing changes, the style and the theme decide.
  assert.deepEqual(lookCss(null, "active"), { declarations: [], classes: [], image: null, text: null });

  const set = (look, state, section, key, value) => withLookValue(look, state, section, key, value);
  let look = set(null, "idle", "background", "color", "#112233");
  look = set(look, "idle", "background", "pattern", "carbon");
  look = set(look, "idle", "background", "image", "0123456789abcdef0123456789abcdef.png");
  look = set(look, "idle", "border", "color", "#AABBCC");
  look = set(look, "idle", "border", "width", 2);
  look = set(look, "idle", "border", "corners", 999);
  look = set(look, "idle", "border", "glow", 6);
  look = set(look, "idle", "text", "content", "GEAR");
  look = set(look, "idle", "text", "font", "mono");
  look = set(look, "idle", "text", "size", "huge");
  look = set(look, "idle", "text", "align", "center");
  look = set(look, "idle", "text", "color", "#ffffff");
  look = set(look, "idle", "text", "glow", 4);
  look = set(look, "active", "text", "color", "#ff0000");

  const idle = lookCss(look, "idle");
  assert.deepEqual(idle.declarations, [
    "--top:#112233",
    "--bottom:color-mix(in srgb, #112233 72%, #000)",
    `--w-texture:${PATTERN_CSS.carbon}`,
    `--w-decor:var(--screws, none), ${PATTERN_CSS.carbon}`,
    "--w-border:#aabbcc",
    "border-width:2px",
    "--radius:999px",
    "--look-glow:0 0 6px #aabbcc",
    `--w-label-font:${FONT_CSS.mono}`,
    "--text-scale:1.55",
    "--w-text:#ffffff",
    "--look-text-glow:0 0 4px"
  ]);
  assert.deepEqual(idle.classes, ["look-glow", "look-align-center", "look-text-glow"]);
  assert.equal(idle.image, "/api/cockpit-images/0123456789abcdef0123456789abcdef.png");
  assert.equal(idle.text, "GEAR");

  // Active keeps the idle values it does not set itself, and the theme's lit tint (no own background).
  const active = lookCss(look, "active");
  assert.ok(active.declarations.includes("--w-text:#ff0000"));
  assert.ok(active.declarations.includes("--top:#112233"));
  assert.ok(!active.classes.includes("look-own-active"));
  assert.ok(!active.classes.includes("look-own-active-border"));
  const redFrame = lookCss(set(look, "active", "border", "color", "#ff0000"), "active");
  assert.ok(redFrame.declarations.includes("--w-border:#ff0000"));
  assert.ok(redFrame.classes.includes("look-own-active-border"));
  assert.ok(!lookCss(set(look, "active", "border", "color", "#ff0000"), "idle").classes.includes("look-own-active-border"));
  const ownActive = lookCss(set(look, "active", "background", "color", "#004400"), "active");
  assert.ok(ownActive.declarations.includes("--top:#004400"));
  assert.ok(ownActive.classes.includes("look-own-active"));

  // Opacity alone fades the theme's own colours; "" hides the name; no glow at 0.
  let faded = set(null, "idle", "background", "opacity", 40);
  faded = set(faded, "idle", "text", "content", "");
  faded = set(faded, "idle", "border", "glow", 0);
  const fadedCss = lookCss(faded, "idle");
  assert.deepEqual(fadedCss.declarations, [
    "--top:color-mix(in srgb, var(--w-top, #2c2c26) 40%, transparent)",
    "--bottom:color-mix(in srgb, var(--w-bottom, #1f201c) 40%, transparent)"
  ]);
  assert.equal(fadedCss.text, "");
  assert.deepEqual(fadedCss.classes, []);
});

test("looks: values that are not allowed never reach the CSS", async () => {
  const { lookCss, emptyLook } = await import("../src/cockpit.ts");
  const look = emptyLook();
  look.idle.background.color = "red;background:url(x)";
  look.idle.background.pattern = "url(evil)";
  look.idle.background.image = "../controls.json";
  look.idle.border.color = "#aabbcc;";
  look.idle.border.width = 500;
  look.idle.border.corners = -4;
  look.idle.border.glow = Number.NaN;
  look.idle.text.font = "Comic Sans";
  look.idle.text.size = "giant";
  look.idle.text.align = "justify";
  const css = lookCss(look, "idle");
  assert.deepEqual(css.declarations, ["border-width:8px", "--radius:0px"]);
  assert.deepEqual(css.classes, []);
  assert.equal(css.image, null);
});

test("zones: same limits as controls.py, and each press names one key", async () => {
  const { MAX_ACTIONS, ACTION_ID_PATTERN, MAIN_ACTION, newButton: make, pressTarget, withType } = await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  assert.equal(MAX_ACTIONS, Number(python.match(/^MAX_ACTIONS = (\d+)/m)[1]));
  assert.equal(ACTION_ID_PATTERN.source, python.match(/^ACTION_ID_PATTERN = re\.compile\(r"([^"]+)"\)/m)[1]);
  assert.equal(MAIN_ACTION, python.match(/^MAIN_ACTION = "([^"]+)"/m)[1]);

  const n = { code: "KeyN", label: "N", ctrl: false, shift: false, alt: false };
  const k = { code: "KeyK", label: "K", ctrl: false, shift: false, alt: false };
  const button = { ...make([]), label: "GEAR", key: n, actions: [{ id: "vtol", label: "VTOL", key: k, press: "hold", holdMs: 700 }] };
  assert.deepEqual(make([]).actions, [], "same default as controls.py");
  assert.deepEqual(pressTarget(button), { label: "GEAR", key: n, press: "tap", holdMs: 500, gameAction: null });
  assert.deepEqual(pressTarget(button, "vtol"), { label: "GEAR · VTOL", key: k, press: "hold", holdMs: 700, gameAction: null });
  assert.equal(pressTarget(button, "missing"), null);
  // A display never presses anything, and loses its zones when a widget becomes one.
  const display = withType(button, "display");
  assert.deepEqual(display.actions, []);
  assert.equal(pressTarget(display), null);
  assert.equal(pressTarget({ ...display, actions: button.actions }, "vtol"), null);
});

test("cards: same lists as controls.py; a card presses through its zones only", async () => {
  const { WIDGET_TYPES, newButton: make, pressTarget, buttonProblem, withType, vibrationFor } = await import("../src/cockpit.ts");
  const { CARDS } = await import("../src/cards.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const tuple = (name) => [...python.match(new RegExp(`^${name} = \\(([^)]*)\\)`, "m"))[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  assert.deepEqual([...WIDGET_TYPES], tuple("WIDGET_TYPES"));
  assert.deepEqual([...CARDS], tuple("CARDS"));
  assert.equal(make([]).card, null, "same default as controls.py");

  const o = { code: "KeyO", label: "O", ctrl: false, shift: false, alt: false };
  const card = { ...make([]), type: "card", card: "ship-systems", key: null, actions: [{ id: "shld", label: "SHIELDS", key: o, press: "tap", holdMs: 500 }] };
  assert.equal(pressTarget(card), null, "no key of its own");
  assert.deepEqual(pressTarget(card, "shld").key, o);
  assert.equal(buttonProblem(card), "");
  assert.deepEqual(vibrationFor("card"), [15]);
  assert.equal(withType(card, "button").card, null);
});

test("setZone adds, changes and removes one zone, never the widget's own key", async () => {
  const { MAX_ACTIONS, newButton: make, setZone, pressTarget } = await import("../src/cockpit.ts");
  const u = { code: "KeyU", label: "U", ctrl: false, shift: false, alt: false };
  const c = { code: "KeyC", label: "C", ctrl: false, shift: true, alt: false };
  const card = { ...make([]), type: "card", card: "ship-systems", key: null, actions: [] };

  assert.equal(setZone(card, "cool", { key: c }, "COOLING"), true);
  assert.deepEqual(card.actions, [{ id: "cool", label: "COOLING", key: c, press: "tap", holdMs: 500, gameAction: null }]);
  assert.notEqual(card.actions[0].key, c, "the key is copied");
  assert.equal(setZone(card, "cool", { press: "hold", holdMs: 99999 }), true);
  assert.deepEqual(pressTarget(card, "cool"), { label: "NEW BUTTON · COOLING", key: c, press: "hold", holdMs: 3000, gameAction: null });
  assert.equal(setZone(card, "pwr", { key: u }, "POWER"), true);
  assert.deepEqual(card.actions.map((zone) => zone.id), ["cool", "pwr"]);
  assert.equal(card.key, null, "a card never gets a key of its own");

  assert.equal(setZone(card, "cool", null), true);
  assert.deepEqual(card.actions.map((zone) => zone.id), ["pwr"]);
  assert.equal(setZone(card, "missing", null), true, "removing a zone that is not there changes nothing");
  assert.equal(setZone(card, "main", { key: u }), false, "main is the widget's own key");
  assert.equal(setZone(card, "Bad Id", { key: u }), false);

  for (let index = card.actions.length; index < MAX_ACTIONS; index++) assert.equal(setZone(card, `z${index}`, { key: u }), true);
  assert.equal(setZone(card, "one-more", { key: u }), false, "at most MAX_ACTIONS zones");
  assert.equal(setZone(card, "pwr", { press: "hold" }), true, "an existing zone can still change");
});

test("phone minimum size: a card keeps room for its zones wherever it is placed", async () => {
  const { newButton: make, minSize, pageLayout, canPlace, draggedPos, findFreePlace, insertPlace, GRIDS } = await import("../src/cockpit.ts");
  const fine = GRIDS["16x10"];
  const widget = (id, pos = null) => ({ ...make([]), id, pos });
  const card = (id, name = "ship-systems", pos = null) => ({ ...widget(id, pos), type: "card", card: name, key: null });

  assert.deepEqual(minSize(widget("a")), { w: 1, h: 1 });
  assert.deepEqual(minSize(card("s")), { w: 4, h: 2 });
  assert.deepEqual(minSize(card("s"), fine), { w: 8, h: 4 }, "doubled on a fine grid");
  assert.deepEqual(minSize(card("g", "gear-vtol")), { w: 2, h: 2 });

  // Automatic pages: the card is never shrunk to the size the buttons share.
  const buttons = Array.from({ length: 10 }, (_, index) => widget(`b${index}`));
  const page = pageLayout([...buttons.slice(0, 5), card("s"), ...buttons.slice(5)])[0];
  assert.equal(page.length, 11, "everything still fits on one page");
  assert.deepEqual(page.find(({ button }) => button.id === "s").pos, { page: 0, x: 0, y: 0, w: 4, h: 2 });
  const others = page.filter(({ button }) => button.id !== "s");
  for (const item of others) assert.ok(canPlace(page.filter((entry) => entry !== item), item.button.id, item.pos), `${item.button.id} overlaps`);
  assert.deepEqual(others.map(({ button }) => button.id), buttons.map((button) => button.id), "buttons keep their order");
  // A full page sends the card to the next one, at its smallest size.
  const pages = pageLayout([widget("wall", { page: 0, x: 0, y: 0, w: 8, h: 5 }), card("s")]);
  assert.deepEqual(pages[1][0].pos, { page: 1, x: 0, y: 0, w: 4, h: 2 });
  assert.deepEqual(pageLayout([card("a"), card("b"), card("c")])[0].map(({ pos }) => `${pos.x},${pos.y}`), ["0,0", "4,0", "0,2"]);

  // Resizing stops at the minimum; an old card smaller than that grows to it when resized.
  const start = { page: 0, x: 0, y: 0, w: 4, h: 2 };
  assert.deepEqual(draggedPos(start, -3, -1, "resize", undefined, minSize(card("s"))), start);
  const small = { page: 0, x: 6, y: 0, w: 2, h: 1 };
  const grown = draggedPos(small, 0, 0, "resize", undefined, minSize(card("s")));
  assert.deepEqual(grown, { page: 0, x: 6, y: 0, w: 4, h: 2 });
  assert.equal(canPlace([], "s", grown), false, "past the edge: refused, not shrunk");

  // DUPLICATE, page moves and the INSERT gallery never place a card below its minimum.
  const placed = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 6, h: 5 })]).flat();
  assert.equal(findFreePlace(placed, "new", 0, 4, 2, undefined, { w: 4, h: 2 }), null);
  assert.deepEqual(findFreePlace(placed, "new", 0, 4, 2), { page: 0, x: 6, y: 0, w: 2, h: 1 }, "a button may shrink");
  assert.deepEqual(findFreePlace(placed, "new", 1, 2, 1, undefined, { w: 4, h: 2 }), { page: 1, x: 0, y: 0, w: 4, h: 2 });
  const panel = { buttons: [widget("a", { page: 0, x: 0, y: 0, w: 6, h: 5 })] };
  assert.deepEqual(insertPlace(panel, { w: 4, h: 2 }, { w: 4, h: 2 }), { page: 1, x: 0, y: 0, w: 4, h: 2 });
  assert.deepEqual(insertPlace({ ...panel, buttons: [widget("a", { page: 0, x: 0, y: 0, w: 4, h: 4 })], grid: "16x10" }, { w: 3, h: 2 }, minSize(card("s"), fine)),
    { page: 0, x: 4, y: 0, w: 8, h: 4 });
});

test("drop from the gallery: centred on the pointer, inside the page, smaller when it must", async () => {
  const { newButton: make, dropPlace, pageLayout, GRIDS } = await import("../src/cockpit.ts");
  const grid = GRIDS["8x5"];
  const widget = (id, pos = null) => ({ ...make([]), id, pos });
  const one = { w: 1, h: 1 };
  const empty = [];

  // Centred on the pointer: a 2×2 dropped at (3.4, 2.6) covers cells 2..3 across, 2..3 down.
  assert.deepEqual(dropPlace(empty, { x: 3.4, y: 2.6 }, { w: 2, h: 2 }, one, grid, 0), { pos: { page: 0, x: 2, y: 2, w: 2, h: 2 }, valid: true });
  // Kept inside the page, on the page asked for.
  assert.deepEqual(dropPlace(empty, { x: 7.9, y: 4.9 }, { w: 3, h: 2 }, one, grid, 2).pos, { page: 2, x: 5, y: 3, w: 3, h: 2 });
  assert.deepEqual(dropPlace(empty, { x: 0, y: 0 }, { w: 9, h: 9 }, one, grid, 0).pos, { page: 0, x: 0, y: 0, w: 8, h: 5 });
  // Never smaller than the minimum, even when the template is.
  assert.deepEqual(dropPlace(empty, { x: 0.5, y: 0.5 }, { w: 1, h: 1 }, { w: 3, h: 2 }, grid, 0).pos, { page: 0, x: 0, y: 0, w: 3, h: 2 });

  // A widget at x 2: a 2×2 dropped against it moves one cell away rather than cover it.
  const placed = pageLayout([widget("a", { page: 0, x: 2, y: 0, w: 1, h: 5 })], grid).flat();
  assert.deepEqual(dropPlace(placed, { x: 1.6, y: 1 }, { w: 2, h: 2 }, one, grid, 0), { pos: { page: 0, x: 0, y: 0, w: 2, h: 2 }, valid: true });
  assert.deepEqual(dropPlace(placed, { x: 3.4, y: 1 }, { w: 2, h: 2 }, one, grid, 0), { pos: { page: 0, x: 3, y: 0, w: 2, h: 2 }, valid: true });
  // A gap one cell wide: it shrinks to fit there.
  const gap = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 2, h: 5 }), widget("b", { page: 0, x: 3, y: 0, w: 5, h: 5 })], grid).flat();
  assert.deepEqual(dropPlace(gap, { x: 2.5, y: 2 }, { w: 2, h: 2 }, one, grid, 0), { pos: { page: 0, x: 2, y: 1, w: 1, h: 2 }, valid: true });
  // A 1×1 dropped on the widget lands beside it.
  assert.deepEqual(dropPlace(placed, { x: 2.5, y: 1.5 }, { w: 1, h: 1 }, one, grid, 0).pos, { page: 0, x: 1, y: 1, w: 1, h: 1 });
  // No room even at the minimum: refused, the preview keeps the full size.
  const full = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 8, h: 5 })], grid).flat();
  assert.deepEqual(dropPlace(full, { x: 2.5, y: 1 }, { w: 2, h: 2 }, one, grid, 0), { pos: { page: 0, x: 2, y: 0, w: 2, h: 2 }, valid: false });
  assert.equal(dropPlace(gap, { x: 2.5, y: 2 }, { w: 2, h: 2 }, { w: 2, h: 2 }, grid, 0).valid, false);
  // A decoration may go over a widget: it is on its own layer.
  assert.equal(dropPlace(placed, { x: 2.5, y: 1 }, { w: 2, h: 2 }, one, grid, 0, true).valid, true);
  // Another page is free.
  assert.equal(dropPlace(placed, { x: 2.5, y: 1 }, { w: 2, h: 2 }, one, grid, 1).valid, true);
});

test("decorations: same kinds as controls.py, never pressed, on their own layer", async () => {
  const { DECOR_KINDS, newButton: make, pressTarget, isPressable, withType, lookStateFor, buttonProblem, vibrationFor, pageLayout, canPlace, findFreePlace, decorPlace } =
    await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const kinds = [...python.match(/^DECOR_KINDS = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  assert.deepEqual([...DECOR_KINDS], kinds);
  assert.equal(make([]).decor, null, "same default as controls.py");

  const n = { code: "KeyN", label: "N", ctrl: false, shift: false, alt: false };
  const lit = { ...make([]), key: n, state: { field: "vehicle.state.lights_enabled", activeValue: null }, actions: [{ id: "up", label: "", key: n, press: "tap", holdMs: 500 }] };
  const frame = withType(lit, "decor");
  assert.deepEqual([frame.decor, frame.key, frame.actions, frame.state.field], ["plate", null, [], null]);
  assert.equal(pressTarget(frame), null);
  assert.equal(pressTarget(frame, "up"), null);
  assert.equal(isPressable(frame), false);
  assert.equal(lookStateFor(frame, "on"), "idle");
  assert.equal(buttonProblem({ ...frame, label: "" }), "");
  assert.deepEqual(vibrationFor("decor"), []);
  assert.equal(withType(frame, "button").decor, null);

  // A decoration under two buttons: nobody moves, and it is drawn first.
  const widget = (id, pos) => ({ ...make([]), id, pos });
  const deco = (id, pos) => ({ ...withType(make([]), "decor"), id, pos });
  const page = pageLayout([widget("a", { page: 0, x: 0, y: 0, w: 2, h: 2 }), deco("f", { page: 0, x: 0, y: 0, w: 4, h: 3 }), widget("b", { page: 0, x: 2, y: 0, w: 2, h: 2 })])[0];
  assert.deepEqual(page.map(({ button }) => button.id), ["f", "a", "b"]);
  assert.deepEqual(page.find(({ button }) => button.id === "a").pos, { page: 0, x: 0, y: 0, w: 2, h: 2 });
  // Free widgets flow over a placed decoration as if it were not there.
  assert.deepEqual(pageLayout([deco("f", { page: 0, x: 0, y: 0, w: 8, h: 5 }), widget("c", null)])[0][1].pos, { page: 0, x: 0, y: 0, w: 4, h: 5 });
  assert.equal(canPlace(page, "a", { page: 0, x: 2, y: 2, w: 2, h: 1 }), true, "a widget may sit on a decoration");
  assert.equal(canPlace(page, "f", { page: 0, x: 1, y: 1, w: 3, h: 3 }), true, "a decoration may go under widgets");
  assert.equal(canPlace(page, "f", { page: 0, x: 6, y: 0, w: 4, h: 3 }), false, "but stays on the page");
  assert.equal(canPlace(page, "a", { page: 0, x: 1, y: 0, w: 2, h: 2 }), false, "widgets still cannot overlap");
  assert.deepEqual(findFreePlace(page, "copy", 0, 4, 3, undefined, undefined, true), { page: 0, x: 0, y: 0, w: 4, h: 3 });
  assert.deepEqual(decorPlace({ grid: "16x10" }, { w: 4, h: 3 }), { page: 0, x: 0, y: 0, w: 8, h: 6 });
});

test("48×27 grid: same list as controls.py, each axis scaled on its own", async () => {
  const { GRIDS, cellsOn, touchSize, minSize, smallestSize, insertPlace, decorPlace, pageLayout, newButton: make } = await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const grids = Object.fromEntries(
    [...python.match(/^GRIDS = \{([^}]*)\}/m)[1].matchAll(/"([^"]+)": \((\d+), (\d+)\)/g)].map((item) => [item[1], { columns: Number(item[2]), rows: Number(item[3]) }])
  );
  assert.deepEqual(GRIDS, grids);

  const fine = GRIDS["48x27"];
  assert.deepEqual(cellsOn({ w: 4, h: 2 }, fine), { w: 24, h: 11 }, "×6 across, ×5.4 down");
  assert.deepEqual(cellsOn({ w: 4, h: 2 }, GRIDS["16x10"]), { w: 8, h: 4 });
  assert.deepEqual(cellsOn({ w: 8, h: 5 }, fine), { w: 48, h: 27 });
  assert.deepEqual(touchSize(fine), { w: 3, h: 3 });
  assert.deepEqual(touchSize(GRIDS["8x5"]), { w: 1, h: 1 });
  const card = { ...make([]), type: "card", card: "ship-systems", key: null };
  assert.deepEqual(minSize(card, fine), { w: 24, h: 10 }, "minimums round down (10.8 rows)");
  assert.deepEqual(smallestSize(make([]), fine), { w: 3, h: 3 }, "a button stays big enough to tap");
  assert.deepEqual(smallestSize({ type: "decor" }, fine), { w: 1, h: 1 }, "a decoration may be one cell thin");
  assert.deepEqual(smallestSize(make([]), GRIDS["8x5"]), { w: 1, h: 1 });
  assert.deepEqual(decorPlace({ grid: "48x27" }, { w: 4, h: 3 }), { page: 0, x: 0, y: 0, w: 24, h: 16 });
  const placed = { ...make([]), id: "a", pos: { page: 0, x: 0, y: 0, w: 24, h: 27 } };
  assert.deepEqual(insertPlace({ buttons: [placed], grid: "48x27" }, { w: 2, h: 2 }), { page: 0, x: 24, y: 0, w: 12, h: 11 });

  // Automatic pages: the 8×5 shapes, scaled per axis; never below the touch size.
  const widgets = Array.from({ length: 40 }, (_, index) => ({ ...make([]), id: `w${index}` }));
  assert.deepEqual(pageLayout(widgets.slice(0, 2), fine)[0].map(({ pos }) => `${pos.w}x${pos.h}`), ["24x27", "24x27"]);
  const crowded = pageLayout(widgets, fine);
  assert.equal(crowded.length, 1);
  assert.ok(crowded[0].every(({ pos }) => pos.w >= 3 && pos.h >= 3));
});

test("regrid: toward a finer grid edges round without overlaps; toward a coarser one they must fit", async () => {
  const { newButton: make, regrid, canPlace, minSize, GRIDS } = await import("../src/cockpit.ts");
  const widget = (id, pos) => ({ ...make([]), id, pos });
  const card = (id, pos) => ({ ...widget(id, pos), type: "card", card: "ship-systems", key: null });
  // Every 8×5 layout of 1-row strips and 2-row cards stays apart and big enough on 48×27.
  for (const from of ["8x5", "16x10"]) {
    const grid = GRIDS[from];
    const scale = grid.columns / 8;
    const strips = Array.from({ length: grid.rows }, (_, y) => widget(`s${y}`, { page: 0, x: 0, y, w: grid.columns / 2, h: 1 }));
    const cards = Array.from({ length: grid.rows - 2 * scale + 1 }, (_, y) => card(`c${y}`, { page: 1 + Math.floor(y / 2), x: (y % 2) * 4 * scale, y, w: 4 * scale, h: 2 * scale }));
    const places = regrid([...strips, ...cards], from, "48x27");
    const moved = [...strips, ...cards].map((button) => ({ button, pos: places.get(button.id) }));
    for (const item of moved) {
      assert.ok(item.pos.w >= 1 && item.pos.h >= 1, item.button.id);
      assert.ok(canPlace(moved, item.button.id, item.pos, GRIDS["48x27"]), `${from}: ${item.button.id} stays apart`);
      if (item.button.type === "card") {
        const min = minSize(item.button, GRIDS["48x27"]);
        assert.ok(item.pos.w >= min.w && item.pos.h >= min.h, `${from}: ${item.button.id} keeps its minimum`);
      }
    }
  }
  assert.deepEqual(regrid([widget("a", { page: 2, x: 1, y: 1, w: 3, h: 2 })], "8x5", "48x27").get("a"), { page: 2, x: 6, y: 5, w: 18, h: 11 });
  // Coarser: only exact edges, as before (one widget in between makes the whole switch fail).
  assert.deepEqual(regrid([widget("a", { page: 0, x: 6, y: 0, w: 12, h: 27 })], "48x27", "8x5").get("a"), { page: 0, x: 1, y: 0, w: 2, h: 5 });
  assert.equal(regrid([widget("a", { page: 0, x: 6, y: 1, w: 12, h: 26 })], "48x27", "8x5"), null);
  assert.equal(regrid([widget("a", { page: 0, x: 1, y: 0, w: 2, h: 2 })], "16x10", "8x5"), null);
});

test("snapping: on the fine grid only, edges line up with the page and with other widgets", async () => {
  const { GRIDS, snapPos, snapDistance, newButton: make } = await import("../src/cockpit.ts");
  const fine = GRIDS["48x27"];
  assert.equal(snapDistance(GRIDS["8x5"]), 0);
  assert.equal(snapDistance(GRIDS["16x10"]), 0);
  assert.equal(snapDistance(fine), 2);
  const at = (page, x, y, w, h) => ({ page, x, y, w, h });
  const placed = [
    { button: { ...make([]), id: "a" }, pos: at(0, 10, 10, 6, 6) },
    { button: { ...make([]), id: "far" }, pos: at(1, 21, 4, 6, 6) },
    { button: { ...make([]), id: "me" }, pos: at(0, 30, 20, 6, 6) }
  ];

  // Coarse grids never snap.
  const coarse = at(0, 1, 1, 2, 2);
  assert.deepEqual(snapPos(coarse, "move", placed, "me", GRIDS["8x5"]), { pos: coarse, guides: { x: [], y: [] } });
  // Moved next to "a": the left edge sticks to a's right edge (16), the top to a's top (10).
  assert.deepEqual(snapPos(at(0, 17, 11, 6, 6), "move", placed, "me", fine), { pos: at(0, 16, 10, 6, 6), guides: { x: [16], y: [10] } });
  // The page edge counts; the right edge may snap too (47 + 1 → 48).
  assert.deepEqual(snapPos(at(0, 41, 1, 6, 6), "move", placed, "me", fine).pos, at(0, 42, 0, 6, 6));
  // Too far (3 cells): no snap. Widgets on another page are ignored, and so is the widget itself.
  assert.deepEqual(snapPos(at(0, 19, 13, 6, 6), "move", placed, "me", fine), { pos: at(0, 19, 13, 6, 6), guides: { x: [], y: [] } });
  assert.deepEqual(snapPos(at(0, 28, 20, 6, 6), "move", placed, "me", fine).guides.x, [], "its own old edges do not count");
  // Resizing only moves the right and bottom edges.
  assert.deepEqual(snapPos(at(0, 30, 2, 4, 7), "resize", placed, "me", fine).pos, at(0, 30, 2, 4, 8), "bottom edge to a's top (10)");
});

test("layers: top first, widgets above decorations; moving one swaps it with its neighbour", async () => {
  const { newButton: make, withType, pageLayout, layerRows, moveLayer } = await import("../src/cockpit.ts");
  assert.deepEqual([make([]).hidden, make([]).locked], [false, false], "same defaults as controls.py");
  const at = (x) => ({ page: 0, x, y: 0, w: 1, h: 1 });
  const widget = (id, pos) => ({ ...make([]), id, pos });
  const deco = (id, pos) => ({ ...withType(make([]), "decor"), id, pos });
  const other = widget("other-page", { page: 1, x: 0, y: 0, w: 1, h: 1 });
  const buttons = [deco("d1", at(0)), widget("a", at(1)), other, deco("d2", at(0)), widget("b", at(2)), deco("d3", at(0))];
  const page = pageLayout(buttons)[0];
  const ids = (rows) => ({ widgets: rows.widgets.map((button) => button.id), decorations: rows.decorations.map((button) => button.id) });
  assert.deepEqual(ids(layerRows(page)), { widgets: ["b", "a"], decorations: ["d3", "d2", "d1"] });

  // d1 up: it swaps with d2 (the next decoration on this page), not with "a" or the other page.
  const moved = moveLayer(buttons, "d1", true, page);
  assert.deepEqual(moved.map((button) => button.id), ["d2", "a", "other-page", "d1", "b", "d3"]);
  assert.deepEqual(ids(layerRows(pageLayout(moved)[0])).decorations, ["d3", "d1", "d2"]);
  assert.equal(moveLayer(buttons, "d3", true, page), buttons, "already on top");
  assert.equal(moveLayer(buttons, "a", false, page), buttons, "already at the bottom of the widgets");
  assert.deepEqual(moveLayer(buttons, "b", false, page).map((button) => button.id), ["d1", "b", "other-page", "d2", "a", "d3"]);
});

test("insert on the page shown, and move a widget to another panel", async () => {
  const { newButton: make, withType, insertPlace, decorPlace, placeInPanel } = await import("../src/cockpit.ts");
  const at = (page, x, y, w, h) => ({ page, x, y, w, h });
  const widget = (id, pos = null) => ({ ...make([]), id, pos });
  const panel = { buttons: [widget("a", at(0, 0, 0, 2, 2)), widget("b", at(2, 0, 0, 8, 5))] };
  assert.deepEqual(insertPlace(panel, { w: 2, h: 2 }, undefined, 1), at(1, 0, 0, 2, 2), "page 2 is shown");
  assert.deepEqual(insertPlace(panel, { w: 2, h: 2 }, undefined, 2), at(0, 2, 0, 2, 2), "page 3 is full: the first page with room");
  assert.deepEqual(insertPlace(panel, { w: 2, h: 2 }), at(0, 2, 0, 2, 2), "page 1 by default, as before");
  assert.deepEqual(decorPlace({}, { w: 4, h: 3 }, 2), at(2, 0, 0, 4, 3));
  assert.deepEqual(decorPlace({}, { w: 4, h: 3 }, 99), at(5, 0, 0, 4, 3), "never past the last page");

  // Another panel: same place when free (scaled to its grid), else the first free one from that page.
  const target = { buttons: [widget("x", at(1, 0, 0, 4, 4))], grid: "16x10" };
  assert.deepEqual(placeInPanel(widget("m", at(1, 4, 1, 2, 2)), "8x5", target), at(1, 8, 2, 4, 4));
  assert.deepEqual(placeInPanel(widget("m", at(1, 0, 0, 2, 2)), "8x5", target), at(1, 4, 0, 4, 4), "taken: next free place");
  assert.equal(placeInPanel(widget("m", at(0, 0, 0, 2, 2)), "8x5", { buttons: [widget("auto")] }), null, "automatic panel: it flows in");
  const deco = { ...withType(make([]), "decor"), id: "d", pos: at(1, 0, 0, 2, 2) };
  assert.deepEqual(placeInPanel(deco, "8x5", target), at(1, 0, 0, 4, 4), "a decoration keeps its place, even over a widget");
  assert.deepEqual(placeInPanel(deco, "8x5", { buttons: [widget("auto")] }), at(1, 0, 0, 2, 2));
  const full = { buttons: Array.from({ length: 6 }, (_, page) => widget(`f${page}`, at(page, 0, 0, 8, 5))) };
  assert.equal(placeInPanel(widget("m", at(0, 0, 0, 1, 1)), "8x5", full), null, "every page full");
});

test("controls: same lists as controls.py; a rocker presses through its halves only", async () => {
  const { CONTROL_KINDS, ZONE_ONLY_CONTROLS, CONTROL_ZONE_LIST, ACTION_ID_PATTERN, newButton: make, withControl, withType, hasOwnKey, zonesOnly, pressTarget, buttonProblem, minSize, smallestSize, fromTemplate, GRIDS } =
    await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const tuple = (name) => [...python.match(new RegExp(`^${name} = \(([^)]*)\)`, "m"))[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  assert.deepEqual([...CONTROL_KINDS], tuple("CONTROL_KINDS"));
  assert.deepEqual([...ZONE_ONLY_CONTROLS], tuple("ZONE_ONLY_CONTROLS"));
  assert.equal(make([]).control, null, "same default as controls.py");
  for (const kind of CONTROL_KINDS) {
    for (const zone of CONTROL_ZONE_LIST[kind]) assert.match(zone.id, ACTION_ID_PATTERN);
  }

  const u = { code: "KeyU", label: "U", ctrl: false, shift: false, alt: false };
  const d = { code: "KeyD", label: "D", ctrl: false, shift: false, alt: false };
  const plain = { ...make([]), key: u, press: "hold", actions: [{ id: "stray", label: "", key: d, press: "tap", holdMs: 500 }] };

  // A rocker: no key of its own, no hidden zone; each half presses its own key.
  const rocker = withControl(plain, "rocker");
  assert.deepEqual([rocker.control, rocker.key, rocker.press, rocker.actions], ["rocker", null, "tap", []]);
  assert.equal(hasOwnKey(rocker), false);
  assert.equal(zonesOnly(rocker), true);
  assert.equal(pressTarget(rocker), null);
  rocker.actions = [{ id: "up", label: "UP", key: u, press: "tap", holdMs: 500 }];
  assert.deepEqual(pressTarget(rocker, "up").key, u);
  assert.equal(pressTarget(rocker, "down"), null, "a half without a key presses nothing");
  assert.equal(buttonProblem(rocker), "");
  assert.deepEqual(minSize(rocker), { w: 1, h: 2 });
  assert.deepEqual(smallestSize(rocker, GRIDS["48x27"]), { w: 6, h: 10 });

  // A hold ring keeps its key and how it is pressed; it has no zones.
  const ring = withControl(plain, "hold-ring");
  assert.deepEqual([ring.key, ring.press, ring.actions], [u, "hold", []]);
  assert.equal(hasOwnKey(ring), true);
  assert.deepEqual(pressTarget(ring).key, u);

  // Back to plain keeps the key; zones the control drew go with it.
  assert.deepEqual(withControl(rocker, null).actions, []);
  assert.equal(withControl(ring, null).key, u);
  // Only a button is drawn as a control.
  assert.equal(withType(ring, "toggle").control, null);
  assert.deepEqual(withType(rocker, "guarded").actions, []);
  assert.equal(withType(ring, "display").control, null);
  assert.equal(withControl({ ...make([]), type: "toggle" }, "rocker").control, null);
  // A template made as a rocker loses any key it was given.
  assert.equal(fromTemplate({ label: "R", control: "rocker", key: u }, []).key, null);
});

test("rotary, selector and keypad: zone-only, their parts stay big enough to tap", async () => {
  const { CONTROL_KINDS, CONTROL_ZONE_LIST, MAX_ACTIONS, ACTION_ID_PATTERN, MAIN_ACTION, newButton: make, withControl, hasOwnKey, pressTarget, buttonProblem, minSize, pageLayout, GRIDS, PAGE_COLUMNS, PAGE_ROWS } =
    await import("../src/cockpit.ts");
  const u = { code: "KeyU", label: "U", ctrl: false, shift: false, alt: false };
  const zone = (id) => ({ id, label: id.toUpperCase(), key: u, press: "tap", holdMs: 500 });

  for (const kind of ["rotary", "selector", "keypad"]) {
    assert.ok(CONTROL_KINDS.includes(kind));
    const ids = CONTROL_ZONE_LIST[kind].map((part) => part.id);
    assert.equal(new Set(ids).size, ids.length, `${kind}: no two parts share an id`);
    assert.ok(ids.length <= MAX_ACTIONS);
    for (const id of ids) assert.ok(ACTION_ID_PATTERN.test(id) && id !== MAIN_ACTION, id);
    const made = withControl({ ...make([]), key: u, press: "hold" }, kind);
    assert.deepEqual([made.key, made.press, hasOwnKey(made), pressTarget(made), buttonProblem(made)], [null, "tap", false, null, ""]);
  }
  assert.equal(CONTROL_ZONE_LIST.keypad.length, MAX_ACTIONS, "a keypad uses every zone");

  // Switching control keeps only the zones the new one draws: a rocker's halves never hide in a keypad.
  const rocker = { ...withControl(make([]), "rocker"), actions: [zone("up"), zone("down")] };
  assert.deepEqual(withControl(rocker, "keypad").actions, []);
  const keypad = { ...withControl(make([]), "keypad"), actions: [zone("key-1"), zone("key-12")] };
  assert.deepEqual(withControl(keypad, "selector").actions, []);
  assert.deepEqual(pressTarget(keypad, "key-12").key, u);

  // At its smallest, each part keeps half an 8×5 cell on every grid (keypad: 4 across, 3 down;
  // rotary and selector: 3 across).
  const across = { rotary: 3, selector: 3, keypad: 4 };
  const down = { rotary: 1, selector: 1, keypad: 3 };
  for (const [name, grid] of Object.entries(GRIDS)) {
    for (const kind of ["rotary", "selector", "keypad"]) {
      const min = minSize(withControl(make([]), kind), grid);
      const w = (min.w * PAGE_COLUMNS) / grid.columns / across[kind];
      const h = (min.h * PAGE_ROWS) / grid.rows / down[kind];
      assert.ok(w >= 0.5 && h >= 0.5, `${kind} on ${name}: ${w.toFixed(2)} × ${h.toFixed(2)} cells per part`);
    }
  }

  // The automatic flow places a keypad first, at its minimum, among small buttons.
  const buttons = Array.from({ length: 30 }, (_, index) => ({ ...make([]), id: `b${index}` }));
  const pad = { ...withControl(make([]), "keypad"), id: "pad" };
  const placed = pageLayout([...buttons, pad]).flat().find((item) => item.button.id === "pad");
  assert.ok(placed.pos.w >= 2 && placed.pos.h >= 2, JSON.stringify(placed.pos));
});

test("a control's parts can be renamed: the name shows on the face, the key stays", async () => {
  const { newButton: make, withControl, setZone, controlParts, MAX_LABEL_LENGTH } = await import("../src/cockpit.ts");
  const u = { code: "KeyU", label: "U", ctrl: false, shift: false, alt: false };
  const selector = withControl(make([]), "selector");
  assert.deepEqual(controlParts(selector, "selector").map((part) => part.label), ["1", "2", "3"]);

  // A name alone makes the zone, without a key.
  assert.equal(setZone(selector, "pos-2", { label: "  AUTO " }, "2"), true);
  assert.deepEqual(selector.actions, [{ id: "pos-2", label: "AUTO", key: null, press: "tap", holdMs: 500, gameAction: null }]);
  setZone(selector, "pos-2", { key: u });
  setZone(selector, "pos-2", { label: "x".repeat(60) });
  const parts = controlParts(selector, "selector");
  assert.deepEqual(parts[1].key, u, "renaming keeps the key");
  assert.equal(parts[1].label.length, MAX_LABEL_LENGTH);
  // An empty name falls back to the default one.
  setZone(selector, "pos-2", { label: "" });
  assert.equal(controlParts(selector, "selector")[1].label, "2");
  assert.equal(parts[0].key, null);
});

test("display thresholds: same limits as controls.py; colour, status and segments", async () => {
  const {
    MAX_THRESHOLDS, MAX_THRESHOLD_LABEL, MIN_SEGMENTS, MAX_SEGMENTS, DISPLAY_STYLES, newButton: make, withType, displayReading,
    displayKind, withDisplayKind, thresholdFor, thresholdRanges, barSegments, newThreshold, buttonProblem, safeColor, fromTemplate
  } = await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const constant = (name) => Number(python.match(new RegExp(`^${name} = (\\d+)`, "m"))[1]);
  assert.deepEqual([MAX_THRESHOLDS, MAX_THRESHOLD_LABEL, MIN_SEGMENTS, MAX_SEGMENTS],
    ["MAX_THRESHOLDS", "MAX_THRESHOLD_LABEL", "MIN_SEGMENTS", "MAX_SEGMENTS"].map(constant));
  // STATUS and SEGMENTS are fields of NUMBER and BAR, so older versions still load the cockpit.
  const tuple = [...python.match(/^DISPLAY_STYLES = \(([^)]*)\)/m)[1].matchAll(/"([^"]+)"/g)].map((item) => item[1]);
  assert.deepEqual([...DISPLAY_STYLES], tuple);

  const band = (from, color, label = "", blink = false) => ({ from, color, label, blink });
  const level = [band(50, "#00ff00", "OK"), band(0, "#ff0000", "CRITICAL", true), band(25, "#ffaa00", "LOW")];
  const fuel = {
    ...withType(make([]), "display"),
    state: { field: "fuel", activeValue: null },
    display: { ...make([]).display, style: "bar", min: 0, max: 1, unit: "%", thresholds: level }
  };
  // Compared with the number as shown: 0.18 shows as 18 %, under 25.
  assert.equal(displayReading(fuel, { fuel: 0.18 }).threshold.label, "CRITICAL");
  assert.equal(displayReading(fuel, { fuel: 0.25 }).threshold.label, "LOW", "a threshold starts at its own value");
  assert.equal(displayReading(fuel, { fuel: 0.9 }).threshold.label, "OK");
  assert.equal(displayReading(fuel, {}).threshold, null, "no value, no colour");
  assert.equal(thresholdFor({ ...fuel.display, thresholds: [band(10, "#ffffff")] }, 5), null, "below every threshold: own colour");

  // Ranges on the scale, in order; segments take the colour of the range they sit in.
  assert.deepEqual(thresholdRanges(fuel.display).map(({ start, end }) => [start, end]), [[0, 25], [25, 50], [50, 100]]);
  const blocks = barSegments({ ...fuel.display, segments: 4 }, 70); // 2.8 blocks: three lit
  assert.deepEqual(blocks.map((block) => block.lit), [true, true, true, false]);
  assert.deepEqual(blocks.map((block) => block.color), ["#ff0000", "#ffaa00", "#00ff00", "#00ff00"]);
  assert.deepEqual(thresholdRanges({ ...fuel.display, min: 5, max: null }), [], "no scale, no bands");
  assert.equal(barSegments({ ...fuel.display, segments: 99 }, 0).length, MAX_SEGMENTS);

  // SHOW AS: STATUS and SEGMENTS map onto NUMBER and BAR; switching away clears them (as controls.py).
  const status = withDisplayKind(fuel.display, "status");
  assert.deepEqual([status.style, status.status, status.segments, displayKind(status)], ["number", true, null, "status"]);
  const segments = withDisplayKind(status, "segments");
  assert.deepEqual([segments.style, segments.status, segments.segments, displayKind(segments)], ["bar", false, 10, "segments"]);
  assert.deepEqual(withDisplayKind(segments, "gauge").thresholds, level, "thresholds stay");
  assert.equal(displayKind(withDisplayKind(segments, "bar")), "bar");

  // New thresholds climb from the bottom of the scale; duplicates cannot be saved.
  const empty = { ...fuel.display, thresholds: [] };
  assert.equal(newThreshold(empty).from, 0);
  assert.equal(newThreshold({ ...empty, thresholds: [band(0, "#ff0000")] }).from, 25);
  assert.equal(buttonProblem({ ...fuel, label: "FUEL" }), "");
  assert.match(buttonProblem({ ...fuel, label: "FUEL", display: { ...fuel.display, thresholds: [band(5, "#ff0000"), band(5, "#00ff00")] } }), /same value/);

  // Colours reach CSS only when they are plain #rrggbb.
  assert.deepEqual([safeColor("#A0b1c2"), safeColor("red;background:url(x)"), safeColor(null)], ["#A0b1c2", null, null]);
  // The threshold templates read a 0–1 level as percent: 84 % is OK, not CRITICAL.
  const { TEMPLATES } = await import("../src/templates.ts");
  for (const template of TEMPLATES.filter((item) => item.widget.display?.thresholds?.length)) {
    const made = { ...fromTemplate(template.widget, []), state: { field: "level", activeValue: null } };
    const scale = made.display.max === 1 ? 0.84 : null;
    if (scale === null) continue;
    assert.equal(displayReading(made, { level: scale }).threshold.label, "OK", template.id);
    if (made.display.segments) assert.ok(new Set(barSegments(made.display, 84).map((block) => block.color)).size > 1, template.id);
  }
  // A template giving part of a display gets the rest from the defaults.
  assert.deepEqual(fromTemplate({ label: "S", type: "display", display: { style: "bar" } }, []).display.thresholds, []);
});

test("a held key reads in seconds, short enough for a key chip", async () => {
  const { newButton: make, pressText } = await import("../src/cockpit.ts");
  const key = { code: "KeyY", label: "Y", ctrl: false, shift: false, alt: false };
  assert.equal(pressText({ ...make([]), key, press: "hold", holdMs: 800 }, null), "Y · HOLD 0.8 S");
  assert.equal(pressText({ ...make([]), key, press: "hold", holdMs: 1250 }, null), "Y · HOLD 1.25 S");
  assert.equal(pressText({ ...make([]), key, press: "tap" }, null), "Y");
});

test("panel files: same format and limits as the server, a first look, new ids on import", async () => {
  const { PANEL_PACK_FORMAT, MAX_PANELS, readPanelPack, withFreshIds, newButton: make } = await import("../src/cockpit.ts");
  const packs = readFileSync(new URL("../../app/panel_packs.py", import.meta.url), "utf-8");
  assert.equal(packs.match(/^PANEL_PACK_FORMAT = "([^"]+)"/m)[1], PANEL_PACK_FORMAT);
  const controls = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  assert.equal(Number(controls.match(/^MAX_PANELS = (\d+)/m)[1]), MAX_PANELS);

  const panel = { id: "panel-a", title: "DECK", grid: "8x5", theme: "standard", buttons: [{ ...make([]), id: "button-a" }, { ...make([]), id: "button-b" }] };
  assert.ok("pack" in readPanelPack(JSON.stringify({ format: PANEL_PACK_FORMAT, version: 1, panel, pictures: {} })));
  assert.match(readPanelPack("not json").error, /not JSON/);
  assert.match(readPanelPack(JSON.stringify({ format: "citizen-telemetry-cockpit-templates", templates: [] })).error, /INSERT → MINE/);
  assert.match(readPanelPack(JSON.stringify({ format: "other" })).error, /not a Citizen Telemetry panel/);
  assert.match(readPanelPack(JSON.stringify({ format: PANEL_PACK_FORMAT })).error, /damaged/);
  assert.match(readPanelPack("null").error, /not a Citizen Telemetry panel/);

  // Only the ids already taken change; the rest stays as it was.
  const fresh = withFreshIds(panel, ["panel-a", "button-b"]);
  assert.notEqual(fresh.id, "panel-a");
  assert.deepEqual(fresh.buttons.map((button) => button.id).slice(0, 1), ["button-a"]);
  assert.ok(!["button-a", "button-b"].includes(fresh.buttons[1].id));
  assert.equal(fresh.title, "DECK");
  assert.equal(panel.buttons[1].id, "button-b", "the panel given is not changed");
  assert.deepEqual(withFreshIds(panel, []), panel);
});

test("captures Right Alt, Ctrl and Shift as themselves, and drops the Ctrl that AltGr adds", () => {
  const altGr = captureKey({ code: "KeyR", key: "r", ctrlKey: true, shiftKey: false, altKey: true }, new Set(["ControlLeft", "AltRight"]));
  assert.deepEqual(altGr.key, { code: "KeyR", label: "R", ctrl: false, shift: false, alt: true, rightAlt: true });
  assert.equal(keyText(altGr.key), "R ALT + R");
  // AltGr types another character (€): the key's own name is shown.
  assert.equal(captureKey({ code: "KeyE", key: "€", ctrlKey: true, shiftKey: false, altKey: true }, new Set(["ControlLeft", "AltRight"])).key.label, "E");
  const both = captureKey({ code: "F1", key: "F1", ctrlKey: true, shiftKey: true, altKey: false }, new Set(["ControlRight", "ShiftRight"]));
  assert.deepEqual(both.key, { code: "F1", label: "F1", ctrl: true, shift: true, alt: false, rightCtrl: true, rightShift: true });
  assert.equal(keyText(both.key), "R CTRL + R SHIFT + F1");
  // Without knowing the held keys, or with the left ones, modifiers stay the left ones.
  assert.deepEqual(captureKey({ code: "KeyN", key: "n", ctrlKey: false, shiftKey: false, altKey: true }).key, { code: "KeyN", label: "N", ctrl: false, shift: false, alt: true });
  assert.equal(captureKey({ code: "KeyN", key: "n", ctrlKey: false, shiftKey: false, altKey: true }, new Set(["AltLeft"])).key.rightAlt, undefined);
});

test("game actions (5.0): sent instead of the key, never by what cannot press", async () => {
  const { newButton: make, pressTarget, pressText, canPress, withType, withControl, setZone, controlParts, parseGameActions, gameActionLabel, gameActionGroups } =
    await import("../src/cockpit.ts");
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  assert.match(python, /"gameAction": None/, "same default as controls.py");
  assert.equal(make([]).gameAction, null);

  const vtol = { ...make([]), label: "VTOL", key: null, gameAction: "v_vtol_toggle" };
  assert.equal(pressTarget(vtol).gameAction, "v_vtol_toggle");
  assert.equal(canPress(pressTarget(vtol)), true, "an action alone can be pressed");
  assert.equal(canPress(pressTarget(make([]))), false);
  assert.equal(pressText(vtol, null), "VTOL TOGGLE");
  assert.equal(pressTarget({ ...vtol, press: "sequence" }).gameAction, null, "a sequence sends its keys");
  assert.equal(withType(vtol, "display").gameAction, null);
  assert.equal(withType(vtol, "card").gameAction, null);
  assert.equal(withType(vtol, "toggle").gameAction, "v_vtol_toggle");
  assert.equal(withControl(vtol, "rocker").gameAction, null, "a rocker presses through its halves only");

  const rocker = withControl(make([]), "rocker");
  setZone(rocker, "up", { gameAction: "v_ifcs_speed_limiter_up", press: "hold" }, "UP");
  assert.equal(pressTarget(rocker, "up").gameAction, "v_ifcs_speed_limiter_up");
  const [up, down] = controlParts(rocker, "rocker");
  assert.deepEqual([up.ready, up.chip, down.ready, down.chip], [true, "SPEED LIMITER UP · HOLD", false, null]);

  assert.equal(gameActionLabel("v_ifcs_gsafe_on"), "G-SAFE ON");
  assert.equal(gameActionLabel("toggleEquipHelmet"), "TOGGLE EQUIP HELMET");
  const list = parseGameActions({ actions: [{ action: "v_eject", category: "seat_general", holdable: true }, { action: "bad name" }, null], problem: null });
  assert.deepEqual(list.actions, [{ action: "v_eject", category: "seat_general", holdable: true }]);
  assert.deepEqual(parseGameActions({ actions: null, problem: "Not connected." }), { actions: null, problem: "Not connected." });
  assert.deepEqual(gameActionGroups(list.actions).map((group) => group.label), ["SEAT & DOORS"]);
});

test("SHOW WHEN rules match controls.py and a new panel's pages turn up only by hand", () => {
  const python = readFileSync(new URL("../../app/controls.py", import.meta.url), "utf-8");
  const listed = python.match(/^PANEL_SHOW = \(([^)]*)\)/m)[1].match(/"([a-z]+)"/g).map((item) => item.slice(1, -1));
  assert.deepEqual(listed, [...PANEL_SHOW]);
  assert.deepEqual(newPanel([]).pageShow, []);
});

test("the play context: on foot alone; seated, the precise rule first, then IN A SHIP", () => {
  const seated = { "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED" };
  assert.deepEqual(playContext({}), []);
  assert.deepEqual(playContext({ "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT", "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_SCM" }), ["foot"]);
  assert.deepEqual(playContext({ "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_EVA" }), ["foot"]);
  assert.deepEqual(playContext({ ...seated, "actor.state.operator_mode": "ACTOR_OPERATOR_MODE_TURRET", "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_SCM" }), ["turret", "ship"]);
  assert.deepEqual(playContext({ ...seated, "actor.state.crew_role": "ACTOR_CREW_ROLE_GUNNER" }), ["turret", "ship"]);
  assert.deepEqual(playContext({ ...seated, "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION" }), ["nav", "ship"]);
  assert.deepEqual(playContext({ ...seated, "actor.state.crew_role": "ACTOR_CREW_ROLE_PILOT", "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_SCM" }), ["scm", "ship"]);
  // LIVE sends no master mode: a seat is IN A SHIP; STEALTH and UNSPECIFIED have no rule of their own.
  assert.deepEqual(playContext(seated), ["ship"]);
  assert.deepEqual(playContext({ ...seated, "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_STEALTH" }), ["ship"]);
  assert.deepEqual(playContext({ "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_UNSPECIFIED" }), []);
});

test("the cockpit turns to the first matching page only when the context changes, else stays", () => {
  const panels = [
    { id: "flight", pageShow: [null, "scm"] },
    { id: "systems" },
    { id: "deck", pageShow: ["foot", "ship"] },
    { id: "deck-2", pageShow: ["foot", "foot"] }
  ];
  assert.deepEqual(autoPage([], ["foot"], panels), { panelId: "deck", page: 0 });
  assert.deepEqual(autoPage(["foot"], ["scm", "ship"], panels), { panelId: "flight", page: 1 });
  // No NAV page: the IN A SHIP one.
  assert.deepEqual(autoPage(["scm", "ship"], ["nav", "ship"], panels), { panelId: "deck", page: 1 });
  // Same context (the player picked another page by hand meanwhile): stay.
  assert.equal(autoPage(["scm", "ship"], ["scm", "ship"], panels), null);
  // No page for it, or no context: stay.
  assert.equal(autoPage(["foot"], ["turret"], panels), null);
  assert.equal(autoPage(["scm", "ship"], [], panels), null);
});

test("page rules: set one page's, empties at the end dropped, each rule once for the panel tab", () => {
  assert.deepEqual(withPageRule(undefined, 2, "scm"), [null, null, "scm"]);
  assert.deepEqual(withPageRule([null, null, "scm"], 2, null), []);
  assert.deepEqual(withPageRule(["foot", "nav"], 1, null), ["foot"]);
  assert.deepEqual(panelRules({ pageShow: ["scm", null, "foot", "scm"] }), ["scm", "foot"]);
  assert.deepEqual(panelRules({}), []);
});
