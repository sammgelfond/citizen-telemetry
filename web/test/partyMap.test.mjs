import assert from "node:assert/strict";
import test from "node:test";

import { bodyPoint, bodyRadius, distanceNotes, draw, groups, labels, locate, MAP, moonOrbit, MOONS_FLAT, onPlane, orbitShape, placeKind, positionText, stopPoint, systemOf, SYSTEMS, systemsShown, WHOLE, zoomed } from "../src/partyMap.ts";

import { REAL } from "../src/partyPlaces.ts";

const who = (id, trail, more = {}) => ({ id, name: id, colour: "#fff", you: false, old: false, trail, to: null, left: "", from: [], ...more });

test("the names the game gives lead to a spot", () => {
  const key = (...trail) => locate(trail)?.key;
  assert.equal(key("Stanton", "Hurston", "Lorville"), "Hurston");
  assert.equal(key("Stanton System", "Crusader", "Daymar", "Made-up Outpost"), "Crusader/Daymar");
  assert.equal(key("Stanton", "Crusader", "Seraphim Station"), "Seraphim Station");
  assert.equal(key("Stanton", "Crusader", "Yela", "Grim HEX"), "Grim HEX");
  assert.equal(key("Stanton", "HUR-L1 Green Glade Station"), "Hurston/L1");
  assert.equal(key("stanton", "ARC L3"), "ArcCorp/L3");
  assert.equal(key("Pyro", "Checkmate"), "Monox/L4");
  assert.equal(key("Pyro", "PYAM-FARSTAT-5-1"), "Pyro V/L1");
  assert.equal(key("Pyro", "PYAM-FARSTAT-2-0"), "Monox");
  assert.equal(key("Pyro", "Pyro V", "Pyro IV"), "Pyro V/Pyro IV");
  assert.equal(key("Nyx", "Levski"), "Delamar");
  assert.equal(key("Nyx System", "Transit Point Glaciem Bravo"), "Transit Point Glaciem Bravo");
  assert.equal(key("Nyx System", "Near Transit Point Glaciem Bravo"), "Transit Point Glaciem Bravo");
  assert.equal(key("Nyx System", "Glaciem Ring", "Made-up Rock"), "Glaciem Ring");
  assert.equal(key("Nyx", "People's Service Station Delta"), "People's Service Station Delta");
  assert.equal(key("Nyx", "People's Service Station Theta"), "People's Service Station Theta");
  assert.equal(key("Nyx", "Near QV Breaker Station BRK-204"), "QV Breaker Station BRK-204");
  // The game's own map hides this one: neither do we show where it is.
  assert.equal(key("Nyx", "QV Breaker Station BRK-304"), "Keeger Belt");
  // Nobody knows where these two are, but for their belt.
  assert.equal(key("Nyx", "People's Service Station Omicron"), "Keeger Belt");
  assert.equal(key("Nyx", "QV Breaker Station"), "Keeger Belt");
  assert.equal(key("Nyx", "Keeger Belt"), "Keeger Belt");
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
    trails.push(...system.gates.map((gate) => [gate.name]), ...system.belts.map((belt) => [belt.name]), ...system.stops.map((stop) => [stop.name]), ["Made-up Rock"]);
    for (const trail of trails) {
      const crowd = Array.from({ length: 15 }, (_, index) => who(`m${index}`, [system.name, ...trail]));
      const { clusters } = draw(system.name, crowd);
      assert.equal(clusters.length, 1, `${system.name} ${trail}`);
      const [{ pins, more }] = clusters;
      assert.equal(pins.length + more.count, 15);
      assert.ok([...pins, more].every(inside), `${system.name} ${trail}`);
    }
    // With the circles of their moons, which are flatter.
    const bodies = system.bodies.map((body) => ({ ...bodyPoint(body), size: body.moons.length ? moonOrbit(body) + 4 : bodyRadius(body) * (body.wide ?? 1) + 4 }));
    bodies.forEach((a, index) => bodies.slice(index + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, (a.y - b.y) / MOONS_FLAT) > a.size + b.size, `${system.name}: ${index}`)));
  }
});

test("the orbits are seen in perspective: what is in front is larger, lower and farther from the star", () => {
  const [front, side, back] = [90, 0, -90].map((angle) => onPlane(200, angle));
  assert.ok(front.depth > side.depth && side.depth === 1 && back.depth < 1);
  assert.ok(front.y - MAP.y > 1.5 * (MAP.y - back.y) && back.y < MAP.y);
  // A place of an orbit is on the ellipse drawn for it.
  const { cx, cy, rx, ry } = orbitShape(200);
  for (let angle = 0; angle < 360; angle += 15) {
    const { x, y } = onPlane(200, angle);
    assert.ok(Math.abs(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 - 1) < 1e-9, `${angle}`);
  }
});

