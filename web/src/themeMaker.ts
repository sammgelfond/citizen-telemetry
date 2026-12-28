/** THEME MAKER: a whole palette from six colours, what in it could not be read or told apart, and the repair. */
import { APP_THEMES, appTheme } from "./appThemes.ts";
import { BANDS, BARS, COLOR_TOKENS, CORNERS, GROUNDS, isLight, LETTERS, lightness, linear, parseLook, rgb, type Colors, type ColorToken, type Look, type Shape } from "./themeShapes.ts";

/** The six a player picks; the others follow. */
export const MAIN_TOKENS = ["background", "accent", "text", "signal", "warning", "error"] as const satisfies readonly ColorToken[];
type Main = Pick<Colors, (typeof MAIN_TOKENS)[number]>;

export const TOKEN_NAMES: Record<ColorToken, { name: string; hint: string }> = {
  background: { name: "Background", hint: "Behind everything" },
  panel: { name: "Cards", hint: "Their inside" },
  "panel-raised": { name: "Card titles", hint: "And buttons" },
  "panel-deep": { name: "Wells", hint: "Fields and gauges" },
  edge: { name: "Lines", hint: "Around the cards" },
  "edge-soft": { name: "Thin lines", hint: "Between two rows" },
  accent: { name: "Main colour", hint: "Titles, buttons, what is chosen" },
  "accent-bright": { name: "Main colour, bright", hint: "What the mouse is on" },
  signal: { name: "All is well", hint: "Shields up, tanks full" },
  warning: { name: "Worth a look", hint: "Low fuel, a shield going down" },
  error: { name: "Danger", hint: "Hull, no oxygen, being hit" },
  text: { name: "Text", hint: "Names and values" },
  muted: { name: "Quiet text", hint: "Hints and units" }
};

