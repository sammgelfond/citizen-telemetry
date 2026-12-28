/** The top view of the ship as an instrument draws it, once: "lines" only its edges, "holo" its edges bright over a pale body. In one colour, "#rrggbb". Nose up. */
const done = new Map<string, Promise<string | null>>();
export async function shipLines(src: string | null, kind: "lines" | "holo", tint: string): Promise<string> {
  if (!src) return plainShip(tint);
  const key = kind + tint + src;
  if (!done.has(key)) done.set(key, make(src, kind, tint));
  const art = await done.get(key);
  // Asked again the next time: the PC may have been offline.
  if (!art) done.delete(key);
  return art ?? plainShip(tint);
}
/** A ship without a picture: the outline the cards have, 100 wide around its middle. */
export const PLAIN_SHIP = "M0-36 14-2 34 9 26 38 0 29-26 38-34 9-14-2Z";
function plainShip(tint: string): string {
  const path = `<path d="${PLAIN_SHIP}" fill="${tint}" fill-opacity=".12" stroke="${tint}" stroke-width="1.3" stroke-linejoin="round"/>`;
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100">${path}</svg>`)}`;
}
async function make(src: string, kind: "lines" | "holo", tint: string): Promise<string | null> {
  const [red, green, blue] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    return null;
  }
  const N = 760,
    k = Math.min((N - 12) / image.width, (N - 12) / image.height),
    c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.translate(N / 2, N / 2);
  g.rotate(Math.PI / 2);
  g.filter = "blur(0.7px)";
  g.drawImage(image, (-image.width * k) / 2, (-image.height * k) / 2, image.width * k, image.height * k);
  const data = g.getImageData(0, 0, N, N),
    d = data.data,
    light = new Float32Array(N * N),
    body = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    body[i] = d[i * 4 + 3] / 255;
    light[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  }
  const slope = (a: Float32Array, i: number) => {
    const x = a[i - N + 1] + 2 * a[i + 1] + a[i + N + 1] - a[i - N - 1] - 2 * a[i - 1] - a[i + N - 1],
      y = a[i + N - 1] + 2 * a[i + N] + a[i + N + 1] - a[i - N - 1] - 2 * a[i - N] - a[i - N + 1];
    return Math.sqrt(x * x + y * y) / 4;
  };
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const i = y * N + x,
        rim = Math.min(1, slope(body, i) * 3),
        inside = body[i] > 0.6 ? Math.max(0, slope(light, i) - (kind === "lines" ? 0.055 : 0.02)) * (kind === "lines" ? 9 : 7) : 0;
      d[i * 4] = red;
      d[i * 4 + 1] = green;
      d[i * 4 + 2] = blue;
      d[i * 4 + 3] =
        255 *
        Math.min(1, kind === "lines" ? Math.max(rim, Math.min(0.8, inside)) : Math.max(rim * 0.95, Math.min(0.85, inside), body[i] * (0.1 + light[i] * 0.62)));
    }
  g.putImageData(data, 0, 0);
  return c.toDataURL("image/png");
}
