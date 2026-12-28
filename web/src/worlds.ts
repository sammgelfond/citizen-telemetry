/**
 * The planets and moons of WHERE EVERYONE IS as the game shows them: its own star map's pictures, read by the app in the
 * player's game (`worlds.rs`), painted here once on balls in the star's light. Delamar is no globe: `asteroid.ts` draws it.
 * Stations are that star map's small shapes: many share one, as in the game.
 */

import { asteroid } from "./asteroid.ts";
import { LINEAR, onScreen } from "./light.ts";

/** Its picture's name in `worlds.rs`. */
const LOOKS: Record<string, string> = {
  "Nyx I": "nyx_1",
  "Pyro I": "pyro_1", Monox: "pyro_2", Bloom: "pyro_3", "Pyro IV": "pyro_4", "Pyro V": "pyro_5", Terminus: "pyro_6",
  Ignis: "pyro_5a", Vatra: "pyro_5b", Adir: "pyro_5c", Fairo: "pyro_5d", Fuego: "pyro_5e", Vuur: "pyro_5f",
  Hurston: "stanton_1_hurston", Arial: "stanton_1a_hurston_arial", Aberdeen: "stanton_1b_hurston_aberdeen", Magda: "stanton_1c_hurston_magda", Ita: "stanton_1d_hurston_ita",
  Crusader: "stanton_2_crusader", Cellin: "stanton_2a_crusader_cellin", Daymar: "stanton_2b_crusader_daymar", Yela: "stanton_2c_crusader_yela",
  ArcCorp: "stanton_3_arccorp", Lyria: "stanton_3a_arccorp_lyria", Wala: "stanton_3b_arccorp_wala",
  microTech: "stanton_4_microtech", Calliope: "stanton_4a_microtech_calliope", Clio: "stanton_4b_microtech_clio", Euterpe: "stanton_4c_microtech_euterpe"
};
/** The planet or moon Game.log calls "nyx1" or "stanton2c". */
export const worldNamed = (code: string): string | null => Object.keys(LOOKS).find((name) => LOOKS[name].split("_").slice(0, 2).join("") === code) ?? null;
/** Not a globe. */
export const ROCK = "Delamar";

/** The game's shape for each station of the map; an asteroid cluster for the rest (Wikelo, the Keeger Belt's). */
const STATIONS: Record<string, readonly string[]> = {
  small: ["Checkmate", "Starlight Service Station", "Patch City", "Gaslight", "Rod's Fuel 'N Supplies", "Rat's Nest", "Endgame", "Dudley & Daughters", "Megumi Refueling", "Orbituary", "Ruin Station", "Seraphim Station"],
  ring_spike: ["HUR-L4", "ARC-L1", "MIC-L4", "CRU-L1", "Port Tressler", "Everus Harbor"],
  hub_spike: ["HUR-L5", "MIC-L1", "MIC-L2", "MIC-L5", "ARC-L2", "ARC-L4", "ARC-L5"],
  ring: ["HUR-L1", "HUR-L2", "Baijini Point"],
  lateral: ["HUR-L3", "ARC-L3", "MIC-L3", "CRU-L4", "CRU-L5"],
  grimhex: ["Grim HEX"],
  covalex: ["Covalex Shipping Hub Gundo"],
  kareah: ["Security Post Kareah"]
};
const STATION = "station_";
export const stationLook = (name: string) => `${STATION}${Object.keys(STATIONS).find((shape) => STATIONS[shape].some((one) => name === one || name.startsWith(`${one} `))) ?? "cluster"}`;

export const hasLook = (name: string) => name === ROCK || name in LOOKS || name.startsWith(STATION);

type Pixels = Uint8ClampedArray<ArrayBuffer>;

