import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aroundText, bestBuyers, bestRoutes, boughtAt, buyersOf, farText, fromHere, fromPlace, fuelAdvice, fuelPlaces, goingTo, goodsBought, isOld, landmarks, loadText,
  lowTanks, nearestLoad, offersOf, parseLists, parseTradeStatus, placeAt, placesFor, refined, refineriesFor, roomText, roundTrips, routeFuel, routesFrom, seenText, shipLines,
  shipNamed, shortMoney, soldAt, takesAll, tooFar, worthSelling
} from "../src/trade.ts";

const DAY = 86400;
const NOW = 1_800_000_000;
/** [place, good, buy, scu, stock, sell, status, seen]: a made-up day at UEX. */
const answer = {
  enabled: true,
  revision: 1,
  places: {
    places: [
      ["Everus Harbor", "Stanton", "Hurston", [0, 1]],
      ["Lorville", "Stanton", "Hurston", [2]],
      ["Port Tressler", "Stanton", "microTech", [1]],
      ["Nyx Gateway", "Stanton", "Nyx Gateway", [1]],
      ["Nowhere Yet", "Stanton", "Somewhere", []],
      ["Levski", "Nyx", "Delamar", [1]]
    ],
    illegal: ["Neon"],
    refine: [[0, "Gold (Ore)", -4], [2, "Gold (Ore)", 6], [0, "Tin (Ore)", 1]],
    ships: [["Cutlass", "Drake Cutlass", 10], ["Cutlass Black", "Drake Cutlass Black", 46]],
    rent: [[0, "Cutlass Black", 900], [2, "Cutlass Black", 901], [1, "Aurora", 200]],
    buy: [[1, "Cutlass Black", 2_000_000]]
  },
  prices: {
    goods: [
      [0, "Tin", 100, 500, 7, 0, 0, NOW],
      [0, "Neon", 100, 500, 7, 0, 0, NOW],
      [0, "Iron", 50, 20, 4, 0, 0, NOW],
      [0, "Wood", 10, 500, 1, 0, 0, NOW],
      [0, "Hydrogen Fuel", 80, 500, 7, 0, 0, NOW],
      [0, "Gold", 0, 0, 0, 900, 7, NOW],
      [0, "Silver", 0, 0, 0, 300, 2, NOW],
      [1, "Tin", 0, 0, 0, 110, 1, NOW],
      [2, "Tin", 0, 0, 0, 150, 1, NOW],
      [3, "Tin", 0, 0, 0, 400, 7, NOW],
      [2, "Neon", 0, 0, 0, 9000, 1, NOW],
      [2, "Iron", 0, 0, 0, 80, 1, NOW],
      [2, "Wood", 0, 0, 0, 90, 1, NOW],
      [4, "Tin", 0, 0, 0, 999, 1, NOW],
      [2, "Luminalia Gift", 0, 0, 0, 5000, 1, NOW]
    ],
    fuel: [[0, "hydrogen", 100, NOW], [2, "hydrogen", 90, NOW], [3, "hydrogen", 10, NOW], [2, "quantum", 200, NOW], [5, "quantum", 150, NOW]]
  }
};
const lists = parseLists(answer);
const [everus, lorville, tressler, gate, , levski] = lists.places;
const at = (...place) => ({ place, pos: null, jump: null });
const names = (rows) => rows.map((row) => row.place.name);

test("the state and the lists are checked", () => {
  assert.equal(parseTradeStatus(undefined), null);
  assert.deepEqual(parseTradeStatus({ enabled: true, revision: 3 }), { enabled: true, reading: false, failed: false, revision: 3 });
  assert.equal(parseLists({ enabled: false }), null);
  assert.equal(parseLists({ enabled: true, revision: 0, places: null, prices: null }), null);
  assert.deepEqual(everus.services, ["REFINERY", "FUEL"]);
  assert.equal(aroundText(everus), "Hurston · Stanton");
  assert.equal(aroundText(gate), "Stanton");
  assert.ok(!goodsBought(lists).includes("Luminalia Gift"));
});

