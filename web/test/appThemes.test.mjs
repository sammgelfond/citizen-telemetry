import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { APP_THEMES, COLOR_TOKENS, DEFAULT_APP_THEME, THEME_VARIABLES, appTheme, applyAppTheme, themeVariables } from "../src/appThemes.ts";

function rgb(hex) {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
}

function mix(first, second, share) {
  const a = rgb(first);
  const b = rgb(second);
  return `#${a.map((value, i) => Math.round(value * share + b[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(first, second) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

test("every theme sets every colour, as a plain hex colour", () => {
  assert.equal(APP_THEMES[0].id, DEFAULT_APP_THEME);
  assert.equal(new Set(APP_THEMES.map((theme) => theme.id)).size, APP_THEMES.length);
  for (const theme of APP_THEMES) {
    assert.deepEqual(Object.keys(theme.colors).sort(), [...COLOR_TOKENS].sort(), theme.id);
    for (const [token, value] of Object.entries(theme.colors)) assert.match(value, /^#[0-9a-f]{6}$/, `${theme.id} ${token}`);
    assert.ok(theme.fontUi && theme.fontMono && theme.fontDisplay, theme.id);
    assert.ok(Number.isFinite(theme.round) && theme.round >= 0 && theme.round <= 3, theme.id);
    assert.ok(theme.label && theme.description, theme.id);
  }
});

test("BRASS matches the values of app.css :root, so it can set nothing", () => {
  const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");
  const root = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
  for (const token of COLOR_TOKENS) {
    assert.match(root, new RegExp(`--${token}: ${appTheme("brass").colors[token]};`), token);
  }
  assert.deepEqual(themeVariables(appTheme("brass")), {});
});

test("text stays readable in every theme (about 4.5:1)", () => {
  for (const theme of APP_THEMES) {
    const c = theme.colors;
    for (const surface of ["background", "panel", "panel-raised"]) {
      for (const ink of ["text", "muted", "accent", "signal", "warning", "error"]) {
        assert.ok(contrast(c[ink], c[surface]) >= 4.4, `${theme.id}: ${ink} on ${surface} is ${contrast(c[ink], c[surface]).toFixed(2)}`);
      }
    }
    // The softer text mixes used across the app (BRASS's #a5a394 and #c9c7b8 hints).
    const hint = mix(theme.colors.background, mix(theme.colors["accent-bright"], theme.colors.text, 0.16), 0.31);
    assert.ok(contrast(hint, c["panel-raised"]) >= 4.4, `${theme.id}: hint text`);
  }
});

test("a player who had STARLINER gets the theme that took its place", () => {
  assert.equal(appTheme("starliner").id, "crimson");
});

test("putting a theme on the page, then BRASS again, leaves nothing behind", () => {
  const set = new Map();
  const root = {
    style: { setProperty: (name, value) => set.set(name, value), removeProperty: (name) => set.delete(name) },
    dataset: {}
  };
  assert.equal(applyAppTheme(root, "salvage").id, "salvage");
  assert.equal(root.dataset.appTheme, "salvage");
  assert.deepEqual([...set.keys()].sort(), [...THEME_VARIABLES].sort());
  assert.equal(set.get("--accent"), appTheme("salvage").colors.accent);
  assert.equal(set.get("--round"), "0");

  assert.equal(applyAppTheme(root, "no-such-theme").id, "brass");
  assert.equal(set.size, 0);
  assert.equal(root.dataset.appTheme, undefined);
});
