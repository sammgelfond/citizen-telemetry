/**
 * Delamar, the only place of the map that is no globe: the largest asteroid of the Glaciem Ring. The game builds it from
 * hundreds of rocks and has no picture of it, and those alone look like rubble. It is drawn here as the game shows it from
 * afar (pictures on starcitizen.tools, Delamar and Levski): dark blue-grey rock, jagged, with Levski's borehole.
 */

import { onScreen } from "./light.ts";

type Point = readonly [number, number, number];
type Pixels = Uint8ClampedArray<ArrayBuffer>;

const hash = (x: number, y: number, z: number) => {
  let mixed = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1103515245);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967295;
};
const soft = (part: number) => part * part * (3 - 2 * part);

/** Smooth noise in space, around 0: each of its `steps` is finer and weaker. */
function noise(x: number, y: number, z: number, steps: number): number {
  let sum = 0;
  for (let step = 0, size = 0.5; step < steps; step++, size /= 2) {
    const [left, top, back] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [a, b, c] = [soft(x - left), soft(y - top), soft(z - back)];
    const low = (hash(left, top, back) * (1 - a) + hash(left + 1, top, back) * a) * (1 - b) + (hash(left, top + 1, back) * (1 - a) + hash(left + 1, top + 1, back) * a) * b;
    const high = (hash(left, top, back + 1) * (1 - a) + hash(left + 1, top, back + 1) * a) * (1 - b) + (hash(left, top + 1, back + 1) * (1 - a) + hash(left + 1, top + 1, back + 1) * a) * b;
    sum += (low * (1 - c) + high * c - 0.5) * size;
    // Turned at each step: the cubes it is made of never line up.
    [x, y, z] = [1.9 * x + 0.7 * z + 3.1, 2 * y + 0.3 * x + 7.7, 1.9 * z - 0.7 * x + 1.3];
  }
  return sum;
}

const SEED = 52;
/** Its three sizes, how it leans, and how much of half the picture its unit is. */
const LONG: Point = [1.12, 0.94, 0.95];
const LEAN = -0.32;
const FILLS = 0.7;
const ROCK: Point = [0.125, 0.155, 0.195];

/** Levski's borehole: where it faces, and how wide it is. */
const HOLE = { x: 0.34, y: -0.2, z: 0.92, wide: 0.17 };

/** Sharp crests where the noise crosses 0. */
const crests = (x: number, y: number, z: number, steps: number) => 0.12 - Math.abs(noise(x, y, z, steps));

/** In a direction: how far its ground is from its middle, and how light it is. */
function ground(x: number, y: number, z: number): { high: number; tone: number } {
  const crest = crests(x * 2.3 + SEED, y * 2.3, z * 2.3 + 4, 3);
  const grain = crests(x * 7 + 9, y * 7, z * 7 + SEED, 3);
  let high = 1 + noise(x * 1.5 + SEED, y * 1.5, z * 1.5, 2) * 0.75 + crest * 0.75 + grain * 0.28;
  let tone = 0.95 + crest * 1.6 + grain * 1.8;
  const away = Math.acos(Math.min(1, x * HOLE.x + y * HOLE.y + z * HOLE.z)) / HOLE.wide;
  if (away < 1.4) {
    high -= 0.34 * Math.max(0, 1 - away ** 6) - 0.03;
    if (away < 1) tone *= 0.35 + 0.5 * away;
  }
  return { high, tone };
}

