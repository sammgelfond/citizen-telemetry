/**
 * App themes: the colours, fonts, corners and background of the whole app (the panel themes of
 * the cockpit in themes.css are separate). Each theme sets every variable below on the page's
 * root; BRASS sets none, so app.css :root stays its only source. The PC stores the choice
 * (app_themes.py, same ids) and sends it as "appTheme" in the state.
 */

import { BANDS, COLOR_TOKENS, CORNERS, GROUNDS, isLight, LETTERS, MONO_FALLBACK, parseLook, UI_FALLBACK, type ColorToken } from "./themeShapes.ts";

export { COLOR_TOKENS, type ColorToken };

export type AppTheme = {
  id: string;
  label: string;
  /** One line for the SETTINGS list. */
  description: string;
  scheme: "dark" | "light";
  colors: Record<ColorToken, string>;
  /** Font stacks: body text, labels and numbers, and the big titles. */
  fontUi: string;
  fontMono: string;
  fontDisplay: string;
  /** Weight of the big titles. */
  displayWeight: number;
  /** Corner radii are multiplied by this (0: square). */
  round: number;
  /** Background layers drawn over the background colour ("none" for a plain one). */
  pattern: string;
  /** The band under the header ("none" for no band). */
  stripe: string;
  /** Cards with two cut corners. */
  chamfer: boolean;
  /** A theme made by a player: the choices the style sheet has to know. */
  made?: { letters: string; bars: string };
};

export const DEFAULT_APP_THEME = "brass";

