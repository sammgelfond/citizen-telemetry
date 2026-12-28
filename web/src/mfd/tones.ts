/** The screens wear the app's theme: their colours are made from its own. Data only (Node tests load this file). */
import { lightness, rgb, type Colors } from "../themeShapes.ts";

/** `ship`: the lines of the ship. `sel`: what is chosen. `vars`: every colour of a screen, for the styles of its drawing. */
export type ScreenLook = { ship: string; sel: string; vars: string };

/** `share` of the second colour in the first. */
const mix = (one: string, other: string, share: number): string => {
  const [from, to] = [rgb(one), rgb(other)];
  return `#${from.map((part, at) => Math.round(part + (to[at] - part) * share).toString(16).padStart(2, "0")).join("")}`;
};
/** The glass stays dark, even in a light theme: a colour too dark to be read on it is made lighter. */
function lit(color: string, least: number): string {
  let made = color;
  for (let share = 0.1; lightness(made) < least && share <= 1; share += 0.1) made = mix(color, "#ffffff", share);
  return made;
}

export function screenLook(colors: Colors): ScreenLook {
  const sel = lit(colors.accent, 0.2);
  const glass = (share: number) => mix("#000000", sel, share);
  const vars = {
    l: lit(colors.muted, 0.24),
    v: lit(colors.text, 0.7),
    n: glass(0.32),
    ok: lit(colors.signal, 0.25),
    warn: lit(colors.warning, 0.25),
    bad: lit(colors.error, 0.2),
    sel,
    // The frame around the glass, and its edge.
    frame: mix("#0c0c0c", sel, 0.02),
    rim: mix("#272727", sel, 0.06),
    deep: glass(0.04),
    on: glass(0.06),
    glass: glass(0.08),
    glass2: glass(0.21),
    bar: glass(0.4)
  };
  return { ship: mix(sel, "#ffffff", 0.55), sel, vars: Object.entries(vars).map(([name, value]) => `--${name}:${value}`).join(";") };
}
