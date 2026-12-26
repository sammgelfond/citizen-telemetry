import assert from "node:assert/strict";
import test from "node:test";
import { backupDate, backupHolds, restoredNotice } from "../src/backup.ts";
import { source } from "./server.mjs";

test("a backup says what it holds, and nothing of what it has none of", () => {
  assert.equal(backupHolds({ panels: 3, huds: 1, alerts: 0, sessions: 1480 }), "3 cockpit panels, 1 HUD, 1,480 LOGBOOK sessions, your theme and small choices");
  for (const nothing of [null, undefined, {}, { panels: "3" }]) assert.equal(backupHolds(nothing), "your theme and small choices");
});

test("every count of the server has its words", () => {
  const counts = source("backup").split("fn counts(")[1].split("\nfn ")[0];
  const names = [...counts.matchAll(/^ {8}"(\w+)": /gm)].map(([, name]) => name);
  assert.equal(names.length, 10);
  for (const name of names) assert.match(backupHolds({ [name]: 2 }), /^2 /, name);
});

test("the date is the one of the PC that made it", () => {
  assert.equal(backupDate("2026-12-06T19:10:05+01:00"), "6 December 2026, 19:10");
  assert.equal(backupDate("2027-05-31T00:05:00-08:00"), "31 May 2027, 00:05");
  for (const bad of [null, 3, "yesterday"]) assert.equal(backupDate(bad), "an unknown date");
});

test("after the restart, the page says how it ended", () => {
  assert.equal(restoredNotice(null), null);
  assert.equal(restoredNotice({ how: "other" }), null);
  const done = restoredNotice({ how: "done", created: "2026-12-06T19:10:05+01:00", copy: "saves\\backups\\before-restore-1.zip" });
  assert.ok(done.good && done.detail.includes("6 December 2026") && done.detail.includes("before-restore-1.zip"));
  assert.deepEqual(restoredNotice({ how: "failed", problem: "No room." }), { good: false, title: "THE BACKUP COULD NOT BE RESTORED", detail: "No room." });
});