export const APP_THEMES: AppTheme[] = [
  {
    id: "brass",
    label: "BRASS",
    description: "Warm brass on charcoal. The default look.",
    scheme: "dark",
    colors: {
      background: "#111210",
      panel: "#1a1b18",
      "panel-raised": "#22231f",
      "panel-deep": "#151612",
      edge: "#3a3b34",
      "edge-soft": "#2b2d27",
      accent: "#d3b77f",
      "accent-bright": "#f0d7a2",
      signal: "#73c9a4",
      warning: "#d7a65e",
      error: "#df696c",
      text: "#e8e4da",
      muted: "#96958c"
    },
    fontUi: UI_FALLBACK,
    fontMono: MONO_FALLBACK,
    fontDisplay: UI_FALLBACK,
    displayWeight: 700,
    round: 1,
    pattern: "none",
    stripe: "none",
    chamfer: false
  },
  {
    id: "salvage",
    label: "SALVAGE",
    description: "Work yellow on metal grey, hazard marks, square corners.",
    scheme: "dark",
    colors: {
      background: "#0f1113",
      panel: "#1b1e20",
      "panel-raised": "#262a2d",
      "panel-deep": "#15181a",
      edge: "#474d51",
      "edge-soft": "#2d3235",
      accent: "#e0a51a",
      "accent-bright": "#f0c558",
      signal: "#93bf7c",
      warning: "#f0803a",
      error: "#f65d52",
      text: "#e9e8e2",
      muted: "#9ea3a4"
    },
    fontUi: `"Saira Condensed", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Saira Condensed", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 0,
    pattern: "repeating-linear-gradient(90deg, #ffffff05 0 1px, transparent 1px 4px)",
    stripe: "repeating-linear-gradient(-45deg, #e0a51a 0 12px, #0f1113 12px 24px)",
    chamfer: false
  },
  {
    id: "frontline",
    label: "FRONTLINE",
    description: "Steel blue, a tactical grid and cut corners.",
    scheme: "dark",
    colors: {
      background: "#0a0d11",
      panel: "#131920",
      "panel-raised": "#1a222b",
      "panel-deep": "#0e1318",
      edge: "#2f3c49",
      "edge-soft": "#222c36",
      accent: "#93b8dc",
      "accent-bright": "#b9d1e8",
      signal: "#6fd3b9",
      warning: "#e2b45c",
      error: "#e8676b",
      text: "#dfe7ef",
      muted: "#90a0b0"
    },
    fontUi: `"Rajdhani", ${UI_FALLBACK}`,
    fontMono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Rajdhani", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 0,
    pattern: "linear-gradient(#ffffff06 1px, transparent 1px) 0 0 / 100% 32px, linear-gradient(90deg, #ffffff06 1px, transparent 1px) 0 0 / 32px 100%",
    stripe: "linear-gradient(90deg, #93b8dc 0 18%, transparent 18% 20%, #93b8dc55 20% 60%, transparent 60%)",
    chamfer: true
  },
  {
    id: "strike",
    label: "STRIKE",
    description: "Matte army green, sand markings and stencil letters.",
    scheme: "dark",
    colors: {
      background: "#0c0f08",
      panel: "#1b2113",
      "panel-raised": "#252d1b",
      "panel-deep": "#13180d",
      edge: "#4a5633",
      "edge-soft": "#2f3821",
      accent: "#cdb983",
      "accent-bright": "#e6d8ae",
      signal: "#93b56b",
      warning: "#e5a53c",
      error: "#ec694c",
      text: "#e8e3cf",
      muted: "#a5a388"
    },
    fontUi: `"Saira Condensed", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Saira Stencil One", "Saira Condensed", ${UI_FALLBACK}`,
    displayWeight: 400,
    round: 0,
    pattern: "repeating-linear-gradient(135deg, #ffffff05 0 2px, transparent 2px 7px)",
    stripe: "repeating-linear-gradient(90deg, #cdb983 0 28px, transparent 28px 36px)",
    chamfer: false
  },
  {
    id: "explorer",
    label: "EXPLORER",
    description: "Bright blue on deep space, smooth corners.",
    scheme: "dark",
    colors: {
      background: "#09111a",
      panel: "#0f1b27",
      "panel-raised": "#142334",
      "panel-deep": "#0c1620",
      edge: "#25394e",
      "edge-soft": "#1b2b3c",
      accent: "#62bbff",
      "accent-bright": "#99d3ff",
      signal: "#64e0c7",
      warning: "#f1b65e",
      error: "#ff707b",
      text: "#e7f1fb",
      muted: "#8da5bb"
    },
    fontUi: `"Exo 2", ${UI_FALLBACK}`,
    fontMono: `"JetBrains Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Exo 2", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 1.5,
    pattern: "radial-gradient(ellipse at 80% -20%, #62bbff22, transparent 55%)",
    stripe: "linear-gradient(90deg, #62bbff, #62bbff00)",
    chamfer: false
  },
  {
    id: "hauler",
    label: "HAULER",
    description: "Matte orange title bars on dark grey.",
    scheme: "dark",
    colors: {
      background: "#121211",
      panel: "#20201f",
      "panel-raised": "#2a2927",
      "panel-deep": "#191918",
      edge: "#4e4a45",
      "edge-soft": "#34322f",
      accent: "#d67a42",
      "accent-bright": "#eba577",
      signal: "#8fbb8c",
      warning: "#e9c34c",
      error: "#f55f69",
      text: "#eeebe5",
      muted: "#a8a39b"
    },
    fontUi: `"Nunito Sans", ${UI_FALLBACK}`,
    fontMono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Nunito Sans", ${UI_FALLBACK}`,
    displayWeight: 800,
    round: 0.5,
    pattern: "none",
    stripe: "linear-gradient(90deg, #c0683a 0 34%, #e4e0d8 34% 36%, #4e4a45 36% 100%)",
    chamfer: false
  },
  {
    id: "prestige",
    label: "PRESTIGE",
    description: "Deep black, champagne and thin lines.",
    scheme: "dark",
    colors: {
      background: "#08080b",
      panel: "#121217",
      "panel-raised": "#1b1a21",
      "panel-deep": "#0d0d11",
      edge: "#403a34",
      "edge-soft": "#26242a",
      accent: "#dcc3a0",
      "accent-bright": "#f3e4cc",
      signal: "#8fc7b0",
      warning: "#e3ab62",
      error: "#ea7078",
      text: "#f1ece4",
      muted: "#a29c96"
    },
    fontUi: `"Jost", ${UI_FALLBACK}`,
    fontMono: `"Jost", ${UI_FALLBACK}`,
    fontDisplay: `"Jost", ${UI_FALLBACK}`,
    displayWeight: 300,
    round: 2,
    pattern: "radial-gradient(ellipse at 50% -30%, #dcc3a01c, transparent 60%)",
    stripe: "linear-gradient(90deg, transparent, #dcc3a0 30%, #dcc3a0 70%, transparent)",
    chamfer: false
  },
  {
    id: "crimson",
    label: "CRIMSON",
    description: "Black and dark red, cream for what is well, orange for what is not.",
    scheme: "dark",
    colors: {
      background: "#0b0405",
      panel: "#1a0c0e",
      "panel-raised": "#241114",
      "panel-deep": "#130809",
      edge: "#5a1e25",
      "edge-soft": "#351519",
      accent: "#ee404b",
      "accent-bright": "#ff7a72",
      signal: "#e0c9a6",
      warning: "#f3b13c",
      error: "#ff7a1f",
      text: "#f6ebe6",
      muted: "#b39c98"
    },
    fontUi: `"Rajdhani", ${UI_FALLBACK}`,
    fontMono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Rajdhani", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 0,
    pattern: "repeating-linear-gradient(135deg, #ffffff04 0 2px, transparent 2px 8px)",
    stripe: "linear-gradient(90deg, #e02432 0 30%, #5a1e25 30% 100%)",
    chamfer: false
  },
  {
    id: "christmas",
    label: "CHRISTMAS",
    description: "Pine green and gold, snow on the cards and a string of lights.",
    scheme: "dark",
    colors: {
      background: "#07110d",
      panel: "#10201a",
      "panel-raised": "#172b23",
      "panel-deep": "#0b1813",
      edge: "#35543f",
      "edge-soft": "#203a2c",
      accent: "#e8c26a",
      "accent-bright": "#f8e0a4",
      signal: "#86dca8",
      warning: "#f5a142",
      error: "#ff716b",
      text: "#f5f0e6",
      muted: "#a0b5a8"
    },
    fontUi: `"Nunito Sans", ${UI_FALLBACK}`,
    fontMono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Nunito Sans", ${UI_FALLBACK}`,
    displayWeight: 800,
    round: 1.5,
    // Snow that does not move, scattered by hand on one large tile: [x, y, radius, opacity].
    pattern: [
      ...[
        [38, 52, 1.6, "3d"], [121, 17, 0.9, "26"], [203, 88, 1.2, "30"], [287, 34, 1.7, "38"], [352, 121, 0.8, "22"],
        [76, 149, 1, "2a"], [168, 193, 1.7, "36"], [262, 171, 0.8, "24"], [331, 236, 1.3, "30"], [19, 251, 0.8, "24"],
        [107, 287, 1.4, "34"], [226, 279, 1, "28"]
      ].map(([x, y, size, light]) => `radial-gradient(circle at ${x}px ${y}px, #ffffff${light} 0 ${size}px, transparent ${Number(size) + 0.8}px) 0 0 / 373px 311px`),
      "radial-gradient(ellipse at 85% -20%, #c4303a2e, transparent 50%)"
    ].join(", "),
    // The string of lights, a bulb of each colour: the header's own border is its wire.
    stripe: ["#ff5d5d", "#ffd166", "#5fd38a", "#6db8ff"]
      .map((bulb, at) => `radial-gradient(circle at 50% 4px, ${bulb} 0 2.2px, ${bulb}55 2.8px, transparent 5px) ${at * 26}px 0 / 104px 8px repeat-x`)
      .join(", "),
    chamfer: false
  },
  {
    id: "hologram",
    label: "HOLOGRAM",
    description: "Cyan light on black glass, the screens of a starship.",
    scheme: "dark",
    colors: {
      background: "#02090d",
      panel: "#061821",
      "panel-raised": "#0a222e",
      "panel-deep": "#041118",
      edge: "#1f5264",
      "edge-soft": "#123440",
      accent: "#62d6ff",
      "accent-bright": "#b6ecff",
      signal: "#48e08a",
      warning: "#ffe27a",
      error: "#ff6a60",
      text: "#eefaff",
      muted: "#7fb4c6"
    },
    fontUi: `"Rajdhani", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Electrolize", ${UI_FALLBACK}`,
    displayWeight: 400,
    round: 0,
    pattern: "repeating-linear-gradient(0deg, #62d6ff08 0 1px, transparent 1px 4px), radial-gradient(ellipse at 50% -10%, #62d6ff1f, transparent 60%)",
    // A lit piece in the line, as on the frame of the screens.
    stripe: "linear-gradient(90deg, transparent, #62d6ff 12%, #62d6ff 60%, #eefaff 60% 74%, #62d6ff 74% 88%, transparent)",
    chamfer: false
  },
  {
    id: "radar",
    label: "RADAR",
    description: "Bright green on black, an old jet's screens at night.",
    scheme: "dark",
    colors: {
      background: "#040a05",
      panel: "#0a170c",
      "panel-raised": "#102213",
      "panel-deep": "#071009",
      edge: "#2a5a26",
      "edge-soft": "#1a3a19",
      accent: "#7dff4a",
      "accent-bright": "#baff9c",
      signal: "#52e0b0",
      warning: "#ffc247",
      error: "#ff6257",
      text: "#e2fbd9",
      muted: "#83b478"
    },
    fontUi: `"Saira Condensed", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Share Tech Mono", ${MONO_FALLBACK}`,
    displayWeight: 400,
    round: 0.5,
    pattern: "repeating-linear-gradient(0deg, #7dff4a07 0 1px, transparent 1px 3px), radial-gradient(ellipse at 50% 40%, #7dff4a12, transparent 65%)",
    // The marks of a scale: a long one, then four short.
    stripe: "repeating-linear-gradient(90deg, #7dff4a 0 14px, transparent 14px 24px, #7dff4a88 24px 26px, transparent 26px 36px, #7dff4a88 36px 38px, transparent 38px 48px, #7dff4a88 48px 50px, transparent 50px 60px)",
    chamfer: false
  },
  {
    id: "amber",
    label: "AMBER",
    description: "Warm orange light on black glass, easy on the eyes at night.",
    scheme: "dark",
    colors: {
      background: "#0b0602",
      panel: "#1a0f05",
      "panel-raised": "#26170a",
      "panel-deep": "#120a03",
      edge: "#6b4317",
      "edge-soft": "#42290f",
      accent: "#ffa53d",
      "accent-bright": "#ffd9ac",
      signal: "#8ade98",
      warning: "#ffe27a",
      error: "#ff6a5c",
      text: "#fff4e4",
      muted: "#c99a66"
    },
    fontUi: `"Rajdhani", ${UI_FALLBACK}`,
    fontMono: `"JetBrains Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Electrolize", ${UI_FALLBACK}`,
    displayWeight: 400,
    round: 0.5,
    pattern: "repeating-linear-gradient(0deg, #ffa53d07 0 1px, transparent 1px 4px), radial-gradient(ellipse at 50% 110%, #ffa53d1c, transparent 60%)",
    stripe: "linear-gradient(90deg, #ffa53d 0 22%, transparent 22% 23%, #ffa53d66 23% 62%, transparent 62% 63%, #ffa53d33 63%)",
    chamfer: false
  }
];

