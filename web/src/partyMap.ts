/**
 * WHERE EVERYONE IS: the party's places on a drawn map of the system. The game only names places, so the map is not to
 * scale: the bodies are the game's (its star map, 5.0), their spots are made up. Data and geometry only.
 */

export const MAP = { width: 500, height: 420, x: 250, y: 208 };
/** The orbits are drawn a little from the side. */
const FLAT = 0.76;

type Point = { x: number; y: number };
export type Moon = { name: string; angle: number };
export type Body = {
  name: string;
  orbit: number;
  /** In degrees, clockwise from the right. */
  angle: number;
  radius: number;
  colour: string;
  moons: Moon[];
  /** Cities and stations a jump may name alone. */
  places: string[];
  /** What its Lagrange points start with ("HUR" for "HUR-L1 Green Glade Station"). */
  code: string;
};
export type StarSystem = {
  name: string;
  bodies: Body[];
  /** Jump points, by their station's name. */
  gates: { name: string; angle: number }[];
  /** Lagrange stations whose name does not say where they are: [body's code, number]. */
  stations: Record<string, [string, number]>;
};

const moons = (names: string[], angles: number[]): Moon[] => names.map((name, index) => ({ name, angle: angles[index] }));

export const SYSTEMS: readonly StarSystem[] = [
  {
    name: "Stanton",
    bodies: [
      { name: "Hurston", orbit: 98, angle: 32, radius: 14, colour: "#b98a5a", code: "HUR", places: ["Lorville", "Everus Harbor"], moons: moons(["Arial", "Aberdeen", "Magda", "Ita"], [5, 50, 130, 175]) },
      { name: "Crusader", orbit: 146, angle: 152, radius: 18, colour: "#d9a98a", code: "CRU", places: ["Orison", "Seraphim Station"], moons: moons(["Cellin", "Daymar", "Yela"], [45, 130, 178]) },
      { name: "ArcCorp", orbit: 184, angle: 305, radius: 12, colour: "#a8674a", code: "ARC", places: ["Area18", "Baijini Point"], moons: moons(["Lyria", "Wala"], [20, 150]) },
      { name: "microTech", orbit: 222, angle: 224, radius: 13, colour: "#a9c8dc", code: "MIC", places: ["New Babbage", "Port Tressler"], moons: moons(["Calliope", "Clio", "Euterpe"], [10, 60, 150]) }
    ],
    gates: [{ name: "Pyro Gateway", angle: 350 }, { name: "Terra Gateway", angle: 75 }, { name: "Nyx Gateway", angle: 182 }],
    stations: {}
  },
  {
    name: "Pyro",
    bodies: [
      { name: "Pyro I", orbit: 62, angle: 200, radius: 8, colour: "#a07a68", code: "PYR1", places: [], moons: [] },
      { name: "Monox", orbit: 98, angle: 335, radius: 11, colour: "#c79a6a", code: "PYR2", places: [], moons: [] },
      { name: "Bloom", orbit: 138, angle: 250, radius: 12, colour: "#9db58a", code: "PYR3", places: ["Orbituary"], moons: [] },
      {
        name: "Pyro V", orbit: 178, angle: 55, radius: 20, colour: "#c9a27a", code: "PYR5", places: [],
        moons: moons(["Ignis", "Vatra", "Adir", "Fairo", "Fuego", "Vuur", "Pyro IV"], [-12, 18, 50, 78, 112, 150, 186])
      },
      { name: "Terminus", orbit: 222, angle: 165, radius: 13, colour: "#8c86a8", code: "PYR6", places: ["Ruin Station"], moons: [] }
    ],
    gates: [{ name: "Stanton Gateway", angle: 210 }, { name: "Nyx Gateway", angle: 325 }],
    stations: {
      "Checkmate": ["PYR2", 4], "Starlight Service Station": ["PYR3", 1], "Patch City": ["PYR3", 3], "Gaslight": ["PYR5", 2],
      "Rod's Fuel 'N Supplies": ["PYR5", 4], "Rat's Nest": ["PYR5", 5], "Endgame": ["PYR6", 3], "Dudley & Daughters": ["PYR6", 4], "Megumi Refueling": ["PYR6", 5]
    }
  },
  {
    name: "Nyx",
    bodies: [
      { name: "Nyx I", orbit: 78, angle: 205, radius: 10, colour: "#b0855f", code: "NYX1", places: [], moons: [] },
      { name: "Nyx II", orbit: 122, angle: 45, radius: 14, colour: "#7f9ec0", code: "NYX2", places: [], moons: [] },
      { name: "Delamar", orbit: 170, angle: 318, radius: 9, colour: "#9a948a", code: "DEL", places: ["Levski"], moons: [] },
      { name: "Nyx III", orbit: 220, angle: 145, radius: 16, colour: "#a08cb8", code: "NYX3", places: [], moons: [] }
    ],
    gates: [{ name: "Pyro Gateway", angle: 5 }, { name: "Stanton Gateway", angle: 235 }],
    stations: {}
  }
];

