/**
 * A ship's model made light, once: FleetYards' has everything the ship has inside, a hologram only needs its outside.
 * Its points are welded, the triangles nobody can see from outside are dropped, the heaviest ships are simplified, and
 * what is left is packed in a file `holo.ts` draws as it is. Data only (Node tests load this file); shapeWorker.ts
 * unpacks the model and gives the two steps that need a library.
 */

/** Same as in ship_images.rs. */
export const SHAPE_VERSION = 1;
export const HEAD = 32;
/** More triangles than this are not worth their weight on a hologram a few hundred pixels wide. */
export const MAX_TRIANGLES = 150_000;

/** Points and normals three by three, triangles by the number of their points. */
export type Mesh = { points: Float32Array; normals: Float32Array; corners: Uint32Array };
export type Tools = {
  /** As many triangles or fewer, close to the same shape. */
  simplify: (mesh: Mesh, triangles: number) => Uint32Array;
  /** Where each point goes for the graphics card to read them in order (0xffffffff: used by nothing); turns `corners` too. */
  reorder: (corners: Uint32Array) => [remap: Uint32Array, used: number];
};

/** Several meshes in one. */
export function joined(parts: readonly Mesh[]): Mesh {
  const total = (of: (mesh: Mesh) => { length: number }) => parts.reduce((sum, part) => sum + of(part).length, 0);
  const points = new Float32Array(total((part) => part.points));
  const normals = new Float32Array(points.length);
  const corners = new Uint32Array(total((part) => part.corners));
  let at = 0;
  let turn = 0;
  for (const part of parts) {
    points.set(part.points, at);
    normals.set(part.normals, at);
    corners.set(part.corners.map((corner) => corner + at / 3), turn);
    at += part.points.length;
    turn += part.corners.length;
  }
  return { points, normals, corners };
}

type Box = { middle: number[]; half: number[]; /** Half its longest side. */ size: number };

function boxOf({ points }: Mesh): Box {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) {
    low[i % 3] = Math.min(low[i % 3], points[i]);
    high[i % 3] = Math.max(high[i % 3], points[i]);
  }
  const half = high.map((value, axis) => (value - low[axis]) / 2);
  return { middle: high.map((value, axis) => (value + low[axis]) / 2), half, size: Math.max(...half) };
}

/** Points at one place that face the same way become one: a hard edge keeps its two sides, a flat face stays flat. */
export function welded({ points, normals, corners }: Mesh, size: number): Uint32Array {
  const step = size / 20_000;
  const known = new Map<string, number>();
  const to = new Uint32Array(points.length / 3);
  for (let i = 0; i < to.length; i++) {
    const [x, y, z] = [i * 3, i * 3 + 1, i * 3 + 2];
    const place = `${Math.round(points[x] / step)},${Math.round(points[y] / step)},${Math.round(points[z] / step)}`;
    const key = `${place},${Math.round(normals[x] * 12)},${Math.round(normals[y] * 12)},${Math.round(normals[z] * 12)}`;
    const same = known.get(key);
    if (same === undefined) known.set(key, i);
    to[i] = same ?? i;
  }
  const kept: number[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [to[corners[i]], to[corners[i + 1]], to[corners[i + 2]]];
    if (a !== b && b !== c && a !== c) kept.push(a, b, c);
  }
  return Uint32Array.from(kept);
}

type Vector = [number, number, number];
const cross = (p: Vector, q: Vector): Vector => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p: Vector): Vector => {
  const length = Math.hypot(...p);
  return [p[0] / length, p[1] / length, p[2] / length];
};