test("each planet says how far it is, in a few letters", () => {
  const [stanton] = SYSTEMS;
  const me = (trail, more) => who("me", trail, { you: true, ...more });
  assert.deepEqual(distanceNotes(stanton, me(["Stanton", "Hurston", "Lorville"])), { Hurston: "You are here", Crusader: "32M km", ArcCorp: "23M km", microTech: "38M km" });
  assert.equal(distanceNotes(stanton, me(["Stanton", "Hurston"]), true).microTech, "38 Gm");
  // From one of its moons, the planet is too close to say it.
  assert.deepEqual(Object.keys(distanceNotes(stanton, me(["Stanton", "Crusader", "Daymar"]))), ["Hurston", "ArcCorp", "microTech"]);
  for (const one of [undefined, me(["Pyro", "Bloom"]), me(["Stanton"]), me([]), me(["Stanton", "Hurston"], { to: "ArcCorp" })]) assert.deepEqual(distanceNotes(stanton, one), {});
});

test("a jump goes from the last known place to where it ends", () => {
  const jumper = who("a", ["Stanton"], { to: "Seraphim Station", left: "1 min 42 s", from: ["Stanton", "Hurston", "Everus Harbor"] });
  const { clusters, hops } = draw("Stanton", [jumper]);
  assert.equal(clusters.length, 0);
  assert.equal(hops.length, 1);
  assert.match(hops[0].path, /^M[\d. ]+Q[\d. ]+$/);
  assert.equal(draw("Stanton", [{ ...jumper, from: [] }]).hops.length, 1, "even when nobody saw it start");
  const nyx = draw("Nyx", [who("a", ["Nyx System"], { to: "Transit Point Glaciem Made-up" })]);
  assert.deepEqual([nyx.clusters.length, nyx.hops.length], [0, 1]);
  assert.equal(systemOf({ ...jumper, to: "Made-up Rock" }), "Stanton");
});

test("every place of the map has its real position, and the map keeps its direction", () => {
  for (const system of SYSTEMS) {
    const keys = [...system.bodies.flatMap((body) => [body.name, ...body.moons.map((moon) => `${body.name}/${moon.name}`)]), ...system.gates.map((gate) => gate.name)];
    for (const key of keys) {
      const real = REAL[system.name][key];
      assert.ok(real, `${system.name} ${key}`);
      const drawn = [...system.bodies, ...system.gates].find((one) => one.name === key);
      if (drawn) assert.ok(Math.abs(Math.sin(((drawn.angle + (Math.atan2(real[1], real[0]) * 180) / Math.PI) * Math.PI) / 360)) < 0.02, key);
    }
  }
});

test("stations come with the zoom, their names never over one another", () => {
  const text = (name, zoom, people = []) => labels(SYSTEMS.find((one) => one.name === name), zoom, draw(name, people)).map((one) => one.text);
  assert.ok(!text("Nyx", 1).some((one) => /PSS|BRK/.test(one)));
  assert.ok(["PSS Alpha", "PSS Delta", "PSS Theta", "PSS Lambda"].every((one) => text("Nyx", 1.5).includes(one)));
  assert.equal(text("Nyx", 3.375).filter((one) => one.startsWith("BRK-")).length, 5);
  assert.ok(text("Stanton", 3.375).includes("Everus Harbor"));
  // Where somebody is: always named, once.
  const there = [who("a", ["Stanton", "Crusader", "Yela", "Grim HEX"])];
  for (const zoom of [1, 6]) assert.equal(text("Stanton", zoom, there).filter((one) => one === "Grim HEX").length, 1);
  for (const system of SYSTEMS) for (const game of [false, true]) {
    // With what is written under the planets, too.
    const notes = Object.fromEntries(system.bodies.map((body) => [body.name, "You are here"]));
    for (const zoom of [1, 1.5, 2.25, 3.375, 5.0625, 6]) {
      const found = labels(system, zoom, draw(system.name, []), undefined, undefined, undefined, { game, notes });
      assert.equal(new Set(found.map((one) => one.key)).size, found.length);
      assert.ok(system.bodies.every((body) => found.some((one) => one.key === body.name)), `${system.name} ${zoom}`);
      const boxes = found.map(({ x, y, text: { length }, size, anchor, note }) => {
        const wide = Math.max(length * 0.6, note ? note.length * 0.42 : 0) * size;
        return { left: anchor === "start" ? x : anchor === "end" ? x - wide : x - wide / 2, wide, top: y - size * 0.8, size: note ? size * 2.1 : size };
      });
      boxes.forEach((a, index) => boxes.slice(index + 1).forEach((b, more) => assert.ok(a.left + a.wide <= b.left || b.left + b.wide <= a.left || a.top + a.size <= b.top || b.top + b.size <= a.top, `${system.name} ${zoom}: ${found[index].text}, ${found[index + 1 + more].text}`)));
    }
    // All of them with the closest view.
    const all = labels(system, 6, draw(system.name, [])).map((one) => one.text);
    for (const stop of system.stops) assert.ok(all.includes(stop.short ?? stop.name), stop.name);
  }
});

