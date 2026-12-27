/**
 * What a shared theme of the app may be: thirteen colours and choices from these lists, the same as in the app
 * (`web/src/themeShapes.ts`, a test compares them), and what in its colours cannot be read or hides a danger
 * (`themeProblems()` in `web/src/themeMaker.ts`, the same).
 */
export const TOKENS = ["background", "panel", "panel-raised", "panel-deep", "edge", "edge-soft", "accent", "accent-bright", "signal", "warning", "error", "text", "muted"];
export const CHOICES = {
  letters: ["bahnschrift", "saira", "rajdhani", "exo", "nunito", "jost", "stencil"],
  corners: ["square", "soft", "round"],
  ground: ["plain", "grid", "lines", "glow", "stars"],
  band: ["none", "line", "fade", "hazard", "dashes"],
  bars: ["subtle", "filled"]
};

const linear = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));
const lightness = (color) => {
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one, other) => {
  const [dark, light] = [lightness(one), lightness(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
};
const oklab = (color) => {
  const [r, g, b] = linear(color);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459945 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (one, other) => {
  const to = oklab(other);
  return Math.hypot(...oklab(one).map((part, at) => part - to[at]));
};
export const isLight = (color) => lightness(color) > 0.18;

const LEAST = { text: 4.5, muted: 3, accent: 3, signal: 3, warning: 3, error: 3 };
/** `read`: the colours too close to the cards'; `danger`: what looks like DANGER and is not. */
export const problemsOf = (colors) => ({
  read: Object.keys(LEAST).filter((token) => contrast(colors[token], colors.panel) < LEAST[token]),
  danger: [...(apart(colors.warning, colors.error) < 0.06 ? ["warning"] : []), ...(apart(colors.signal, colors.error) < 0.1 ? ["signal"] : [])]
});
