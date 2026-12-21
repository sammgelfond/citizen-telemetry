import assert from "node:assert/strict";
import { test } from "node:test";
import { panelFromPreset } from "../../web/src/cockpit.ts";
import { PRESETS } from "../../web/src/presets.ts";
import { TEMPLATES } from "../../web/src/templates.ts";
import { fieldsOf, findPressable, buttonGroups, valueGroups } from "../src/choices.ts";
import { BUTTON, Keys, VALUE } from "../src/keys.ts";

const key = (code) => ({ code, label: code, ctrl: false, shift: false, alt: false });
const button = (id, label, more = {}) => ({
  id, label, type: "button", key: key("KeyN"), press: "tap", holdMs: 500, gameAction: null, steps: [], state: { field: null, activeValue: null },
  display: {}, pos: null, style: {}, look: null, actions: [], card: null, decor: null, control: null, hidden: false, locked: false, ...more
});
const GEAR = "vehicle.state.flight.state.gear";
const panels = [
  {
    id: "p", title: "FLIGHT", grid: "8x5", theme: "standard",
    buttons: [
      button("gear", "LANDING GEAR", { type: "toggle", state: { field: GEAR, activeValue: null }, tile: { icon: "gear", detail: null } }),
      button("eject", "EJECT", { type: "guarded" }),
      button("ring", "POWER", { control: "hold-ring" }),
      button("steps", "TAKE OFF", { press: "sequence", steps: [{ key: key("KeyU"), press: "tap", holdMs: 500, delayMs: 0 }] }),
      button("rocker", "SPEED", { control: "rocker", key: null, actions: [{ id: "up", label: "", key: key("KeyU"), press: "tap", holdMs: 500 }, { id: "down", label: "", key: null, press: "tap", holdMs: 500 }] }),
      button("empty", "NO KEY", { key: null }),
      button("hidden", "HIDDEN", { hidden: true }),
      button("screen", "MY SHIELDS", { type: "display", key: null, state: { field: "vehicle.state.shields.level", activeValue: null }, display: { style: "bar", min: 0, max: 1, unit: "%" } })
    ]
  }
];

/** The Stream Deck software and the app, made up. */
function desk(status = "online") {
  const sent = [];
  const presses = [];
  const app = { status, wanted: false, fields: [], answer: { ok: true, error: null }, want(on) { this.wanted = on; }, watch(fields) { this.fields = fields; }, async press(...press) { presses.push(press.join("/")); return this.answer; } };
  const keys = new Keys((message) => sent.push(message), app);
  const event = (name, context, settings, action = BUTTON) => keys.heard({ event: name, action, context, payload: { settings } });
  const picture = (context) => decodeURIComponent(sent.findLast((message) => message.event === "setImage" && message.context === context).payload.image);
  keys.told({ type: "controls", profile: "default", panels });
  return { app, keys, sent, presses, event, picture };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("the lists hold what can be pressed, and what can be read", () => {
  assert.deepEqual(buttonGroups(panels), [{
    label: "FLIGHT",
    choices: [
      { id: "gear", name: "LANDING GEAR" }, { id: "eject", name: "EJECT" }, { id: "ring", name: "POWER" },
      { id: "steps", name: "TAKE OFF" }, { id: "rocker/up", name: "SPEED · UP" }
    ]
  }]);
  const values = valueGroups(panels);
  assert.deepEqual(values.map((group) => group.label), ["READY-MADE", "FLIGHT"]);
  assert.ok(values[0].choices.length > 15 && values[0].choices.every((choice) => choice.id.startsWith("ready:")));
  assert.deepEqual(values[1].choices, [{ id: "screen", name: "MY SHIELDS" }]);
});

test("every ready-made panel gives keys with a picture", () => {
  for (const preset of PRESETS) {
    const panel = panelFromPreset(preset, TEMPLATES, []);
    const { keys, event, picture, app } = desk();
    keys.told({ type: "controls", panels: [panel] });
    const choices = buttonGroups([panel]).flatMap((group) => group.choices);
    for (const choice of choices) {
      event("willAppear", choice.id, { pick: choice.id, name: choice.name });
      assert.match(picture(choice.id), /^data:image\/svg\+xml,<svg .*<\/svg>$/);
      assert.ok(!/NaN|undefined|null/.test(picture(choice.id)), choice.name);
    }
    assert.ok(choices.length > 0, preset.title);
    assert.ok(app.fields.every((field) => typeof field === "string"));
  }
});

test("a key pressed once presses its button once", async () => {
  const { app, event, presses, sent } = desk();
  event("willAppear", "a", { pick: "gear", name: "LANDING GEAR" });
  assert.deepEqual([app.wanted, app.fields], [true, [GEAR]]);
  event("keyDown", "a");
  event("keyDown", "a"); // before the answer
  event("keyUp", "a");
  await settle();
  assert.deepEqual(presses, ["gear/main"]);
  assert.ok(!sent.some((message) => message.event === "showAlert"));
  app.answer = { ok: false, error: "Star Citizen is not in front." };
  event("keyDown", "a");
  await settle();
  assert.deepEqual(sent.slice(-2).map((message) => message.event), ["showAlert", "logMessage"]);
  event("willDisappear", "a");
  assert.equal(app.wanted, false);
});

test("a part of a widget presses its own key", async () => {
  const { event, presses, picture } = desk();
  event("willAppear", "a", { pick: "rocker/up", name: "SPEED · UP" });
  assert.match(picture("a"), />SPEED<.*>UP</);
  event("keyDown", "a");
  await settle();
  assert.deepEqual(presses, ["rocker/up"]);
});

test("a cover is lifted first, and closes by itself", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { event, presses, picture } = desk();
  event("willAppear", "a", { pick: "eject", name: "EJECT" });
  event("keyDown", "a");
  assert.match(picture("a"), /PRESS AGAIN/);
  t.mock.timers.tick(4000);
  assert.doesNotMatch(picture("a"), /PRESS AGAIN/);
  event("keyDown", "a");
  assert.deepEqual(presses, []);
  event("keyDown", "a");
  await settle();
  assert.deepEqual(presses, ["eject/main"]);
});