test("a station is drawn on its real side of the star", () => {
  for (const system of SYSTEMS) {
    for (const stop of system.stops.filter((one) => !one.beside)) {
      const real = REAL[system.name][stop.on ?? stop.name];
      assert.ok(real, stop.name);
      const [drawn, there] = [stopPoint(system, stop), onPlane(150, (-Math.atan2(real[1], real[0]) * 180) / Math.PI)].map(({ x, y }) => Math.atan2(y - MAP.y, x - MAP.x));
      assert.ok(Math.abs(Math.sin((drawn - there) / 2)) < 0.02, stop.name);
    }
  }
});

test("a position given with MY POSITION", () => {
  const at = (x, y, z = 0) => ({ x, y, z, at: 0 });
  const bravo = at(9640259, -11488780);
  assert.equal(positionText(["Nyx System", "Near Transit Point Glaciem Bravo"], bravo), "30 km from Transit Bravo");
  assert.equal(positionText(["Stanton", "Hurston"], at(12850457, 1500)), "1,500 km from the centre of Hurston");
  assert.equal(positionText(["Made-up"], bravo), "");
  assert.equal(positionText(["Nyx"], undefined), "");
  const pin = (system, position) => {
    const { clusters } = draw(system, [who("a", [system], { position })]);
    assert.equal(clusters.length, 1);
    return { key: clusters[0].key, ...clusters[0].pins[0] };
  };
  assert.equal(pin("Nyx", bravo).key, "Transit Point Glaciem Bravo");
  // Straight above the star in the game (y up): above it on the map too; and farther means farther.
  const [near, far] = [pin("Nyx", at(0, 12_000_000)), pin("Nyx", at(0, 40_000_000))];
  assert.ok(Math.abs(near.x - MAP.x) < 1 && near.y < MAP.y && far.y < near.y);
  // Around a planet, on its side.
  assert.ok(pin("Stanton", at(12850457 + 200_000, 0)).x > 348);
  for (const system of SYSTEMS) for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (const km of [0, 1e6, 3e7, 9e8]) {
    const { x: px, y: py } = pin(system.name, at(x * km, y * km));
    assert.ok(px > 5 && px < MAP.width - 5 && py > 5 && py < MAP.height - 5, `${system.name} ${x * km} ${y * km}`);
  }
  const [group] = groups([who("a", ["Nyx System", "Near Transit Point Glaciem Bravo"], { position: bravo })]);
  assert.deepEqual([group.title, group.people[0].where], ["Nyx", "30 km from Transit Bravo"]);
});

test("a jump leaves from the position given before it", () => {
  const position = { x: 9640259, y: -11488780, z: 0, at: 0 };
  const start = (more) => draw("Nyx", [who("a", ["Nyx System"], { to: "Nyx I", from: ["Nyx System"], ...more })]).hops[0].path.split("Q")[0];
  // At a place, the same as from its name; in open space, from there and not from the star's side.
  assert.equal(start({ fromPosition: position }), start({ from: ["Nyx System", "Transit Point Glaciem Bravo"] }));
  const open = start({ fromPosition: { ...position, x: 0, y: 40_000_000 } });
  assert.notEqual(open, start({}));
  assert.ok(Number(open.split(" ")[1]) < MAP.y, open);
});

test("the map zooms around the mouse, and never past its edges", () => {
  const at = { x: 300, y: 200 };
  const near = zoomed(WHOLE, 2, at);
  assert.deepEqual(near, { x: 275, y: 175, zoom: 2 });
  assert.deepEqual(zoomed(near, 0.5, at), WHOLE);
  assert.equal(zoomed(WHOLE, 100).zoom, 6);
  assert.deepEqual(zoomed(WHOLE, 2, { x: 0, y: 0 }), { x: 125, y: 75, zoom: 2 });
  assert.deepEqual(zoomed(zoomed(WHOLE, 4, { x: 0, y: 0 }), 0.01), WHOLE);
});

