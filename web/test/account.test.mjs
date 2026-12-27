import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MAX_SAVES, parseAccount, parseSaves, PROBLEMS, saveDate, saveText, staysText } from "../src/account.ts";

const at = (...parts) => new Date(...parts).getTime();
const source = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("the state says who is connected, and nothing else", () => {
  assert.equal(parseAccount(null), null);
  assert.deepEqual(parseAccount({ connected: true, waiting: 1, problem: "toString", auto: true, session: "x" }), { connected: true, waiting: false, problem: null, auto: true, logbook: false });
  assert.equal(parseAccount({ problem: "ended" }).problem, "ended");
  for (const name of Object.keys(PROBLEMS)) assert.ok(source("src-tauri/src/account.rs").includes(`"${name}"`), name);
});

test("the saves are the newest first", () => {
  assert.equal(parseSaves({}), null);
  const saves = parseSaves({ saves: [{ id: "a", at: 1, bytes: 6100 }, { id: "b", at: 2, bytes: 62_000, logbook: true, here: true }, { id: 5 }, null] });
  assert.deepEqual(saves.map(saveText), ["THIS PC · 61 KB · WITH THE LOGBOOK", "ANOTHER PC · 6 KB"]);
  assert.equal(MAX_SAVES, Number(/KEPT = (\d+)/.exec(source("gallery/src/vault.mjs"))[1]));
});

test("a save's day is said as players say it", () => {
  const now = at(2027, 0, 1, 0, 30);
  assert.equal(saveDate(at(2027, 0, 1, 0, 5), now), "today, 00:05");
  assert.equal(saveDate(at(2026, 11, 31, 23, 40), now), "yesterday, 23:40");
  assert.equal(saveDate(at(2026, 11, 24, 18, 2), now), "24 December 2026, 18:02");
  assert.equal(saveDate(at(2026, 11, 24, 18, 2), at(2026, 11, 28)), "24 December, 18:02");
});

test("what this PC can still change is said before the account is deleted", () => {
  assert.match(staysText(3, 0), /This PC can still change them/);
  assert.match(staysText(1, 1), /not be able to change it any more/);
  assert.match(staysText(3, 1), /change 2 of them\. For the other 1, only the PC that sent it can/);
});
