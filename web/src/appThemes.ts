/**
 * App themes: the colours, fonts, corners and background of the whole app (the panel themes of
 * the cockpit in themes.css are separate). Each theme sets every variable below on the page's
 * root; BRASS sets none, so app.css :root stays its only source. The PC stores the choice
 * (app_themes.py, same ids) and sends it as "appTheme" in the state.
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
};

const UI_FALLBACK = '"Bahnschrift", "Segoe UI", sans-serif';
const MONO_FALLBACK = '"Cascadia Code", Consolas, monospace';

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
    description: "Hazard yellow on black, square and rugged.",
    scheme: "dark",
    colors: {
      background: "#0d0d0b",
      panel: "#1a1915",
      "panel-raised": "#24221b",
      "panel-deep": "#141310",
      edge: "#4d4736",
      "edge-soft": "#2e2b22",
      accent: "#f2c230",
      "accent-bright": "#f7d778",
      signal: "#a5d36b",
      warning: "#f59b33",
      error: "#ff5a4e",
      text: "#efe9d8",
      muted: "#a8a18f"
    },
    fontUi: `"Saira Condensed", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Saira Condensed", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 0,
    pattern: "radial-gradient(circle at 10px 10px, #ffffff08 1.5px, transparent 2px) 0 0 / 40px 40px",
    stripe: "repeating-linear-gradient(-45deg, #f2c230 0 12px, #1a1915 12px 24px)",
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
    description: "Olive drab and stencil letters.",
    scheme: "dark",
    colors: {
      background: "#0f110c",
      panel: "#181b13",
      "panel-raised": "#20241a",
      "panel-deep": "#141610",
      edge: "#3e4631",
      "edge-soft": "#2a2f22",
      accent: "#bcc982",
      "accent-bright": "#d3dcae",
      signal: "#8fd28a",
      warning: "#e6b65c",
      error: "#e46b5b",
      text: "#e6ead9",
      muted: "#9aa18a"
    },
    fontUi: `"Saira Condensed", ${UI_FALLBACK}`,
    fontMono: `"Share Tech Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Saira Stencil One", "Saira Condensed", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 0.5,
    pattern: "repeating-linear-gradient(45deg, #ffffff04 0 2px, transparent 2px 6px)",
    stripe: "repeating-linear-gradient(90deg, #bcc982 0 40px, transparent 40px 48px)",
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
    description: "Safety orange and teal, rounded and friendly.",
    scheme: "dark",
    colors: {
      background: "#0c1414",
      panel: "#132020",
      "panel-raised": "#192a2a",
      "panel-deep": "#101a1a",
      edge: "#2d4544",
      "edge-soft": "#203332",
      accent: "#ff8a3d",
      "accent-bright": "#ffb381",
      signal: "#45c9b7",
      warning: "#ffb54a",
      error: "#ff6159",
      text: "#e9f3f1",
      muted: "#93aca9"
    },
    fontUi: `"Nunito Sans", ${UI_FALLBACK}`,
    fontMono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Nunito Sans", ${UI_FALLBACK}`,
    displayWeight: 700,
    round: 2,
    pattern: "none",
    stripe: "linear-gradient(90deg, #ff8a3d 0 30%, #45c9b7 30% 100%)",
    chamfer: false
  },
  {
    id: "prestige",
    label: "PRESTIGE",
    description: "Light: ivory, champagne gold and thin lines.",
    scheme: "light",
    colors: {
      background: "#efebe3",
      panel: "#faf8f4",
      "panel-raised": "#f1ede5",
      "panel-deep": "#f4f2ec",
      edge: "#ddd5c6",
      "edge-soft": "#e6dfd2",
      accent: "#806432",
      "accent-bright": "#64502b",
      signal: "#2e745c",
      warning: "#905c1a",
      error: "#b83c42",
      text: "#24211c",
      muted: "#6c665b"
    },
    fontUi: `"Jost", ${UI_FALLBACK}`,
    fontMono: `"DM Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Jost", ${UI_FALLBACK}`,
    displayWeight: 300,
    round: 2,
    pattern: "none",
    stripe: "linear-gradient(90deg, transparent, #806432 30%, #806432 70%, transparent)",
    chamfer: false
  },
  {
    id: "starliner",
    label: "STARLINER",
    description: "Light: sky blue and white, airy and clear.",
    scheme: "light",
    colors: {
      background: "#e6eff7",
      panel: "#f7fbff",
      "panel-raised": "#edf4fb",
      "panel-deep": "#eef5fb",
      edge: "#c6d6e5",
      "edge-soft": "#dae6f1",
      accent: "#296cb3",
      "accent-bright": "#22578f",
      signal: "#157863",
      warning: "#935e13",
      error: "#be3c46",
      text: "#12253a",
      muted: "#556a80"
    },
    fontUi: `"Manrope", ${UI_FALLBACK}`,
    fontMono: `"DM Mono", ${MONO_FALLBACK}`,
    fontDisplay: `"Manrope", ${UI_FALLBACK}`,
    displayWeight: 800,
    round: 1.7,
    pattern: "none",
    stripe: "linear-gradient(90deg, #296cb3, #8ec3f0 60%, transparent)",
    chamfer: false
  }
];

/** The theme with this id; BRASS for anything else. */
export function appTheme(id: unknown): AppTheme {
  return APP_THEMES.find((theme) => theme.id === id) ?? APP_THEMES[0];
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
  else root.dataset.appTheme = theme.id;
  if (theme.scheme === "light") root.dataset.appScheme = "light";
  else delete root.dataset.appScheme;
  return theme;
}
