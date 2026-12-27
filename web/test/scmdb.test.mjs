import assert from "node:assert/strict";
import { test } from "node:test";
import { exportText, lastNews, linkButton, linkProblem, linkStart, newsTime, nextStep, parseScmdb, parseScmdbSync } from "../src/scmdb.ts";

test("the state is read, or nothing shows", () => {
  assert.deepEqual(parseScmdb({ enabled: true, status: "waiting", port: 23456 }), { enabled: true, status: "waiting", port: 23456, sync: null });
  for (const bad of [undefined, null, 3, {}, { enabled: true, status: "soon", port: 1 }, { enabled: true, status: "off" }]) {
    assert.equal(parseScmdb(bad), null);
  }
});

test("the export says what it holds", () => {
  assert.match(exportText({ file: "x", missions: 26, blueprints: 1 }), /^26 missions and 1 blueprint saved/);
});

/** What the app says of the two ways: the site follows the missions, and tells the blueprints ticked there. */
const link = (send, bring) => ({ enabled: send !== "off", status: send, port: 23456, sync: { enabled: bring !== "off", status: bring, port: 23471, at: null, news: [] } });

test("the guide goes on when the site answers, and not before", () => {
  assert.equal(nextStep(1, link("connected", "off")), 1, "the player opens the site");
  assert.equal(nextStep(2, link("waiting", "off")), 2);
  assert.equal(nextStep(2, link("connected", "off")), 3);
  assert.equal(nextStep(3, link("waiting", "waiting")), 3, "a reload of the site does not go back");
  assert.equal(nextStep(3, link("waiting", "synced")), "done");
  assert.equal(nextStep(2, link("connected", "synced")), "done");
  for (const step of ["done", "file", null]) assert.equal(nextStep(step, link("connected", "synced")), step);
});

test("the window opens where the guide was left, or on how the link goes", () => {
  assert.equal(linkStart(link("off", "off"), 3), 1, "unlinked since");
  assert.equal(linkStart(link("waiting", "off"), 2), 2);
  assert.equal(linkStart(link("connected", "off"), 2), 3);
  assert.equal(linkStart(link("connected", "off"), null), null, "one way only is a choice");
  assert.equal(linkStart(link("connected", "waiting"), null), 3, "its list never came");
  assert.equal(linkStart(link("waiting", "synced"), null), null);
  assert.equal(linkStart(link("off", "synced"), null), null);
  assert.equal(linkStart({ ...link("connected", "off"), sync: null }, null), null);
});

test("the button says what is left to do, what is wrong, or that it works", () => {
  const said = (send, bring, kept = null) => { const { text, tone } = linkButton(link(send, bring), kept); return [text, tone]; };
  assert.deepEqual(said("off", "off"), ["LINK WITH SCMDB", "off"]);
  assert.deepEqual(said("waiting", "off", 2), ["SCMDB · STEP 2 OF 3", "wait"]);
  assert.deepEqual(said("connected", "waiting"), ["SCMDB · STEP 3 OF 3", "wait"]);
  assert.deepEqual(said("waiting", "synced"), ["SCMDB", "idle"], "the site is not open: nothing to do");
  assert.deepEqual([said("connected", "synced"), said("off", "synced"), said("connected", "off")], Array(3).fill(["SCMDB", "good"]));
  assert.deepEqual([said("port", "off", 2), said("connected", "port"), said("connected", "unknown")], Array(3).fill(["SCMDB", "bad"]));
  assert.match(linkProblem(link("port", "off"), "send"), /23456/);
  assert.match(linkProblem(link("off", "port"), "bring"), /23471/);
  assert.equal(linkProblem(link("port", "synced"), "bring"), null);
});

test("the link says what came last", () => {
  const news = [{ at: 5, name: "Test Legs", has: false }, { at: 4, count: 12 }, { at: "4", count: 1 }, { at: 3, name: "A" }, null];
  const sync = { enabled: true, status: "synced", port: 23471, at: 5, news };
  assert.deepEqual(parseScmdbSync(sync), { ...sync, news: news.slice(0, 2) });
  assert.deepEqual(parseScmdb({ enabled: false, status: "off", port: 1, sync }).sync.at, 5);
  assert.deepEqual(parseScmdbSync({ status: "off", port: 23471 }), { enabled: false, status: "off", port: 23471, at: null, news: [] });
  for (const bad of [undefined, 3, { status: "soon", port: 1 }, { status: "off" }]) assert.equal(parseScmdbSync(bad), null);
  const at = (day, hour) => new Date(2030, 0, day, hour, 5).getTime();
  assert.deepEqual([newsTime(at(2, 9), at(2, 23)), newsTime(at(1, 21), at(2, 1))], ["09:05", "1 Jan, 21:05"]);
  assert.match(lastNews({ ...sync, news: news.slice(0, 1) }), /^last news .+, − Test Legs$/);
  assert.match(lastNews({ ...sync, news: news.slice(1, 2) }), /^last news [^,]+(, [^,]+)?$/);
  assert.equal(lastNews({ ...sync, at: null, news: [] }), "");
});