/** A picture in blocks of 4 x 4 (BC1), twice as wide as high. Null when its size is not one. */
export function unpacked(data: Uint8Array): { width: number; pixels: Uint8Array } | null {
  const width = 2 * Math.sqrt(data.length);
  if (width < 8 || !Number.isInteger(Math.log2(width))) return null;
  const pixels = new Uint8Array((width * width * 3) / 2);
  const palette = new Uint8Array(12);
  for (let block = 0, from = 0; from < data.length; block++, from += 8) {
    const first = data[from] | (data[from + 1] << 8);
    const second = data[from + 2] | (data[from + 3] << 8);
    for (const [index, colour] of [first, second].entries()) {
      palette[index * 3] = ((colour >> 11) * 255) / 31;
      palette[index * 3 + 1] = (((colour >> 5) & 63) * 255) / 63;
      palette[index * 3 + 2] = ((colour & 31) * 255) / 31;
    }
    for (let part = 0; part < 3; part++) {
      const [a, b] = [palette[part], palette[3 + part]];
      palette[6 + part] = first > second ? (2 * a + b) / 3 : (a + b) / 2;
      palette[9 + part] = first > second ? (a + 2 * b) / 3 : 0;
    }
    const left = (block % (width / 4)) * 4;
    const top = Math.floor(block / (width / 4)) * 4;
    for (let y = 0; y < 4; y++) {
      const row = data[from + 4 + y];
      for (let x = 0; x < 4; x++) {
        const colour = ((row >> (2 * x)) & 3) * 3;
        const to = ((top + y) * width + left + x) * 3;
        for (let part = 0; part < 3; part++) pixels[to + part] = palette[colour + part];
      }
    }
  }
  return { width, pixels };
}

/** How much of its picture a ball fills: the rest is for its air. */
export const BALL = 0.84;
/** Turned to show another side than the others: the face of Hurston is plain from the front. */
const TURNED: Record<string, number> = { Hurston: 215 };
const TILTED = (16 * Math.PI) / 180;
/**
 * `light`: where it comes from (across, down, towards us). `air`: its colour. `gas`: no ground, so no relief. `turn`: in
 * degrees. `fine`: drawn large, its slopes are read between the points of the map too, or the ground looks like stairs.
 */
export type Ball = { light: readonly number[]; air?: string; gas?: boolean; turn?: number; fine?: boolean };

