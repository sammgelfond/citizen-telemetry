import assert from "node:assert/strict";
import test from "node:test";

import { bindOption, parseGameBinds } from "../src/cockpit.ts";

test("game binds from the server are checked before use", () => {
  const binds = parseGameBinds({
    branches: ["LIVE", 3],
    branch: "LIVE",
    defaultsVersion: "4.10",
    actions: [
      { action: "v_lights", label: "Lights", key: { code: "KeyL", label: "L" }, press: "tap", source: "default" },
      { action: "v_eject", label: "Eject", key: null, source: "yours", problem: "Uses Right Alt: only the left one can be sent." },
      { action: "v_bad", label: "Bad", key: { code: "MetaLeft", label: "WIN" }, source: "yours" },
      { label: "no action" }
    ]
  });
  assert.deepEqual(binds.branches, ["LIVE"]);
  assert.equal(binds.actions.length, 3);
  assert.equal(bindOption(binds.actions[0]), "Lights · L");
  assert.equal(bindOption(binds.actions[1]), "Eject · Uses Right Alt: only the left one can be sent.");
  assert.equal(binds.actions[2].key, null); // a key the app cannot send is never offered
  assert.equal(parseGameBinds(null).actions.length, 0);
});

test("the game's defaults come by group, after the player's own binds, with their long presses", async () => {
  const { bindGroups, pickedHold } = await import("../src/cockpit.ts");
  const binds = parseGameBinds({
    branches: ["LIVE"],
    branch: "LIVE",
    defaultsVersion: "9.9.1",
    defaultsSource: "game",
    actions: [
      { action: "v_demo_lights", label: "Demo Lights", key: { code: "KeyL", label: "L" }, press: "tap", group: "Demo - Ship", source: "default" },
      { action: "v_demo_mode", label: "Demo Mode", key: { code: "KeyB", label: "B" }, press: "hold", holdMs: 500, group: "Demo - Flight", source: "default" },
      { action: "v_demo_far", label: "Demo Far", key: { code: "KeyF", label: "F" }, press: "hold", holdMs: 99999, group: "Demo - Ship", source: "default" },
      { action: "v_demo_mine", label: "Demo Mine", key: { code: "KeyM", label: "M" }, press: "tap", group: "Demo - Ship", source: "yours" },
      { action: "v_demo_odd", label: "Demo Odd", key: { code: "KeyO", label: "O" }, press: "hold", source: "default" }
    ]
  });
  assert.equal(binds.defaultsSource, "game");
  assert.deepEqual(
    bindGroups(binds).map((group) => [group.label, group.binds.map((bind) => bind.action)]),
    [
      ["YOUR BINDS", ["v_demo_mine"]],
      ["DEMO - SHIP", ["v_demo_lights", "v_demo_far"]],
      ["DEMO - FLIGHT", ["v_demo_mode"]],
      ["GAME DEFAULTS · 9.9.1", ["v_demo_odd"]]
    ]
  );
  const [lights, mode, far, , odd] = binds.actions;
  assert.equal(bindOption(mode), "Demo Mode · B · HOLD 0.5 S");
  assert.equal(far.holdMs, 3000, "clamped to the longest hold");
  assert.equal(odd.press, "tap", "a hold without a time is a tap");
  assert.equal(pickedHold(mode, 800), 500);
  assert.equal(pickedHold(lights, 800), 800, "a tap keeps the hold time set before");
  assert.equal(parseGameBinds({ actions: [] }).defaultsSource, "table");
});

test("a double tap stays on its key, whatever the editor changes", async () => {
  const { pressKind, sequenceDurationMs, withPress } = await import("../src/cockpit.ts");
  const binds = parseGameBinds({
    actions: [{ action: "v_demo_mode", label: "Demo Mode", key: { code: "KeyC", label: "C", alt: true, doubleTap: true }, press: "tap", source: "yours" }]
  });
  const { key } = binds.actions[0];
  assert.equal(bindOption(binds.actions[0]), "Demo Mode · ALT + C ×2");
  assert.equal(pressKind({ key, press: "tap" }), "double");
  const tap = withPress(key, "tap");
  assert.deepEqual([tap.press, tap.key.doubleTap, tap.key.code], ["tap", undefined, "KeyC"]);
  assert.equal(pressKind(withPress(tap.key, "double")), "double");
  assert.deepEqual(withPress(key, "hold"), { key: tap.key, press: "hold" });
  assert.deepEqual(withPress(null, "double"), { key: null, press: "tap" });
  assert.equal(sequenceDurationMs([{ key, press: "tap", holdMs: 500, delayMs: 0 }]), 240);
});

test("a game bind on Right Alt keeps it, and a right flag without its modifier is dropped", () => {
  const binds = parseGameBinds({
    actions: [
      { action: "v_demo_ready", label: "Demo Ready", key: { code: "KeyR", label: "R", alt: true, rightAlt: true }, source: "default" },
      { action: "v_demo_odd", label: "Demo Odd", key: { code: "KeyO", label: "O", rightCtrl: true }, source: "default" }
    ]
  });
  assert.equal(bindOption(binds.actions[0]), "Demo Ready · R ALT + R");
  assert.equal(binds.actions[1].key.rightCtrl, undefined);
});
