import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isProblem, offlineDelay, statusChip, TIGHT_STEPS, tightStep } from "../src/topBar.ts";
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

test("the bar gives way no more than it must", () => {
  assert.equal(tightStep(() => true), 0);
  assert.equal(tightStep((step) => step >= 2), 2);
  assert.equal(tightStep(() => false), TIGHT_STEPS);
  const styles = readFileSync(new URL("../src/app.css", import.meta.url), "utf-8");
  for (let step = 1; step <= TIGHT_STEPS; step += 1) assert.ok(styles.includes(`[data-tight~="${step}"]`), `step ${step}`);
});