test("a ring must be held until it is full", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { event, presses, picture } = desk();
  event("willAppear", "a", { pick: "ring", name: "POWER" });
  event("keyDown", "a");
  assert.match(picture("a"), /HOLD…/);
  t.mock.timers.tick(900);
  event("keyUp", "a");
  t.mock.timers.tick(5000);
  assert.deepEqual(presses, []);
  event("keyDown", "a");
  t.mock.timers.tick(1000);
  event("keyUp", "a");
  await settle();
  assert.deepEqual(presses, ["ring/main"]);
});

test("the picture follows the game", () => {
  const { app, keys, event, picture, sent } = desk();
  event("willAppear", "a", { pick: "gear", name: "LANDING GEAR" });
  event("willAppear", "b", { pick: "screen", name: "MY SHIELDS" }, VALUE);
  event("willAppear", "c", {}, VALUE);
  event("willAppear", "d", { pick: "steps", name: "TAKE OFF" });
  assert.deepEqual(app.fields, [GEAR, "vehicle.state.shields.level"]);
  assert.match(picture("c"), />A VALUE</);
  const values = { [GEAR]: "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED", "vehicle.state.shields.level": 0.53 };
  keys.told({ type: "readings", connected: true, values, running: { buttonId: "steps", step: 1, steps: 1 } });
  assert.match(picture("a"), /DEPLOYED/);
  assert.match(picture("b"), /53%/);
  assert.match(picture("d"), /STEP 1\/1/);
  const before = sent.length;
  keys.told({ type: "readings", connected: true, values, running: { buttonId: "steps", step: 1, steps: 1 } });
  assert.equal(sent.length, before, "nothing changed: no picture is sent again");
  app.status = "offline";
  keys.linkChanged();
  assert.match(picture("a"), /OFFLINE/);
});

test("another ship's own panels: the button with the same name, else none", () => {
  const { keys, event, picture, presses, sent } = desk();
  event("willAppear", "a", { pick: "old-id", name: "LANDING GEAR" });
  assert.equal(findPressable(panels, { pick: "old-id", name: "LANDING GEAR" }).id, "gear");
  assert.deepEqual(fieldsOf([{ kind: "button", settings: { pick: "old-id", name: "LANDING GEAR" } }], panels), [GEAR]);
  keys.told({ type: "controls", panels: [{ ...panels[0], buttons: [] }] });
  assert.match(picture("a"), /NOT IN COCKPIT/);
  event("keyDown", "a");
  assert.deepEqual([presses, sent.at(-1).event], [[], "showAlert"]);
});

test("the settings page gets its lists, and follows the cockpit", () => {
  const { app, keys, event, sent } = desk("offline");
  event("sendToPlugin", "a", undefined, VALUE);
  const last = () => sent.findLast((message) => message.event === "sendToPropertyInspector");
  assert.deepEqual([last().context, last().payload.status], ["a", "offline"]);
  app.status = "online";
  keys.linkChanged();
  keys.told({ type: "controls", panels });
  assert.deepEqual(last().payload.groups.map((group) => group.label), ["READY-MADE", "FLIGHT"]);
});
