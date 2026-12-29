import assert from "node:assert/strict";
import test from "node:test";
import { oncePer } from "../src/once.ts";
import { FIRST_STAY, newestOnly, Pace } from "../src/pace.ts";

const feed = (pace, cost, from, count, every) => {
  let changes = 0;
  for (let i = 0; i < count; i++) if (pace.took(cost, from + i * every)) changes += 1;
  return changes;
};

test("a device that keeps up is never slowed", () => {
  const pace = new Pace();
  assert.equal(feed(pace, 12, 0, 2000, 50), 0);
  assert.equal(pace.light, false);
});

test("the page that opens, or one long wait, slows nothing", () => {
  const pace = new Pace();
  pace.took(900, 0);
  assert.equal(feed(pace, 5, 50, 40, 50), 0);
  pace.took(3000, 2100);
  assert.equal(feed(pace, 5, 2150, 200, 50), 0);
});

test("a slow device gets a lighter page within two seconds, and keeps it", () => {
  const pace = new Pace();
  assert.equal(feed(pace, 35, 0, 40, 50), 1);
  assert.equal(pace.light, true);
  assert.equal(feed(pace, 18, 2000, 3000, 100), 0, "still busy: not tried again");
});

test("it tries again once it is easy, and waits twice as long each time that fails", () => {
  const pace = new Pace();
  let now = 0;
  const until = (cost, every) => {
    const start = now;
    while (!pace.took(cost, now)) now += every;
    return now - start;
  };
  until(35, 50);
  const first = until(6, 100);
  assert.ok(first >= FIRST_STAY && first < FIRST_STAY + 500);
  until(35, 50);
  const second = until(6, 100);
  assert.ok(second >= 2 * FIRST_STAY && second < 2 * FIRST_STAY + 500);
});

/** A made-up page: `cost` is what showing a message takes, in milliseconds. */
function page(cost) {
  let now = 0;
  const due = [];
  const at = (when, then) => due.push({ when, then });
  const nextFrame = () => (Math.floor(now / 16) + 1) * 16;
  const shown = [];
  const light = [];
  const beat = { now: () => now, frame: (then) => at(nextFrame(), then), later: (then, ms) => at(now + ms, then), drawn: (then) => at(now, then) };
  const intake = newestOnly((one) => (shown.push({ one, now }), (now += cost())), (on) => light.push(on), beat);
  const run = (until) => {
    for (;;) {
      due.sort((a, b) => a.when - b.when);
      if (!due.length || due[0].when > until) break;
      const { when, then } = due.shift();
      now = Math.max(now, when);
      then();
    }
    now = Math.max(now, until);
  };
  return { intake, run, shown, light, at };
}

test("only the newest message is shown; an old one never comes after it", () => {
  const { intake, run, shown } = page(() => 1);
  for (const one of [1, 2, 3]) intake.give(one);
  run(20);
  assert.deepEqual(shown.map(({ one }) => one), [3]);
  intake.give(4);
  intake.forget();
  run(100);
  assert.deepEqual(shown.map(({ one }) => one), [3], "the PC is gone");
  intake.give(5);
  run(200);
  assert.equal(shown.at(-1).one, 5);
});

test("20 a second for a device that keeps up, 10 for one that does not", () => {
  for (const [cost, least, most, lights] of [[4, 95, 100, []], [35, 45, 56, [true]]]) {
    const { intake, run, shown, light, at } = page(() => cost);
    for (let i = 0; i < 200; i++) at(i * 50, () => intake.give(i));
    run(10_100);
    const last = shown.filter(({ now }) => now >= 5000 && now < 10_000).length;
    assert.ok(last >= least && last <= most, `${cost} ms: ${last} in 5 s`);
    assert.deepEqual(light, lights);
    assert.equal(shown.at(-1).one, 199);
  }
});

test("worked out once for each message", () => {
  let times = 0;
  const count = oncePer((values) => ((times += 1), Object.keys(values).length));
  const first = { a: 1 };
  assert.equal(count(first), 1);
  assert.equal(count(first), 1);
  assert.equal(times, 1);
  assert.equal(count({ a: 1, b: 2 }), 2);
  assert.equal(times, 2);
});
