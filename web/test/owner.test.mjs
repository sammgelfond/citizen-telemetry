import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { REASONS } from "../../gallery/src/messages.mjs";
import { look } from "../../gallery/src/robot.mjs";
import { RISK_TAGS } from "../src/gallery.ts";
import { ago, isOut, moment, nextOf, OWNER_TEXTS, today, waits } from "../src/ownerTexts.ts";

const { en, fr } = OWNER_TEXTS;
const item = (id, status = "online", why = null) => ({ id, status, why });

test("the owner's page has the server's words, in both languages", () => {
  const shape = (value) => (value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, shape(one)])) : typeof value);
  assert.deepEqual(shape(fr), shape(en));
  for (const [lang, texts] of Object.entries(OWNER_TEXTS)) assert.deepEqual(texts.reasons, Object.fromEntries(Object.entries(REASONS).map(([id, one]) => [id, one[lang]])));
  const checks = [look({}), look({ what: "theme" })].flatMap((one) => one.checks.map(({ id }) => id));
  assert.deepEqual(Object.keys(en.check).sort(), [...new Set(checks)].sort());
  assert.deepEqual(Object.keys(en.risk), Object.keys(RISK_TAGS));
  // Every line the server writes in the history has its words.
  const store = readFileSync(new URL("../../gallery/src/store.mjs", import.meta.url), "utf8");
  const settled = /const did = (.+);/.exec(store)[1].match(/"[a-z]+"/g).map((one) => one.slice(1, -1)).filter((one) => !["waiting", "online", "hidden"].includes(one));
  assert.deepEqual([...new Set(settled)].sort(), ["back", "gone", "keep", "no", "yes"]);
  const noted = [...store.matchAll(/this\.note\("(?:robot|players|you)", "([a-z]+)"/g)].map((one) => one[1]);
  for (const did of [...settled, ...noted, "online", "waiting", "update", "sends-on", "sends-off", "gallery-on", "gallery-off"]) assert.ok(did in en.log, did);
});

test("after an answer, the next one opens", () => {
  const all = ["a", "b", "c"].map((id) => item(id, "waiting", []));
  const without = (id) => all.map((one) => (one.id === id ? item(id) : one));
  assert.equal(nextOf(all, without("a"), "a"), "b");
  assert.equal(nextOf(all, without("c"), "c"), "a", "the last: back to the first");
  assert.equal(nextOf(all, all.map((one) => item(one.id)), "b"), null, "nothing left");
  assert.equal(nextOf(all, [item("a"), item("b"), all[2]], "a"), "c", "one that its maker took back meanwhile");
});

test("what waits is in one list only", () => {
  assert.ok(waits(item("a", "hidden", [])) && !isOut(item("a", "gone", [])) && isOut(item("a", "refused")) && isOut(item("a", "gone")) && !isOut(item("a", "online")));
});

test("when it was, in both languages", () => {
  const now = new Date(2027, 0, 5, 14, 0).getTime();
  assert.deepEqual([ago(now + 5, now, "en"), ago(now - 12 * 60_000, now, "en"), ago(now - 3 * 3_600_000, now, "fr"), ago(now - 25 * 3_600_000, now, "fr")], ["just now", "12 minutes ago", "il y a 3 heures", "hier"]);
  assert.deepEqual([moment(new Date(2027, 0, 5, 9, 5).getTime(), now, "en"), moment(new Date(2027, 0, 4, 21, 14).getTime(), now, "fr"), moment(new Date(2027, 0, 2, 8, 0).getTime(), now, "en")], ["09:05", "hier 21:14", "2 Jan 08:00"]);
});

test("the day's numbers are the robot's, since midnight here", () => {
  const now = new Date(2027, 0, 5, 14, 0).getTime();
  const line = (who, did, hours) => ({ who, did, at: now - hours * 3_600_000 });
  assert.deepEqual(today([line("robot", "online", 1), line("robot", "update", 2), line("robot", "refused", 3), line("robot", "waiting", 4), line("you", "yes", 1), line("players", "reported", 1), line("robot", "online", 15)], now), [4, 2, 1, 1]);
});
