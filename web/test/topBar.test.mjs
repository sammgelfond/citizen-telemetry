import assert from "node:assert/strict";
import test from "node:test";
import { isProblem, offlineDelay, statusChip } from "../src/topBar.ts";
import { source } from "./server.mjs";

test("the status is LIVE only when frames arrive, as the server says it", () => {
  assert.equal(statusChip("LIVE TELEMETRY"), "LIVE");
  assert.ok(source("server").includes('"LIVE TELEMETRY"'));
  assert.equal(statusChip("SERVER CONNECTED · WAITING FOR FRAMES"), "SERVER CONNECTED · WAITING FOR FRAMES");
});

test("CONNECT shows sooner when the app waits for it", () => {
  assert.ok(offlineDelay(true) < 500);
  assert.ok(offlineDelay(false) >= 2000);
});

test("a failed save is shown, a done one is not", () => {
  assert.ok(isProblem("SAVE ERROR · disk full"));
  assert.ok(!isProblem("LAYOUT SAVED"));
});
