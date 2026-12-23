import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bodyPoint, distanceText, draw, labels, nearView, orbitTrail, placeAt, placesOf, SYSTEMS } from "../src/partyMap.ts";
import { clouds } from "../src/sky.ts";
import { dotPeople, partyColours } from "../src/social.ts";
import { hereText, missionMarks, parseHere, Travels } from "../src/whereabouts.ts";
import { source } from "./server.mjs";

const me = (card) => ({ id: "me", card: { name: "You", ...card }, seen: 0 });
const jump = (eta, to = "ArcCorp") => ({ place: ["Stanton"], jump: { phase: "traveling", to, eta } });

test("the state says where the player is, and anything else is nowhere", () => {
  assert.ok(source("server").includes('"here": here'));
  assert.deepEqual(parseHere({ place: ["Stanton", 3, "Hurston"], pos: null, jump: null }), { place: ["Stanton", "Hurston"] });
  assert.deepEqual([parseHere(null), parseHere("Stanton"), parseHere({}).place], [{}, {}, []]);
});

test("the place in a few words", () => {
  assert.equal(hereText({ place: ["Stanton", "Hurston", "Lorville"] }), "Hurston › Lorville");
  assert.equal(hereText({ place: ["Stanton", "Crusader", "Yela", "Grim HEX"] }), "Yela › Grim HEX");
  assert.equal(hereText({ place: ["Stanton"] }), "Stanton");
  assert.equal(hereText(jump(20)), "To ArcCorp");
  assert.equal(hereText({}), "");
});

test("a jump starts where the player was, and moves along its line", () => {
  const travels = new Travels();
  const seen = (card) => {
    travels.follow([me(card)]);
    return travels.traveller(me(card), 0, "#fff");
  };
  seen({ place: ["Stanton", "Hurston"] });
  const [start, later] = [seen(jump(80)), seen(jump(20))];
  assert.deepEqual([start.from, start.done, later.done], [["Stanton", "Hurston"], 0, 0.75]);
  const away = (one) => {
    const [{ pin }] = draw("Stanton", [one]).hops;
    const end = bodyPoint(SYSTEMS[0].bodies.find((body) => body.name === "ArcCorp"));
    return Math.hypot(pin.x - end.x, pin.y - end.y);
  };
  assert.ok(away(later) < away(start));
  assert.equal(seen(jump(50, "Crusader")).done, 0, "another jump");
  assert.equal(seen({ place: ["Stanton", "ArcCorp"] }).done, undefined);
});

test("a jump follows the distance left, and its pin never goes back to the middle", () => {
  const travels = new Travels();
  const done = (eta, distance, to = "ArcCorp") => {
    const one = me({ place: ["Stanton"], jump: { phase: "traveling", to, eta, distance } });
    travels.follow([one]);
    return travels.traveller(one, 0, "#fff").done;
  };
  // The first time said is far too long, as the ship has hardly any speed.
  assert.deepEqual([done(9000, 1000), done(40, 750), done(5, 100)], [0, 0.25, 0.9]);
  assert.equal(done(null, undefined), 0.9, "nothing said: where it was");
  assert.equal(done(null, 50, null), 0.95, "still the same jump");
  assert.equal(done(0, 0), 1);
  assert.equal(done(60, undefined, "Crusader"), 0, "another jump, without a distance");
  assert.equal(done(15, undefined, "Crusader"), 0.75);
  assert.equal(done(0, undefined, "Crusader"), 1, "no time left is the end, not the middle");

  // Somebody else in SOCIAL: a card every 10 s, and the pin goes on between two.
  const friend = { id: "b", card: { name: "Moth", place: ["Stanton"], jump: { phase: "traveling", to: "ArcCorp", eta: 40, distance: 800 } }, seen: 0 };
  travels.follow([friend]);
  assert.deepEqual([0, 10_000, 20_000].map((now) => travels.traveller(friend, now, "#fff").done), [0, 0.25, 0.5]);
});

test("around the player, the map never shows past its edges", () => {
  const { x, y, zoom } = nearView({ x: 0, y: 0 });
  assert.ok(zoom > 1 && x > 0 && y > 0);
});

test("an orbit's bright part starts at its body and fades", () => {
  const trail = orbitTrail(SYSTEMS[0].bodies[0]);
  const { x, y } = bodyPoint(SYSTEMS[0].bodies[0]);
  assert.ok(trail[0].path.startsWith(`M${x.toFixed(1)} ${y.toFixed(1)}A`));
  assert.ok(trail.every(({ light }, index) => light > 0 && (index === 0 || light < trail[index - 1].light)));
});

test("each system has clouds of its own, always the same, with dark between them", () => {
  const [stanton, again, pyro] = [SYSTEMS[0], SYSTEMS[0], SYSTEMS[1]].map((system) => clouds(system, 60, 40));
  assert.deepEqual(stanton, again);
  assert.notDeepEqual(stanton, pyro);
  const light = stanton.filter((_, index) => index % 4 === 3);
  assert.ok(light.some((one) => one < 20) && light.some((one) => one > 60));
});

test("no name on the MAP card: a HUD may be on a stream", () => {
  const panel = readFileSync(new URL("../src/MapPanel.svelte", import.meta.url), "utf8");
  assert.ok(panel.includes('"/api/social/dots"') && !panel.includes('"/api/social"') && !panel.includes("letters"));
  const card = { game: null, place: ["Stanton System", "Hurston"], pos: null, jump: null };
  const dots = { party: { members: [{ id: "a", card, seen: 5, team: null }], teams: [], team: null }, now: 5 };
  const [one] = dotPeople(dots);
  assert.equal(one.card.name, "Teammate");
  const drawn = new Travels().traveller(one, 5, partyColours(dots.party).a);
  assert.deepEqual([drawn.trail, drawn.away, drawn.to], [card.place, undefined, null]);
  assert.deepEqual(dotPeople({ party: null, now: 5 }), []);
});