/** That map of a planet, on a ball in the star's light: its ground in relief, its night side, the air around it. */
export function ball({ width, pixels }: { width: number; pixels: Uint8Array }, size: number, { light, air, gas = false, turn = 40, fine = false }: Ball): Pixels {
  const out = new Uint8ClampedArray(size * size * 4);
  const height = width / 2;
  // How light its ground is: the slopes are read in it.
  const bright = new Float32Array(width * height);
  let whole = 0;
  for (let at = 0, from = 0; at < bright.length; at++, from += 3) {
    const one = LINEAR[pixels[from]] * 0.3 + LINEAR[pixels[from + 1]] * 0.59 + LINEAR[pixels[from + 2]] * 0.11;
    whole += one;
    bright[at] = Math.sqrt(one);
  }
  const ground = gas ? bright : softened(bright, width, height);
  // A dark planet is lit more: all of them can be told apart.
  const lamp = Math.min(2.6, Math.max(1.35, 1.35 * (0.49 / Math.max(0.001, whole / bright.length)) ** 0.35)) * 1.55;
  const long = Math.hypot(...light) || 1;
  const [lx, ly, lz] = light.map((one) => one / long);
  const sky = air ? [1, 3, 5].map((at) => LINEAR[parseInt(air.slice(at, at + 2), 16)]) : [0, 0, 0];
  const [cos, sin] = [Math.cos(TILTED), Math.sin(TILTED)];
  const half = size / 2;
  const radius = half * BALL;
  const smooth = (part: number) => part * part * (3 - 2 * part);
  const between = (column: number, line: number): number => {
    const [left, over] = [Math.floor(column), Math.floor(line)];
    const [across, down] = [smooth(column - left), smooth(line - over)];
    const upper = Math.max(0, Math.min(height - 1, over)) * width;
    const lower = Math.max(0, Math.min(height - 1, over + 1)) * width;
    const from = ((left % width) + width) % width;
    const to = (from + 1) % width;
    return (ground[upper + from] * (1 - across) + ground[upper + to] * across) * (1 - down) + (ground[lower + from] * (1 - across) + ground[lower + to] * across) * down;
  };
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5 - half) / radius;
      const y = (j + 0.5 - half) / radius;
      const far = Math.sqrt(x * x + y * y);
      const to = (j * size + i) * 4;
      if (far >= 1) {
        if (!air || far > 1 / BALL) continue;
        // The air past its edge, on the lit side, gone before the picture ends.
        const side = (x * lx + y * ly) / far;
        const thick = Math.min(1, Math.exp(-(far - 1) * 26) * Math.max(0, 0.25 + 0.75 * side) * 0.8 * Math.min(1, (1 / BALL - far) * 12));
        if (thick <= 0.003) continue;
        for (let part = 0; part < 3; part++) out[to + part] = onScreen(sky[part] * 1.5);
        out[to + 3] = thick * 255;
        continue;
      }
      const z = Math.sqrt(1 - far * far);
      // Its own axis leans.
      const across = x * cos + y * sin;
      const u = Math.atan2(across, z) / (2 * Math.PI) + turn / 360;
      const v = Math.asin(Math.max(-1, Math.min(1, y * cos - x * sin))) / Math.PI + 0.5;
      const column = (u - Math.floor(u)) * width - 0.5;
      const line = Math.min(height - 1.01, Math.max(0, v * height - 0.5));
      const left = Math.floor(column);
      const top = Math.floor(line);
      let nx = x;
      let ny = y;
      let nz = z;
      if (!gas) {
        const row = Math.round(line) * width;
        const middle = Math.round(column) + width;
        const east = fine
          ? (between(column + 1.6, line) - between(column - 1.6, line)) * 1.8
          : (ground[row + ((middle + 2) % width)] - ground[row + ((middle - 2) % width)]) * 1.5;
        const south = fine
          ? (between(column, line + 1.6) - between(column, line - 1.6)) * 1.8
          : (ground[Math.min(height - 1, top + 2) * width + (middle % width)] - ground[Math.max(0, top - 2) * width + (middle % width)]) * 1.5;
        const flat = Math.sqrt(z * z + across * across) || 1;
        nx -= (east * z * cos) / flat - sin * south;
        ny -= (east * z * sin) / flat + cos * south;
        nz += (east * across) / flat;
        const slope = Math.sqrt(nx * nx + ny * ny + nz * nz);
        nx /= slope;
        ny /= slope;
        nz /= slope;
      }
      const day = x * lx + y * ly + z * lz;
      const facing = Math.max(0, nx * lx + ny * ly + nz * lz);
      const lit = facing * Math.min(1, Math.max(0, day * 5 + 0.5)) * lamp + (fine ? 0.004 : 0.018);
      const shine = day > 0 ? Math.max(0, 2 * facing * nz - lz) ** 28 * (gas ? 0.05 : 0.16) : 0;
      const dusk = air ? Math.exp(-((day - 0.06) ** 2) / 0.012) * 0.05 : 0;
      const rim = air ? (1 - z) ** 2.6 * Math.max(0, day + 0.22) * 1.25 : 0;
      // Between the four points of the picture around it.
      const [right, low] = [column - left, line - top];
      const [a, b] = [(top * width + ((left + width) % width)) * 3, (top * width + ((left + 1) % width)) * 3];
      const under = width * 3;
      for (let part = 0; part < 3; part++) {
        const upper = LINEAR[pixels[a + part]] * (1 - right) + LINEAR[pixels[b + part]] * right;
        const lower = LINEAR[pixels[a + under + part]] * (1 - right) + LINEAR[pixels[b + under + part]] * right;
        const value = (upper * (1 - low) + lower * low) * lit + shine + dusk * DUSK[part] + sky[part] * rim;
        out[to + part] = onScreen(value / (1 + value * 0.35));
      }
      out[to + 3] = air ? 255 : 255 * Math.min(1, (1 - far) * radius + 0.5);
    }
  }
  return out;
}

const DUSK = [1, 0.42, 0.16];

/** Each point with its eight neighbours, around the planet: across, then down. */
function softened(from: Float32Array, width: number, height: number): Float32Array {
  const rows = new Float32Array(from.length);
  const out = new Float32Array(from.length);
  for (let start = 0; start < from.length; start += width) {
    for (let x = 0; x < width; x++) rows[start + x] = from[start + (x ? x - 1 : width - 1)] + from[start + x] + from[start + (x + 1 < width ? x + 1 : 0)];
  }
  for (let y = 0; y < height; y++) {
    const [up, here, down] = [Math.max(0, y - 1) * width, y * width, Math.min(height - 1, y + 1) * width];
    for (let x = 0; x < width; x++) out[here + x] = (rows[up + x] + rows[here + x] + rows[down + x]) / 9;
  }
  return out;
}

export type Shape = { points: Float32Array; corners: Uint16Array };
const CORNERS = 0xeecdc168;
const POINTS = 0xb3a70d5e;