/** The last made theme read: the same text comes with every message. */
let lastMade: { text: string; theme: AppTheme } | null = null;

function madeTheme(text: string): AppTheme | null {
  if (lastMade?.text === text) return lastMade.theme;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  const look = parseLook(data);
  if (!look || typeof data.id !== "string" || !data.id) return null;
  const { colors } = look;
  const letters = LETTERS.find((one) => one.id === look.letters)!;
  const theme: AppTheme = {
    id: data.id,
    label: "",
    description: "",
    scheme: isLight(colors.background) ? "light" : "dark",
    colors,
    fontUi: letters.ui,
    fontMono: letters.mono,
    fontDisplay: letters.display,
    displayWeight: letters.weight,
    round: CORNERS.find((one) => one.id === look.corners)!.round,
    pattern: GROUNDS.find((one) => one.id === look.ground)!.draw(colors),
    stripe: BANDS.find((one) => one.id === look.band)!.draw(colors),
    chamfer: false,
    made: { letters: look.letters, bars: look.bars }
  };
  lastMade = { text, theme };
  return theme;
}

/** The theme with this id, or a player's own from its text (lookText); BRASS for anything else. CRIMSON took STARLINER's place in 2.3.0. */
export function appTheme(id: unknown): AppTheme {
  if (typeof id === "string" && id.startsWith("{")) return madeTheme(id) ?? APP_THEMES[0];
  const known = id === "starliner" ? "crimson" : id;
  return APP_THEMES.find((theme) => theme.id === known) ?? APP_THEMES[0];
}

