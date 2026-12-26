import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { keyCapLabel, SUPPORTED_KEY_CODES } from "../../web/src/cockpit.ts";
import { make } from "../make-ours.mjs";
import { ours } from "../src/ours.mjs";
import { CARDS, CONTROLS, DECORS, DISPLAYS, MAX_BUTTONS, MAX_PAGES, SHOW, THEMES, TYPES, cleanPanel, keyName } from "../src/panel.mjs";
import { draw } from "../src/picture.mjs";
import { insult, look, print, risksOf } from "../src/robot.mjs";

const RULES = readFileSync(new URL("../../src-tauri/src/controls.rs", import.meta.url), "utf8");
const copy = (value) => structuredClone(value);
const CARGO = ours.find((one) => one.id === "ours-cargo-run");
/** A panel of a player: ours, a little different. */
const sent = (change = () => {}) => {
  const data = copy({ panel: CARGO.panel, kind: CARGO.kind, about: CARGO.about, by: "Marlow" });
  data.panel.title = "MY RUN";
  data.panel.buttons.splice(0, 3);
  change(data.panel, data);
  return data;
};
const state = (seen, id) => seen.checks.find((one) => one.id === id).state;

test("the lists and limits are the app's", () => {
  const list = (name) => [...new RegExp(`const ${name}: [^=]+= \\[([^\\]]+)\\]`).exec(RULES)[1].matchAll(/"([^"]+)"/g)].map((found) => found[1]);
  for (const [name, mine] of Object.entries({ WIDGET_TYPES: TYPES, CARDS, CONTROL_KINDS: CONTROLS, DECOR_KINDS: DECORS, DISPLAY_STYLES: DISPLAYS, THEMES, PANEL_SHOW: SHOW })) assert.deepEqual(mine, list(name), name);
  assert.ok(RULES.includes(`const MAX_BUTTONS: usize = ${MAX_BUTTONS};`) && RULES.includes(`const MAX_PAGES: i64 = ${MAX_PAGES};`));
});

test("every key of the app has its name, the same as in the app", () => {
  for (const code of SUPPORTED_KEY_CODES) {
    const name = keyName(code);
    assert.ok(name, code);
    if (/^(Key|Digit|F\d|Numpad\d)/.test(code) || ["Backspace", "Tab", "Space"].includes(code)) assert.equal(name, keyCapLabel(code, ""), code);
  }
  for (const wrong of ["constructor", "MetaLeft", "KeyAA", "F13", "", null, 5]) assert.equal(keyName(wrong), null);
});

test("a panel the app accepts is accepted here, unless it holds a picture or something hidden", () => {
  const { cases } = JSON.parse(readFileSync(new URL("../../src-tauri/tests/data/controls.json", import.meta.url), "utf8"));
  let [taken, refused] = [0, 0];
  for (const { answer } of cases) for (const panel of answer.ok?.panels ?? []) {
    const text = JSON.stringify(panel);
    const without = /"image":"|"hidden":true/.test(text) || panel.buttons.some((one) => !one.pos);
    if (without) {
      assert.throws(() => cleanPanel(panel));
      refused += 1;
    } else {
      cleanPanel(panel);
      taken += 1;
    }
  }
  assert.ok(taken > 20 && refused > 3, `${taken} ${refused}`);
});

