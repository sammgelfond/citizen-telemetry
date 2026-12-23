import assert from "node:assert/strict";
import test from "node:test";

import { asteroid } from "../src/asteroid.ts";
import { SYSTEMS } from "../src/partyMap.ts";
import { ball, BALL, hasLook, shape, station, stationLook, unpacked } from "../src/worlds.ts";

test("every planet and moon of the map has its picture", () => {
  for (const body of SYSTEMS.flatMap((system) => system.bodies)) for (const { name } of [body, ...body.moons]) assert.ok(hasLook(name), name);
  assert.ok(!hasLook("Made-up"));
});

test("a picture in blocks is unpacked, a broken one refused", () => {
  // 8 x 4: a red block, then one of its four colours a row, from red to blue.
  const red = [0x00, 0xf8];
  const blue = [0x1f, 0x00];
  const { width, pixels } = unpacked(new Uint8Array([...red, ...blue, 0, 0, 0, 0, ...red, ...blue, 0x00, 0x55, 0xaa, 0xff]));
  assert.equal(width, 8);
  const at = (x, y) => [...pixels.slice((y * 8 + x) * 3, (y * 8 + x) * 3 + 3)];
  assert.deepEqual([at(0, 0), at(3, 3), at(4, 0), at(4, 1), at(4, 2), at(4, 3)], [[255, 0, 0], [255, 0, 0], [255, 0, 0], [0, 0, 255], [170, 0, 85], [85, 0, 170]]);
  for (const size of [0, 5, 24, 1000]) assert.equal(unpacked(new Uint8Array(size)), null);
});

test("a planet is a ball, north up, lit from its star, with its air around it", () => {
  // White above the equator, black below.
  const pixels = new Uint8Array(64 * 32 * 3).fill(255, 0, 64 * 16 * 3);
  const paint = (more) => {
    const out = ball({ width: 64, pixels }, 64, { light: [-1, 0, 0.3], ...more });
    return (x, y) => [...out.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];
  };
  const [bare, aired] = [paint({}), paint({ air: "#88aaff" })];
  assert.deepEqual([bare(0, 0)[3], bare(63, 63)[3], aired(0, 0)[3]], [0, 0, 0]);
  const edge = Math.ceil(32 - 32 * BALL);
  assert.equal(bare(edge - 2, 32)[3], 0);
  assert.equal(bare(edge + 2, 32)[3], 255);
  assert.ok(aired(edge - 2, 32)[3] > 0 && aired(65 - edge, 32)[3] < aired(edge - 2, 32)[3], "its air shows on the lit side");
  assert.ok(bare(20, 16)[0] > 150 && bare(20, 50)[0] < 90, "north up");
  assert.ok(bare(16, 20)[0] > bare(48, 20)[0] + 80, "its night side");
});

test("a dark planet is lit more than a light one", () => {
  const middle = (value) => ball({ width: 64, pixels: new Uint8Array(64 * 32 * 3).fill(value) }, 32, { light: [0, 0, 1] })[(16 * 32 + 16) * 4] / value;
  assert.ok(middle(60) > middle(200));
});

/** A made-up shape in the game's format: a square, 2000 m wide. */
function made() {
  const data = new Uint8Array(0x60 + 8 + 16 + 8 + 4 * 16);
  const view = new DataView(data.buffer);
  view.setUint32(0, 0x6f766923, true);
  view.setUint32(0x38, 4, true);
  view.setUint32(0x3c, 6, true);
  [-1000, -1000, -1000, 1000, 1000, 1000].forEach((value, index) => view.setFloat32(0x48 + index * 4, value, true));
  view.setUint32(0x60, 0xeecdc168, true);
  view.setUint32(0x64, 2, true);
  [0, 1, 2, 0, 2, 3].forEach((value, index) => view.setUint16(0x68 + index * 2, value, true));
  view.setUint32(0x78, 0xb3a70d5e, true);
  view.setUint32(0x7c, 16, true);
  [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]].forEach((point, index) => point.forEach((value, axis) => view.setInt16(0x80 + index * 16 + axis * 2, value * 32767, true)));
  return data;
}

test("a shape is read, a broken one refused", () => {
  const read = shape(made());
  assert.deepEqual([...read.points.slice(0, 6)], [-1000, 0, -1000, 1000, 0, -1000]);
  assert.deepEqual([...read.corners], [0, 1, 2, 0, 2, 3]);
  for (const broken of [new Uint8Array(0), new Uint8Array(200), made().slice(0, 130)]) assert.equal(shape(broken), null);
  const wild = made();
  wild[0x68] = 9;
  assert.equal(shape(wild), null, "a corner that is not there");
});

test("every station has a shape, whole in its picture", () => {
  const looks = new Set(SYSTEMS.flatMap((system) => system.stops.map((stop) => stationLook(stop.name))));
  assert.equal(looks.size, 9);
  assert.deepEqual(["HUR-L1 Green Glade Station", "Grim HEX", "People's Service Station Delta", "Made-up"].map(stationLook), ["station_ring", "station_grimhex", "station_cluster", "station_cluster"]);
  const out = station(shape(made()), 32, [200, 200, 200]);
  const seen = Array.from({ length: 32 * 32 }, (_, index) => out[index * 4 + 3]);
  assert.ok(seen.some((one) => one === 255));
  for (let at = 0; at < 32; at++) for (const index of [at, 31 * 32 + at, at * 32, at * 32 + 31]) assert.equal(seen[index], 0);
});

test("Delamar is one asteroid, whole in its picture, lit from its star, always the same", () => {
  const [size, light] = [96, [0.64, -0.22, 0.06]];
  const out = asteroid(size, light);
  assert.deepEqual(asteroid(size, light), out);
  const at = (x, y) => out.slice((y * size + x) * 4, (y * size + x) * 4 + 4);
  for (let edge = 0; edge < size; edge++) for (const [x, y] of [[edge, 0], [edge, size - 1], [0, edge], [size - 1, edge]]) assert.equal(at(x, y)[3], 0);
  // No hole in it, longer than high, brighter on the star's side.
  const rows = Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => at(x, y)[3] > 0));
  // Its edge is jagged: all that is empty is outside, reached from a corner.
  const outside = new Set([0]);
  for (const spot of outside) {
    const [x, y] = [spot % size, Math.floor(spot / size)];
    for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (rows[j]?.[i] === false) outside.add(j * size + i);
  }
  assert.equal(outside.size, rows.flat().filter((rock) => !rock).length);
  const long = Math.max(...rows.map((row) => row.lastIndexOf(true) - row.indexOf(true)));
  assert.ok(long > rows.filter((row) => row.includes(true)).length);
  assert.ok(at(76, 48)[0] > at(16, 60)[0] + 40);
});