/** Its picture, whole. `light`: where it comes from (across, down, towards us). */
export function asteroid(size: number, light: readonly number[]): Pixels {
  const half = size / 2;
  const unit = half * FILLS;
  // Its front, and a little of what is behind its edge.
  const [columns, rows] = [215, 155];
  const wide = columns + 1;
  const points = new Float32Array(wide * (rows + 1) * 3);
  const tones = new Float32Array(wide * (rows + 1));
  for (let row = 0, at = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++, at++) {
      const down = (row / rows) * Math.PI;
      const around = (-0.15 + (column / columns) * 1.3) * Math.PI;
      const [x, y, z] = [Math.sin(down) * Math.cos(around), -Math.cos(down), Math.sin(down) * Math.sin(around)];
      const { high, tone } = ground(x, y, z);
      const [across, below] = [x * high * LONG[0], y * high * LONG[1]];
      points[at * 3] = half + (across * Math.cos(LEAN) - below * Math.sin(LEAN)) * unit;
      points[at * 3 + 1] = half + (across * Math.sin(LEAN) + below * Math.cos(LEAN)) * unit;
      points[at * 3 + 2] = z * high * LONG[2] * unit;
      tones[at] = tone;
    }
  }
  // Its slope at each point, from the points around: no facets.
  const slopes = new Float32Array(points.length);
  for (let row = 0, at = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++, at++) {
      const [left, right] = [(column ? at - 1 : at) * 3, (column < columns ? at + 1 : at) * 3];
      const [up, under] = [(row ? at - wide : at) * 3, (row < rows ? at + wide : at) * 3];
      const [ax, ay, az] = [points[left] - points[right], points[left + 1] - points[right + 1], points[left + 2] - points[right + 2]];
      const [bx, by, bz] = [points[under] - points[up], points[under + 1] - points[up + 1], points[under + 2] - points[up + 2]];
      slopes[at * 3] = ay * bz - az * by;
      slopes[at * 3 + 1] = az * bx - ax * bz;
      slopes[at * 3 + 2] = ax * by - ay * bx;
    }
  }

  // A little more from above and from us than for the planets: its ground shows.
  const from = [light[0], light[1] - 0.15, light[2] + 0.28];
  const [lx, ly, lz] = from.map((one) => one / (Math.hypot(...from) || 1));
  const depth = new Float32Array(size * size).fill(-Infinity);
  const out = new Uint8ClampedArray(size * size * 4);
  const paint = (a: number, b: number, c: number) => {
    const [ax, ay, az] = [points[a * 3], points[a * 3 + 1], points[a * 3 + 2]];
    const [bx, by] = [points[b * 3] - ax, points[b * 3 + 1] - ay];
    const [cx, cy] = [points[c * 3] - ax, points[c * 3 + 1] - ay];
    const area = bx * cy - by * cx;
    if (!area) return;
    const [right, bottom] = [Math.min(size - 1, Math.ceil(ax + Math.max(0, bx, cx))), Math.min(size - 1, Math.ceil(ay + Math.max(0, by, cy)))];
    for (let y = Math.max(0, Math.floor(ay + Math.min(0, by, cy))); y <= bottom; y++) {
      for (let x = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))); x <= right; x++) {
        const [px, py] = [x + 0.5 - ax, y + 0.5 - ay];
        const second = (px * cy - py * cx) / area;
        const third = (bx * py - by * px) / area;
        if (second < 0 || third < 0 || second + third > 1) continue;
        const first = 1 - second - third;
        const near = az * first + points[b * 3 + 2] * second + points[c * 3 + 2] * third;
        const at = y * size + x;
        if (near <= depth[at]) continue;
        depth[at] = near;
        const nx = slopes[a * 3] * first + slopes[b * 3] * second + slopes[c * 3] * third;
        const ny = slopes[a * 3 + 1] * first + slopes[b * 3 + 1] * second + slopes[c * 3 + 1] * third;
        const nz = slopes[a * 3 + 2] * first + slopes[b * 3 + 2] * second + slopes[c * 3 + 2] * third;
        const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        const day = ((x - half) * lx + (y - half) * ly + near * lz) / unit;
        const sun = Math.max(0, (nx * lx + ny * ly + nz * lz) / long) * Math.min(1, Math.max(0, day * 1.6 + 0.5)) * 2.3;
        const tone = tones[a] * first + tones[b] * second + tones[c] * third;
        for (let part = 0; part < 3; part++) {
          const value = ROCK[part] * tone * (sun + 0.008 + part * 0.003);
          out[at * 4 + part] = onScreen(value / (1 + value * 0.35));
        }
      }
    }
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const at = row * wide + column;
      paint(at, at + 1, at + wide);
      paint(at + 1, at + wide + 1, at + wide);
    }
  }

  // Whole inside, thinner at its edge.
  const drawn = (at: number) => (depth[at] > -Infinity ? 1 : 0);
  for (let at = size; at < size * (size - 1); at++) if (drawn(at)) out[at * 4 + 3] = Math.min(1, (drawn(at - 1) + drawn(at + 1) + drawn(at - size) + drawn(at + size)) / 4 + 0.1) * 255;
  return out;
}
