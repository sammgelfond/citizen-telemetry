/** The sky behind the map: clouds of light in the system's colour, painted once for each system. */

import type { StarSystem } from "./partyMap";

/** What the sky covers, in the map's units: more than the map, for cards wider or taller than it. */
export const SKY = { x: -350, y: -200, width: 1200, height: 820 };
const WIDTH = 480;
const HEIGHT = 328;

/** Smooth noise, the same for the same seed. */
function noise(seed: number): (x: number, y: number) => number {
  const at = (x: number, y: number) => {
    let hash = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177);
    hash = Math.imul(hash ^ (hash >>> 13), 1103515245);
    return ((hash ^ (hash >>> 16)) >>> 0) / 4294967295;
  };
  const soft = (part: number) => part * part * (3 - 2 * part);
  const one = (x: number, y: number) => {
    const [left, top] = [Math.floor(x), Math.floor(y)];
    const [across, down] = [soft(x - left), soft(y - top)];
    const upper = at(left, top) * (1 - across) + at(left + 1, top) * across;
    return upper * (1 - down) + (at(left, top + 1) * (1 - across) + at(left + 1, top + 1) * across) * down;
  };
  return (x, y) => {
    let [sum, size] = [0, 0.5];
    // Turned at each step: the squares it is made of never line up.
    for (let octave = 0; octave < 5; octave++, size /= 2) {
      sum += one(x, y) * size;
      [x, y] = [1.62 * x + 1.21 * y + 5.3, -1.21 * x + 1.62 * y + 1.7];
    }
    return sum;
  };
}

const rgb = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));

/** Its pixels, on a clear ground: the map's own dark shows between the clouds. */
export function clouds({ name, sky, glow }: Pick<StarSystem, "name" | "sky" | "glow">, width = WIDTH, height = HEIGHT): Uint8ClampedArray<ArrayBuffer> {
  const seed = [...name].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 9973;
  const [shape, bend, dust] = [noise(seed), noise(seed + 1), noise(seed + 2)];
  const [cold, warm] = [rgb(sky), rgb(glow)];
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [u, v] = [(x / width) * 5, (y / width) * 5];
      // Bent by another noise: wisps, not spots.
      const turn = bend(u * 0.66 + v * 0.36, v * 0.66 - u * 0.36) * 2.6;
      const cloud = shape(u * 0.86 + v * 0.5 + turn, v * 0.86 - u * 0.5 + turn * 0.7);
      // A wide band across, from the lower left to the upper right.
      const band = Math.exp(-(((y / height - 0.5 + (x / width - 0.5) * 0.55) / 0.36) ** 2));
      const dark = Math.max(0, dust(u * 1.4 - v * 0.9 + turn, v * 1.4 + u * 0.9) - 0.48) * 2.2;
      const light = Math.max(0, cloud - 0.36) * 2.1 * (0.3 + 0.9 * band) * (1 - Math.min(0.8, dark));
      const heart = Math.min(1, Math.max(0, cloud - 0.56) * 4.5) * band;
      const to = (y * width + x) * 4;
      for (let part = 0; part < 3; part++) out[to + part] = cold[part] + (warm[part] - cold[part]) * heart;
      out[to + 3] = Math.min(0.85, light) * 255;
    }
  }
  return out;
}

const painted = new Map<string, Promise<string | null>>();

/** The picture's address. Null where it cannot be painted: the map stays dark. */
export function skyPicture(system: StarSystem): Promise<string | null> {
  let found = painted.get(system.name);
  if (!found) {
    found = new Promise((done) => {
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [WIDTH, HEIGHT];
      canvas.getContext("2d")?.putImageData(new ImageData(clouds(system), WIDTH, HEIGHT), 0, 0);
      canvas.toBlob((picture) => done(picture && URL.createObjectURL(picture)));
    });
    painted.set(system.name, found);
  }
  return found;
}
