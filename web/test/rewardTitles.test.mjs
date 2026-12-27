import assert from "node:assert/strict";
import test from "node:test";
import { parseMissions } from "../src/missions.ts";
import { blueprintTitle, createRewardWatch, missionReward } from "../src/rewardTitles.ts";
import { createTitleWatch, isReward, nameScale, NO_TITLES, noteText, TITLE_SIZES, TITLE_STYLES, titleSoundUrl, underText } from "../src/titles.ts";

const ON = { ...NO_TITLES, enabled: true };
const START = Date.parse("2030-01-01T10:00:00Z");
const SCRIP = [{ name: "MG Scrip", amount: 4 }];

/** The game played at 10 frames a second. `end` and `receive` write in the log. */
function game(choices = ON) {
  const watch = createRewardWatch();
  let now = START;
  let balance = "100000";
  const missions = [];
  const received = [];
  const time = (ago = 0) => new Date(now - ago).toISOString();
  return {
    pay: (by) => (balance = String(Number(balance) + by)),
    send: (value) => (balance = value),
    end: (id, more = {}, ago = 0) => missions.push({ id, title: `Job ${id}`, state: "completed", endedAt: time(ago), ...more }),
    receive: (name, more = {}, ago = 0) => received.push({ name, at: time(ago), ...more }),
    reset: () => watch.reset(),
    play(seconds) {
      const shown = [];
      for (let frame = 0; frame < seconds * 10; frame += 1) {
        now += 100;
        shown.push(...watch.update({ missions: parseMissions({ missions, received }), balance }, choices, now));
      }
      return shown.map(({ name, around, low }) => [name, ...around, ...low].join(" | "));
    }
  };
}

test("a completed mission says its money, its name and its items", () => {
  const { play, end, pay } = game();
  assert.deepEqual(play(2), []);
  end("a", { title: "Clear the Board <EM4>[50 Rep] [BP]*</EM4>", gives: SCRIP });
  assert.deepEqual(play(1), []);
  pay(45_000);
  assert.deepEqual(play(1), ["+45,000 aUEC | Clear the Board | 4 MG Scrip"]);
  assert.deepEqual(play(60), [], "once");
});

test("the money may come before the log is read", () => {
  const { play, end, pay } = game();
  play(1);
  pay(12_500);
  play(1);
  end("a");
  assert.deepEqual(play(1), ["+12,500 aUEC | Job a"]);
});

test("money from before is not the mission's, nor is what is spent", () => {
  const { play, end, pay } = game();
  play(1);
  pay(9000);
  play(10);
  end("a");
  pay(-500);
  assert.deepEqual(play(10), ["MISSION COMPLETE | Job a"]);
});

test("without its money, the title still comes; money that is late has its own", () => {
  const { play, end, pay } = game();
  play(1);
  end("a", { gives: [...SCRIP, { name: "Test Hat", amount: 1 }] });
  assert.deepEqual(play(8), ["4 MG SCRIP | Job a | Test Hat"]);
  pay(20_000);
  assert.deepEqual(play(5), ["+20,000 aUEC | Job a"]);
  pay(3000);
  assert.deepEqual(play(60), [], "a sale later is no reward");
  end("b");
  play(40);
  pay(1);
  assert.deepEqual(play(5), [], "too late");
});

test("missions that end together are told together", () => {
  const { play, end, pay } = game();
  play(1);
  end("a", { gives: SCRIP });
  end("b", { gives: SCRIP });
  pay(10_000);
  play(0.3);
  pay(5000);
  assert.deepEqual(play(3), ["+15,000 aUEC | 2 missions complete | 8 MG Scrip"]);
});

test("only what has just happened, and only what is completed", () => {
  const { play, end, receive } = game();
  end("old", {}, 60_000);
  receive("Old Blueprint", {}, 60_000);
  end("failed", { state: "failed" });
  end("left", { state: "abandoned" });
  assert.deepEqual(play(20), []);
});