/** A shape in the game's own format (`.cgfm`). Null when it is not one. */
export function shape(data: Uint8Array): Shape | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.length < 0x60 || view.getUint32(0, true) !== 0x6f766923) return null; // "#ivo"
  const [count, corners] = [view.getUint32(0x38, true), view.getUint32(0x3c, true)];
  let at = 0x60;
  while (at + 8 <= data.length && view.getUint32(at, true) !== CORNERS) at += 4;
  const points = (at + 8 + corners * 2 + 7) & ~7;
  if (points + 8 + count * 16 > data.length || view.getUint32(at + 4, true) !== 2 || view.getUint32(points, true) !== POINTS) return null;
  const read = { points: new Float32Array(count * 3), corners: new Uint16Array(corners - (corners % 3)) };
  for (let index = 0; index < read.corners.length; index++) {
    read.corners[index] = view.getUint16(at + 8 + index * 2, true);
    if (read.corners[index] >= count) return null;
  }
  for (let axis = 0; axis < 3; axis++) {
    const [low, high] = [view.getFloat32(0x48 + axis * 4, true), view.getFloat32(0x54 + axis * 4, true)];
    for (let index = 0; index < count; index++) {
      read.points[index * 3 + axis] = (low + high) / 2 + ((view.getInt16(points + 8 + index * 16 + axis * 2, true) / 32767) * (high - low)) / 2;
    }
  }
  return read;
}

type Light = { x: number; y: number };
/** `reach`: half of the picture's side, in the shapes' unit. `turn`, `above`: from where it is seen, in degrees. */
type Look = { size: number; light: Light; reach: number; turn: number; above: number; colour: readonly number[] };

/** A station, whole in its picture. Drawn larger, then made smaller: its arms are thin. */
export function station(one: Shape, size: number, colour: readonly number[], turn = 120, above = 30): Pixels {
  // Turned first, so its middle on the picture is the picture's.
  const [around, over] = [(turn * Math.PI) / 180, (above * Math.PI) / 180];
  const seen = [
    [Math.cos(around), Math.sin(around), 0],
    [Math.sin(around) * Math.cos(over), -Math.cos(around) * Math.cos(over), Math.sin(over)],
    [-Math.sin(around) * Math.sin(over), Math.cos(around) * Math.sin(over), Math.cos(over)]
  ];
  const [across, , high] = seen.map(([x, y, z]) => {
    let [low, top] = [Infinity, -Infinity];
    for (let index = 0; index < one.points.length; index += 3) {
      const value = x * one.points[index] + y * one.points[index + 1] + z * one.points[index + 2];
      [low, top] = [Math.min(low, value), Math.max(top, value)];
    }
    return top - low;
  });
  const reach = (Math.max(across, high) / 2) * 1.1;
  // Already turned: seen from the front.
  const large = solid([[0, ...seen[0], ...seen[1].map((value) => -value), ...seen[2], 0, 0, 0]], [one], { size: size * 3, light: { x: -1, y: -1 }, reach, turn: 0, above: 0, colour });
  const out = new Uint8ClampedArray(size * size * 4);
  for (let at = 0; at < size * size; at++) {
    const sum = [0, 0, 0, 0];
    for (let part = 0; part < 9; part++) {
      const from = ((Math.floor(at / size) * 3 + Math.floor(part / 3)) * size * 3 + (at % size) * 3 + (part % 3)) * 4;
      if (large[from + 3]) for (let index = 0; index < 4; index++) sum[index] += large[from + index];
    }
    const filled = sum[3] / 255;
    for (let index = 0; index < 3; index++) out[at * 4 + index] = filled ? sum[index] / filled : 0;
    out[at * 4 + 3] = sum[3] / 9;
  }
  return out;
}

