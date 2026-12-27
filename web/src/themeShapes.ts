/**
 * MY THEMES: what a theme made by a player is (THEME MAKER in SETTINGS, the GALLERY). Colours and choices from these lists
 * only: never a line of style of their own. The same lists are in src-tauri/src/themes.rs (a test compares them).
 */

export const COLOR_TOKENS = [
  "background",
  "panel",
  "panel-raised",
  "panel-deep",
  "edge",
  "edge-soft",
  "accent",
  "accent-bright",
  "signal",
  "warning",
  "error",
  "text",
  "muted"
] as const;

export type ColorToken = (typeof COLOR_TOKENS)[number];
export type Colors = Record<ColorToken, string>;

export const rgb = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
export const linear = (color: string) => rgb(color).map((one) => (one / 255 <= 0.04045 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4));
export function lightness(color: string): number {
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Dark ink reads better on it than light ink. */
export const isLight = (color: string): boolean => lightness(color) > 0.18;

export const UI_FALLBACK = '"Bahnschrift", "Segoe UI", sans-serif';
export const MONO_FALLBACK = '"Cascadia Code", Consolas, monospace';

/** LETTERS: fonts that come with the app or with Windows. */
export const LETTERS = [
  { id: "bahnschrift", ui: UI_FALLBACK, mono: MONO_FALLBACK, display: UI_FALLBACK, weight: 700 },
  { id: "saira", ui: `"Saira Condensed", ${UI_FALLBACK}`, mono: `"Share Tech Mono", ${MONO_FALLBACK}`, display: `"Saira Condensed", ${UI_FALLBACK}`, weight: 700 },
  { id: "rajdhani", ui: `"Rajdhani", ${UI_FALLBACK}`, mono: `"IBM Plex Mono", ${MONO_FALLBACK}`, display: `"Rajdhani", ${UI_FALLBACK}`, weight: 700 },
  { id: "exo", ui: `"Exo 2", ${UI_FALLBACK}`, mono: `"JetBrains Mono", ${MONO_FALLBACK}`, display: `"Exo 2", ${UI_FALLBACK}`, weight: 700 },
  { id: "nunito", ui: `"Nunito Sans", ${UI_FALLBACK}`, mono: `"IBM Plex Mono", ${MONO_FALLBACK}`, display: `"Nunito Sans", ${UI_FALLBACK}`, weight: 800 },
  { id: "jost", ui: `"Jost", ${UI_FALLBACK}`, mono: `"Jost", ${UI_FALLBACK}`, display: `"Jost", ${UI_FALLBACK}`, weight: 300 },
  { id: "stencil", ui: `"Saira Condensed", ${UI_FALLBACK}`, mono: `"Share Tech Mono", ${MONO_FALLBACK}`, display: `"Saira Stencil One", ${UI_FALLBACK}`, weight: 400 }
] as const;
/** Corner radii are multiplied by this. */
export const CORNERS = [
  { id: "square", round: 0 },
  { id: "soft", round: 1 },
  { id: "round", round: 2 }
] as const;

/** Soft enough to stay behind the cards, in a light theme as in a dark one. */
const wash = (c: Colors, percent: number) => `color-mix(in srgb, ${c.text} ${percent}%, transparent)`;
const STARS = [
  [38, 52, 1.2, 40], [121, 17, 0.8, 27], [203, 88, 1, 33], [287, 34, 1.3, 40], [76, 149, 0.8, 27], [168, 193, 1.2, 33], [262, 171, 0.7, 20], [19, 251, 0.7, 27], [226, 279, 0.9, 33]
] as const;
export const GROUNDS = [
  { id: "plain", draw: () => "none" },
  { id: "grid", draw: (c: Colors) => `linear-gradient(${wash(c, 3)} 1px, transparent 1px) 0 0 / 100% 32px, linear-gradient(90deg, ${wash(c, 3)} 1px, transparent 1px) 0 0 / 32px 100%` },
  { id: "lines", draw: (c: Colors) => `repeating-linear-gradient(135deg, ${wash(c, 2.4)} 0 2px, transparent 2px 8px)` },
  { id: "glow", draw: (c: Colors) => `radial-gradient(ellipse at 80% -20%, ${c.accent}2e, transparent 58%)` },
  {
    id: "stars",
    draw: (c: Colors) => STARS.map(([x, y, size, light]) => `radial-gradient(circle at ${x}px ${y}px, ${wash(c, light)} 0 ${size}px, transparent ${size + 0.7}px) 0 0 / 313px 311px`).join(", ")
  }
] as const;
/** Under the top bar. */
export const BANDS = [
  { id: "none", draw: () => "none" },
  { id: "line", draw: (c: Colors) => `linear-gradient(${c.accent}, ${c.accent})` },
  { id: "fade", draw: (c: Colors) => `linear-gradient(90deg, ${c.accent}, ${c.accent}00)` },
  { id: "hazard", draw: (c: Colors) => `repeating-linear-gradient(-45deg, ${c.accent} 0 12px, ${c.background} 12px 24px)` },
  { id: "dashes", draw: (c: Colors) => `repeating-linear-gradient(90deg, ${c.accent} 0 28px, transparent 28px 36px)` }
] as const;
/** The cards' title bars. */
export const BARS = [{ id: "subtle" }, { id: "filled" }] as const;

export type Shape = {
  letters: (typeof LETTERS)[number]["id"];
  corners: (typeof CORNERS)[number]["id"];
  ground: (typeof GROUNDS)[number]["id"];
  band: (typeof BANDS)[number]["id"];
  bars: (typeof BARS)[number]["id"];
};
/** What is worn: no name in it. */
export type Look = Shape & { colors: Colors };
export type MadeTheme = Look & { id: string; name: string };

export const MAX_THEME_NAME = 24;
/** The same in themes.rs. */
export const MAX_THEMES = 24;

const isColor = (raw: unknown): raw is string => typeof raw === "string" && /^#[0-9a-f]{6}$/.test(raw);
const known = <Id extends string>(list: readonly { id: Id }[], raw: unknown): Id | null => list.find((one) => one.id === raw)?.id ?? null;

/** A clean copy, or null when anything in it is unknown. */
export function parseLook(raw: unknown): Look | null {
  const data = (raw ?? {}) as Record<string, unknown>;
  const given = (data.colors ?? {}) as Record<string, unknown>;
  const [letters, corners, ground, band, bars] = [known(LETTERS, data.letters), known(CORNERS, data.corners), known(GROUNDS, data.ground), known(BANDS, data.band), known(BARS, data.bars)];
  if (!letters || !corners || !ground || !band || !bars || !COLOR_TOKENS.every((token) => isColor(given[token]))) return null;
  const colors = Object.fromEntries(COLOR_TOKENS.map((token) => [token, given[token]])) as Colors;
  return { letters, corners, ground, band, bars, colors };
}

export function parseMade(raw: unknown): MadeTheme | null {
  const { id, name } = (raw ?? {}) as Record<string, unknown>;
  const look = parseLook(raw);
  return look && typeof id === "string" && id && typeof name === "string" ? { id, name, ...look } : null;
}

export function parseThemes(raw: unknown): MadeTheme[] {
  const list = (raw as { themes?: unknown } | null)?.themes;
  return Array.isArray(list) ? list.map(parseMade).filter((one) => one !== null) : [];
}

/** How a made theme goes from the PC to every page: as text, where a theme of the app is only its id. */
export const lookText = (theme: Look & { id: string }): string =>
  JSON.stringify({ id: theme.id, letters: theme.letters, corners: theme.corners, ground: theme.ground, band: theme.band, bars: theme.bars, colors: theme.colors });