test("a blueprint received", () => {
  const { play, receive } = game();
  play(1);
  receive("Test Rifle");
  receive("Test Legs", { wanted: true });
  assert.deepEqual(play(1), ["Test Rifle | Blueprint received", "Test Legs | Blueprint received | You wanted it"]);
  assert.deepEqual(play(10), []);
});

test("a blueprint comes after the title of its mission", () => {
  const { play, end, pay, receive } = game();
  play(1);
  end("a");
  receive("Test Rifle");
  assert.deepEqual(play(1), []);
  pay(100);
  assert.deepEqual(play(2), ["+100 aUEC | Job a", "Test Rifle | Blueprint received"]);
});

test("a balance the game does not know yet is no gain", () => {
  for (const unknown of ["0", null, undefined, "", "?"]) {
    const { play, end, send, reset } = game();
    send(unknown);
    play(1);
    end("a");
    send("250000");
    assert.deepEqual(play(10), ["MISSION COMPLETE | Job a"], String(unknown));
    reset();
    send("900000");
    end("b");
    assert.deepEqual(play(10), ["MISSION COMPLETE | Job b"], "back from the menu");
  }
});

test("only what the player asked for", () => {
  const play = (choices) => {
    const { play, end, pay, receive } = game({ ...ON, ...choices });
    play(1);
    end("a", { gives: SCRIP });
    receive("Test Rifle");
    pay(100);
    return play(10);
  };
  assert.deepEqual(play({ enabled: false }), []);
  assert.deepEqual(play({ missions: false, blueprints: false }), ["4 MG SCRIP | Job a"]);
  assert.deepEqual(play({ items: false, blueprints: false }), ["+100 aUEC | Job a"]);
  assert.deepEqual(play({ missions: false, items: false }), ["Test Rifle | Blueprint received"]);
});

test("how a reward is written, whatever is asked under a place", () => {
  const many = missionReward([{ title: "x".repeat(200), gives: ["A", "B", "C", "D"].map((name) => ({ name, amount: 1 })) }], 1_250_000);
  assert.equal(many.name, "+1,250,000 aUEC");
  assert.deepEqual([[...many.around[0]].length, many.low], [44, ["A", "B", "2 more"]]);
  assert.deepEqual(missionReward([{ title: null }], 5).around, ["Mission complete"]);
  assert.deepEqual(missionReward([{ title: "[BP]" }], null).around, ["[BP]"]);
  for (const title of [many, blueprintTitle("Test Rifle", true)]) {
    assert.ok(isReward(title.kind));
    for (const { id } of TITLE_STYLES) assert.notEqual(underText(title, { style: id, under: "nothing" }), "");
    assert.equal(noteText(title, { law: false, low: false }).warning, false);
    assert.equal(titleSoundUrl("touch", title.kind), "/titles/touch-place.ogg");
    // What titles.rs takes.
    for (const text of [title.name, ...title.around, ...title.low]) assert.ok(text.length >= 1 && text.length <= 120);
    assert.ok(title.low.length <= 4 && nameScale(title.name, "cinema", TITLE_SIZES.l) > 0.3);
  }
});

test("rewards take their turn with the places, and also come in a jump", () => {
  const watch = createTitleWatch();
  let now = START;
  const play = (seconds, more) => {
    const shown = [];
    for (let frame = 0; frame < seconds * 10; frame += 1) {
      now += 100;
      const title = watch.update({ values: {}, placeKind: null, names: {}, specs: null, away: false, here: { place: ["Stanton"] }, ...more, earned: frame === 0 ? more.earned : [] }, ON, now, more.busy === true);
      if (title) shown.push(title.name);
    }
    return shown;
  };
  const [first, second] = [blueprintTitle("One", false), blueprintTitle("Two", false)];
  assert.deepEqual(play(3, { earned: [first, second] }), ["One"]);
  assert.deepEqual(play(5, {}), ["Two"]);
  play(10, {});
  assert.deepEqual(play(3, { earned: [first], here: { place: ["Stanton"], jump: { phase: "traveling", to: "Hurston", eta: 9 } } }), ["One"]);
  assert.deepEqual([...play(30, { earned: [second], busy: true }), ...play(5, {})], [], "too late to tell");
});
