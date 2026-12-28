import assert from "node:assert/strict";
import test from "node:test";
import { columnsOf, stacked } from "../src/dashboards/stack.ts";
import { READY } from "../src/dashboards/ready.ts";

test("a phone has two columns, a tablet more", () => {
  assert.deepEqual([320, 390, 560, 780, 844, 1200, 2000].map(columnsOf), [2, 2, 2, 4, 4, 6, 6]);
});

test("every ready-made dashboard fits a phone and a tablet, line after line, without a hole", () => {
  for (const columns of [2, 4, 6]) {
    for (const one of READY) {
      const placed = stacked(one.buttons, columns);
      assert.equal(placed.length, one.buttons.length, one.name);
      let used = 0;
      for (const { span, height } of placed) {
        used += span;
        assert.ok(used <= columns && height >= 60, `${one.name}: ${used} of ${columns}`);
        if (used === columns) used = 0;
      }
      assert.equal(used, 0, `${one.name}: the last line is full`);
    }
  }
});

test("it is read from the top, then from the left; decorations and hidden ones stay out", () => {
  const at = (id, x, y, more = {}) => ({ id, type: "card", card: "dash-speed", pos: { page: 0, x, y, w: 12, h: 6 }, ...more });
  const buttons = [at("c", 0, 9), at("b", 20, 0), at("a", 0, 0), at("d", 0, 20, { hidden: true }), at("e", 0, 3, { type: "decor", card: null })];
  assert.deepEqual(stacked(buttons).map(({ button, span }) => [button.id, span]), [["a", 1], ["b", 1], ["c", 2]]);
});