test("far from every known place, they are still on the map", () => {
  const jump = { to: "Made-up Rock", from: ["Stanton", "Hurston"] };
  const { clusters, hops } = draw("Stanton", [who("a", ["Stanton System"]), who("b", ["Stanton", "Made-up Rock"]), who("c", ["Stanton"], jump), who("d", ["Nyx"]), who("e", [])]);
  assert.equal(hops.length, 0);
  assert.deepEqual(clusters.map(({ label, pins }) => [label, pins.map((pin) => pin.id)]), [["Somewhere in Stanton", ["a", "b", "c"]]]);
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

test("the list says who is on the ground, in a station or in space", () => {
  const kind = (trail, more = {}, known = { "Made-up Outpost": "ground", "Made-up Base": "station" }) => placeKind(who("a", trail, more), known);
  assert.equal(kind(["Stanton", "Crusader", "Daymar", "Made-up Outpost"]), "ground");
  assert.equal(kind(["Stanton", "Made-up Base"]), "station");
  // Without the game's data, what the map knows.
  assert.deepEqual([["Stanton", "Hurston", "Lorville"], ["Nyx", "People's Service Station Delta"], ["Nyx", "Delamar", "Levski"], ["Pyro", "Nyx Gateway"]].map((trail) => kind(trail, {}, undefined)), ["ground", "station", "station", "station"]);
  assert.deepEqual([["Nyx System"], ["Nyx System", "Near Transit Point Glaciem Bravo"]].map((trail) => kind(trail)), ["space", "space"]);
  // Its sky, or its ground: nothing says it.
  for (const trail of [["Stanton", "Hurston"], ["Stanton", "Crusader", "Daymar"], ["Made-up"], []]) assert.equal(kind(trail), null);
  assert.equal(kind(["Stanton", "Made-up Outpost"], { to: "Hurston" }), null);
  assert.equal(kind(["Stanton", "Made-up Outpost"], { away: "At the main menu" }), null);
});

test("who is not playing is listed last", () => {
  const list = groups([who("menu", [], { away: "At the main menu" }), who("hidden", []), who("b", ["Stanton", "Hurston"])]);
  assert.deepEqual(list.map(({ title, people }) => `${title}: ${people[0].person.id} ${people[0].where}`), ["Hurston: b ", "Place not shown: hidden ", "Not playing: menu At the main menu"]);
});

test("in a small card, no planet's name is over another, and the player's is there", () => {
  const system = SYSTEMS.find((one) => one.name === "Stanton");
  const drawn = draw("Stanton", [who("me", ["Stanton", "Hurston", "Lorville"], { you: true })]);
  const box = ({ text, x, y, size, anchor }) => {
    const width = text.length * 0.7 * size;
    const left = anchor === "middle" ? x - width / 2 : anchor === "start" ? x : x - width;
    return [left, y - size * 0.85, left + width, y + size * 0.25];
  };
  for (let width = 220; width <= 420; width += 20) {
    for (let height = 130; height <= 260; height += 10) {
      // As SystemMap does it: the map fills the card, the texts keep their size on the screen.
      const wide = Math.max(MAP.width, (MAP.height * width) / height);
      const high = (wide * height) / width;
      const pixels = width / wide;
      const [left, top, right, bottom] = [(MAP.width - wide) / 2, (MAP.height - high) / 2, (MAP.width + wide) / 2, (MAP.height + high) / 2];
      // What is written over the map: the systems, the zoom and the place.
      const covered = [[left, top, left + 185 / pixels, top + 38 / pixels], [right - 40 / pixels, top, right, top + 72 / pixels], [left, bottom - 40 / pixels, left + 215 / pixels, bottom]];
      const more = { game: true, mark: Math.max(1, Math.min(1.7, 0.72 / pixels)), few: pixels < 0.75 };
      const found = labels(system, 1, drawn, Math.max(1, Math.min(2.3, 0.95 / pixels)), [left, top, right, bottom], covered, more).filter((one) => one.kind === "planet");
      assert.ok(found.some((one) => one.text === "HURSTON"), `${width} x ${height}: no HURSTON`);
      for (const one of found) {
        for (const other of found) {
          const [[a, b, c, d], [e, f, g, h]] = [box(one), box(other)];
          assert.ok(one === other || c <= e || a >= g || d <= f || b >= h, `${width} x ${height}: ${one.text} over ${other.text}`);
        }
      }
    }
  }
});
