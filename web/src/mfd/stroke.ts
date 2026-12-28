/** The letters of a jet's display: drawn in strokes on a grid 4 wide and 6 high, as the beam of the tube draws them. "xy xy|xy xy" */
const G: Record<string, string> = {
  A: "06 02 20 42 46|04 44",
  B: "00 06 36 45 44 33 03|33 42 41 30 00",
  C: "41 30 10 01 05 16 36 45",
  D: "00 06 26 44 42 20 00",
  E: "40 00 06 46|03 33",
  F: "40 00 06|03 33",
  G: "41 30 10 01 05 16 36 45 43 23",
  H: "00 06|40 46|03 43",
  I: "10 30|20 26|16 36",
  J: "40 45 36 16 05",
  K: "00 06|40 03 46",
  L: "00 06 46",
  M: "06 00 23 40 46",
  N: "06 00 46 40",
  O: "10 30 41 45 36 16 05 01 10",
  P: "06 00 30 41 42 33 03",
  Q: "10 30 41 45 36 16 05 01 10|24 46",
  R: "06 00 30 41 42 33 03|23 46",
  S: "41 30 10 01 02 13 33 44 45 36 16 05",
  T: "00 40|20 26",
  U: "00 05 16 36 45 40",
  V: "00 26 40",
  W: "00 06 23 46 40",
  X: "00 46|40 06",
  Y: "00 23 40|23 26",
  Z: "00 40 06 46",
  0: "10 30 41 45 36 16 05 01 10",
  1: "11 20 26|16 36",
  2: "01 10 30 41 42 06 46",
  3: "01 10 30 41 42 33 44 45 36 16 05|13 33",
  4: "36 30 04 44",
  5: "40 00 02 32 43 45 36 16 05",
  6: "41 30 10 01 05 16 36 45 44 33 03",
  7: "00 40 16",
  8: "10 30 41 42 33 13 02 01 10|13 04 05 16 36 45 44 33",
  9: "05 16 36 45 41 30 10 01 02 13 43",
  "-": "13 33",
  "+": "03 43|21 25",
  "/": "06 40",
  "<": "30 03 36",
  ">": "10 43 16",
  "(": "30 21 25 36",
  ")": "10 21 25 16",
  "=": "12 32|14 34",
  "'": "20 21",
  "↑": "26 20|02 20 42",
  "↓": "20 26|04 26 44",
  "→": "03 43|21 43 25",
  "←": "43 03|21 03 25",
  "≥": "00 32 04|05 45",
  "≈": "02 11 22 32 41|04 13 24 34 43",
  "&": "46 01 10 21 04 05 16 26 43",
  _: "06 46",
  "×": "11 35|31 15"
};
const DOTS: Record<string, string> = {
  ".": "M1.8 5.7L2.2 5.7",
  ":": "M2 1.8L2 2.2M2 4.2L2 4.6",
  ",": "M2 5.4L1.4 6.6",
  "%": "M0 6L4 0M0 0L1.2 0L1.2 1.2L0 1.2ZM2.8 4.8L4 4.8L4 6L2.8 6Z",
  "°": "M1 0L2.4 0L2.4 1.5L1 1.5Z",
  "!": "M2 0L2 4M2 5.6L2 6",
  "·": "M1.8 3L2.2 3",
  "?": "M0 1L1 0L3 0L4 1L4 2L2 3L2 4M2 5.6L2 6"
};
export const STEP = 5.7;
export const widthOf = (text: string, size: number) => ((text.length * STEP - (STEP - 4)) * size) / 6;
/** `size`: the height of a capital. `at`: where x is: "s"tart, "m"iddle, "e"nd. y: the foot of the letters. */
export function stroke(text: string, x: number, y: number, size: number, at: "s" | "m" | "e" = "s"): string {
  const k = size / 6,
    up = text.toUpperCase(),
    w = widthOf(up, size),
    left = at === "s" ? x : at === "m" ? x - w / 2 : x - w,
    top = y - size;
  let out = "";
  for (let i = 0; i < up.length; i++) {
    const c = up[i],
      ox = left + i * STEP * k,
      dots = DOTS[c];
    if (dots) out += dots.replace(/([ML])([\d.]+) ([\d.]+)/g, (_, l, a, b) => `${l}${(ox + a * k).toFixed(1)} ${(top + b * k).toFixed(1)}`);
    else
      for (const line of (G[c] ?? "").split("|"))
        if (line)
          out += line
            .split(" ")
            .map((p, n) => `${n ? "L" : "M"}${(ox + Number(p[0]) * k).toFixed(1)} ${(top + Number(p[1]) * k).toFixed(1)}`)
            .join("");
  }
  return out;
}
/** Seven segments, for the figures under the screens. Each in a box 10 × 18. */
const SEG: Record<string, string> = {
  0: "abcdef",
  1: "bc",
  2: "abged",
  3: "abgcd",
  4: "fgbc",
  5: "afgcd",
  6: "afgedc",
  7: "abc",
  8: "abcdefg",
  9: "abcdfg",
  "-": "g"
};
const BARS: Record<string, string> = {
  a: "M1.2 0H8.8L7.2 1.7H2.8Z",
  b: "M9 .3L9 8.6L8.2 9L7.4 8.2V2Z",
  c: "M9 9.4L9 17.7L7.4 16V9.8L8.2 9Z",
  d: "M1.2 18H8.8L7.2 16.3H2.8Z",
  e: "M1 9.4L1 17.7L2.6 16V9.8L1.8 9Z",
  f: "M1 .3L1 8.6L1.8 9L2.6 8.2V2Z",
  g: "M2.1 9L2.9 8.2H7.1L7.9 9L7.1 9.8H2.9Z"
};
export const segments = (text: string) => {
  let x = 0;
  const out: { x: number; on: string; off: string; dot: boolean }[] = [];
  for (const c of text) {
    if (c === "." && out.length) {
      out.at(-1)!.dot = true;
      x += 3.4;
      continue;
    }
    const lit = SEG[c] ?? "";
    out.push({ x, on: [...lit].map((s) => BARS[s]).join(""), off: "", dot: false });
    x += c === " " ? 6 : 12;
  }
  return { digits: out, width: Math.max(0, x - 2) };
};
export const GHOST = Object.values(BARS).join("");