const [stanton, pyro, nyx] = SYSTEMS;
const you = (trail, more = {}) => ({ id: "me", name: "You", colour: "#fff", you: true, old: false, trail, to: null, left: "", from: [], ...more });
const place = (system, name) => placesOf(system, 1, 1, true).find((one) => one.name === name);
const ask = (system, name, who) => distanceText(system, place(system, name), who);

test("how far a place is, and only as precisely as the game says it", () => {
  const lorville = you(["Stanton", "Hurston", "Lorville"]);
  assert.equal(ask(stanton, "microTech", lorville), "About 38.4 million km from you");
  assert.equal(ask(stanton, "Port Tressler", lorville), "About 38.4 million km from you", "taken at its planet");
  assert.equal(ask(stanton, "Arial", lorville), "About 53,000 km from you");
  assert.equal(ask(stanton, "Hurston", lorville), "You are here");
  assert.equal(ask(stanton, "Everus Harbor", lorville), "Close to you");
  assert.equal(ask(pyro, "Monox", lorville), "You are in Stanton");
  assert.equal(ask(stanton, "Hurston", you(["Stanton"])), "The game does not say where you are here");
  assert.equal(ask(stanton, "Hurston", you([])), "Shows once your place is known");
  assert.equal(ask(stanton, "Hurston", undefined), "Shows once your place is known");
  assert.equal(ask(stanton, "Hurston", you(["Stanton"], { to: "ArcCorp" })), "Shows at the end of your jump");
  const position = { x: 12850457, y: 1500, z: 0, at: 0 };
  const given = you(["Stanton", "Hurston"], { position });
  assert.equal(ask(stanton, "Hurston", given), "1,500 km from its centre");
  assert.equal(ask(stanton, "HUR-L1 Green Glade", given), "1.3 million km from you");
  assert.equal(ask(stanton, "Port Tressler", given), "About 38.4 million km from you", "its own place is not known");
});

test("every place can be asked about, from every other", () => {
  for (const system of SYSTEMS) {
    const all = placesOf(system, 1, 1, true);
    assert.equal(new Set(all.map((one) => one.key)).size, all.length);
    for (const one of all) assert.match(distanceText(system, one, you([system.name], { position: { x: 1e8, y: 0, z: 0, at: 0 } })), /million km from you$/, one.key);
  }
});

test("a click finds the place under it, or none", () => {
  const all = placesOf(stanton, 1);
  const { x, y } = place(stanton, "Crusader");
  assert.equal(placeAt(all, { x: x + 5, y }, 8).key, "Crusader");
  assert.equal(placeAt(all, { x: 5, y: 5 }, 8), null);
  assert.ok(!all.some((one) => one.name === "Port Tressler") && placesOf(stanton, 3).some((one) => one.name === "Port Tressler"), "not drawn yet: not clicked");
});

test("a mission goes to the planet of its marker", () => {
  const mission = (world, more = {}) => ({ state: "active", world, title: "Made-up", tracked: false, ...more });
  const marks = missionMarks({ missions: [mission("nyx1"), mission("stanton2c", { tracked: true }), mission("pyro4"), mission(null), mission("terra3"), mission("pyro1", { state: "completed" })] });
  assert.deepEqual(marks.map((one) => [one.system, one.key, one.tracked]), [["Stanton", "Crusader/Yela", true], ["Nyx", "Nyx I", false], ["Pyro", "Pyro V/Pyro IV", false]]);
  // Every planet and moon but Delamar, which is no globe in the game.
  const codes = ["nyx1", ..."123456".split("").map((n) => `pyro${n}`), ..."abcdef".split("").map((n) => `pyro5${n}`), ..."1 1a 1b 1c 1d 2 2a 2b 2c 3 3a 3b 4 4a 4b 4c".split(" ").map((n) => `stanton${n}`)];
  const found = missionMarks({ missions: codes.map((code) => mission(code)) });
  assert.equal(new Set(found.map((one) => one.system + one.key)).size, SYSTEMS.flatMap((one) => one.bodies.flatMap((body) => [body, ...body.moons])).length - 1);
});

test("names stay whole on the screen, and out of what is written over the map", () => {
  const { x, y, zoom } = nearView(place(stanton, "Crusader"));
  const seen = [x - 500 / zoom / 2, y - 300 / zoom / 2, x + 500 / zoom / 2, y + 300 / zoom / 2];
  const shown = labels(stanton, zoom, draw("Stanton", []), 0.5, seen).filter((one) => one.x > seen[0] && one.x < seen[2] && one.y > seen[1] && one.y < seen[3]);
  assert.ok(shown.length > 3);
  for (const one of shown) {
    const wide = one.text.length * one.size * 0.61;
    const left = one.anchor === "middle" ? one.x - wide / 2 : one.anchor === "start" ? one.x : one.x - wide;
    assert.ok(left >= seen[0] && left + wide <= seen[2], one.text);
  }
  const corner = [0, 240, 200, 300];
  for (const one of labels(nyx, 1, draw("Nyx", []), 1.6, [0, 0, 500, 300], [corner])) assert.ok(one.y < 240 || one.x > 200 || one.kind === "planet", one.text);
});
