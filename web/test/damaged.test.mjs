import assert from "node:assert/strict";
import test from "node:test";
import { damagedNotices, parseDamaged } from "../src/damaged.ts";
import { source } from "./server.mjs";

test("each way a damaged file ended is said once, with the names it holds", () => {
  const notices = damagedNotices([
    { what: "COCKPIT", how: "back" },
    { what: "DASHBOARD", how: "back" },
    { what: "DASHBOARD", how: "back" },
    { what: "LOGBOOK", how: "lost" }
  ]);
  assert.deepEqual(notices.map(({ title }) => title), ["COCKPIT, DASHBOARD · A COPY IS BACK", "LOGBOOK · STARTED AGAIN FROM NOTHING"]);
  assert.deepEqual(damagedNotices([]), []);
});

test("the server's words are the page's", () => {
  assert.ok(source("settings").includes('"back" } else { "lost" }'));
  assert.ok(source("server").includes('"how": "part"'));
  const sent = [{ what: "HUDS", how: "part" }, { what: "HUDS", how: "burnt" }, { what: 3, how: "lost" }, null];
  assert.deepEqual(parseDamaged(sent), [{ what: "HUDS", how: "part" }]);
  assert.deepEqual(parseDamaged(undefined), []);
});
