import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { cleanPanel } from "../../gallery/src/panel.mjs";
import { ours } from "../../gallery/src/ours.mjs";
import { look, risksOf } from "../../gallery/src/robot.mjs";
import { ANSWERS, changesOf, CHECKS, checkText, forGallery, inPlaceOf, KINDS, MARKS, MAX_ABOUT, MAX_AT_ONCE, MAX_BY, newerPanels, newsText, parseAnswer, pressesOf, REASONS, REPORTS, RISK_TAGS, riskText, shownPanels, whenText } from "../src/gallery.ts";
import { PANEL_VALUES } from "../src/hudSample.ts";
import { PRESETS } from "../src/presets.ts";
import { fromTemplate, gridOf, pageLayout, panelFromPreset } from "../src/cockpit.ts";
import { MAX_TEMPLATE_NAME, parseUserTemplates, templateFrom, TEMPLATES } from "../src/templates.ts";
import { list, number } from "./server.mjs";

const DAY = 86_400_000;
const line = (id, more = {}) => ({ id, title: id.toUpperCase(), by: "", kind: "HAULING", about: "", at: 0, added: 0, risks: [], ours: false, ...more });

test("the lists and limits are the server's", () => {
  assert.deepEqual([...KINDS], list("gallery", "KINDS"));
  assert.deepEqual(REPORTS.map((one) => one.id), list("gallery", "WHYS"));
  assert.deepEqual(Object.keys(REASONS), list("gallery", "REASONS"));
  assert.deepEqual([...MARKS], list("gallery", "MARKS"));
  assert.deepEqual(Object.keys(RISK_TAGS), list("gallery", "RISKS"));
  for (const [name, mine] of Object.entries({ MAX_ABOUT, MAX_BY, MAX_AT_ONCE })) assert.equal(mine, number("gallery", name));
});

test("panels are found by kind and by words, and put in order", () => {
  const all = [line("cargo", { added: 2, at: 1 }), line("mole", { kind: "MINING & SALVAGE", by: "Kestrel", about: "For the big rocks", added: 5, at: 3 }), line("night", { added: 2, at: 2 })];
  const ids = (kind, find, sort) => shownPanels(all, { kind, find, sort }).map((one) => one.id);
  assert.deepEqual(ids("ALL", "", "MOST ADDED"), ["mole", "night", "cargo"]);
  assert.deepEqual(ids("ALL", "", "NEWEST"), ["mole", "night", "cargo"]);
  assert.deepEqual(ids("HAULING", " ", "NEWEST"), ["night", "cargo"]);
  assert.deepEqual(ids("ALL", "ROCKS kest", "NEWEST"), ["mole"]);
  assert.deepEqual(all.map((one) => one.id), ["cargo", "mole", "night"], "the list itself does not move");
});

test("what a player hid is out of the way, and their favourites are together", () => {
  const all = [line("cargo", { at: 3 }), line("mole", { kind: "MINING & SALVAGE", at: 2 }), line("night", { at: 1 })];
  const marks = { cargo: "hidden", night: "favourite", gone: "favourite" };
  const ids = (kind, find, only) => shownPanels(all, { kind, find, sort: "NEWEST", marks, only }).map((one) => one.id);
  assert.deepEqual(ids("ALL", "", null), ["mole", "night"]);
  assert.deepEqual(ids("ALL", "", "favourite"), ["night"]);
  assert.deepEqual(ids("ALL", "", "hidden"), ["cargo"]);
  assert.deepEqual(ids("ALL", "cargo", null), [], "not even when it is looked for");
  assert.deepEqual(ids("MINING & SALVAGE", "", "favourite"), []);
});

test("a new version is told of what is in the cockpit, once", () => {
  const panels = [line("a", { version: 2 }), line("b", { version: 1 }), line("c", { version: 0 }), line("d", { version: 3 }), line("e", { version: 1 })];
  const newer = newerPanels({ panels, versions: { a: 1, b: 1 }, marks: { e: "hidden" } }, new Set(["a", "b", "c", "e"]));
  assert.deepEqual([...newer], ["a"], "not b: they have it; not d: not in the cockpit; not e: hidden");
  assert.deepEqual(shownPanels(panels, { kind: "ALL", find: "", sort: "NEWEST", only: "newer", newer }).map((one) => one.id), ["a"]);
});

