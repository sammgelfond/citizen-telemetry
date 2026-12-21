import assert from "node:assert/strict";
import test from "node:test";

import { draw, groups, locate, MAP, systemOf, SYSTEMS, systemsShown } from "../src/partyMap.ts";

const who = (id, trail, more = {}) => ({ id, name: id, colour: "#fff", you: false, old: false, trail, to: null, left: "", from: [], ...more });

test("the names the game gives lead to a spot", () => {
  const key = (...trail) => locate(trail)?.key;
  assert.equal(key("Stanton", "Hurston", "Lorville"), "Hurston");
  assert.equal(key("Stanton System", "Crusader", "Daymar", "Made-up Outpost"), "Crusader/Daymar");
  assert.equal(key("Stanton", "Crusader", "Seraphim Station"), "Crusader");
  assert.equal(key("Stanton", "HUR-L1 Green Glade Station"), "Hurston/L1");
  assert.equal(key("stanton", "ARC L3"), "ArcCorp/L3");
  assert.equal(key("Pyro", "Checkmate"), "Monox/L4");
  assert.equal(key("Pyro", "PYAM-FARSTAT-5-1"), "Pyro V/L1");
  assert.equal(key("Pyro", "PYAM-FARSTAT-2-0"), "Monox");
  assert.equal(key("Pyro", "Pyro V", "Pyro IV"), "Pyro V/Pyro IV");
  assert.equal(key("Nyx", "Levski"), "Delamar");
  assert.equal(locate(["Pyro", "Checkmate"]).label, "Checkmate");
  // The same name in two systems.
  assert.equal(locate(["Pyro", "Nyx Gateway"]).system, "Pyro");
  assert.equal(locate(["Stanton", "Nyx Gateway"]).system, "Stanton");
  assert.equal(locate(["Nyx Gateway"]), null);
  for (const trail of [[], ["Stanton"], ["Made-up"], ["Stanton", "Made-up Rock"]]) assert.equal(locate(trail), null);
});

test("everything stays on the map, and no two bodies touch", () => {
  const inside = ({ x, y }) => x > 8 && x < MAP.width - 8 && y > 8 && y < MAP.height - 8;
  for (const system of SYSTEMS) {
    const trails = system.bodies.flatMap((body) => [[body.name], ...body.moons.map((moon) => [moon.name]), ...[1, 2, 3, 4, 5].map((point) => [`${body.code}-L${point}`])]);
    trails.push(...system.gates.map((gate) => [gate.name]));
    for (const trail of trails) {
      const crowd = Array.from({ length: 15 }, (_, index) => who(`m${index}`, [system.name, ...trail]));
      const { clusters } = draw(system.name, crowd);
      assert.equal(clusters.length, 1, `${system.name} ${trail}`);
      const [{ pins, more }] = clusters;
      assert.equal(pins.length + more.count, 15);
      assert.ok([...pins, more].every(inside), `${system.name} ${trail}`);
    }
    const bodies = system.bodies.map((body) => ({ ...draw(system.name, [who("a", [system.name, body.name])]).clusters[0].pins[0], size: body.radius + (body.moons.length ? 20 : 4) }));
    bodies.forEach((a, index) => bodies.slice(index + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.size + b.size, `${system.name}: ${index}`)));
  }
});

test("a jump goes from the last known place to where it ends", () => {
  const jumper = who("a", ["Stanton"], { to: "Seraphim Station", left: "1 min 42 s", from: ["Stanton", "Hurston", "Everus Harbor"] });
  const { clusters, hops } = draw("Stanton", [jumper]);
  assert.equal(clusters.length, 0);
  assert.equal(hops.length, 1);
  assert.match(hops[0].path, /^M[\d. ]+Q[\d. ]+$/);
  assert.equal(draw("Stanton", [{ ...jumper, from: [] }]).hops.length, 1, "even when nobody saw it start");
  assert.deepEqual(draw("Stanton", [{ ...jumper, to: "Made-up Rock" }]), { clusters: [], hops: [] });
  assert.equal(systemOf({ ...jumper, to: "Made-up Rock" }), "Stanton");
});

test("the player's system comes first, then the fullest", () => {
  const people = [who("me", ["Pyro", "Bloom"], { you: true }), who("a", ["Stanton", "Hurston"]), who("b", ["Stanton"]), who("c", ["Nyx"]), who("d", [])];
  assert.deepEqual(systemsShown(people), [{ name: "Pyro", count: 1 }, { name: "Stanton", count: 2 }, { name: "Nyx", count: 1 }]);
  assert.deepEqual(systemsShown([who("d", [])]), []);
});

test("everyone is in the list, on the map or not", () => {
  const people = [
    who("jump", ["Stanton"], { to: "Seraphim Station", left: "12 s" }), who("hidden", []), who("a", ["Stanton", "Hurston", "Lorville"]), who("b", ["Stanton", "Hurston"]),
    who("c", ["Stanton", "HUR-L1 Green Glade Station"]), who("d", ["Made-up System", "Made-up Moon"]), who("e", ["Pyro System", "Checkmate"])
  ];
  const list = groups(people).map(({ title, people: here }) => `${title}: ${here.map(({ person, where, left }) => `${person.id} (${where}${left && ` | ${left}`})`).join(", ")}`);
  assert.deepEqual(list, [
    "Hurston: a (Lorville), b ()", "Stanton: c (HUR-L1 Green Glade Station)", "Made-up System: d (Made-up Moon)", "Pyro: e (Checkmate)",
    "In a jump: jump (to Seraphim Station | 12 s)", "Place not shown: hidden ()"
  ]);
});

test("who is not playing is listed last", () => {
  const list = groups([who("menu", [], { away: "At the main menu" }), who("hidden", []), who("b", ["Stanton", "Hurston"])]);
  assert.deepEqual(list.map(({ title, people }) => `${title}: ${people[0].person.id} ${people[0].where}`), ["Hurston: b ", "Place not shown: hidden ", "Not playing: menu At the main menu"]);
});
