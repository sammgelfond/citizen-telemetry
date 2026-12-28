/**
 * The planets of a dashboard, in the size and the light it asks for: the MAP card's (worlds.ts), drawn larger. Each is
 * painted once, in a thread of its own: a large one takes a second.
 */
import { draw } from "../worlds.ts";
import type { Order } from "./planetWorker";

/** Their pictures' addresses, the last used last. A large one weighs a few megabytes: only these are kept. */
const drawn = new Map<string, Promise<string | null>>();
const KEPT = 6;

function paint(order: Order): Promise<Blob | null> {
  if (typeof OffscreenCanvas === "undefined") return draw(order.name, order.size, order.lit);
  return new Promise((done) => {
    const worker = new Worker(new URL("./planetWorker.ts", import.meta.url), { type: "module" });
    const end = (picture: Blob | null) => {
      worker.terminate();
      done(picture);
    };
    worker.onmessage = ({ data }: MessageEvent<Blob | null>) => end(data);
    worker.onerror = () => end(null);
    worker.postMessage(order);
  });
}

/** Null without the game's files: nothing is drawn then. */
export function planet(order: Order): Promise<string | null> {
  const key = JSON.stringify(order);
  const known = drawn.get(key);
  drawn.delete(key);
  const found =
    known ??
    paint(order)
      .then((picture) => picture && URL.createObjectURL(picture))
      .catch(() => null);
  drawn.set(key, found);
  // Not there: asked again next time.
  if (!known) void found.then((address) => address === null && drawn.get(key) === found && drawn.delete(key));
  const [oldest] = drawn.keys();
  if (drawn.size > KEPT) {
    void drawn.get(oldest)?.then((address) => address && URL.revokeObjectURL(address));
    drawn.delete(oldest);
  }
  return found;
}