/** Where on a map: a body, one of its moons or of its Lagrange points, or a gate. */
export type Spot = { system: string; key: string; label: string };

const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function systemNamed(name: string | undefined): StarSystem | null {
  const wanted = plain(name ?? "").replace(/ (system|star)$/, "");
  return SYSTEMS.find((system) => plain(system.name) === wanted) ?? null;
}

function spotNamed(system: StarSystem, name: string): Spot | null {
  const wanted = plain(name);
  const found = (key: string, label: string): Spot => ({ system: system.name, key, label });
  const lagrange = (code: string, number: number, label = `${code}-L${number}`) => {
    const body = system.bodies.find((one) => one.code === code);
    return body ? (number === 0 ? found(body.name, body.name) : found(`${body.name}/L${number}`, label)) : null;
  };
  for (const body of system.bodies) {
    if (plain(body.name) === wanted || body.places.some((place) => plain(place) === wanted)) return found(body.name, body.name);
    const moon = body.moons.find((one) => plain(one.name) === wanted);
    if (moon) return found(`${body.name}/${moon.name}`, moon.name);
  }
  const gate = system.gates.find((one) => plain(one.name) === wanted);
  if (gate) return found(gate.name, gate.name);
  const station = Object.entries(system.stations).find(([one]) => plain(one) === wanted);
  if (station) return lagrange(...station[1], station[0]);
  // "HUR-L1 Green Glade Station", "ARC L3", "PYAM-FARSTAT-5-1".
  const point = /^([a-z]{3}\d?)[- ]l([1-5])\b/.exec(wanted);
  if (point) return lagrange(point[1].toUpperCase(), Number(point[2]));
  const pyam = system.name === "Pyro" ? /^pyam-[a-z]+-([1-6])-([0-5])$/.exec(wanted) : null;
  return pyam ? lagrange(`PYR${pyam[1]}`, Number(pyam[2]), wanted.toUpperCase()) : null;
}

/** The nearest place we can draw, from the names the game gives, outermost first; null without one. */
export function locate(trail: readonly string[]): Spot | null {
  const named = systemNamed(trail[0]);
  for (const system of named ? [named] : SYSTEMS) {
    // Some names are in several systems (the gateways): alone, they say nothing.
    if (!named && trail.length === 1 && system.gates.some((gate) => plain(gate.name) === plain(trail[0]))) return null;
    for (const name of [...trail].reverse()) {
      const spot = spotNamed(system, name);
      if (spot) return spot;
    }
  }
  return null;
}

const around = (centre: Point, radius: number, degrees: number, flat = 1): Point => {
  const angle = (degrees * Math.PI) / 180;
  return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * flat * Math.sin(angle) };
};
const STAR: Point = { x: MAP.x, y: MAP.y };

export const orbitHeight = (orbit: number) => orbit * FLAT;
export const bodyPoint = (body: Body): Point => around(STAR, body.orbit, body.angle, FLAT);
export const moonOrbit = (body: Body): number => body.radius + 16;
export const moonPoint = (body: Body, moon: Moon): Point => around(bodyPoint(body), moonOrbit(body), moon.angle);
export const gatePoint = (gate: { angle: number }): Point => around(STAR, 236, gate.angle, FLAT);