test("what a new version presses that theirs does not", () => {
  const mine = ours.find((one) => one.id === "ours-cargo-run").panel;
  const next = structuredClone(mine);
  assert.deepEqual(changesOf(mine, next), []);
  const [first, second] = next.buttons.filter((one) => one.key && one.press !== "sequence");
  const was = pressesOf(mine).find((one) => one.name === first.label).does;
  first.key = { code: "F7", label: "F7", ctrl: false, shift: false, alt: false };
  const gone = second.label;
  second.label = "OTHER";
  const changes = changesOf(mine, next);
  const said = (name) => changes.find((one) => one.name === name);
  assert.equal(changes.length, 3);
  assert.equal(said(first.label).was, was);
  assert.ok(said(first.label).now.includes("F7"));
  assert.ok(said("OTHER").was === null && said(gone).now === null);
});

test("a new version takes the place of theirs, with their own SHOW WHEN", () => {
  const next = { ...ours.find((one) => one.id === "ours-complete").panel, id: "other" };
  const mine = { ...next, id: "panel-7", pageShow: ["nav", "foot", "ship"] };
  assert.deepEqual([inPlaceOf(mine, next).id, inPlaceOf(mine, next).pageShow], ["panel-7", ["nav", "foot"]], "it has two pages");
  assert.deepEqual(inPlaceOf({ ...mine, pageShow: ["nav", null, "ship"] }, next).pageShow, ["nav"]);
  assert.deepEqual(inPlaceOf(mine, { ...next, pageShow: ["scm"] }).pageShow, ["scm"], "its own first");
  assert.deepEqual(inPlaceOf({ ...mine, pageShow: undefined }, next).pageShow, []);
});

test("every panel of one maker", () => {
  const all = [line("a", { by: "Marlow", at: 3 }), line("b", { by: "MARLOW", at: 2 }), line("c", { by: "Kestrel", at: 1 }), line("d", { by: "Marlow", ours: true })];
  const ids = (maker, marks) => shownPanels(all, { kind: "ALL", find: "", sort: "NEWEST", maker, marks }).map((one) => one.id);
  assert.deepEqual(ids(all[0]), ["a", "b"]);
  assert.deepEqual(ids(all[3]), ["d"], "nobody passes for us");
  assert.deepEqual(ids(all[0], { a: "hidden" }), ["b"]);
});

test("how long ago, in words", () => {
  const now = 100 * DAY;
  assert.deepEqual([now + 5, now - 5, now - DAY, now - 9 * DAY, now - 70 * DAY].map((at) => whenText(at, now)), ["TODAY", "TODAY", "YESTERDAY", "9 DAYS AGO", "2 MONTHS AGO"]);
});

test("nothing is said of a panel nobody added", () => {
  assert.equal(newsText({ added: 0, at: 0 }, 5), "TODAY");
  assert.equal(newsText({ added: 1, at: 0 }, 5), "ADDED 1 TIME · TODAY");
});

test("our panels show no hole in their pictures", () => {
  for (const { id, panel } of ours) for (const { state, tile } of panel.buttons) {
    // DECOY and NOISE are counted by the app itself.
    for (const field of [state.field, tile?.detail]) if (field?.includes(".")) assert.ok(field in PANEL_VALUES, `${id} ${field}`);
  }
});

test("what ejects or destroys the ship is said first, as the server's robot finds it", () => {
  for (const { id, panel } of ours) {
    const presses = pressesOf(panel);
    assert.deepEqual([...new Set(presses.map((one) => one.risk).filter(Boolean))].sort(), risksOf(panel).sort(), id);
    assert.ok(presses.every((one) => one.name && one.does && !one.does.includes("undefined")), id);
    const last = presses.findLastIndex((one) => one.risk);
    assert.ok(presses.slice(0, last + 1).every((one) => one.risk));
  }
  const eject = pressesOf(ours.find((one) => one.id === "ours-dogfight").panel)[0];
  assert.match(riskText(eject), /^Its button “.+” presses R ALT \+ Y.*: EJECT in the game\. It is under a cover\.$/);
});

