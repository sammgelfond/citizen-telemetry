import assert from "node:assert/strict";
import { test } from "node:test";
import { LATE_CLICK, MOVED, STAYS, pressOnTouch } from "../src/touchPress.ts";

const FRAME = 16;

/** A page with one kind of button, and what was pressed. */
function page(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  globalThis.requestAnimationFrame = (draw) => setTimeout(draw, FRAME);
  const on = {}, pressed = [], state = { ready: true };
  pressOnTouch({ addEventListener: (kind, act) => (on[kind] = act) }, ".now", () => state.ready);
  const button = (name, { disabled = false, now = true } = {}) => {
    const one = { disabled, closest: () => (now ? one : null), click: () => click(one, { isTrusted: false, detail: 0 }) && pressed.push(name) };
    return one;
  };
  const click = (target, { isTrusted = true, detail = 1 } = {}) => {
    let stopped = false;
    on.click({ target, isTrusted, detail, preventDefault() {}, stopPropagation: () => (stopped = true) });
    return !stopped;
  };
  const touch = (kind, ...fingers) => {
    let prevented = false;
    const changedTouches = fingers.map(([identifier, target, clientX = 0, clientY = 0]) => ({ identifier, target, clientX, clientY }));
    on[`touch${kind}`]({ changedTouches, cancelable: true, preventDefault: () => (prevented = true) });
    return prevented;
  };
  return { button, click, touch, pressed, state, /** One by one: a wait may start another. */
    pass: (time) => { for (let n = 0; n < time; n++) t.mock.timers.tick(1); },
  };
}

test("a button is pressed under a finger that stays, once", (t) => {
  const { button, click, touch, pressed, pass } = page(t);
  const gear = button("gear");
  touch("start", [1, gear, 100, 100]);
  touch("move", [1, gear, 100 + MOVED, 100]);
  pass(STAYS + FRAME - 1);
  assert.deepEqual(pressed, []);
  pass(1);
  assert.deepEqual(pressed, ["gear"], "without waiting for the finger to go up");
  pass(2000);
  assert.equal(touch("end", [1, gear]), true, "the browser makes no click of it");
  assert.equal(click(gear), false, "one that comes all the same is dropped");
  pass(LATE_CLICK + 1);
  assert.equal(click(gear), true, "a mouse, later, presses as always");
  assert.deepEqual(pressed, ["gear"]);
});

test("each touch is a press: quick ones, which do not wait, and two fingers", (t) => {
  const { button, touch, pressed, pass } = page(t);
  const gear = button("gear"), lights = button("lights");
  for (const finger of [1, 2]) {
    touch("start", [finger, gear]);
    pass(20);
    assert.equal(touch("end", [finger, gear]), true);
    assert.equal(pressed.length, finger, "as soon as it is lifted");
  }
  touch("start", [3, gear]);
  touch("start", [4, lights]);
  pass(1000);
  touch("end", [3, gear], [4, lights]);
  assert.deepEqual(pressed, ["gear", "gear", "gear", "lights"]);
});

test("a swipe that starts on a button sends nothing", (t) => {
  const { button, click, touch, pressed, state, pass } = page(t);
  const gear = button("gear");
  touch("start", [1, gear, 300, 100]);
  pass(30);
  touch("move", [1, gear, 300 - MOVED - 1, 100]);
  pass(1000);
  assert.equal(touch("end", [1, gear, 80, 100]), false);
  // The browser slides the page: it takes the finger, or the page moves before the page is told.
  touch("start", [2, gear]);
  touch("cancel", [2, gear]);
  pass(1000);
  touch("start", [3, gear]);
  state.ready = false;
  pass(1000);
  touch("end", [3, gear]);
  assert.deepEqual(pressed, []);
  assert.equal(click(gear), true, "a finger that only shook: the browser's click counts");
});

test("a busy page hears of the move just before it draws", (t) => {
  const { button, touch, pressed, pass } = page(t);
  const gear = button("gear");
  touch("start", [1, gear, 300, 100]);
  pass(STAYS + 1);
  touch("move", [1, gear, 250, 100]);
  pass(1000);
  assert.deepEqual(pressed, []);
});

test("what is not concerned keeps its own way", (t) => {
  const { button, click, touch, pressed, state, pass } = page(t);
  for (const [name, options] of [["guarded", { now: false }], ["off", { disabled: true }]]) {
    const one = button(name, options);
    touch("start", [1, one]);
    pass(1000);
    assert.equal(touch("end", [1, one]), false);
  }
  const gear = button("gear");
  state.ready = false;
  touch("start", [1, gear]);
  state.ready = true;
  pass(1000);
  assert.equal(touch("end", [1, gear]), false, "the pages were sliding: the finger only stopped them");
  assert.equal(click(gear), true);
  touch("start", [1, gear]);
  pass(STAYS + FRAME);
  assert.equal(click(gear, { detail: 0 }), true, "Enter on a keyboard");
  assert.deepEqual(pressed, ["gear"]);
});