test("the game's place finds UEX's", () => {
  assert.equal(placeAt(lists, ["Stanton", "Hurston", "Everus Harbor"]), everus);
  assert.equal(placeAt(lists, ["Stanton", "Hurston", "Lorville", "Some shop"]), lorville);
  assert.equal(placeAt(lists, ["Pyro", "Checkmate"]), null);
  assert.equal(placeAt(lists, []), null);
  assert.deepEqual(fromHere(lists, {}), { place: null, spot: null, system: null });
  assert.equal(fromHere(lists, at("Stanton")).system, "Stanton");
});

test("a jump under way has the prices of where it goes", () => {
  const jump = (phase, to) => ({ ...at("Stanton"), jump: { phase, to, eta: 40, distance: null } });
  assert.equal(goingTo(lists, jump("traveling", "Port Tressler")), tressler);
  assert.equal(goingTo(lists, jump("traveling", "ArcCorp")), null);
  assert.equal(goingTo(lists, at("Stanton", "Hurston", "Everus Harbor")), null);
});

test("distances", () => {
  const from = fromPlace(everus);
  assert.equal(farText(from, everus), "HERE");
  assert.equal(farText(from, lorville), "NEARBY");
  assert.match(farText(from, tressler), /^\d+ Gm$/);
  assert.equal(farText({ place: null, spot: null, system: null }, tressler), "—");
  // Kilometres to another system say nothing, and one's own system comes first, however far.
  assert.equal(farText(fromPlace(levski), lorville), "OTHER SYSTEM");
  assert.equal(farText(from, levski), "OTHER SYSTEM");
  assert.deepEqual(names(fuelPlaces(lists, "quantum", fromPlace(gate), "near")), ["Port Tressler", "Levski"]);
  assert.deepEqual(names(fuelPlaces(lists, "quantum", fromPlace(levski), "near")), ["Levski", "Port Tressler"]);
});

test("what a place sells and buys", () => {
  assert.deepEqual(soldAt(lists, everus).map((one) => one.good), ["Tin", "Neon", "Iron", "Wood"]);
  assert.deepEqual(boughtAt(lists, everus).map((one) => one.good), ["Gold", "Silver"]);
  // Gold has the better price, but the shop is full.
  assert.deepEqual(worthSelling(lists, everus).map((one) => one.good), ["Silver"]);
});

test("where to sell: a full shop, or one the map does not know, is not advised", () => {
  const from = fromPlace(everus);
  assert.deepEqual(names(buyersOf(lists, "Tin", from, null, "price")), ["Nowhere Yet", "Nyx Gateway", "Port Tressler", "Lorville"]);
  assert.equal(names(buyersOf(lists, "Tin", from, null, "near"))[0], "Lorville");
  assert.deepEqual(buyersOf(lists, "Tin", from, "Pyro", "price"), []);
  const { best, nearest } = bestBuyers(buyersOf(lists, "Tin", from, null, "price"), from);
  assert.deepEqual([best.place, nearest.place], [tressler, lorville]);
});

test("what a shop still buys, in SCU: shown, and it limits the load", () => {
  const goods = [[0, "Tin", 100, 500, 7, 0, 0, NOW], [1, "Tin", 0, 0, 0, 200, 3, NOW, 30], [2, "Tin", 0, 0, 0, 150, 1, NOW], [5, "Tin", 0, 0, 0, 900, 7, NOW, 0]];
  const some = parseLists({ ...answer, prices: { goods, fuel: [] } });
  const from = fromHere(some, at("Stanton", "Hurston", "Everus Harbor"));
  const routes = routesFrom(some, from, { hold: 46, money: null, system: null, illegal: false, order: "profit" });
  assert.deepEqual(routes.map((one) => [one.sell.place.name, one.scu, one.gain]), [["Lorville", 30, 3000], ["Port Tressler", 46, 2300]]);
  assert.deepEqual(some.prices.map(roomText), ["", "30+ SCU", "", "FULL"]);
  const buyers = some.prices.filter((one) => one.sell > 0);
  assert.deepEqual(buyers.map((one) => takesAll(one, 46)), [false, true, false]);
  assert.equal(bestBuyers(buyers, from, 20).best.place.name, "Lorville");
  assert.equal(bestBuyers(buyers, from, 46).best.place.name, "Port Tressler", "the whole load");
  assert.equal(bestBuyers(buyers.slice(0, 1), from, 46).best.place.name, "Lorville", "nobody takes it all");
});

