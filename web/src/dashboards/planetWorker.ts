/** Paints one large planet away from the page's own thread, then ends (planets.ts). */
import { draw, type Ball } from "../worlds.ts";

export type Order = { name: string; size: number; lit: Ball };

self.onmessage = async ({ data }: MessageEvent<Order>) => {
  self.postMessage(await draw(data.name, data.size, data.lit).catch(() => null));
};
