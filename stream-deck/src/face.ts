/** The picture of a key: 144×144, in plain SVG shapes that the Stream Deck software draws itself. */

export type Tone = "on" | "off" | "moving" | "none";

export type Face = {
  name: string;
  /** What the name is a part of ("SPEED" over "UP"). */
  over?: string;
  /** Line drawings on a 24×24 square (tiles.ts). */
  icon?: readonly string[];
  /** The state under the name. */
  text?: string;
  tone?: Tone;
  /** The player's own colour for a lit key. */
  color?: string | null;
  /** A value in big, with its bar when it has a scale (0-100). */
  value?: { text: string; percent: number | null; color: string | null };
  /** Cannot be pressed now. */
  dim?: boolean;
  /** Just pressed, or waiting for a second press. */
  frame?: string | null;
};

const SIZE = 144;
const BACKGROUND = "#1a1b18";
const EDGE = "#3a3b34";
const TEXT = "#f1eee4";
const MUTED = "#a09e92";
export const ACCENT = "#d3b77f";
const SIGNAL = "#73c9a4";
export const AMBER = "#ffb347";

const escape = (text: string) => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);
const color = (value: string | null | undefined, fallback: string) => (value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);

/** How wide a text is, in ems: close enough for the bold capitals of a key. */
const width = (text: string) => [...text].reduce((sum, letter) => sum + (/[MW%@]/.test(letter) ? 0.92 : /[IJil1.,:;'|!· ]/.test(letter) ? 0.34 : 0.66), 0);

const LINE = 1.12;

/** The name on at most `most` lines, each word whole, as big as it can be in `room` × `tall`. */
export function lines(text: string, room: number, tall: number, most: number, biggest: number): { lines: string[]; size: number } {
  // A sign alone stays at the end of its line: "NAV /", then "SCM".
  const words = text.trim().replace(/\s+(?=[/·&+-](\s|$))/g, "\u00a0").split(/[ \t\n]+/).filter(Boolean);
  let best = { lines: [words.join(" ")], size: 0 };
  const split = (rest: string[], left: number): string[][] => {
    if (rest.length === 0) return [[]];
    if (left === 1) return [[rest.join(" ")]];
    return rest.flatMap((_, index) => split(rest.slice(index + 1), left - 1).map((tail) => [rest.slice(0, index + 1).join(" "), ...tail]));
  };
  for (const found of split(words.slice(0, 7), most)) {
    if (found.length === 0) continue;
    const size = Math.min(biggest, room / Math.max(...found.map(width)), tall / (found.length * LINE));
    if (size > best.size + 0.5 || (Math.abs(size - best.size) <= 0.5 && found.length < best.lines.length)) best = { lines: found, size };
  }
  // Under this it cannot be read: the end is cut instead.
  const smallest = 14;
  if (best.size >= smallest) return { lines: best.lines, size: Math.floor(best.size) };
  const cut = (line: string) => {
    if (width(line) * smallest <= room) return line;
    while (line && width(`${line}…`) * smallest > room) line = line.slice(0, -1);
    return `${line.trimEnd()}…`;
  };
  return { lines: best.lines.map(cut), size: smallest };
}

const text = (content: string, y: number, size: number, fill: string, weight = 700) =>
  `<text x="${SIZE / 2}" y="${y.toFixed(1)}" font-family="Segoe UI" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${escape(content)}</text>`;

/** A text centred between two heights. */
function block(name: string, [top, bottom]: [number, number], most: number, biggest: number, fill: string): string {
  const content = lines(name, 122, bottom - top, most, biggest);
  const step = content.size * LINE;
  const first = (top + bottom) / 2 - (step * (content.lines.length - 1)) / 2 + content.size * 0.36;
  return content.lines.map((line, index) => text(line, first + step * index, content.size, fill)).join("");
}

export function drawFace(face: Face): string {
  const tone = face.tone ?? "none";
  const lit = tone === "on" ? color(face.color, SIGNAL) : tone === "moving" ? AMBER : null;
  const parts = [
    `<rect width="${SIZE}" height="${SIZE}" fill="${BACKGROUND}"/>`,
    lit ? `<rect width="${SIZE}" height="${SIZE}" fill="${lit}" fill-opacity="0.16"/>` : "",
    `<rect x="4" y="4" width="136" height="136" rx="16" fill="none" stroke="${color(face.frame, lit ?? EDGE)}" stroke-width="${face.frame ? 6 : 3}"/>`
  ];
  if (face.value) {
    const { percent } = face.value;
    const shade = color(face.value.color, TEXT);
    parts.push(block(face.name, [12, 50], 2, 20, MUTED));
    parts.push(block(face.value.text, [52, percent === null ? 132 : 108], percent === null ? 2 : 1, 42, shade));
    if (percent !== null) {
      parts.push(`<rect x="18" y="114" width="108" height="12" rx="6" fill="${EDGE}"/>`);
      const filled = Math.round((Math.max(0, Math.min(100, percent)) / 100) * 108);
      if (filled > 0) parts.push(`<rect x="18" y="114" width="${Math.max(12, filled)}" height="12" rx="6" fill="${color(face.value.color, SIGNAL)}"/>`);
    }
  } else {
    const icon = face.icon ?? [];
    if (face.over) parts.push(block(face.over, [12, 50], 2, 18, MUTED));
    const top = icon.length ? 62 : face.over ? 50 : 14;
    const bottom = face.text ? 108 : 130;
    if (icon.length) {
      const drawn = icon.map((path) => `<path d="${escape(path)}"/>`).join("");
      parts.push(
        `<g transform="translate(47 14) scale(2.08)" fill="none" stroke="${lit ?? ACCENT}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${drawn}</g>`
      );
    }
    parts.push(block(face.name, [top, bottom], icon.length || face.over ? 2 : 3, icon.length ? 23 : 28, TEXT));
    if (face.text) parts.push(block(face.text, [110, 131], 1, 17, lit ?? MUTED));
  }
  if (face.dim) parts.push(`<rect width="${SIZE}" height="${SIZE}" fill="${BACKGROUND}" fill-opacity="0.6"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${parts.join("")}</svg>`;
}

export const asImage = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
