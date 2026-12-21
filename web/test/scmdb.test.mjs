import assert from "node:assert/strict";
import { test } from "node:test";
import { exportText, parseScmdb, SCMDB_LABELS, scmdbHint } from "../src/scmdb.ts";

test("the state is read, or nothing shows", () => {
  assert.deepEqual(parseScmdb({ enabled: true, status: "waiting", port: 23456 }), { enabled: true, status: "waiting", port: 23456 });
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