/** The five points of a body, as in space: before it, behind it, across the star, and 60° ahead and behind. */
export function lagrangePoint(body: Body, number: number): Point {
  const near = body.radius + 34;
  if (number === 1) return around(STAR, body.orbit - near, body.angle, FLAT);
  if (number === 2) return around(STAR, Math.min(238, body.orbit + near), body.angle, FLAT);
  return around(STAR, body.orbit, body.angle + (number === 3 ? 180 : number === 4 ? -60 : 60), FLAT);
}

/** Where a spot is; `side` is where its name and its next pins go: away from the body for a moon. */
function placeOf(spot: Spot): Point & { kind: "body" | "moon" | "point"; side: 1 | -1 } {
  const system = SYSTEMS.find((one) => one.name === spot.system) ?? SYSTEMS[0];
  const [name, part] = spot.key.split("/");
  const body = system.bodies.find((one) => one.name === name);
  if (!body) return { ...gatePoint(system.gates.find((one) => one.name === name) ?? system.gates[0]), kind: "point", side: 1 };
  if (!part) return { ...bodyPoint(body), kind: "body", side: 1 };
  const moon = body.moons.find((one) => one.name === part);
  if (!moon) return { ...lagrangePoint(body, Number(part.slice(1))), kind: "point", side: 1 };
  const point = moonPoint(body, moon);
  return { ...point, kind: "moon", side: point.x < bodyPoint(body).x ? -1 : 1 };
}

/** Somebody to draw. `from`: the last trail that said where they were, for a jump. */
export type Traveller = { id: string; name: string; colour: string; team?: string; /** Why they are nowhere: "At the main menu". */ away?: string; you: boolean; old: boolean; trail: readonly string[]; to: string | null; left: string; from: readonly string[] };
export type Pin = Point & { id: string; name: string; colour: string; you: boolean; old: boolean };
export type Cluster = { key: string; label: string; pins: Pin[]; more: (Point & { count: number }) | null; name: (Point & { side: 1 | -1 | 0 }) | null };
export type Hop = { pin: Pin; path: string; left: string; note: Point };
export type Drawn = { clusters: Cluster[]; hops: Hop[] };

const STEP = 20;
const EDGE = 12;
/** Past this many at one spot, "+3": the list under the map names them all. */
const MOST = 6;
const MOST_ON_A_MOON = 3;

const pinOf = ({ id, name, colour, you, old }: Traveller, point: Point): Pin => ({ id, name, colour, you, old, x: point.x, y: point.y });

function cluster(spot: Spot, people: readonly Traveller[]): Cluster {
  const place = placeOf(spot);
  const most = place.kind === "moon" ? MOST_ON_A_MOON : MOST;
  const shown = people.length > most ? most - 1 : people.length;
  const slots = Math.min(people.length, most);
  // Two by two on a planet: its moons are close.
  const wide = place.kind === "body" ? 2 : 3;
  const slot = (index: number): Point => {
    // In a line away from the planet, or in rows growing upwards: the moons are below.
    if (place.kind === "moon") return { x: place.x + place.side * STEP * index, y: place.y };
    const row = Math.floor(index / wide);
    const inRow = Math.min(wide, slots - row * wide);
    const half = ((inRow - 1) / 2) * STEP;
    // A gate is near the edge of the map.
    const middle = Math.max(half + EDGE, Math.min(MAP.width - half - EDGE, place.x));
    return { x: middle + (index % wide) * STEP - half, y: place.y - row * STEP };
  };
  const more = people.length > shown ? { ...slot(shown), count: people.length - shown } : null;
  // A body and a gate have their name on the map already.
  let name: Cluster["name"] = null;
  if (place.kind === "moon") name = { x: place.x + place.side * (STEP * (slots - 1) + 14), y: place.y + 3, side: place.side };
  else if (spot.key.includes("/")) name = { x: place.x, y: place.y + 22, side: 0 };
  return { key: spot.key, label: spot.label, pins: people.slice(0, shown).map((one, index) => pinOf(one, slot(index))), more, name };
}

