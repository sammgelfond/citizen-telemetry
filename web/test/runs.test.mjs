import assert from "node:assert/strict";
import { test } from "node:test";
import { bestOf, bestWays, byDay, goneNow, heldNow, hourOf, inLastDays, lastDays, makeBook, parseTraded, runWay, soldNews, sumOf } from "../src/runs.ts";

const MINUTE = 60_000;
const START = new Date(2026, 11, 24, 20, 0).getTime();
const EVERUS = ["Stanton", "Hurston", "Everus Harbor"];
const LORVILLE = ["Stanton", "Hurston", "Lorville"];
const AREA = ["Stanton", "ArcCorp", "Area18"];

/** `at`: in minutes. */
const raw = (kind, at, scu, amount, more = {}) => ({ session: "LIVE/1", kind, at: new Date(START + at * MINUTE).toISOString(), good: "tin", scu, amount, ...more });
const buy = (at, scu, amount, more) => raw("buy", at, scu, amount, { place: EVERUS, ...more });
const sell = (at, scu, amount, more) => raw("sell", at, scu, amount, { place: LORVILLE, ...more });
const book = (trades, priceAt) => makeBook(parseTraded({ trades, names: { tin: "Tin" }, reading: false }).trades, priceAt);
const short = ({ runs }) => runs.map((run) => [run.scu, run.of, run.paid, run.got, run.gain, run.minutes]);

test("what the PC answers is checked", () => {
  assert.equal(parseTraded(null), null);
  assert.equal(parseTraded({ trades: {} }), null);
  const { trades, names, reading } = parseTraded({ trades: [sell(5, 2, 9), buy(1, 2, 4), { kind: "buy" }, { ...buy(1, 2, 4), at: "x" }], names: { tin: "Tin", x: 3 }, reading: true });
  assert.deepEqual([trades.map((one) => one.kind), names, reading], [["buy", "sell"], { tin: "Tin" }, true]);
  assert.deepEqual([trades[1].count, trades[1].paid, trades[1].gone], [null, null, false]);
});

test("a purchase and its sale make a run", () => {
  const made = book([buy(0, 46, 4600), sell(12, 46, 6900)]);
  assert.deepEqual(short(made), [[46, 46, 4600, 6900, 2300, 12]]);
  assert.equal(made.loads[0].left, 0);
  assert.equal(hourOf(made.runs[0]), 11500);
  assert.equal(runWay(made.runs[0]), "NEARBY");
  assert.match(runWay(book([buy(0, 1, 1), sell(9, 1, 2, { place: AREA })]).runs[0]), /^\d+ Gm$/);
  assert.equal(runWay(book([buy(0, 1, 1), sell(9, 1, 2, { place: ["Nyx", "Delamar", "Levski"] })]).runs[0]), "STANTON → NYX");
  assert.equal(runWay(book([buy(0, 1, 1, { place: [] }), sell(9, 1, 2)]).runs[0]), null);
  assert.deepEqual(soldNews(made.runs[0], "Tin"), { gain: "+2,300", loss: false, load: "46 SCU of Tin", detail: "EVERUS HARBOR → LORVILLE · 12 MIN · YOU GOT 6,900" });
});

test("a load bought in several goes is one, and one sold in parts gives a run for each place", () => {
  const made = book([buy(0, 30, 3000), buy(2, 16, 1600), sell(12, 30, 4500), sell(30, 16, 1000, { place: AREA })]);
  assert.equal(made.loads.length, 1);
  assert.deepEqual(short(made), [[16, 46, 1600, 1000, -600, 30], [30, 46, 3000, 4500, 1500, 12]]);
  assert.deepEqual(short(book([buy(0, 46, 4600), sell(12, 30, 4500), sell(13, 16, 2400)])), [[46, 46, 4600, 6900, 2300, 13]], "the same counter");
});

test("two trips within the hour stay two runs", () => {
  const made = book([buy(0, 46, 4600), sell(12, 46, 6900), buy(24, 46, 4600), sell(36, 46, 6900)]);
  assert.deepEqual(short(made), [[46, 46, 4600, 6900, 2300, 12], [46, 46, 4600, 6900, 2300, 12]]);
});

test("when the log does not say how much was sold", () => {
  const unknown = (at, amount, more) => sell(at, null, amount, more);
  assert.equal(book([buy(0, 46, 4600), unknown(9, 6900, { count: 4600 })]).runs[0].scu, 46, "in hundredths");
  assert.equal(book([buy(0, 46, 4600), unknown(9, 1500, { count: 10 })]).runs[0].scu, 10, "in SCU");
  assert.equal(book([buy(0, 46, 4600), unknown(9, 1500, { count: 5, pieces: true })], () => 150).runs[0].scu, 10, "by the price there");
  assert.equal(book([buy(0, 46, 4600), unknown(9, 6500, { count: 3, pieces: true })], () => 150).runs[0].scu, 46, "about all of it");
  const all = book([buy(0, 46, 4600), unknown(9, 3000), unknown(10, 3900)]);
  assert.deepEqual(short(all), [[46, 46, 4600, 6900, 2300, 10]], "all of it, and what follows is of the same sale");
});

