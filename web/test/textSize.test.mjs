import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { READY } from "../src/dashboards/ready.ts";
import { stacked } from "../src/dashboards/stack.ts";
import { largest, steps } from "../src/holdsIn.ts";
import { fitted, grown, widthAtOne } from "../src/mfd/size.ts";
import { storedOwnTextSize, storeOwnTextSize, TEXT_SIZES, textSize } from "../src/textSize.ts";
import * as server from "./server.mjs";

test("the text sizes are the server's, NORMAL changes nothing", () => {
  assert.deepEqual(TEXT_SIZES.map((size) => size.id), server.list("preferences", "TEXT_SIZES"));
  assert.equal(TEXT_SIZES[0].pixels, 16);
  assert.equal(textSize("large"), "large");
  assert.equal(textSize(undefined), "normal");
});

test("a phone keeps its own size until it follows the PC again", () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) };
  assert.equal(storedOwnTextSize(), null);
  storeOwnTextSize("larger");
  assert.equal(storedOwnTextSize(), "larger");
  storeOwnTextSize(null);
  assert.equal(storedOwnTextSize(), null);
  kept.set("own-text-size", "huge");
  assert.equal(storedOwnTextSize(), null);
});

// Every dashboard works at every TEXT SIZE (CLAUDE.md, Rules).

test("on the screens, NORMAL changes nothing, and each larger size gives larger letters, the small ones most", () => {
  const scales = TEXT_SIZES.map((size) => size.pixels / 16);
  for (const size of [9, 11, 13, 17, 23, 34, 60]) {
    const [normal, large, larger] = scales.map((scale) => grown(size, scale));
    assert.equal(normal, size);
    assert.ok(large >= size * 1.05 && larger >= size * 1.1 && larger > large, `${size}: ${large}, ${larger}`);
    assert.ok(larger <= size * 1.25);
  }
  assert.equal(grown(11, 1.25), 11 * 1.25);
  assert.ok(grown(11, 1.25) / 11 > grown(40, 1.25) / 40);
});

test("a text too long for its place is drawn smaller, never cut", () => {
  const wide = widthAtOne("PILOT WEAPONS GROUP 1");
  assert.equal(fitted(17, wide, 1000), 17);
  assert.ok(fitted(17, wide, 120) * wide <= 120.001 && fitted(17, wide, 120) < 17);
  assert.ok(widthAtOne("12,345") > widthAtOne("1,134"));
});

test("on a phone, what is a list gets higher with its letters", () => {
  for (const { name, buttons } of READY) {
    const [normal, , larger] = TEXT_SIZES.map((size) => stacked(buttons, 2, size.pixels / 16));
    assert.deepEqual(normal, stacked(buttons, 2), name);
    assert.deepEqual(larger.map(({ span }) => span), normal.map(({ span }) => span), name);
    assert.ok(larger.every(({ height }, i) => height >= normal[i].height), name);
  }
});

test("no letter of a dashboard ignores the text size", () => {
  // Their size comes with the text, in the markup (grown); a figure read from afar, and a sign.
  const known = { "Tactical.svelte": ["25px", "16px", "23px", "15px"], "Phone.svelte": ["19px", "19px"] };
  for (const folder of ["dashboards", "mfd"]) {
    const at = new URL(`../src/${folder}/`, import.meta.url);
    for (const name of readdirSync(at).filter((file) => file.endsWith(".svelte"))) {
      const text = readFileSync(new URL(name, at), "utf8"), style = text.slice(text.indexOf("<style"));
      const fixed = [...style.matchAll(/font(?:-size)?:([^;]+);/g)].filter(([, value]) => /\dpx/.test(value) && !/var\(--(more|word|lamp)/.test(value));
      assert.deepEqual(fixed.map(([, value]) => value.match(/[\d.]+px/)[0]), known[name] ?? [], `${name}: in rem, or times --more`);
      if (/<text|stroke\(/.test(text)) assert.match(text, /\$textScale/, `${name} draws letters`);
    }
  }
});

test("a card of ORIGINAL or BRIDGE has the largest letters that cut nothing more than NORMAL", () => {
  assert.deepEqual(steps(1), [1]);
  for (const scale of [1.125, 1.25]) {
    const all = steps(scale);
    assert.ok(all[0] === 1 && all.at(-1) === 1 / scale && all.every((step, i) => !i || step < all[i - 1]), String(all));
    assert.equal(largest(all, () => 0), 1);
    assert.equal(largest(all, () => 3), 1, "a list that scrolls anyway keeps its large letters");
    assert.equal(largest(all, (step) => (step > 1 / scale ? 1 : 0)), 1 / scale);
    assert.equal(largest(all, (step) => (step > 0.96 ? 2 : 0)), 0.95);
  }
});
