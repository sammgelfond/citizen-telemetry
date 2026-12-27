import assert from "node:assert/strict";
import { test } from "node:test";
import { exportText, newsTime, parseScmdb, parseScmdbSync, SCMDB_LABELS, scmdbHint } from "../src/scmdb.ts";

test("the state is read, or nothing shows", () => {
  assert.deepEqual(parseScmdb({ enabled: true, status: "waiting", port: 23456 }), { enabled: true, status: "waiting", port: 23456, sync: null });
  for (const bad of [undefined, null, 3, {}, { enabled: true, status: "soon", port: 1 }, { enabled: true, status: "off" }]) {
    assert.equal(parseScmdb(bad), null);
  }
});

test("the export says what it holds", () => {
  assert.match(exportText({ file: "x", missions: 26, blueprints: 1 }), /^26 missions and 1 blueprint saved/);
});

test("each status has its words", () => {
  for (const status of Object.keys(SCMDB_LABELS)) {
    assert.ok(scmdbHint({ enabled: true, status, port: 23456 }).length > 20, status);
  }
  assert.match(scmdbHint({ enabled: true, status: "port", port: 23456 }), /23456/);
});

test("KEEP IN STEP says what came last", () => {
  const news = [{ at: 5, name: "Test Legs", has: false }, { at: 4, count: 12 }, { at: "4", count: 1 }, { at: 3, name: "A" }, null];
  const sync = { enabled: true, status: "synced", port: 23471, at: 5, news };
  assert.deepEqual(parseScmdbSync(sync), { ...sync, news: news.slice(0, 2) });
  assert.deepEqual(parseScmdb({ enabled: false, status: "off", port: 1, sync }).sync.at, 5);
  assert.deepEqual(parseScmdbSync({ status: "off", port: 23471 }), { enabled: false, status: "off", port: 23471, at: null, news: [] });
  for (const bad of [undefined, 3, { status: "soon", port: 1 }, { status: "off" }]) assert.equal(parseScmdbSync(bad), null);
  const at = (day, hour) => new Date(2030, 0, day, hour, 5).getTime();
  assert.deepEqual([newsTime(at(2, 9), at(2, 23)), newsTime(at(1, 21), at(2, 1))], ["09:05", "1 Jan, 21:05"]);
});
