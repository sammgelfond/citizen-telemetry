import assert from "node:assert/strict";
import test from "node:test";

import { EditHistory } from "../src/history.ts";

test("undo and redo walk back and forth through the changes", () => {
  const history = new EditHistory();
  history.reset("a");
  history.record("b", 0);
  history.record("c", 5000);
  assert.equal(history.undo(), "b");
  assert.equal(history.undo(), "a");
  assert.equal(history.undo(), null);
  assert.equal(history.redo(), "b");
  // Applying an undone document records nothing.
  history.record("b", 6000);
  assert.equal(history.canRedo, true);
  // A new change after an undo drops the redo steps.
  history.record("x", 7000);
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(), "b");
});

test("quick changes with the same key are one step; the limit drops the oldest", () => {
  const history = new EditHistory(3, 1000);
  history.reset("");
  for (const [index, text] of ["G", "GE", "GEA", "GEAR"].entries()) history.record(text, index * 200, "typing");
  assert.equal(history.undo(), "");
  assert.equal(history.canUndo, false);

  history.reset("0");
  for (let step = 1; step <= 5; step++) history.record(String(step), step * 5000);
  assert.deepEqual([history.undo(), history.undo(), history.undo(), history.undo()], ["4", "3", "2", null]);

  // Same key but a pause: two steps.
  history.reset("a");
  history.record("ab", 0, "typing");
  history.record("abc", 5000, "typing");
  assert.equal(history.undo(), "ab");
});
