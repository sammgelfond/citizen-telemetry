import assert from "node:assert/strict";
import test from "node:test";

import { changedElsewhere, newClientId, parseDetachedView, parseRevisions, parseTabs } from "../src/windowing.ts";

test("detached view comes from ?window=", () => {
  assert.equal(parseDetachedView("?window=cockpit"), "cockpit");
  assert.equal(parseDetachedView("?window=settings"), null);
  assert.equal(parseDetachedView(""), null);
});

test("only saves from another window after the baseline count as changes", () => {
  const me = "win-a";
  let state = changedElsewhere({}, { controls: { n: 3, by: "win-b" } }, me);
  assert.deepEqual(state.changed, []); // first state: baseline
  state = changedElsewhere(state.known, { controls: { n: 4, by: me } }, me);
  assert.deepEqual(state.changed, []); // my own save
  state = changedElsewhere(state.known, { controls: { n: 5, by: "win-b" }, grid: { n: 0, by: null } }, me);
  assert.deepEqual(state.changed, ["controls"]);
  state = changedElsewhere(state.known, { controls: { n: 5, by: "win-b" } }, me);
  assert.deepEqual(state.changed, []); // same revision again
  state = changedElsewhere(state.known, { grid: { n: 1, by: null } }, me);
  assert.deepEqual(state.changed, ["grid"]); // unknown writer counts as someone else
});

test("parsing helpers", () => {
  assert.deepEqual(parseRevisions({ grid: { n: 2, by: "x" }, sounds: { n: "2" }, junk: 1 }), { grid: { n: 2, by: "x" } });
  assert.deepEqual(parseRevisions(null), {});
  assert.deepEqual(parseTabs(["cockpit", "nope", 3]), ["cockpit"]);
  assert.match(newClientId(), /^win-[A-Za-z0-9-]+$/);
  assert.ok(newClientId().length <= 64);
});
