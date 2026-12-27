import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

import { APP_THEMES, applyAppTheme, appTheme, themeText, themeVariables } from "../src/appThemes.ts";
import { apart, contrast, derive, fixAll, fixTheme, surpriseTheme, themeBases, themeProblems, typedColor } from "../src/themeMaker.ts";
import { BANDS, BARS, COLOR_TOKENS, CORNERS, GROUNDS, LETTERS, lookText, parseLook, parseMade } from "../src/themeShapes.ts";

/** The same draws at each run. */
function dice(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}
const NEON = derive({ background: "#0d0818", accent: "#ff5fb8", text: "#f1e8ff", signal: "#54e0c8", warning: "#ffc35c", error: "#ff5a5a" });
const LOOK = { letters: "exo", corners: "round", ground: "glow", band: "fade", bars: "filled", colors: NEON };

test("the app's own themes have nothing to repair, and each can be the start of another", () => {
  for (const theme of APP_THEMES) assert.deepEqual(themeProblems(theme.colors), [], theme.id);
  assert.deepEqual(themeBases().map(({ id }) => id), APP_THEMES.map(({ id }) => id));
  for (const { id, look } of themeBases()) assert.deepEqual(parseLook(look), look, id);
});

test("six colours give the thirteen", () => {
  assert.deepEqual(Object.keys(NEON).sort(), [...COLOR_TOKENS].sort());
  for (const value of Object.values(NEON)) assert.match(value, /^#[0-9a-f]{6}$/);
  assert.deepEqual(themeProblems(NEON), []);
});

test("what cannot be read, or hides a danger, is said and repaired", () => {
  const dark = derive({ background: "#101418", accent: "#33475c", text: "#6d7680", signal: "#73c9a4", warning: "#df7a5c", error: "#df696c" });
  assert.deepEqual(themeProblems(dark).map(({ what }) => what), ["text", "accent", "same"]);
  assert.ok(!themeProblems(fixTheme(dark, "text", true)).some(({ what }) => what === "text"));
  assert.ok(apart(fixTheme(dark, "same", true).warning, fixTheme(dark, "same", true).error) > 0.06);
  assert.equal(fixTheme(dark, "text", false).panel, dark.panel, "with every colour shown, only that one changes");
});

test("any palette can be repaired, a grey one too", () => {
  for (let grey = 0; grey < 256; grey++) {
    const one = `#${grey.toString(16).padStart(2, "0").repeat(3)}`;
    for (const ink of ["#000000", "#ffffff", one]) {
      const c = derive({ background: one, accent: ink, text: ink, signal: one, warning: one, error: one });
      assert.deepEqual(themeProblems(fixAll(c, true)), [], `${one} ${ink}`);
    }
  }
  const random = dice(7);
  const any = () => `#${Array.from({ length: 3 }, () => Math.floor(random() * 256).toString(16).padStart(2, "0")).join("")}`;
  for (let round = 0; round < 3000; round++) {
    const six = { background: any(), accent: any(), text: any(), signal: any(), warning: any(), error: any() };
    assert.deepEqual(themeProblems(fixAll(derive(six), true)), [], JSON.stringify(six));
    const all = Object.fromEntries(COLOR_TOKENS.map((token) => [token, any()]));
    assert.deepEqual(themeProblems(fixAll(all, false)), [], JSON.stringify(all));
  }
});

test("SURPRISE ME is always readable and made of known choices", () => {
  const random = dice(3);
  for (let round = 0; round < 500; round++) {
    const look = surpriseTheme(random);
    assert.deepEqual(themeProblems(look.colors), []);
    assert.deepEqual(parseLook(look), look);
  }
});

test("a made theme is only colours and known choices", () => {
  assert.deepEqual(parseLook({ ...LOOK, pattern: "url(https://example.com)" }), LOOK, "anything else is left out");
  for (const change of [{ letters: "comic" }, { ground: "url(x)" }, { band: null }, { bars: 1 }, { colors: { ...NEON, text: "red" } }, { colors: { ...NEON, text: "#FFFFFF" } }, { colors: {} }]) {
    assert.equal(parseLook({ ...LOOK, ...change }), null, JSON.stringify(change));
  }
  assert.equal(parseLook(null), null);
  assert.equal(parseMade({ ...LOOK, id: "mine-1" }), null, "it has a name");
  for (const list of [LETTERS, CORNERS, GROUNDS, BANDS, BARS]) assert.equal(new Set(list.map(({ id }) => id)).size, list.length);
});

test("worn, it sets every variable; a theme of the app then leaves nothing of it", () => {
  const set = new Map();
  const root = { style: { setProperty: (name, value) => set.set(name, value), removeProperty: (name) => set.delete(name) }, dataset: {} };
  const text = lookText({ ...LOOK, id: "mine-1", name: "SECRET NAME" });
  assert.ok(!text.includes("SECRET"), "its name stays in SETTINGS");
  assert.equal(applyAppTheme(root, text).id, "mine-1");
  assert.deepEqual(root.dataset, { appTheme: "made", appLetters: "exo", appBars: "filled" });
  assert.equal(set.get("--accent"), "#ff5fb8");
  assert.equal(set.get("--round"), "2");
  assert.ok(Object.values(themeVariables(appTheme(text))).every((value) => value && !/undefined|url/.test(value)));
  assert.equal(themeText(text), text);

  applyAppTheme(root, "brass");
  assert.equal(set.size, 0);
  assert.deepEqual(root.dataset, {});
  for (const wrong of ["{", "{}", '{"id":"x"}', lookText({ ...LOOK, id: "" })]) assert.equal(themeText(wrong), "brass", wrong);
});

test("a light one is drawn as light", () => {
  const paper = derive({ background: "#efe9dc", accent: "#8a4b1f", text: "#2a241d", signal: "#22684a", warning: "#8f5a00", error: "#b3261e" });
  assert.deepEqual(themeProblems(paper), []);
  assert.equal(appTheme(lookText({ ...LOOK, id: "paper", colors: paper })).scheme, "light");
  assert.ok(contrast(paper["accent-bright"], paper.panel) > contrast(paper.accent, paper.panel));
});

test("a colour typed by hand", () => {
  assert.equal(typedColor(" #FF5fb8 "), "#ff5fb8");
  assert.equal(typedColor("f0a"), "#ff00aa");
  for (const wrong of ["", "#12", "red", "#12345g", "#1234567"]) assert.equal(typedColor(wrong), null, wrong);
});

test("no page's own style reaches the whole app: every style is in one file, and one stopped the scrolling", () => {
  const folder = new URL("../src/", import.meta.url);
  for (const name of readdirSync(folder).filter((one) => one.endsWith(".svelte"))) {
    assert.doesNotMatch(readFileSync(new URL(name, folder), "utf8"), /^\s*:global\((?:html|body|:root|\*)\s*\)\s*[,{]/m, name);
  }
});
