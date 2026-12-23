import assert from "node:assert/strict";
import test from "node:test";

import { gameStep, phoneStep, telemetryStep } from "../src/welcome.ts";

test("game step lists each branch once", () => {
  assert.equal(gameStep(null).state, "wait");
  assert.deepEqual(gameStep([]), { state: "todo", text: "NOT FOUND" });
  assert.deepEqual(
    gameStep([{ folder: "C:\\A", branches: ["LIVE", "PTU"] }, { folder: "D:\\B", branches: ["LIVE"] }]),
    { state: "ok", text: "FOUND · LIVE · PTU" }
  );
});

test("telemetry step is done only once values arrive", () => {
  assert.deepEqual(telemetryStep("good", "LIVE TELEMETRY", 3, true), { state: "ok", text: "RECEIVING DATA" });
  assert.equal(telemetryStep("good", "SERVER CONNECTED · WAITING FOR FRAMES", 0, true).state, "wait");
  assert.equal(telemetryStep("warning", "WAITING FOR THE GAME", 0, true).state, "wait");
  assert.deepEqual(telemetryStep("warning", "DISCONNECTED", 0, false), { state: "todo", text: "DISCONNECTED" });
});

test("phone step is optional", () => {
  assert.equal(phoneStep(0).state, "optional");
  assert.equal(phoneStep(1).text, "1 PHONE PAIRED");
  assert.equal(phoneStep(2).text, "2 PHONES PAIRED");
});
