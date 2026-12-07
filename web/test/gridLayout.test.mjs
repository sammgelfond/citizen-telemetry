import assert from "node:assert/strict";
import test from "node:test";

import {
  GRID_COLUMNS,
  clampItem,
  findFreeSpot,
  gridFromOrder,
  hasOverlap,
  isGridItem,
  placeItem,
  portraitGrid
} from "../src/gridLayout.ts";

const limits = { big: { minW: 4, minH: 5 } };

test("moving a card onto another pushes the other one down", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 4, h: 4 },
    { id: "b", x: 4, y: 0, w: 4, h: 4 }
  ];
  const result = placeItem(items, { id: "a", x: 4, y: 0, w: 4, h: 4 }, limits);
  assert.deepEqual(result, [
    { id: "a", x: 4, y: 0, w: 4, h: 4 },
    { id: "b", x: 4, y: 4, w: 4, h: 4 }
  ]);
  assert.equal(hasOverlap(result), false);
});

test("pushes cascade down a column without leaving overlaps", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 6, h: 3 },
    { id: "b", x: 0, y: 3, w: 6, h: 3 },
    { id: "c", x: 0, y: 6, w: 6, h: 3 },
    { id: "d", x: 6, y: 0, w: 6, h: 3 }
  ];
  const result = placeItem(items, { id: "d", x: 0, y: 1, w: 6, h: 4 }, limits);
  assert.equal(hasOverlap(result), false);
  const byId = Object.fromEntries(result.map((item) => [item.id, item]));
  assert.deepEqual(byId.d, { id: "d", x: 0, y: 1, w: 6, h: 4 });
  assert.ok(byId.a.y >= 5 || byId.a.y + byId.a.h <= 1);
  assert.ok(byId.b.y >= byId.a.y + byId.a.h);
  assert.ok(byId.c.y >= byId.b.y + byId.b.h);
});

test("cards that do not collide keep their position, including empty gaps", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 3, h: 3 },
    { id: "b", x: 9, y: 10, w: 3, h: 3 }
  ];
  const result = placeItem(items, { id: "a", x: 0, y: 4, w: 3, h: 3 }, limits);
  assert.deepEqual(result[1], { id: "b", x: 9, y: 10, w: 3, h: 3 });
});

test("resizing a card pushes neighbours below it", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 6, h: 4 },
    { id: "b", x: 0, y: 4, w: 12, h: 4 }
  ];
  const result = placeItem(items, { id: "a", x: 0, y: 0, w: 6, h: 7 }, limits);
  assert.deepEqual(result[1], { id: "b", x: 0, y: 7, w: 12, h: 4 });
});

test("clamps position and size to the grid and per-card minimums", () => {
  assert.deepEqual(clampItem({ id: "big", x: 11, y: -3, w: 1, h: 1 }, limits), {
    id: "big",
    x: GRID_COLUMNS - 4,
    y: 0,
    w: 4,
    h: 5
  });
  assert.deepEqual(clampItem({ id: "x", x: 3, y: 2, w: 40, h: 4 }, limits), { id: "x", x: 0, y: 2, w: 12, h: 4 });
});

test("free spot and legacy order migration never overlap", () => {
  const defaults = [
    { id: "a", x: 0, y: 0, w: 6, h: 5 },
    { id: "b", x: 6, y: 0, w: 6, h: 5 },
    { id: "c", x: 0, y: 5, w: 3, h: 4 },
    { id: "d", x: 3, y: 5, w: 9, h: 4 }
  ];
  const result = gridFromOrder(["d", "c", "b", "a", "unknown"], defaults, limits);
  assert.equal(result.length, 5);
  assert.equal(hasOverlap(result), false);
  assert.ok(result.every((item) => item.x + item.w <= GRID_COLUMNS));
  const spot = findFreeSpot(result, "new", 4, 3);
  assert.equal(hasOverlap([...result, spot]), false);
});

test("validates grid items", () => {
  assert.equal(isGridItem({ id: "a", x: 0, y: 0, w: 12, h: 2 }), true);
  assert.equal(isGridItem({ id: "a", x: 1, y: 0, w: 12, h: 2 }), false);
  assert.equal(isGridItem({ id: "a", x: 0.5, y: 0, w: 2, h: 2 }), false);
  assert.equal(isGridItem({ id: "a", x: 0, y: 0, w: 0, h: 2 }), false);
});

test("portrait layout: halves or full rows, reading order kept, no overlap", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 4, h: 6 },
    { id: "b", x: 4, y: 0, w: 4, h: 8 },
    { id: "c", x: 8, y: 0, w: 4, h: 6 },
    { id: "d", x: 0, y: 8, w: 8, h: 5 },
    { id: "e", x: 8, y: 8, w: 4, h: 5 }
  ];
  const result = portraitGrid(items);
  assert.deepEqual(result, [
    { id: "a", x: 0, y: 0, w: 6, h: 6 },
    { id: "b", x: 6, y: 0, w: 6, h: 8 },
    { id: "c", x: 0, y: 6, w: 6, h: 6 },
    { id: "d", x: 0, y: 12, w: 12, h: 5 },
    { id: "e", x: 0, y: 17, w: 6, h: 5 }
  ]);
  assert.equal(hasOverlap(result), false);
  assert.ok(result.every((item) => item.w === 6 || item.w === 12));
});

test("portrait layout never puts a card above the one before it", () => {
  const items = [
    { id: "tall", x: 0, y: 0, w: 4, h: 10 },
    { id: "wide", x: 4, y: 0, w: 8, h: 3 },
    { id: "small", x: 4, y: 3, w: 4, h: 3 }
  ];
  const result = portraitGrid(items);
  assert.deepEqual(result, [
    { id: "tall", x: 0, y: 0, w: 6, h: 10 },
    { id: "wide", x: 0, y: 10, w: 12, h: 3 },
    { id: "small", x: 0, y: 13, w: 6, h: 3 }
  ]);
});

test("portrait layout leaves a full-width layout as it is", () => {
  const items = [
    { id: "a", x: 0, y: 0, w: 12, h: 6 },
    { id: "b", x: 0, y: 6, w: 12, h: 4 }
  ];
  assert.deepEqual(portraitGrid(items), items);
});
