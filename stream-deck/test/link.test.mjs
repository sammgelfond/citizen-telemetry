import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Link, settingsFolders } from "../src/link.ts";

test("the app is looked for in its two settings folders", () => {
  assert.deepEqual(settingsFolders("L").map((folder) => folder.replaceAll("\\", "/")), ["L/CitizenTelemetry", "L/CitizenTelemetryRust"]);
  assert.deepEqual(settingsFolders(undefined), []);
});

test("off, damaged or closed: offline, and it never fails", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ct-deck-"));
  const changes = [];
  const link = new Link([folder], () => {}, (status) => changes.push(status), 5);
  link.want(true);
  // The last one is the file of an app that crashed: nobody listens there.
  for (const text of ["{", '{"enabled": false}', '{"enabled": true, "port": 1, "token": "x"}', JSON.stringify({ enabled: true, port: 9, token: "0".repeat(64) })]) {
    writeFileSync(join(folder, "stream-deck.json"), text);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  assert.deepEqual(await link.press("gear", "main"), { ok: false, error: "Citizen Telemetry is not connected." });
  link.want(false);
  assert.deepEqual([link.status, changes], ["offline", []]);
  rmSync(folder, { recursive: true });
});