test("a panel is shared at the places it is seen, without pictures nor hidden layers", () => {
  const panel = panelFromPreset(PRESETS[0], TEMPLATES, []);
  const count = panel.buttons.length;
  panel.buttons[0].pos = null;
  panel.buttons[1].look = { idle: { background: { color: null, opacity: 40, pattern: null, image: `${"0".repeat(32)}.png` }, border: null, text: null }, active: null };
  panel.buttons[2].hidden = true;
  panel.buttons.push({ ...structuredClone(panel.buttons[3]), id: "picture", type: "decor", decor: "image", label: "", key: null, gameAction: null, card: null, control: null, tile: null, actions: [], state: { field: null, activeValue: null }, press: "tap", steps: [] });
  const before = JSON.stringify(panel);
  const { panel: shared, left } = forGallery(panel);
  assert.equal(JSON.stringify(panel), before, "the player's own does not change");
  assert.deepEqual(left, ["1 picture", "1 hidden widget"]);
  assert.equal(shared.buttons.length, count - 1);
  assert.ok(shared.buttons.every((one) => one.pos));
  assert.equal(shared.buttons[1].look.idle.background.opacity, 40);
  cleanPanel(shared);
});

test("every ready-made panel can be shared as it is", () => {
  for (const preset of PRESETS) {
    const { panel, left } = forGallery(panelFromPreset(preset, TEMPLATES, []));
    assert.deepEqual(left, []);
    assert.equal(look({ panel, kind: "FLYING" }).answer, "online", preset.title);
  }
});

test("the robot's answer is read whatever is missing in it", () => {
  const seen = look({ panel: ours[0].panel, kind: "FLYING" });
  const answer = parseAnswer({ ...seen, id: "abc" });
  assert.deepEqual(answer.checks.map((one) => one.state), Array(CHECKS.length).fill("ok"));
  assert.deepEqual(seen.checks.map((one) => one.id).sort(), CHECKS.map((one) => one.id).sort());
  const poor = parseAnswer({ answer: "refused", checks: [{ id: "full", state: "bad", note: "One button" }, null, { id: "keys", state: "?" }] });
  assert.deepEqual(poor.checks.map(checkText), ["NOT CHECKED", "NOT CHECKED", "One button", "NOT CHECKED", "NOT CHECKED", "NOT CHECKED"]);
  for (const wrong of [null, {}, { answer: "yes" }]) assert.equal(parseAnswer(wrong), null);
  assert.ok(Object.values(ANSWERS).every((one) => one.title && one.text));
});

test("each widget of a shared panel can be kept alone, with what it presses", () => {
  for (const { panel } of ours) {
    const places = pageLayout(panel.buttons, gridOf(panel)).flat();
    assert.equal(places.length, panel.buttons.length);
    const kept = places.map(({ button, pos }, index) => templateFrom(button, pos, gridOf(panel), button.label || "My widget", `tpl-${index}`));
    assert.equal(parseUserTemplates({ templates: kept }).length, kept.length);
    for (const [index, { widget, size, name }] of kept.entries()) {
      assert.ok(size.w > 0 && size.w <= 8 && size.h > 0 && size.h <= 5 && name.length <= MAX_TEMPLATE_NAME);
      assert.ok(!("pos" in widget) && !("id" in widget));
      assert.deepEqual(pressesOf({ buttons: [widget] }), pressesOf({ buttons: [places[index].button] }));
    }
    assert.equal(kept.flatMap(({ widget }) => pressesOf({ buttons: [widget] })).length, pressesOf(panel).length);
  }
});

test("the ready-made EJECT and SELF-DESTRUCT buttons are told, by their key or their action", () => {
  const risks = (widget) => pressesOf({ buttons: [{ ...fromTemplate(widget, []), id: "one" }] }).map((one) => one.risk).filter(Boolean);
  const ready = TEMPLATES.find((one) => one.id === "self-destruct").widget;
  assert.deepEqual(risks(ready), ["destruct"]);
  assert.deepEqual(risks({ ...ready, label: "COFFEE" }), ["destruct"], "whatever its name");
  assert.deepEqual(risks({ ...ready, key: null, press: "tap", gameAction: "v_self_destruct" }), ["destruct"]);
  assert.deepEqual(risks({ ...ready, key: null, press: "tap", gameAction: "v_eject" }), ["eject"]);
});