test("what was not bought is a sale, counted apart", () => {
  const made = book([sell(5, 3, 90_000)]);
  assert.deepEqual(short(made), [[3, 0, 0, 90_000, null, null]]);
  assert.deepEqual(sumOf(made.runs), { gain: 0, runs: 0, losses: 0, hour: null, sales: 90_000 });
  assert.equal(soldNews(made.runs[0], "Gold").detail, "SOLD AT LORVILLE · NOT BOUGHT: MINED OR FOUND");
  const later = [buy(0, 46, 4600), sell(9, 46, 6900), sell(10, 3, 90_000)];
  assert.deepEqual(short(book(later)).map((run) => run[4]), [null, 2300], "the load was sold whole: the rest is something else");
});

test("a request the balance did not follow is left out, unless the balance never answers", () => {
  const trades = [buy(0, 46, 4600, { paid: false }), buy(1, 46, 4600, { paid: true }), sell(12, 46, 6900, { paid: null })];
  const made = book(trades);
  assert.deepEqual([made.loads.length, made.loads[0].scu, made.refused.length], [1, 46, 1]);
  assert.equal(made.runs[0].sure, false);
  const never = book([buy(0, 46, 4600, { paid: false }), sell(12, 46, 6900, { paid: false })]);
  assert.deepEqual([never.refused.length, short(never)], [0, [[46, 46, 4600, 6900, 2300, 12]]]);
});

test("the hold: what is not sold, not lost and not old", () => {
  const now = START + 60 * MINUTE;
  const old = buy(-8 * 24 * 60, 9, 900, { session: "LIVE/0" });
  const made = book([old, buy(0, 46, 4600), sell(9, 16, 2400), buy(20, 4, 800, { good: "iron" }), buy(30, 5, 500, { good: "gold", gone: true })]);
  assert.deepEqual(heldNow(made.loads, now).map(({ good, scu, paid, each }) => [good, scu, paid, each]), [["iron", 4, 800, 200], ["tin", 30, 3000, 100]]);
  assert.deepEqual(goneNow(made.loads, now).map((load) => load.good), ["gold"]);
  assert.equal(goneNow(made.loads, now)[0].trades[0].key, new Date(START + 30 * MINUTE).toISOString());
});

test("a sale takes from this session's loads first, and from the lost ones last", () => {
  const before = { session: "LIVE/0" };
  const made = book([buy(-900, 46, 9200, before), buy(0, 46, 4600), sell(12, 46, 6900)]);
  assert.deepEqual(short(made), [[46, 46, 4600, 6900, 2300, 12]]);
  assert.deepEqual(short(book([buy(-900, 46, 4600, before), sell(12, 46, 6900)])), [[46, 46, 4600, 6900, 2300, null]], "no time across two sessions");
  assert.equal(book([buy(-20, 46, 9200, { gone: true }), buy(100, 46, 4600), sell(112, 46, 6900)]).runs[0].paid, 4600);
  assert.equal(book([buy(-8 * 24 * 60, 46, 4600, before), sell(12, 46, 6900)]).runs[0].gain, null, "too long ago");
});

test("sums: goods in the same hold share their time", () => {
  const { runs } = book([buy(0, 10, 1000), buy(0, 10, 1000, { good: "iron" }), sell(30, 10, 2000), sell(30, 10, 500, { good: "iron" }), buy(60, 10, 1000), sell(90, 10, 1500)]);
  assert.deepEqual(sumOf(runs), { gain: 1000, runs: 3, losses: 1, hour: 1000, sales: 0 });
  assert.equal(bestOf(runs).gain, 1000);
  assert.equal(bestOf([]), null);
});

test("the days, and the best routes by what an hour gives", () => {
  const now = START + 120 * MINUTE;
  const day = 24 * 60;
  const { runs } = book([
    buy(-day, 10, 1000), sell(-day + 60, 10, 1900),
    buy(-3 * day, 10, 1000), sell(-3 * day + 10, 10, 800),
    buy(0, 10, 1000), sell(20, 10, 1500), buy(30, 10, 1000), sell(40, 10, 1700),
    buy(50, 10, 1000, { good: "iron" }), sell(60, 10, 900, { good: "iron" }), sell(70, 1, 50, { good: "gold" })
  ]);
  const days = byDay(runs, now);
  assert.deepEqual(days.map((one) => [one.name, one.runs.length]), [["TODAY", 4], ["YESTERDAY", 1], ["21 DECEMBER", 1]]);
  assert.deepEqual(lastDays(runs, now, 4).map((one) => [one.name, one.gain, one.runs]), [["21 DEC", -200, 1], ["22 DEC", 0, 0], ["23 DEC", 900, 1], ["TODAY", 1100, 3]]);
  assert.equal(inLastDays(runs, now, 2).length, 5);
  assert.deepEqual(bestWays(runs), [{ good: "tin", from: "Everus Harbor", to: "Lorville", count: 4, average: 475, hour: 1140 }]);
});