/** Shapes put together: which one, how it is turned and sized (3 x 3), its middle. */
function solid(pieces: readonly (readonly number[])[], shapes: Shape[], { size, light, reach, turn, above, colour }: Look): Pixels {
  const out = new Uint8ClampedArray(size * size * 4);
  const depth = new Float32Array(size * size).fill(-Infinity);
  const far = Math.hypot(light.x, light.y, 0) || 1;
  const sun = [(light.x / far) * 0.82, (-light.y / far) * 0.82, 0.57];
  const [around, over] = [(turn * Math.PI) / 180, (above * Math.PI) / 180];
  const [cosTurn, sinTurn, cosAbove, sinAbove] = [Math.cos(around), Math.sin(around), Math.cos(over), Math.sin(over)];
  for (const [kind, ...numbers] of pieces) {
    const { points, corners } = shapes[kind];
    const turned = new Float32Array(points.length);
    const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let index = 0; index < points.length; index += 3) {
      for (let axis = 0; axis < 3; axis++) {
        const value = numbers[axis * 3] * points[index] + numbers[axis * 3 + 1] * points[index + 1] + numbers[axis * 3 + 2] * points[index + 2];
        turned[index + axis] = value;
        low[axis] = Math.min(low[axis], value);
        high[axis] = Math.max(high[axis], value);
      }
    }
    // To its place, then as seen: right, up, towards us.
    for (let index = 0; index < turned.length; index += 3) {
      const [x, y, z] = [0, 1, 2].map((axis) => turned[index + axis] - (low[axis] + high[axis]) / 2 + numbers[9 + axis]);
      const back = y * cosTurn - x * sinTurn;
      turned[index] = ((x * cosTurn + y * sinTurn) / reach + 1) * (size / 2);
      turned[index + 1] = (1 - (back * sinAbove + z * cosAbove) / reach) * (size / 2);
      turned[index + 2] = ((z * sinAbove - back * cosAbove) / reach) * (size / 2);
    }
    for (let index = 0; index < corners.length; index += 3) {
      const [a, b, c] = [corners[index] * 3, corners[index + 1] * 3, corners[index + 2] * 3];
      const [ax, ay, az] = [turned[a], turned[a + 1], turned[a + 2]];
      const [bx, by, bz] = [turned[b] - ax, turned[b + 1] - ay, turned[b + 2] - az];
      const [cx, cy, cz] = [turned[c] - ax, turned[c + 1] - ay, turned[c + 2] - az];
      const area = bx * cy - by * cx;
      if (!area) continue;
      // Its slope; the picture's y goes down.
      let [nx, ny, nz] = [by * cz - bz * cy, -(bz * cx - bx * cz), area];
      const long = Math.hypot(nx, ny, nz) * Math.sign(nz);
      [nx, ny, nz] = [nx / long, ny / long, nz / long];
      const lit = 0.1 + 0.95 * Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
      const right = Math.min(size - 1, Math.ceil(ax + Math.max(0, bx, cx)));
      const bottom = Math.min(size - 1, Math.ceil(ay + Math.max(0, by, cy)));
      for (let y = Math.max(0, Math.floor(ay + Math.min(0, by, cy))); y <= bottom; y++) {
        for (let x = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))); x <= right; x++) {
          const [px, py] = [x + 0.5 - ax, y + 0.5 - ay];
          const second = (px * cy - py * cx) / area;
          const third = (bx * py - by * px) / area;
          if (second < 0 || third < 0 || second + third > 1) continue;
          const near = az + second * bz + third * cz;
          const at = y * size + x;
          if (near <= depth[at]) continue;
          depth[at] = near;
          for (let part = 0; part < 3; part++) out[at * 4 + part] = colour[part] * lit;
          out[at * 4 + 3] = 255;
        }
      }
    }
  }
  return out;
}

const drawn = new Map<string, Promise<string | null>>();

async function file(name: string): Promise<Uint8Array | null> {
  const answer = await fetch(`/api/social/world/${name}`);
  return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
}

const STEEL = [205, 210, 216];
const STONE = [196, 186, 170];

/** Its picture. Also called in a thread of its own (dashboards/planetWorker.ts), which has no page. */
export async function draw(name: string, size: number, lit: Ball): Promise<Blob | null> {
  let pixels: Pixels;
  if (name === ROCK) {
    pixels = asteroid(size, lit.light);
  } else if (name.startsWith(STATION)) {
    const data = await file(name);
    const one = data && shape(data);
    if (!one) return null;
    pixels = station(one, size, name.endsWith("cluster") ? STONE : STEEL);
  } else {
    const data = await file(LOOKS[name]);
    const map = data && unpacked(data);
    if (!map) return null;
    // One at a time: the page stays quick while they are painted.
    await new Promise((done) => setTimeout(done));
    pixels = ball(map, size, { turn: TURNED[name], ...lit });
  }
  const data = new ImageData(pixels, size, size);
  if (typeof document === "undefined") {
    const canvas = new OffscreenCanvas(size, size);
    canvas.getContext("2d")?.putImageData(data, 0, 0);
    return canvas.convertToBlob();
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")?.putImageData(data, 0, 0);
  return new Promise<Blob | null>((done) => canvas.toBlob(done));
}

/** Its picture's address, drawn the first time only. Null without the game: the map then keeps its plain colour. */
export function look(name: string, size: number, lit: Ball): Promise<string | null> {
  let found = drawn.get(name);
  if (!found) {
    found = draw(name, size, lit)
      .then((picture) => picture && URL.createObjectURL(picture))
      .catch(() => null);
    drawn.set(name, found);
    void found.then((picture) => {
      if (!picture) drawn.delete(name);
    });
  }
  return found;
}