test("our own panels are up to date, and the robot has nothing against them", () => {
  // Git may write it with the line ends of Windows.
  assert.equal(readFileSync(new URL("../src/ours.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n"), make());
  for (const one of ours) {
    const seen = look(one, ours.filter((other) => other !== one).map((other) => ({ title: other.panel.title, print: print(other.panel) })));
    assert.equal(seen.answer, "online", `${one.id} ${JSON.stringify(seen.checks)}`);
  }
  assert.deepEqual(ours.filter((one) => risksOf(one.panel).length).map((one) => one.id), ["ours-complete", "ours-dogfight"]);
});

test("a clean panel is in at once, and one that starts from another too, but not the very same", () => {
  const seen = look(sent(), [{ title: "CARGO RUN", print: print(CARGO.panel) }]);
  assert.equal(seen.answer, "online");
  assert.ok(seen.checks.every((one) => one.state === "ok") && seen.checks.length === 6);
  const same = look({ ...copy(CARGO), by: "" }, [{ title: "CARGO RUN", print: print(CARGO.panel) }]);
  assert.equal(same.answer, "refused");
  assert.equal(state(same, "new"), "bad");
  const renamed = sent((panel) => (panel.buttons = copy(CARGO.panel.buttons).map((one) => ({ ...one, label: "X", style: { ...one.style, accent: "#ff0000" } }))));
  assert.equal(look(renamed, [{ title: "CARGO RUN", print: print(CARGO.panel) }]).answer, "online", "other names and colours");
  const near = sent((panel) => (panel.buttons = copy(CARGO.panel.buttons).slice(0, -1)));
  assert.equal(look(near, [{ title: "CARGO RUN", print: print(CARGO.panel) }]).answer, "online");
  const titled = sent((panel) => (panel.title = "MINE") && (panel.buttons = copy(CARGO.panel.buttons)));
  assert.equal(look(titled, [{ title: "CARGO RUN", print: print(CARGO.panel) }]).answer, "refused", "a title alone is not another panel");
});

test("whatever is not a panel is refused", () => {
  const bad = {
    "a program": (panel) => (panel.run = "cmd.exe"),
    "a field in a button": (panel) => (panel.buttons[0].onclick = "alert(1)"),
    "a field in a key": (panel) => (panel.buttons[0].key.macro = [1]),
    "a prototype": (panel) => (panel.buttons[0].style = JSON.parse('{"__proto__": {"a": 1}}')),
    "a picture": (panel) => (panel.buttons[0].look = { idle: { background: { image: "0123456789abcdef0123456789abcdef.png" } } }),
    "something hidden": (panel) => (panel.buttons[0].hidden = true),
    "a key the app has not": (panel) => (panel.buttons[0].key.code = "MetaLeft"),
    "a colour that is CSS": (panel) => (panel.buttons[0].style.accent = "red;background:url(//x)"),
    "a control character": (panel) => (panel.title = "A\u202eB"),
    "a long name": (panel) => (panel.title = "x".repeat(41)),
    "outside its page": (panel) => (panel.buttons[0].pos.x = 15),
    "two on one place": (panel) => (panel.buttons[1].pos = { ...panel.buttons[0].pos }),
    "too many": (panel) => (panel.buttons = Array(49).fill(panel.buttons[0])),
    "a link": (panel) => (panel.buttons[0].label = "see evil.com"),
    "a link in the text": (_, data) => (data.about = "join discord.gg/abc"),
    "no kind": (_, data) => (data.kind = "toString"),
    "a sequence too long": (panel) => Object.assign(panel.buttons[0], { press: "sequence", key: null, gameAction: null, steps: Array(4).fill({ key: { code: "KeyN" }, press: "hold", holdMs: 3000, delayMs: 0 }) })
  };
  for (const [name, change] of Object.entries(bad)) {
    const seen = look(sent(change));
    assert.equal(seen.answer, "refused", name);
    assert.equal(state(seen, "panel"), "bad", name);
    assert.ok(!JSON.stringify(seen.checks).includes("cmd.exe"));
  }
  for (const data of [{}, { panel: null }, { panel: [] }, { panel: "x" }, { panel: { buttons: {} } }]) assert.equal(look(data).answer, "refused");
});

test("empty or broken panels, and what closes the game, are refused", () => {
  const few = look(sent((panel) => panel.buttons.splice(2)));
  assert.equal(state(few, "full"), "bad");
  const dead = look(sent((panel) => panel.buttons.forEach((one, i) => i > 3 && Object.assign(one, { key: null, gameAction: null }))));
  assert.equal(state(dead, "full"), "bad");
  assert.equal(dead.answer, "refused");
  const closing = look(sent((panel) => (panel.buttons.find((one) => one.key).key = { code: "F4", alt: true })));
  assert.equal(state(closing, "keys"), "bad");
});

test("a button that hides what it does waits for the owner", () => {
  const with_ = (label, change) => look(sent((panel) => Object.assign(panel.buttons.find((one) => one.key), { label }, change)));
  const lights = with_("LIGHTS", { key: { code: "KeyY", alt: true, rightAlt: true, label: "L" } });
  assert.equal(lights.answer, "waiting");
  assert.match(lights.doubts[0].en, /LIGHTS.*ejects/);
  assert.match(lights.doubts[0].fr, /LIGHTS.*éjecte/);
  assert.equal(lights.panel.buttons.find((one) => one.label === "LIGHTS").key.label, "Y", "its key says what it really is");
  assert.equal(with_("BAIL OUT, EJECT", { key: { code: "KeyY", alt: true } }).answer, "online");
  assert.equal(with_("ÉJECTION", { key: { code: "KeyY", alt: true } }).answer, "online");
  assert.equal(with_("COFFEE", { key: { code: "Backspace" } }).answer, "waiting");
  assert.equal(with_("COFFEE", { key: null, gameAction: "v_self_destruct" }).answer, "waiting");
});

test("insults: the plain ones are refused, the hidden ones are asked about, and no word of the game is one", () => {
  for (const text of ["fuck you", "CONNARD", "Enculé", "Hurensohn!", "сука"]) assert.equal(insult(text), "sure", text);
  for (const text of ["sh1t", "F.U.C.K", "f u c k", "fuuuck", "c0nn@rd", "bite"]) assert.equal(insult(text), "maybe", text);
  for (const text of ["COCKPIT", "COMPUTER", "PUSH IT", "CLASS", "ASSAULT", "SCUNTHORPE", "MISSILES", "G-SAFE", "NAV / SCM", "V/S", "MODULE 1", "Atterrissage", "Übersicht", "3 2 1"]) assert.equal(insult(text), null, text);
  assert.equal(look(sent((panel) => (panel.title = "FUCK"))).answer, "refused");
  const seen = look(sent((_, data) => (data.by = "sh1t")));
  assert.equal(seen.answer, "waiting");
});

test("someone who sends many waits", () => {
  assert.equal(look(sent(), [], 2).answer, "online");
  assert.equal(look(sent(), [], 3).answer, "waiting");
});

test("the drawing holds the player's words as words", () => {
  const { panel } = look(sent((panel) => (panel.buttons[0].label = `<script>"&'`)));
  const svg = draw(panel);
  assert.ok(!svg.includes("<script") && svg.includes("&#60;script"));
  assert.ok(draw(ours[0].panel).includes("#7a1f1f"), "what ejects is red");
});