/** What to keep of a theme received: its id, or the whole text of a player's own. */
export function themeText(raw: unknown): string {
  const theme = appTheme(raw);
  return theme.made ? String(raw) : theme.id;
}

/** Every CSS variable a theme sets, so switching back to BRASS can clear them all. */
export const THEME_VARIABLES = [
  ...COLOR_TOKENS.map((token) => `--${token}`),
  "--font-ui",
  "--font-mono",
  "--font-display",
  "--display-weight",
  "--round",
  "--pattern",
  "--stripe"
];

/** The variables of a theme; none for BRASS (app.css :root already holds its values). */
export function themeVariables(theme: AppTheme): Record<string, string> {
  if (theme.id === DEFAULT_APP_THEME) return {};
  const variables: Record<string, string> = {};
  for (const token of COLOR_TOKENS) variables[`--${token}`] = theme.colors[token];
  variables["--font-ui"] = theme.fontUi;
  variables["--font-mono"] = theme.fontMono;
  variables["--font-display"] = theme.fontDisplay;
  variables["--display-weight"] = String(theme.displayWeight);
  variables["--round"] = String(theme.round);
  variables["--pattern"] = theme.pattern;
  variables["--stripe"] = theme.stripe;
  return variables;
}

type ThemeRoot = {
  style: { setProperty(name: string, value: string): void; removeProperty(name: string): void };
  dataset: Record<string, string | undefined>;
};

/** Put a theme on the page (document.documentElement): its variables, data-app-theme and, for a light one, data-app-scheme. */
export function applyAppTheme(root: ThemeRoot, id: unknown): AppTheme {
  const theme = appTheme(id);
  const variables = themeVariables(theme);
  for (const name of THEME_VARIABLES) {
    if (name in variables) root.style.setProperty(name, variables[name]);
    else root.style.removeProperty(name);
  }
  if (theme.id === DEFAULT_APP_THEME) delete root.dataset.appTheme;
  else root.dataset.appTheme = theme.made ? "made" : theme.id;
  for (const [name, value] of [["appLetters", theme.made?.letters], ["appBars", theme.made?.bars]] as const) {
    if (value) root.dataset[name] = value;
    else delete root.dataset[name];
  }
  if (theme.scheme === "light") root.dataset.appScheme = "light";
  else delete root.dataset.appScheme;
  return theme;
}