/** A jump, in a curve around the star; without a known start, it comes from the star's side. */
function hop(person: Traveller, to: Spot): Hop {
  const end = placeOf(to);
  const known = locate(person.from);
  const start = known?.system === to.system && known.key !== to.key ? placeOf(known) : { x: end.x + (STAR.x - end.x) * 0.55, y: end.y + (STAR.y - end.y) * 0.55 };
  const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
  const away = Math.hypot(middle.x - STAR.x, middle.y - STAR.y) || 1;
  const bend = known ? 34 : 0;
  const control = { x: middle.x + ((middle.x - STAR.x) / away) * bend, y: middle.y + ((middle.y - STAR.y) / away) * bend };
  // Stops short of what it leaves and reaches.
  const short = (point: Point, by: number): Point => {
    const far = Math.hypot(control.x - point.x, control.y - point.y) || 1;
    const part = Math.min(0.45, by / far);
    return { x: point.x + (control.x - point.x) * part, y: point.y + (control.y - point.y) * part };
  };
  const [a, b] = [short(start, known ? 24 : 0), short(end, 24)];
  const top = { x: (a.x + 2 * control.x + b.x) / 4, y: (a.y + 2 * control.y + b.y) / 4 };
  const at = (point: Point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`;
  return { pin: pinOf(person, top), path: `M${at(a)}Q${at(control)} ${at(b)}`, left: person.left, note: { x: top.x, y: top.y + 21 } };
}

/** The spot a jump goes to, in the system the player is in. */
function destination(person: Traveller): Spot | null {
  const system = systemNamed(person.trail[0]) ?? systemNamed(person.from[0]);
  return person.to ? locate(system ? [system.name, person.to] : [person.to]) : null;
}

/** The system somebody is in, by name, or null when nothing says it. */
export function systemOf(person: Traveller): string | null {
  return systemNamed(person.trail[0])?.name ?? destination(person)?.system ?? locate(person.trail)?.system ?? null;
}

export function draw(system: string, people: readonly Traveller[]): Drawn {
  const spots = new Map<string, { spot: Spot; people: Traveller[] }>();
  const hops: Hop[] = [];
  for (const person of people) {
    const to = destination(person);
    if (to?.system === system) {
      hops.push(hop(person, to));
      continue;
    }
    const spot = person.to ? null : locate(person.trail);
    if (spot?.system !== system) continue;
    const known = spots.get(spot.key);
    if (known) known.people.push(person);
    else spots.set(spot.key, { spot, people: [person] });
  }
  return { clusters: [...spots.values()].map(({ spot, people: here }) => cluster(spot, here)), hops };
}

/** The systems with somebody in them, the player's own first, then the fullest. */
export function systemsShown(people: readonly Traveller[]): { name: string; count: number }[] {
  const mine = people.filter((one) => one.you).map(systemOf)[0];
  const count = (name: string) => people.filter((one) => systemOf(one) === name).length;
  const found = SYSTEMS.map(({ name }) => ({ name, count: count(name) })).filter((one) => one.count > 0);
  return found.sort((a, b) => Number(b.name === mine) - Number(a.name === mine) || b.count - a.count);
}

/** `left` is a jump's time left. */
export type Group = { title: string; people: { person: Traveller; where: string; left: string }[] };

/** Everyone in words, by body: what the map cannot show is here too. */
export function groups(people: readonly Traveller[]): Group[] {
  const found: Group[] = [];
  const put = (title: string, person: Traveller, where: string) => {
    const one = { person, where, left: person.to === null ? "" : person.left };
    const group = found.find((known) => known.title === title);
    if (group) group.people.push(one);
    else found.push({ title, people: [one] });
  };
  for (const person of people) {
    const { trail } = person;
    if (person.to !== null) {
      put("In a jump", person, person.to && `to ${person.to}`);
    } else if (person.away) {
      put("Not playing", person, person.away);
    } else if (trail.length === 0) {
      put("Place not shown", person, "");
    } else {
      // "Stanton › Hurston › Lorville": under Hurston; "Stanton › HUR-L1 …": under Stanton.
      const system = systemNamed(trail[0]);
      const inside = system !== null && trail.length > 1;
      const under = inside && (trail.length > 2 || system.bodies.some((body) => plain(body.name) === plain(trail[1])));
      put(under ? trail[1] : (system?.name ?? trail[0]), person, trail.slice(under ? 2 : 1).join(" › "));
    }
  }
  const last = ["In a jump", "Place not shown", "Not playing"];
  return found.sort((a, b) => last.indexOf(a.title) - last.indexOf(b.title));
}