test("there and back: the second load is paid with the first, and the best total wins", () => {
  const goods = [
    [0, "Tin", 100, 500, 7, 0, 0, NOW], [1, "Tin", 0, 0, 0, 200, 1, NOW], [2, "Tin", 0, 0, 0, 180, 1, NOW],
    [2, "Iron", 300, 500, 7, 0, 0, NOW], [2, "Neon", 10, 500, 7, 0, 0, NOW], [2, "Wood", 10, 500, 7, 0, 0, NOW],
    [0, "Iron", 0, 0, 0, 350, 1, NOW], [0, "Neon", 0, 0, 0, 9000, 1, NOW], [0, "Wood", 0, 0, 0, 900, 7, NOW], [1, "Iron", 0, 0, 0, 9999, 1, NOW]
  ];
  const some = parseLists({ ...answer, prices: { goods, fuel: [] } });
  const from = fromHere(some, at("Stanton", "Hurston", "Everus Harbor"));
  const choice = { hold: 10, money: null, system: null, illegal: false, order: "profit" };
  const said = (trips) => trips.map(({ place, out, back, gain }) => [place.name, out?.gain ?? 0, back?.good ?? null, back?.scu ?? 0, gain]);
  // Lorville pays more for the way there, but has nothing to bring home. Iron is only sold home, not to a third place.
  assert.deepEqual(said(roundTrips(some, from, choice)), [["Port Tressler", 800, "Iron", 10, 1300], ["Lorville", 1000, null, 0, 1000]]);
  // 1,000 for the way there, 1,800 for the way back: six loads of iron, not three.
  assert.deepEqual(said(roundTrips(some, from, { ...choice, money: 1000 }))[0], ["Port Tressler", 800, "Iron", 6, 1100]);
  assert.equal(roundTrips(some, from, { ...choice, illegal: true })[0].back.good, "Neon");
  // Next door for a little less.
  assert.equal(roundTrips(some, from, { ...choice, order: "distance" })[0].place.name, "Lorville");
  // Nothing to take there, but something to bring home.
  const empty = parseLists({ ...answer, prices: { goods: goods.slice(3), fuel: [] } });
  const [only, ...others] = roundTrips(empty, fromPlace(empty.places[0]), choice);
  assert.deepEqual([only.out, others.length, said([{ ...only }])[0]], [null, 0, ["Port Tressler", 0, "Iron", 10, 500]]);
  // The filter says where to go: home is wherever the trip began.
  const levskiTrips = parseLists({ ...answer, prices: { goods: [...goods, [5, "Tin", 0, 0, 0, 150, 1, NOW], [5, "Iron", 100, 50, 7, 0, 0, NOW]], fuel: [] } });
  assert.deepEqual(said(roundTrips(levskiTrips, fromPlace(levskiTrips.places[0]), { ...choice, system: "Nyx" })), [["Levski", 500, "Iron", 10, 3000]]);
  assert.deepEqual(roundTrips(some, { place: null, spot: null, system: null }, choice), []);
});

test("a load says what the shop has, and when the hold is not full", () => {
  const load = (scu, stock, hold) => loadText({ scu, buy: { scu: stock } }, hold);
  assert.equal(load(46, 2100, 46), "46 OF 2,100 SCU");
  assert.equal(load(20, 20, 46), "20 OF 20 SCU · NOT A FULL HOLD");
  assert.equal(load(1200, 12000, 1200), "1,200 OF 12,000 SCU");
});

