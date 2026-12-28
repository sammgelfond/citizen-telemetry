import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { keyCapLabel, SUPPORTED_KEY_CODES } from "../../web/src/cockpit.ts";
import { hudFromPreset, HUD_BACKGROUNDS, HUD_PRESETS, HUD_SHOW, MAX_HUD_SIZE, MIN_HUD_SIZE, MIN_OPACITY } from "../../web/src/huds.ts";
import { TEMPLATES } from "../../web/src/templates.ts";
import { fromTemplate } from "../../web/src/cockpit.ts";
import { make, makeInsert } from "../make-ours.mjs";
import { insert as everyones } from "../src/insert.mjs";
import { ours } from "../src/ours.mjs";
import { CARDS, CONTROLS, DASH, DECORS, DISPLAYS, HUD, MAX_BUTTONS, MAX_PAGES, SHOW, THEMES, TYPES, WHATS, cleanDashboard, cleanHud, cleanPanel, cleanWidget, keyName, whatOf } from "../src/panel.mjs";
import { MANY, insult, look, print, risksOf, themeKind } from "../src/robot.mjs";
import { CHOICES, TOKENS, problemsOf } from "../src/theme.mjs";
import { COLOR_TOKENS, BANDS, BARS, CORNERS, GROUNDS, LETTERS, MAX_THEME_NAME, parseLook } from "../../web/src/themeShapes.ts";
import { themeBases, themeProblems } from "../../web/src/themeMaker.ts";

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
/** As the store gives them to the robot. */
const insert = everyones.map((one) => ({ ...one, insert: true }));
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