const hex = (parts: number[]) => `#${parts.map((one) => Math.round(Math.max(0, Math.min(255, one))).toString(16).padStart(2, "0")).join("")}`;
export function mix(first: string, second: string, part: number): string {
  const to = rgb(second);
  return hex(rgb(first).map((one, at) => one + (to[at] - one) * part));
}
/** 1 to 21, as in the web's own rules. */
export function contrast(first: string, second: string): number {
  const [dark, light] = [lightness(first), lightness(second)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}
function oklab(color: string): number[] {
  const [r, g, b] = linear(color);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459945 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** How different two colours look (Oklab). */
export function apart(first: string, second: string): number {
  const to = oklab(second);
  return Math.hypot(...oklab(first).map((one, at) => one - to[at]));
}

/** Darker or lighter, just enough to be read on `ground`. */
function readable(ink: string, ground: string, least: number): string {
  const to = isLight(ground) ? "#000000" : "#ffffff";
  let next = ink;
  for (let part = 0.04; contrast(next, ground) < least && part <= 1; part += 0.04) next = mix(ink, to, part);
  return next;
}

/** The other colours, worked out from the six. */
export function derive({ background, accent, text, signal, warning, error }: Main): Colors {
  const [tint, line] = [mix(text, accent, 0.3), mix(text, accent, 0.45)];
  const panel = mix(background, tint, 0.055);
  return {
    background,
    panel,
    "panel-raised": mix(background, tint, 0.1),
    "panel-deep": mix(background, text, 0.022),
    edge: mix(background, line, 0.24),
    "edge-soft": mix(background, line, 0.14),
    accent,
    "accent-bright": mix(accent, isLight(background) ? "#000000" : "#ffffff", 0.38),
    signal,
    warning,
    error,
    text,
    muted: readable(mix(text, background, 0.36), panel, 3.1)
  };
}

export type ThemeProblem = { what: "text" | "muted" | "accent" | "signal" | "warning" | "error" | "same" | "well"; tokens: ColorToken[]; text: string };
/** What the repair aims at, a little over what is asked. */
const LEAST = { text: 4.5, muted: 3, accent: 3, signal: 3, warning: 3, error: 3 } as const;
const HARD: Record<keyof typeof LEAST, string> = {
  text: "The text is hard to read on the cards.",
  muted: "The quiet text nearly disappears.",
  accent: "Titles in the main colour are hard to read.",
  signal: "ALL IS WELL is too close to the cards' own colour.",
  warning: "WORTH A LOOK is too close to the cards' own colour.",
  error: "DANGER is too close to the cards' own colour."
};

/** What is hard to read, or could make the player miss a danger. The gallery's robot asks the same (gallery/src/theme.mjs). */
export function themeProblems(c: Colors): ThemeProblem[] {
  const hard = (Object.keys(LEAST) as (keyof typeof LEAST)[]).filter((token) => contrast(c[token], c.panel) < LEAST[token]);
  const found: ThemeProblem[] = hard.map((token) => ({ what: token, tokens: [token], text: HARD[token] }));
  if (apart(c.warning, c.error) < 0.06) found.push({ what: "same", tokens: ["warning", "error"], text: "WORTH A LOOK and DANGER look the same: you could miss a danger." });
  if (apart(c.signal, c.error) < 0.1) found.push({ what: "well", tokens: ["signal", "error"], text: "ALL IS WELL and DANGER look the same: you could miss a danger." });
  return found;
}

/** Colours of danger known to be told apart, on dark and on light. */
const SAFE = {
  dark: { signal: "#73c9a4", warning: "#d7a65e", error: "#df696c" },
  light: { signal: "#22684a", warning: "#8f5a00", error: "#b3261e" },
  // On a middle tone only strong colours stay apart once they can be read.
  strongDark: { signal: "#00f0a0", warning: "#ffd000", error: "#ff9a9a" },
  strongLight: { signal: "#006b45", warning: "#9a5b00", error: "#c80000" }
};

/** FIX IT. `simple`: the colours the player does not see follow. */
export function fixTheme(colors: Colors, what: ThemeProblem["what"], simple: boolean): Colors {
  const c = { ...colors };
  if (what === "same" || what === "well") {
    const put = (safe: typeof SAFE.dark, tokens: readonly (keyof typeof safe)[]) => {
      for (const token of tokens) c[token] = readable(safe[token], c.panel, LEAST[token] + 0.1);
    };
    const mixed = () => themeProblems(c).some((one) => one.what === "same" || one.what === "well");
    const safe = SAFE[isLight(c.panel) ? "light" : "dark"];
    put(safe, what === "same" ? ["warning", "error"] : ["signal", "error"]);
    if (mixed()) put(safe, ["signal", "warning", "error"]);
    if (mixed()) put(SAFE[isLight(c.panel) ? "strongLight" : "strongDark"], ["signal", "warning", "error"]);
  } else {
    c[what] = readable(c[what], c.panel, LEAST[what] + 0.1);
  }
  if (!simple || what === "muted") return c;
  let next = derive(c);
  // A background neither dark nor light, that no text can be read on: it goes its own way, a little at a time.
  while (what === "text" && contrast(next.text, next.panel) < LEAST.text) {
    const light = isLight(next.background);
    next = derive({ ...next, background: mix(next.background, light ? "#ffffff" : "#000000", 0.1), text: light ? "#000000" : "#ffffff" });
  }
  return next;
}

export function fixAll(colors: Colors, simple: boolean): Colors {
  let c = colors;
  for (let round = 0; round < 20; round++) {
    const [first] = themeProblems(c);
    if (!first) break;
    c = fixTheme(c, first.what, simple);
  }
  return c;
}

/** START FROM: the app's own themes, in the shapes a made one can have. */
const SHAPES: Record<string, [Shape["letters"], Shape["corners"], Shape["ground"], Shape["band"], Shape["bars"]]> = {
  brass: ["bahnschrift", "soft", "plain", "none", "subtle"],
  salvage: ["saira", "square", "lines", "hazard", "subtle"],
  frontline: ["rajdhani", "square", "grid", "line", "subtle"],
  strike: ["stencil", "square", "lines", "dashes", "subtle"],
  explorer: ["exo", "soft", "glow", "fade", "subtle"],
  hauler: ["nunito", "soft", "plain", "line", "filled"],
  prestige: ["jost", "round", "glow", "fade", "subtle"],
  crimson: ["rajdhani", "square", "lines", "line", "subtle"],
  christmas: ["nunito", "round", "stars", "fade", "subtle"],
  hologram: ["rajdhani", "square", "grid", "line", "subtle"],
  radar: ["saira", "square", "lines", "dashes", "subtle"],
  amber: ["rajdhani", "soft", "lines", "line", "subtle"]
};
export type Base = { id: string; label: string; look: Look };
export const themeBases = (): Base[] =>
  APP_THEMES.map(({ id, label, colors }) => {
    const [letters, corners, ground, band, bars] = SHAPES[id] ?? SHAPES.brass;
    return { id, label, look: { letters, corners, ground, band, bars, colors: { ...colors } } };
  });

/** What a new theme starts from: the one worn, of the app or the player's own. */
export function wornBase(text: string): Base {
  const theme = appTheme(text);
  const own = theme.made ? parseLook(JSON.parse(text)) : null;
  if (own) return { id: "", label: "", look: own };
  const bases = themeBases();
  return bases.find((one) => one.id === theme.id) ?? bases[0];
}

function hsl(hue: number, saturation: number, light: number): string {
  const part = (n: number) => {
    const k = (n + hue / 30) % 12;
    return 255 * (light - saturation * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return hex([part(0), part(8), part(4)]);
}

/** SURPRISE ME: a new palette each time, always readable. */
export function surpriseTheme(random: () => number = Math.random): Look {
  const any = <One>(list: readonly One[]): One => list[Math.floor(random() * list.length)];
  const hue = random() * 360;
  const other = (hue + any([0, 0, 180, 150, 210, 40])) % 360;
  const colors = derive({
    background: hsl(other, 0.2 + random() * 0.3, 0.05 + random() * 0.03),
    accent: hsl(hue, 0.45 + random() * 0.5, 0.66),
    text: hsl(other, 0.25, 0.92),
    signal: "#6fd3a8",
    warning: "#f0b95a",
    error: "#f2606a"
  });
  return { letters: any(LETTERS).id, corners: any(CORNERS).id, ground: any(GROUNDS).id, band: any(BANDS).id, bars: any([BARS[0], BARS[0], BARS[1]]).id, colors: fixAll(colors, true) };
}

/** A colour typed by hand, with or without its #; null while it is not one. */
export function typedColor(text: string): string | null {
  const code = text.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(code)) return `#${code}`;
  return /^[0-9a-f]{3}$/.test(code) ? `#${[...code].map((one) => one + one).join("")}` : null;
}

export const allTokens = (every: boolean): readonly ColorToken[] => (every ? COLOR_TOKENS : MAIN_TOKENS);
