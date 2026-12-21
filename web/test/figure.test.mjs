import assert from "node:assert/strict";
import test from "node:test";

import { look, SHAPES } from "../src/figure.ts";
import { PART_NAMES } from "../src/injuries.ts";
import { hurtText } from "../src/social.ts";

test("a hurt part takes its tier's colour, and a low health colours the others", () => {
  for (const onLight of [false, true]) {
    const colours = (hurt, tone) => Object.fromEntries(look(hurt, tone, onLight).map((one) => [one.part, one]));
    const calm = colours([], "good");
    assert.deepEqual(Object.keys(calm).sort(), Object.keys(PART_NAMES).sort());
    assert.equal(new Set(Object.values(calm).map(({ colour }) => colour)).size, 1);
    assert.deepEqual(colours([], "none"), calm);
    const hurt = colours([{ part: "left-arm", tier: 3 }, { part: "head", tier: 1 }], "good");
    assert.ok(hurt["left-arm"].hurt && hurt["left-arm"].colour !== hurt.head.colour);
    assert.deepEqual(hurt["right-arm"], calm["right-arm"], "the other arm");
    for (const tone of ["caution", "danger"]) {
      const low = colours([{ part: "left-arm", tier: 3 }], tone);
      assert.ok(low.torso.colour !== calm.torso.colour && !low.torso.hurt);
      assert.equal(low["left-arm"].colour, hurt["left-arm"].colour);
    }
  }
});

test("the figure faces us, the same on both sides", () => {
  const sides = (part) => SHAPES[part].flatMap((shape) => shape.split(" ").map((point) => Number(point.split(",")[0])));
  for (const limb of ["arm", "leg"]) {
    assert.ok(sides(`left-${limb}`).every((x) => x > 0), "the player's left is on our right");
    assert.deepEqual(sides(`right-${limb}`), sides(`left-${limb}`).map((x) => -x));
  }
});

test("the injuries in words, the worst first", () => {
  assert.equal(hurtText([{ part: "left-arm", tier: 3 }, { part: "right-leg", tier: 1 }]), "Right leg T1 · Left arm T3");
});