test("routes: the hold, the stock and the money limit the load", () => {
  const choice = { hold: 46, money: null, system: null, illegal: false, order: "profit" };
  const from = fromPlace(everus);
  const all = routesFrom(lists, from, choice);
  assert.deepEqual(all.map((one) => [one.good, one.sell.place.name, one.scu, one.cost, one.gain]), [
    ["Tin", "Port Tressler", 46, 4600, 2300],
    ["Iron", "Port Tressler", 20, 1000, 600],
    ["Tin", "Lorville", 46, 4600, 460]
  ]);
  assert.deepEqual(bestRoutes(all).map((one) => one.good), ["Tin", "Iron"]);
  assert.equal(routesFrom(lists, from, { ...choice, money: 1050 })[0].scu, 20);
  assert.equal(routesFrom(lists, from, { ...choice, illegal: true })[0].good, "Neon");
  assert.deepEqual(routesFrom(lists, from, { ...choice, money: 0 }), []);
  assert.deepEqual(routesFrom(lists, { place: null, spot: null, system: null }, choice), []);
});

test("quantum fuel: what is left there, and whether a gate or a full tank helps", () => {
  const from = fromPlace(everus);
  const gm = Number(farText(from, tressler).split(" ")[0]);
  const text = (place, now, full = 100, start = from) => routeFuel(lists, start, place, { now, full, measured: true })?.text;
  assert.match(text(tressler, 90), /^ARRIVE WITH \d\d%$/);
  assert.match(text(tressler, gm + 5), /^ARRIVE WITH [4-6]% · NOT BACK$/);
  assert.equal(text(tressler, gm - 5), "TOO FAR: FILL UP HERE");
  assert.equal(text(tressler, gm - 10, gm - 5), "STOP FOR FUEL ON THE WAY");
  assert.match(text(levski, 5000, 5000), /^ARRIVE WITH \d\d%$/);
  const toGate = Number(farText(from, gate).split(" ")[0]);
  assert.equal(text(levski, toGate + 2), "FILL UP AT THE GATE");
  assert.equal(text(levski, toGate - 5), "TOO FAR: FILL UP HERE");
  assert.equal(text(levski, toGate - 10, toGate - 5), "STOP FOR FUEL ON THE WAY");
  assert.equal(routeFuel(lists, { place: null, spot: null, system: null }, tressler, { now: 90, full: 100, measured: true }), null);
});

test("the ruler: known places of the system, apart from each other", () => {
  const marks = landmarks(everus.spot, 60);
  assert.ok(marks.length >= 2 && marks.every((one) => one.at > 0 && one.at <= 1 && !one.name.includes("LORVILLE")), JSON.stringify(marks));
  for (const one of marks) for (const other of marks) assert.ok(one === other || one.low !== other.low || Math.abs(one.at - other.at) >= 0.17);
  assert.deepEqual(landmarks(null, 60), []);
});

test("a jump being prepared that is too far", () => {
  const jump = (phase, to) => ({ place: ["Stanton", "Hurston", "Everus Harbor"], jump: { phase, to, eta: null } });
  const [near, far] = [{ now: 10, full: 60, measured: true }, { now: 55, full: 60, measured: false }];
  assert.match(tooFar(lists, near, jump("aligning", "Port Tressler"), undefined).title, /^Not enough quantum fuel for Port Tressler$/);
  assert.match(tooFar(lists, near, jump("aligning", "Port Tressler"), 0).detail, /^\d+ Gm TO GO, ABOUT 10 LEFT · NEAREST FUEL: PORT TRESSLER, \d+ Gm$/);
  assert.equal(tooFar(null, far, jump("aligning", "Port Tressler"), 80e9).title, "Quantum fuel may not be enough for Port Tressler");
  assert.equal(tooFar(null, far, jump("aligning", "Port Tressler"), 80e9).detail, "80 Gm TO GO, ABOUT 55 LEFT");
  assert.equal(tooFar(lists, far, jump("aligning", "Port Tressler"), 20e9), null);
  assert.equal(tooFar(lists, near, jump("traveling", "Port Tressler"), 20e9), null);
  assert.equal(tooFar(lists, near, jump("aligning", "Nobody's Rock"), undefined), null);
  assert.equal(tooFar(lists, near, {}, undefined), null);
});

