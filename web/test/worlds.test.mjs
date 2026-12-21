import assert from "node:assert/strict";
import test from "node:test";

import { DELAMAR } from "../src/delamar.ts";
import { SYSTEMS } from "../src/partyMap.ts";
import { globe, hasLook, rock, shape, station, stationLook, unpacked } from "../src/worlds.ts";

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

test("a globe is round, north up", () => {
  // White above the equator, black below.
  const pixels = new Uint8Array(64 * 32 * 3).fill(255, 0, 64 * 16 * 3);
  const out = globe({ width: 64, pixels }, 32);
  const at = (x, y) => [...out.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
  assert.deepEqual([at(0, 0)[3], at(31, 31)[3]], [0, 0]);
  assert.deepEqual([at(16, 6), at(16, 26)], [[255, 255, 255, 255], [0, 0, 0, 255]]);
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

test("a rock is read and drawn, a broken one refused", () => {
  const read = shape(made());
  assert.deepEqual([...read.points.slice(0, 6)], [-1000, 0, -1000, 1000, 0, -1000]);
  assert.deepEqual([...read.corners], [0, 1, 2, 0, 2, 3]);
  const out = rock([read, read, read], 64, { x: 1, y: -1 });
  const seen = Array.from({ length: 64 * 64 }, (_, index) => out[index * 4 + 3]);
  assert.ok(seen.some((one) => one === 255));
  // Whole: nothing of it past the picture's edges.
  for (let at = 0; at < 64; at++) for (const index of [at, 63 * 64 + at, at * 64, at * 64 + 63]) assert.equal(seen[index], 0);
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

test("Delamar's rocks are all of a known shape", () => {
  for (const rock of DELAMAR) assert.ok(rock.length === 13 && [0, 1, 2].includes(rock[0]) && rock.every(Number.isFinite));
});