test("what is ours is up to date, and the robot has nothing against them", () => {
  // Git may write it with the line ends of Windows.
  assert.equal(readFileSync(new URL("../src/ours.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n"), make());
  assert.equal(readFileSync(new URL("../src/insert.mjs", import.meta.url), "utf8").replaceAll("\r\n", "\n"), makeInsert());
  for (const one of ours) {
    const others = [...everyones, ...ours.filter((other) => other !== one).map((other) => ({ title: other.panel.title, print: print(other.panel) }))];
    const seen = look({ ...one, what: whatOf(one.panel) }, others);
    assert.equal(seen.answer, "online", `${one.id} ${JSON.stringify(seen.checks)}`);
  }
  assert.deepEqual(ours.filter((one) => risksOf(one.panel).length).map((one) => one.id), ["ours-complete", "ours-dogfight", "ours-widget-eject-cover"]);
  assert.deepEqual(WHATS.map((what) => ours.filter((one) => whatOf(one.panel) === what).length), [8, 8, 9, 12, 8]);
  assert.equal(new Set(ours.map((one) => one.id)).size, ours.length);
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

// --- HUDs and widgets ---------------------------------------------------------------------------------------------------

const ready = (id) => fromTemplate(TEMPLATES.find((one) => one.id === id).widget, []);
/** A HUD of a player: a ready-made one with another colour. */
const hud = (change = () => {}, id = "combat") => {
  const { name, theme, buttons, width, height, background, opacity, show } = hudFromPreset(HUD_PRESETS.find((one) => one.id === id), ready, new Set());
  const panel = copy(JSON.parse(JSON.stringify({ title: name, grid: "48x27", theme, buttons, hud: { width, height, background, opacity, show } })));
  panel.title = "MY HUD";
  panel.buttons[0].style.accent = "#12ab34";
  const data = { what: "hud", panel, kind: "COMBAT", about: "", by: "" };
  change(panel, data);
  return data;
};
const widget = (id, change = () => {}) => {
  const panel = JSON.parse(JSON.stringify({ title: "MINE", size: { w: 2, h: 1.333 }, buttons: [{ ...ready(id), id: "one" }] }));
  panel.buttons[0].style = { ...panel.buttons[0].style, accent: "#12ab34" };
  const data = { what: "widget", panel, about: "", by: "" };
  change(panel.buttons[0], panel, data);
  return data;
};

test("a HUD's limits are the app's", () => {
  assert.deepEqual([HUD.width, HUD.height, HUD.opacity], [[MIN_HUD_SIZE.width, MAX_HUD_SIZE.width], [MIN_HUD_SIZE.height, MAX_HUD_SIZE.height], [MIN_OPACITY, 100]]);
  assert.deepEqual([HUD.backgrounds, HUD.show], [[...HUD_BACKGROUNDS], [...HUD_SHOW]]);
});

test("a clean HUD is in at once, and whatever could press a key is refused", () => {
  const seen = look(hud(), insert);
  assert.equal(seen.answer, "online", JSON.stringify(seen.checks));
  assert.deepEqual([seen.what, seen.panel.hud.width > 0, seen.checks.length], ["hud", true, 6]);
  assert.equal(look(hud((panel) => panel.buttons.splice(1))).answer, "online", "one part is enough");
  assert.equal(look(hud((_, data) => (data.kind = "ON FOOT"))).answer, "online");
  const bad = {
    "a button": (panel) => (panel.buttons[0] = { ...copy(CARGO.panel.buttons.find((one) => one.key)), pos: panel.buttons[0].pos }),
    "a zone with a key": (panel) => panel.buttons.push({ ...JSON.parse(JSON.stringify(ready("card-fuel"))), id: "z", pos: { page: 0, x: 0, y: 0, w: 1, h: 1 }, actions: [{ id: "a", label: "A", key: { code: "KeyN" } }] }) && panel.buttons.splice(0, panel.buttons.length - 1),
    "another page": (panel) => (panel.buttons[0].pos.page = 1),
    "another grid": (panel) => (panel.grid = "16x10"),
    "too wide": (panel) => (panel.hud.width = 5000),
    "its place on the screen": (panel) => (panel.hud.x = 5),
    "no window": (panel) => delete panel.hud,
    "a rule without a value": (panel) => (panel.hud.show = { when: "value", field: null, equals: null }),
    "a link in its rule": (panel) => (panel.hud.show = { when: "value", field: "vehicle.speed", equals: "evil.com" }),
    "a kind of the panels": (_, data) => (data.kind = "PHONE")
  };
  for (const [name, change] of Object.entries(bad)) assert.equal(state(look(hud(change)), "panel"), "bad", name);
  assert.equal(state(look(hud((panel) => (panel.buttons = []))), "full"), "bad", "empty");
  assert.equal(look(hud((panel) => (panel.title = "FUCK"))).answer, "refused");
});

test("what every player has already is not shared, whatever its name and its size", () => {
  const same = look(hud((panel) => (panel.buttons[0].style.accent = ready(HUD_PRESETS.find((one) => one.id === "combat").widgets[0].template).style.accent)), insert);
  assert.equal(state(same, "new"), "bad");
  assert.match(same.checks.find((one) => one.id === "new").note, /^ADD A HUD already has it: “COMBAT HUD”$/);
  for (const id of ["eject", "card-fuel", "gear"]) {
    const seen = look(widget(id, (button) => (button.style = JSON.parse(JSON.stringify(ready(id).style)))), insert);
    assert.match(seen.checks.find((one) => one.id === "new").note, /^INSERT already has it/, id);
  }
  assert.equal(look(widget("gear", (button) => (button.label = "WHEELS")), insert).answer, "online", "another name is another widget");
});

test("a clean widget is in at once, with the kind it has in INSERT", () => {
  const kinds = { "flight-ready": "BUTTONS", eject: "SWITCHES", gear: "SWITCHES", "hydrogen-bar": "SCREENS", "card-fuel": "DASHBOARD" };
  for (const [id, kind] of Object.entries(kinds)) {
    const seen = look(widget(id), insert);
    assert.deepEqual([seen.answer, seen.kind, seen.what], ["online", kind, "widget"], `${id} ${JSON.stringify(seen.checks)}`);
    assert.deepEqual(seen.panel.size, { w: 2, h: 1.333 });
  }
  const pressed = ["key", "gameAction", "steps"];
  for (const one of TEMPLATES.filter((one) => ["buttons", "switches", "screens", "dashboard", "decor"].includes(one.tab) && one.widget.decor !== "image" && (one.widget.type !== "display" || one.widget.state?.field))) {
    const presses = pressed.some((name) => one.widget[name]) || one.widget.actions?.some((zone) => zone.key || zone.gameAction);
    if (["buttons", "switches"].includes(one.tab) && !presses) continue; // Its key is still to choose.
    const seen = look({ what: "widget", panel: JSON.parse(JSON.stringify({ title: one.name, size: one.size, buttons: [{ ...ready(one.id), id: "one" }] })) });
    assert.equal(seen.answer, "online", `${one.id} ${JSON.stringify(seen.checks)}`);
  }
});

test("a widget that does nothing, hides what it does or is not one widget", () => {
  assert.equal(state(look(widget("flight-ready", (button) => Object.assign(button, { key: null, gameAction: null, press: "tap" }))), "full"), "bad");
  const eject = look(widget("eject", (button) => (button.label = "COFFEE")));
  assert.deepEqual([eject.answer, state(eject, "honest")], ["waiting", "doubt"]);
  assert.equal(look(widget("eject")).answer, "online");
  for (const change of [
    (button, panel) => panel.buttons.push(button), (_, panel) => (panel.buttons = []), (_, panel) => (panel.size.w = 9), (_, panel) => (panel.size.h = 0), (_, panel) => delete panel.size,
    (button) => (button.look = { idle: { background: { image: "0123456789abcdef0123456789abcdef.png" } } }), (button) => (button.hidden = true), (button) => (button.label = "")
  ]) assert.equal(state(look(widget("flight-ready", change)), "panel"), "bad", String(change));
  assert.throws(() => cleanWidget({ title: "A", size: { w: 1, h: 1 }, buttons: [{ ...ready("flight-ready"), type: "decor", decor: "image", key: null, gameAction: null }] }));
  for (const nothing of [null, "x", {}, { hud: null }]) assert.throws(() => cleanHud(nothing)) || assert.throws(() => cleanWidget(nothing));
});

test("each sort is only like its own, and its doubts have its name", () => {
  const one = look(widget("card-fuel")).panel;
  assert.notEqual(print(one).join(), print({ ...one, size: undefined }).join());
  assert.match(look(widget("card-fuel"), [], MANY).doubts[0].en, /3 widgets today/);
  assert.match(look(hud(), [], MANY).doubts[0].fr, /3 HUDs aujourd'hui/);
});

// --- dashboards ---------------------------------------------------------------------------------------------------------

/** A dashboard of a player: a ready-made one with another instrument's place. */
const dashboard = (change = () => {}, id = "starfighter") => {
  const panel = copy(ours.find((one) => one.id === `ours-dashboard-${id}`).panel);
  panel.title = "MY SCREENS";
  panel.buttons = panel.buttons.slice(1);
  const data = { what: "dashboard", panel, kind: "COMBAT", about: "", by: "Marlow" };
  change(panel, data);
  return data;
};

test("a dashboard has the lists of the app, and its limits", () => {
  const rules = readFileSync(new URL("../../src-tauri/src/dashboards.rs", import.meta.url), "utf8");
  const themes = readFileSync(new URL("../../src-tauri/src/preferences.rs", import.meta.url), "utf8");
  const list = (name, text = rules) => [...new RegExp(`const ${name}: [^=]+= \\[([^\\]]+)\\]`).exec(text)[1].matchAll(/"([^"]+)"/g)].map((found) => found[1]);
  const names = { INSTRUMENTS: "instruments", PAGES: "pages", NUMBERS: "numbers", VIEWS: "views", BACKS: "backs", SHADES: "shades" };
  for (const [name, mine] of Object.entries(names)) assert.deepEqual(DASH[mine], list(name), name);
  assert.deepEqual(DASH.themes, list("THEMES", themes));
  for (const [name, [from, to]] of [["size", DASH.size], ["x", DASH.x], ["y", DASH.y]]) assert.match(rules, new RegExp(`"${name}": number\\(.*, ${from.toFixed(1)}, ${to.toFixed(1)}, `), name);
});

test("a dashboard is in at once; one for on foot is ON FOOT, whatever is said", () => {
  const seen = look(dashboard());
  assert.deepEqual([seen.answer, seen.what, seen.kind, whatOf(seen.panel), risksOf(seen.panel)], ["online", "dashboard", "COMBAT", "dashboard", []]);
  assert.equal(look(dashboard(undefined, "boots-on")).kind, "ON FOOT");
  assert.equal(look(dashboard((_, data) => (data.kind = "ON FOOT"))).answer, "refused", "it is for a ship");
});

test("the same dashboard in another theme is not another dashboard", () => {
  const others = ours.filter((one) => one.panel.dash).map((one) => ({ title: one.panel.title, print: print(one.panel) }));
  const ready = copy(ours.find((one) => one.id === "ours-dashboard-starfighter").panel);
  ready.title = "MINE";
  ready.dash.theme = "crimson";
  const seen = look({ what: "dashboard", panel: ready, kind: "COMBAT" }, others);
  assert.deepEqual([seen.answer, seen.checks.find((one) => one.id === "new").note], ["refused", "“STARFIGHTER” is the same dashboard"]);
  assert.equal(look(dashboard(), others).answer, "online");
});

test("a dashboard that presses a key, or holds anything unknown, is refused", () => {
  const changes = {
    key: (panel) => (panel.buttons[0] = { ...panel.buttons[0], type: "button", card: null, piece: null, key: { code: "KeyN" } }),
    zone: (panel) => (panel.buttons[0].actions = [{ id: "a", label: "A", key: { code: "KeyN" } }]),
    "own theme": (panel) => (panel.dash.theme = "theme-abc"),
    "another field": (panel) => (panel.dash.script = "x"),
    "far planet": (panel) => (panel.dash.back.size = 99_999),
    world: (panel) => (panel.dash.back.world = "../../x"),
    page: (panel) => (panel.buttons.find((one) => one.card === "dash-sc-screen").piece.page = "XXX"),
    "a piece on a card": (panel) => Object.assign(panel.buttons[0], { card: "fuel", piece: { page: "NAV" } }),
    "an instrument on a HUD": (panel, data) => {
      delete panel.dash;
      Object.assign(data, { what: "hud" });
      panel.hud = { width: 400, height: 200, background: "glass", opacity: 90, show: { when: "ship" } };
    },
    empty: (panel) => (panel.buttons = [])
  };
  for (const [name, change] of Object.entries(changes)) assert.equal(look(dashboard(change)).answer, "refused", name);
  assert.throws(() => cleanDashboard(null));
});

// --- themes --------------------------------------------------------------------------------------------------------------

const NEON = ours.find((one) => one.id === "ours-theme-midnight-neon").panel;
/** A theme of a player: ours, a little different. */
const theme = (change = () => {}) => {
  const data = { what: "theme", panel: { title: "MY NIGHT", look: copy(NEON.look) }, about: "", by: "Marlow" };
  data.panel.look.colors.edge = "#443355";
  change(data.panel.look, data);
  return data;
};

test("a theme has the lists of the app, and its rules", () => {
  assert.deepEqual(TOKENS, [...COLOR_TOKENS]);
  for (const [name, list] of Object.entries({ letters: LETTERS, corners: CORNERS, ground: GROUNDS, band: BANDS, bars: BARS })) assert.deepEqual(CHOICES[name], list.map((one) => one.id), name);
  assert.equal(look(theme((_, data) => (data.panel.title = "X".repeat(MAX_THEME_NAME)))).answer, "online");
  assert.equal(look(theme((_, data) => (data.panel.title = "X".repeat(MAX_THEME_NAME + 1)))).answer, "refused");
  let seed = 5;
  const any = () => `#${((seed = (seed * 48271) % 2147483647) & 0xffffff).toString(16).padStart(6, "0")}`;
  for (let i = 0; i < 2000; i += 1) {
    const colors = Object.fromEntries(TOKENS.map((token) => [token, any()]));
    const [app, here] = [themeProblems(colors), problemsOf(colors)];
    assert.deepEqual([app.filter((one) => !["same", "well"].includes(one.what)).map((one) => one.what), app.some((one) => one.what === "same"), app.some((one) => one.what === "well")],
      [here.read, here.danger.includes("warning"), here.danger.includes("signal")]);
  }
});

test("a theme is in at once when it can be read; its kind is found", () => {
  const seen = look(theme());
  assert.deepEqual([seen.answer, seen.what, seen.kind, seen.checks.map((one) => one.id)], ["online", "theme", "DARK", ["panel", "read", "danger", "words", "new"]]);
  assert.deepEqual([whatOf(seen.panel), seen.panel.buttons, parseLook(seen.panel.look)], ["theme", [], seen.panel.look]);
  assert.equal(themeKind(ours.find((one) => one.id === "ours-theme-paper").panel.look), "LIGHT");
});

test("a theme that hides a danger, or anything that is not a theme, is refused", () => {
  const refused = (change) => {
    const seen = look(theme(change), insert);
    assert.equal(seen.answer, "refused");
    return seen.checks.find((one) => one.state === "bad");
  };
  assert.deepEqual(refused((it) => (it.colors.text = "#2a2035")), { id: "read", state: "bad", note: "Hard to read on the cards: Text" });
  assert.deepEqual(refused((it) => (it.colors.warning = it.colors.error)), { id: "danger", state: "bad", note: "WORTH A LOOK looks like DANGER" });
  assert.equal(refused((_, data) => (data.panel.title = "FUCK")).id, "words");
  assert.equal(refused((_, data) => (data.about = "See www.example.com")).id, "panel");
  for (const change of [
    (it) => (it.colors.text = "url(x)"), (it) => (it.colors.text = "#FFFFFF"), (it) => delete it.colors.edge, (it) => (it.colors.more = "#ffffff"), (it) => (it.pattern = "url(https://x)"),
    (it) => (it.letters = "comic"), (_, data) => (data.panel.look = null), (_, data) => (data.panel.buttons = copy(CARGO.panel.buttons))
  ]) assert.equal(refused(change).id, "panel");
  const brass = themeBases()[0].look;
  assert.match(refused((_, data) => (data.panel.look = copy(brass))).note, /^The app already has it: “BRASS”$/);
});