test("goods in the hold: where they win, and the next load", () => {
  const from = fromPlace(everus);
  assert.deepEqual(names(placesFor(lists, "Tin", 100, from, 4)), ["Nowhere Yet", "Port Tressler", "Lorville"]);
  assert.deepEqual(names(placesFor(lists, "Tin", 100, from, 1)), ["Lorville"], "the nearest that wins, whatever the others pay");
  assert.deepEqual(names(placesFor(lists, "Tin", 120, from, 1)), ["Port Tressler"]);
  const choice = { hold: 46, money: null, system: null, illegal: false, order: "profit" };
  assert.equal(nearestLoad(lists, fromPlace(tressler), choice), everus);
  assert.equal(nearestLoad(lists, from, choice), everus, "the place itself");
  assert.equal(nearestLoad(lists, fromPlace(levski), choice), null, "in another system");
});

test("refineries, fuel and ships", () => {
  const from = fromPlace(everus);
  assert.deepEqual(refineriesFor(lists, "Gold (Ore)", from).map((one) => one.bonus), [6, -4]);
  assert.equal(refined("Gold (Ore)"), "Gold");
  // 10 aUEC is an old mistake, not the cheapest.
  assert.deepEqual(names(fuelPlaces(lists, "hydrogen", from, "price")), ["Port Tressler", "Everus Harbor"]);
  assert.deepEqual(names(fuelPlaces(lists, "hydrogen", from, "near")), ["Everus Harbor", "Port Tressler"]);
  // One aUEC apart is the same price: the nearest first.
  assert.deepEqual(names(offersOf(lists.rent, "Cutlass Black", fromPlace(tressler))), ["Port Tressler", "Everus Harbor"]);
  assert.deepEqual(shipLines(lists), [{ name: "Aurora", rent: 200, buy: null }, { name: "Cutlass Black", rent: 900, buy: 2_000_000 }]);
});

test("the ship flown, by the game's name, editions included", () => {
  assert.equal(shipNamed(lists, "Drake Cutlass Black")?.scu, 46);
  assert.equal(shipNamed(lists, "Drake Cutlass Black Wikelo Special")?.scu, 46);
  assert.equal(shipNamed(lists, "Drake Cutlasses"), null);
  assert.equal(shipNamed(lists, undefined), null);
});

test("a low tank is told once, until it is filled", () => {
  const tanks = (hydrogen, quantum) => ({ "vehicle.state.flight.instruments.hydrogen_fuel": hydrogen, "vehicle.state.flight.instruments.quantum_fuel": quantum });
  assert.deepEqual(lowTanks(tanks(0.26, 0.9), []), []);
  assert.deepEqual(lowTanks(tanks(0.25, 0.9), []), ["hydrogen"]);
  assert.deepEqual(lowTanks(tanks(0.3, 0.9), ["hydrogen"]), ["hydrogen"]);
  assert.deepEqual(lowTanks(tanks(0.36, 0.9), ["hydrogen"]), []);
  assert.deepEqual(lowTanks({}, ["quantum"]), ["quantum"]);
  assert.deepEqual(fuelAdvice(lists, "hydrogen", 0.224, at("Stanton", "Hurston", "Lorville")), { title: "Hydrogen at 22%", detail: "NEAREST FUEL: EVERUS HARBOR · NEARBY · 100 aUEC / SCU" });
  assert.equal(fuelAdvice(lists, "quantum", 0.1, at()).detail, "");
  assert.equal(fuelAdvice(null, "quantum", 0.1, at()).title, "Quantum fuel at 10%");
});

test("texts", () => {
  assert.deepEqual([9050, 336_400, 1_432_000].map(shortMoney), ["9,050", "336K", "1.43M"]);
  const now = NOW * 1000;
  assert.deepEqual([NOW, NOW - 7300, NOW - 3 * DAY].map((seen) => seenText(seen, now)), ["NOW", "2 H AGO", "3 D AGO"]);
  assert.deepEqual([NOW - 6 * DAY, NOW - 8 * DAY].map((seen) => isOld(seen, now)), [false, true]);
});
