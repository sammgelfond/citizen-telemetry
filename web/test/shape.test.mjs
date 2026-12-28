import assert from "node:assert/strict";
import test from "node:test";
import { HEAD, MAX_TRIANGLES, SHAPE_VERSION, joined, outside, shapeOf, welded } from "../src/ships3d/shape.ts";
import { number } from "./server.mjs";

/** A closed box around the origin, each face with its own points; `turn` its first triangle's number. */
function box(half) {
  const points = [], normals = [], corners = [];
  for (const axis of [0, 1, 2]) for (const way of [-1, 1]) {
    const at = points.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const place = [0, 0, 0], facing = [0, 0, 0];
      place[axis] = way * half[axis];
      place[(axis + 1) % 3] = a * half[(axis + 1) % 3];
      place[(axis + 2) % 3] = b * half[(axis + 2) % 3];
      facing[axis] = way;
      points.push(...place);
      normals.push(...facing);
    }
    corners.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }
  return { points: Float32Array.from(points), normals: Float32Array.from(normals), corners: Uint32Array.from(corners) };
}
/** As MeshoptEncoder.reorderMesh answers: the points in the order the triangles use them. */
const reorder = (corners) => {
  const remap = new Uint32Array(Math.max(...corners) + 1).fill(0xffffffff);
  let used = 0;
  corners.forEach((corner, at) => {
    if (remap[corner] === 0xffffffff) remap[corner] = used++;
    corners[at] = remap[corner];
  });
  return [remap, used];
};
const hull = { middle: [0, 0, 0], half: [2, 1, 4], size: 4 };

test("what is inside a ship is dropped, its outside stays whole", () => {
  const ship = joined([box([2, 1, 4]), box([0.5, 0.5, 0.5])]);
  assert.equal(ship.corners.length / 3, 24);
  const seen = outside(ship, hull, 40, 200);
  assert.equal(seen.length / 3, 12);
  assert.ok(seen.every((corner) => corner < 24), "the points of the hull only");
});

test("points at one place are one, unless they face another way", () => {
  const twice = joined([box([2, 1, 4]), box([2, 1, 4])]);
  const corners = welded(twice, 4);
  assert.equal(new Set(corners).size, 24, "a corner of the box keeps its three sides");
  const flat = { points: new Float32Array(9), normals: new Float32Array(9), corners: Uint32Array.of(0, 1, 2) };
  assert.equal(welded(flat, 1).length, 0, "a triangle without a surface is dropped");
});

test("the file says what it holds, its nose towards +z", () => {
  const file = shapeOf([box([2, 1, 4])], { simplify: () => assert.fail("light enough"), reorder });
  const head = new DataView(file);
  const [points, corners, wide] = [0, 4, 8].map((at) => head.getUint32(at, true));
  assert.deepEqual([points, corners, wide], [24, 36, 2]);
  assert.equal(head.getUint32(28, true), SHAPE_VERSION);
  assert.equal(file.byteLength, HEAD + points * 12 + corners * wide);
  assert.deepEqual([12, 16, 20, 24].map((at) => head.getFloat32(at, true)), [4, 0.5, 0.25, 1]);
  const list = new Uint16Array(file, HEAD + points * 12);
  assert.ok(list.every((corner) => corner < points));
  const places = new Int16Array(file, HEAD, points * 4);
  const facing = new Int8Array(file, HEAD + points * 8, points * 4);
  assert.ok(places.every((value) => Math.abs(value) <= 32767));
  // The first face looks towards -x in the model: a half turn sends it to +x.
  assert.deepEqual([places[0], facing[0]], [16384, 127]);
});

test("a heavy ship is simplified, an empty one has no shape", () => {
  let asked = 0;
  const tools = { simplify: ({ corners }, most) => ((asked = most), corners.slice(0, most * 3)), reorder };
  const file = shapeOf([box([2, 1, 4])], tools, 5);
  assert.equal(asked, 5);
  assert.equal(new DataView(file).getUint32(4, true), 15);
  assert.equal(shapeOf([], tools), null);
  assert.equal(shapeOf([{ points: new Float32Array(9), normals: new Float32Array(9), corners: Uint32Array.of(0, 1, 2) }], tools), null);
});

test("the server takes what is made", () => {
  assert.equal(SHAPE_VERSION, number("ship_images", "SHAPE_VERSION"));
  assert.equal(HEAD, number("ship_images", "SHAPE_HEAD"));
  assert.ok(MAX_TRIANGLES * 3 <= number("ship_images", "MAX_SHAPE_CORNERS"));
});