/** Only the triangles seen from at least one of `views` places all around, and those between them. Plain loops: they run on millions of triangles. */
export function outside({ points, corners }: Mesh, { middle }: Box, views = 40, side = 900): Uint32Array {
  const triangles = corners.length / 3;
  // The points in use, side by side: the others are not worth turning forty times.
  const number = new Int32Array(points.length / 3).fill(-1);
  const list = new Uint32Array(corners.length);
  let count = 0;
  for (let i = 0; i < corners.length; i++) {
    if (number[corners[i]] < 0) number[corners[i]] = count++;
    list[i] = number[corners[i]];
  }
  const place = new Float32Array(count * 3);
  for (let i = 0; i < number.length; i++) {
    const at = number[i] * 3;
    if (at >= 0) for (let axis = 0; axis < 3; axis++) place[at + axis] = points[i * 3 + axis] - middle[axis];
  }
  // Whatever way it is turned, the whole ship is in the picture.
  let reach = 0;
  for (let at = 0; at < place.length; at += 3) reach = Math.max(reach, place[at] ** 2 + place[at + 1] ** 2 + place[at + 2] ** 2);
  const hit = new Uint8Array(triangles);
  const depth = new Float32Array(side * side);
  const who = new Int32Array(side * side);
  const sx = new Float32Array(count);
  const sy = new Float32Array(count);
  const sz = new Float32Array(count);
  const scale = (side - 4) / (2 * Math.sqrt(reach));
  const centre = side / 2;
  for (let view = 0; view < views; view++) {
    // Spread evenly on a ball around the ship.
    const height = 1 - (2 * (view + 0.5)) / views;
    const ring = Math.sqrt(1 - height * height);
    const from: Vector = [ring * Math.cos(view * 2.39996), height, ring * Math.sin(view * 2.39996)];
    const right = unit(cross(Math.abs(from[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], from));
    const up = cross(from, right);
    const r0 = right[0] * scale, r1 = right[1] * scale, r2 = right[2] * scale;
    const u0 = up[0] * scale, u1 = up[1] * scale, u2 = up[2] * scale;
    const f0 = from[0], f1 = from[1], f2 = from[2];
    depth.fill(-Infinity);
    who.fill(-1);
    for (let i = 0, at = 0; i < count; i++, at += 3) {
      const x = place[at];
      const y = place[at + 1];
      const z = place[at + 2];
      sx[i] = x * r0 + y * r1 + z * r2 + centre;
      sy[i] = x * u0 + y * u1 + z * u2 + centre;
      sz[i] = x * f0 + y * f1 + z * f2;
    }
    for (let t = 0, at = 0; t < triangles; t++, at += 3) {
      const a = list[at], b = list[at + 1], c = list[at + 2];
      const x0 = sx[a], x1 = sx[b], x2 = sx[c];
      const y0 = sy[a], y1 = sy[b], y2 = sy[c];
      const z0 = sz[a], z1 = sz[b], z2 = sz[c];
      // Smaller than a pixel: its middle only.
      const pixel = (((y0 + y1 + y2) / 3) | 0) * side + (((x0 + x1 + x2) / 3) | 0);
      const z = (z0 + z1 + z2) / 3;
      if (z > depth[pixel]) {
        depth[pixel] = z;
        who[pixel] = t;
      }
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (area > -0.05 && area < 0.05) continue;
      const left = Math.ceil((x0 < x1 ? (x0 < x2 ? x0 : x2) : x1 < x2 ? x1 : x2) - 0.5);
      const end = Math.floor((x0 > x1 ? (x0 > x2 ? x0 : x2) : x1 > x2 ? x1 : x2) - 0.5);
      if (left > end) continue;
      const top = Math.ceil((y0 < y1 ? (y0 < y2 ? y0 : y2) : y1 < y2 ? y1 : y2) - 0.5);
      const bottom = Math.floor((y0 > y1 ? (y0 > y2 ? y0 : y2) : y1 > y2 ? y1 : y2) - 0.5);
      for (let y = top; y <= bottom; y++) {
        const py = y + 0.5 - y0;
        for (let x = left; x <= end; x++) {
          const px = x + 0.5 - x0;
          const l1 = (px * (y2 - y0) - (x2 - x0) * py) / area;
          const l2 = ((x1 - x0) * py - px * (y1 - y0)) / area;
          if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
          const deep = z0 + l1 * (z1 - z0) + l2 * (z2 - z0);
          if (deep > depth[y * side + x]) {
            depth[y * side + x] = deep;
            who[y * side + x] = t;
          }
        }
      }
    }
    for (let i = 0; i < who.length; i++) if (who[i] >= 0) hit[who[i]] = 1;
  }
  const near = new Uint8Array(count);
  for (let i = 0; i < list.length; i++) if (hit[(i / 3) | 0]) near[list[i]] = 1;
  const kept: number[] = [];
  for (let t = 0, at = 0; t < triangles; t++, at += 3) {
    if (hit[t] || (near[list[at]] && near[list[at + 1]] && near[list[at + 2]])) kept.push(corners[at], corners[at + 1], corners[at + 2]);
  }
  return Uint32Array.from(kept);
}

/** The file: 32 bytes that say what follows, then the points, their normals and the triangles. The nose is towards +z. */
export function packed({ points, normals, corners }: Mesh, { middle, half, size }: Box, reorder: Tools["reorder"]): ArrayBuffer {
  const turned = corners.slice();
  const [remap, count] = reorder(turned);
  const wide = count > 0xffff ? 4 : 2;
  const file = new ArrayBuffer(HEAD + count * 12 + turned.length * wide);
  const head = new DataView(file);
  head.setUint32(0, count, true);
  head.setUint32(4, turned.length, true);
  head.setUint32(8, wide, true);
  head.setFloat32(12, size, true);
  half.forEach((value, axis) => head.setFloat32(16 + axis * 4, value / size, true));
  head.setUint32(28, SHAPE_VERSION, true);
  const places = new Int16Array(file, HEAD, count * 4);
  const facing = new Int8Array(file, HEAD + count * 8, count * 4);
  for (let from = 0; from < remap.length; from++) {
    const to = remap[from];
    if (to === 0xffffffff) continue;
    for (let axis = 0; axis < 3; axis++) {
      const way = axis === 1 ? 1 : -1;
      places[to * 4 + axis] = Math.round(((points[from * 3 + axis] - middle[axis]) / size) * way * 32767);
      facing[to * 4 + axis] = Math.round(normals[from * 3 + axis] * way * 127);
    }
  }
  const list = wide === 4 ? new Uint32Array(file, HEAD + count * 12) : new Uint16Array(file, HEAD + count * 12);
  list.set(turned);
  return file;
}

/** The light file of a model; null when nothing is left of it. */
export function shapeOf(parts: readonly Mesh[], { simplify, reorder }: Tools, most = MAX_TRIANGLES): ArrayBuffer | null {
  const mesh = joined(parts);
  if (mesh.corners.length < 3) return null;
  const box = boxOf(mesh);
  if (!(box.size > 0)) return null;
  mesh.corners = welded(mesh, box.size);
  mesh.corners = outside(mesh, box);
  if (mesh.corners.length > most * 3) mesh.corners = simplify(mesh, most);
  return mesh.corners.length ? packed(mesh, box, reorder) : null;
}
