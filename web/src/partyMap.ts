/**
 * WHERE EVERYONE IS: the party's places on a drawn map of the system. The game only names the place somebody is at, so
 * the map is not to scale. Data and geometry only.
 */

import { REAL } from "./partyPlaces.ts";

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
  /** Its air, seen around it. */
  air?: string;
  /** A gas giant: in bands. */
  gas?: true;
  moons: Moon[];
  /** Cities: drawn at their planet. */
  places: string[];
  /** What its Lagrange points start with ("HUR" for "HUR-L1 Green Glade Station"). */
  code: string;
};
export type StarSystem = {
  name: string;
  bodies: Body[];
  /** Jump points, by their station's name, and the points ships stop at on their way around a belt. */
  gates: Gate[];
  stops: Stop[];
  /** The star's colour (G, K and F: the game's three are not alike), and the sky's behind it. */
  star: string;
  sky: string;
  /** Asteroid belts. `names`: what their places are called; `angle`: where the people there are drawn. */
  belts: Belt[];
};
export type Gate = { name: string; /** On the map. */ short?: string; orbit: number; angle: number };
/** `real`: in km from the star. */
export type Belt = { name: string; orbit: number; angle: number; names: RegExp; real: number; colour: string };
/**
 * A station. Drawn `on` a Lagrange point ("Hurston/L1"), `beside` a body or a moon (which, direction, distance), or on an
 * orbit of its own. Its name shows from `zoom`; the small ones are not drawn at all before.
 */
export type Stop = { name: string; short?: string; zoom: number; small?: true; on?: string; beside?: [string, number, number]; orbit?: number; angle?: number };

const moons = (names: string[], angles: number[]): Moon[] => names.map((name, index) => ({ name, angle: angles[index] }));

/** From which zoom a station's name shows, and a small station itself. */
const MAIN = 1.5;
const SMALL = 2;
const rests = (body: string, code: string, names: Record<number, string>): Stop[] =>
  Object.entries(names).map(([point, name]) => ({ name: `${code}-L${point} ${name} Station`, short: `${code}-L${point} ${name}`, zoom: MAIN, on: `${body}/L${point}` }));
const near = (name: string, body: string, angle: number, away: number, short?: string): Stop => ({ name, short, zoom: SMALL, small: true, beside: [body, angle, away] });
const service = (name: string, more: Partial<Stop>): Stop => ({ name: `People's Service Station ${name}`, short: `PSS ${name}`, zoom: MAIN, ...more });
const breaker = (number: number, angle: number): Stop => ({ name: `QV Breaker Station BRK-${number}`, short: `BRK-${number}`, zoom: SMALL, small: true, orbit: 234, angle });

/**
 * Read in the game's own layout of each system (LIVE 5.0, 2026-12-21: Data/ObjectContainers/PU/system, "Pos"): the
 * directions are the real ones, seen from above, and what is nearer to the star is drawn nearer. The distances are
 * squeezed to fit. Nyx II and Nyx III are on RSI's website, not in the game: they are left out.
 */
export const SYSTEMS: readonly StarSystem[] = [
  {
    name: "Stanton",
    star: "#ffd98a",
    sky: "#3d5f8f",
    bodies: [
      { name: "Hurston", orbit: 72, angle: 0, radius: 14, colour: "#9a8a68", air: "#cdb68c", code: "HUR", places: ["Lorville"], moons: moons(["Arial", "Aberdeen", "Magda", "Ita"], [37, -37, 128, -100]) },
      { name: "Crusader", orbit: 134, angle: 172, radius: 18, colour: "#dba6b2", air: "#f3cfd6", gas: true, code: "CRU", places: ["Orison"], moons: moons(["Cellin", "Daymar", "Yela"], [120, -60, -140]) },
      { name: "ArcCorp", orbit: 166, angle: 50, radius: 12, colour: "#7f7069", air: "#d79a6c", code: "ARC", places: ["Area18"], moons: moons(["Lyria", "Wala"], [-15, -144]) },
      // Clio and Euterpe are 5° apart in the game: too close to be told apart here.
      { name: "microTech", orbit: 200, angle: -59, radius: 13, colour: "#dcd5cc", air: "#d4e7f5", code: "MIC", places: ["New Babbage"], moons: moons(["Calliope", "Clio", "Euterpe"], [165, 100, 58]) }
    ],
    gates: [{ name: "Pyro Gateway", orbit: 162, angle: 83 }, { name: "Terra Gateway", orbit: 236, angle: 6 }, { name: "Nyx Gateway", orbit: 236, angle: -159 }],
    stops: [
      ...rests("Hurston", "HUR", { 1: "Green Glade", 2: "Faithful Dream", 3: "Thundering Express", 4: "Melodic Fields", 5: "High Course" }),
      ...rests("Crusader", "CRU", { 1: "Ambitious Dream", 4: "Shallow Fields", 5: "Beautiful Glen" }),
      ...rests("ArcCorp", "ARC", { 1: "Wide Forest", 2: "Lively Pathway", 3: "Modern Express", 4: "Faint Glen", 5: "Yellow Core" }),
      ...rests("microTech", "MIC", { 1: "Shallow Frontier", 2: "Long Forest", 3: "Endless Odyssey", 4: "Red Crossroads", 5: "Modern Icarus" }),
      near("Everus Harbor", "Hurston", 80, 27), near("Seraphim Station", "Crusader", 20, 31), near("Baijini Point", "ArcCorp", 90, 25), near("Port Tressler", "microTech", -60, 26),
      near("Grim HEX", "Crusader/Yela", -140, 13), near("Security Post Kareah", "Crusader/Cellin", 120, 13, "Kareah"), near("Covalex Shipping Hub Gundo", "Crusader/Daymar", -60, 13, "Covalex Gundo"),
      near("Wikelo Emporium Dasi Station", "Hurston", -53, 42, "Wikelo Dasi"), near("Wikelo Emporium Selo Station", "Crusader", -130, 52, "Wikelo Selo"), near("Wikelo Emporium Kinga Station", "microTech", -48, 35, "Wikelo Kinga")
    ],
    belts: [{ name: "Aaron Halo", orbit: 150, angle: -90, names: /\baaron halo\b/, real: 20_300_000, colour: "#9a8f7d" }]
  },
  {
    name: "Pyro",
    star: "#ff9d57",
    sky: "#8f4a2c",
    bodies: [
      { name: "Pyro I", orbit: 70, angle: 78, radius: 8, colour: "#1f4478", code: "PYR1", places: [], moons: [] },
      { name: "Monox", orbit: 98, angle: -30, radius: 11, colour: "#94484a", air: "#c98a78", code: "PYR2", places: [], moons: [] },
      { name: "Bloom", orbit: 126, angle: 120, radius: 12, colour: "#6d6a72", air: "#b9c4d4", code: "PYR3", places: [], moons: [] },
      {
        name: "Pyro V", orbit: 162, angle: 10, radius: 20, colour: "#c3cc42", air: "#dfe58a", gas: true, code: "PYR5", places: [],
        moons: moons(["Ignis", "Vatra", "Adir", "Fairo", "Fuego", "Vuur", "Pyro IV"], [78, -158, -102, 20, -58, 133, -29])
      },
      { name: "Terminus", orbit: 222, angle: 140, radius: 13, colour: "#738682", air: "#a9c6c4", code: "PYR6", places: [], moons: [] }
    ],
    gates: [{ name: "Stanton Gateway", orbit: 200, angle: -135 }, { name: "Nyx Gateway", orbit: 196, angle: 49 }],
    stops: [
      { name: "Checkmate", zoom: MAIN, on: "Monox/L4" }, { name: "Starlight Service Station", short: "Starlight", zoom: MAIN, on: "Bloom/L1" }, { name: "Patch City", zoom: MAIN, on: "Bloom/L3" },
      { name: "Gaslight", zoom: MAIN, on: "Pyro V/L2" }, { name: "Rod's Fuel 'N Supplies", zoom: MAIN, on: "Pyro V/L4" }, { name: "Rat's Nest", zoom: MAIN, on: "Pyro V/L5" },
      { name: "Endgame", zoom: MAIN, on: "Terminus/L3" }, { name: "Dudley & Daughters", zoom: MAIN, on: "Terminus/L4" }, { name: "Megumi Refueling", zoom: MAIN, on: "Terminus/L5" },
      { name: "Orbituary", zoom: MAIN, beside: ["Bloom", -150, 26] }, { name: "Ruin Station", zoom: MAIN, beside: ["Terminus", -100, 27] }
    ],
    belts: []
  },
  {
    name: "Nyx",
    star: "#e6efff",
    sky: "#2f6670",
    bodies: [
      { name: "Nyx I", orbit: 84, angle: 30, radius: 12, colour: "#6b7168", air: "#9fb2d0", code: "NYX1", places: [], moons: [] },
      { name: "Delamar", orbit: 128, angle: 130, radius: 11, colour: "#8f8a80", code: "DEL", places: ["Levski"], moons: [] }
    ],
    gates: [
      { name: "Pyro Gateway", orbit: 172, angle: -120 }, { name: "Stanton Gateway", orbit: 190, angle: 120 },
      { name: "Transit Point Glaciem Alpha", short: "Transit Alpha", orbit: 128, angle: -155 },
      { name: "Transit Point Glaciem Bravo", short: "Transit Bravo", orbit: 128, angle: 50 },
      { name: "Transit Point Glaciem Charlie", short: "Transit Charlie", orbit: 128, angle: -50 }
    ],
    // The game names a fifth service station, Omicron, but has not put it anywhere yet.
    stops: [
      service("Alpha", { orbit: 234, angle: 163 }), service("Delta", { beside: ["Nyx I", 138, 25] }), service("Theta", { orbit: 234, angle: 33 }), service("Lambda", { orbit: 234, angle: -25 }),
      breaker(127, 10), breaker(204, -160), breaker(320, -125), breaker(425, 55), breaker(546, -70)
    ],
    belts: [
      { name: "Glaciem Ring", orbit: 128, angle: 90, names: /\bglaciem\b/, real: 15_000_000, colour: "#9fc3cf" },
      { name: "Keeger Belt", orbit: 234, angle: 75, names: /\bkeeger\b|^people's service station\b|^qv (breaker|extraction) station\b/, real: 48_000_000, colour: "#a08c74" }
    ]
  }
];

/** The part of the map shown: its middle, and how many times larger than the whole. */
export type View = Point & { zoom: number };
export const WHOLE: View = { x: MAP.width / 2, y: MAP.height / 2, zoom: 1 };
export const MOST_ZOOM = 6;

/** Never past the edges of the map. */
export function kept({ x, y, zoom }: View): View {
  const [wide, high] = [MAP.width / zoom / 2, MAP.height / zoom / 2];
  return { x: Math.min(MAP.width - wide, Math.max(wide, x)), y: Math.min(MAP.height - high, Math.max(high, y)), zoom };
}

/** Zoomed by `times`, the point `at` staying where it is on the screen. */
export function zoomed(view: View, times: number, at: Point = view): View {
  const zoom = Math.min(MOST_ZOOM, Math.max(1, view.zoom * times));
  const part = view.zoom / zoom;
  return kept({ x: at.x + (view.x - at.x) * part, y: at.y + (view.y - at.y) * part, zoom });
}

/** Where on a map: a body, one of its moons or of its Lagrange points, a gate, a belt, or somewhere. */
export type Spot = { system: string; key: string; label: string; /** Its own point on the map, for a position given. */ at?: Point };

const plain = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function systemNamed(name: string | undefined): StarSystem | null {
  const wanted = plain(name ?? "").replace(/ (system|star)$/, "");
  return SYSTEMS.find((system) => plain(system.name) === wanted) ?? null;
}

function spotNamed(system: StarSystem, name: string): Spot | null {
  // "Near …": where a jump ended (party.rs).
  const wanted = plain(name).replace(/^near /, "");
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
  const stop = system.stops.find((one) => plain(one.name) === wanted);
  if (stop) return found(stop.on ?? stop.name, stop.short ?? stop.name);
  const belt = system.belts.find((one) => one.names.test(wanted));
  if (belt) return found(belt.name, belt.name);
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
    if (!named && trail.length === 1 && / gateway$/.test(plain(trail[0]))) return null;
    for (const name of [...trail].reverse()) {
      const spot = spotNamed(system, name);
      if (spot) return spot;
    }
  }
  return null;
}

/** In a system, but in open space or at a place the map does not know: still on the map, outside the orbits. */
const SOMEWHERE = "?";
const somewhere = (system: string): Spot => ({ system, key: SOMEWHERE, label: `Somewhere in ${system}` });

const around = (centre: Point, radius: number, degrees: number, flat = 1): Point => {
  const angle = (degrees * Math.PI) / 180;
  return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * flat * Math.sin(angle) };
};
const STAR: Point = { x: MAP.x, y: MAP.y };

export const orbitHeight = (orbit: number) => orbit * FLAT;
export const bodyPoint = (body: Body): Point => around(STAR, body.orbit, body.angle, FLAT);
export const moonOrbit = (body: Body): number => body.radius + 16;
export const moonPoint = (body: Body, moon: Moon): Point => around(bodyPoint(body), moonOrbit(body), moon.angle);
export const gatePoint = (gate: Gate): Point => around(STAR, gate.orbit, gate.angle, FLAT);
export const beltPoint = (belt: Belt): Point => around(STAR, belt.orbit, belt.angle, FLAT);

/** The five points of a body: before it, behind it, across the star, ahead and behind; those three where the game has them. */
export function lagrangePoint(system: string, body: Body, number: number): Point {
  // Past its moons.
  const gap = body.radius + 26;
  if (number === 1) return around(STAR, body.orbit - gap, body.angle, FLAT);
  if (number === 2) return around(STAR, Math.min(248, body.orbit + gap), body.angle, FLAT);
  const real = REAL[system]?.[`${body.name}/L${number}`];
  return around(STAR, body.orbit, real ? direction(real[0], real[1]) : body.angle + (number === 3 ? 180 : number === 4 ? -60 : 60), FLAT);
}

/** On the map, from the game's x and y: it counts its angles the other way. */
const direction = (x: number, y: number) => (-Math.atan2(y, x) * 180) / Math.PI;

export function stopPoint(system: StarSystem, stop: Stop): Point {
  const [name, part] = (stop.on ?? stop.beside?.[0] ?? "").split("/");
  const body = system.bodies.find((one) => one.name === name);
  if (body && stop.on) return lagrangePoint(system.name, body, Number(part.slice(1)));
  if (body && stop.beside) {
    const moon = body.moons.find((one) => one.name === part);
    return around(moon ? moonPoint(body, moon) : bodyPoint(body), stop.beside[2], stop.beside[1]);
  }
  return around(STAR, stop.orbit ?? 0, stop.angle ?? 0, FLAT);
}

/** What somebody gave with MY POSITION: km from the star, and when. */
export type Position = { x: number; y: number; z: number; at: number };

const away = (from: readonly number[], to: readonly number[]) => Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]);

/** "HUR-L1", as players say in Stanton; "Monox L1" elsewhere. */
const lagrangeName = (body: Body, part: string) => (body.code.length === 3 ? `${body.code}-${part}` : `${body.name} ${part}`);

/** The place of the map nearest to a position, and how far its centre is, in km. */
export function nearest(system: string, { x, y, z }: Position): { key: string; label: string; km: number } | null {
  let best: { key: string; km: number } | null = null;
  for (const [key, real] of Object.entries(REAL[system] ?? {})) {
    const km = away([x, y, z], real);
    if (!best || km < best.km) best = { key, km };
  }
  if (!best) return null;
  const { bodies, gates, stops } = SYSTEMS.find((one) => one.name === system)!;
  const [name, part] = best.key.split("/");
  const point = part && /^L[1-5]$/.test(part) ? lagrangeName(bodies.find((body) => body.name === name)!, part) : null;
  const key = best.key;
  const place = gates.find((one) => one.name === key) ?? stops.find((one) => (one.on ?? one.name) === key);
  return { ...best, label: (place && (place.short ?? place.name)) ?? point ?? `the centre of ${part ?? name}` };
}

const kmText = (km: number) =>
  km < 10_000 ? `${Math.round(km).toLocaleString("en-US")} km` : km < 1e6 ? `${Math.round(km / 1000).toLocaleString("en-US")},000 km` : `${(km / 1e6).toFixed(1)} million km`;

/** "30 km from Transit Bravo"; "" without a position, or in a system the map does not know. */
export function positionText(trail: readonly string[], position: Position | undefined): string {
  const system = systemNamed(trail[0]);
  const near = system && position ? nearest(system.name, position) : null;
  return near ? `${kmText(near.km)} from ${near.label}` : "";
}

/** Closer than this to a place, in km, somebody is drawn at it; and around a planet, up to this. */
const AT = 20_000;
const AROUND = 500_000;

/** A position on the map: at a place, around a planet, or between the orbits, always in its real direction. */
function spotAt(system: StarSystem, position: Position, id: string): Spot | null {
  const near = nearest(system.name, position);
  if (!near) return null;
  const real = REAL[system.name];
  if (near.km <= AT) return { system: system.name, key: near.key, label: near.label.replace("the centre of ", "") };
  const own = (at: Point): Spot => ({ system: system.name, key: `at:${id}`, label: "", at });
  const beside = system.stops.find((one) => one.name === near.key)?.beside?.[0];
  const body = system.bodies.find((one) => one.name === (beside ?? near.key).split("/")[0]);
  const [bx, by] = body ? real[body.name] : [0, 0];
  if (body && Math.hypot(position.x - bx, position.y - by) <= AROUND) {
    return own(around(bodyPoint(body), moonOrbit(body) + 14, direction(position.x - bx, position.y - by)));
  }
  // Between the two places drawn nearer to and farther from the star.
  const steps = [...system.bodies, ...system.gates].map((one) => [Math.hypot(real[one.name][0], real[one.name][1]), one.orbit]);
  steps.push(...system.belts.map((belt) => [belt.real, belt.orbit]));
  steps.push([0, 26]);
  steps.sort((a, b) => a[0] - b[0]);
  const far = Math.hypot(position.x, position.y);
  const after = steps.findIndex(([km]) => km >= far);
  const [low, high] = after > 0 ? [steps[after - 1], steps[after]] : [steps[steps.length - 1], steps[steps.length - 1]];
  const part = high[0] > low[0] ? (far - low[0]) / (high[0] - low[0]) : 0;
  return own(around(STAR, low[1] + (Math.max(low[1], high[1]) - low[1]) * part, direction(position.x, position.y), FLAT));
}

/** Where a spot is; `side` is where its name and its next pins go: away from the body for a moon. */
function placeOf(spot: Spot): Point & { kind: "body" | "moon" | "point"; side: 1 | -1 } {
  if (spot.at) return { ...spot.at, kind: "point", side: 1 };
  if (spot.key === SOMEWHERE) return { x: 62, y: 385, kind: "point", side: 1 };
  const system = SYSTEMS.find((one) => one.name === spot.system) ?? SYSTEMS[0];
  const stop = system.stops.find((one) => one.name === spot.key);
  if (stop) return { ...stopPoint(system, stop), kind: "point", side: 1 };
  const belt = system.belts.find((one) => one.name === spot.key);
  if (belt) return { ...beltPoint(belt), kind: "point", side: 1 };
  const [name, part] = spot.key.split("/");
  const body = system.bodies.find((one) => one.name === name);
  if (!body) return { ...gatePoint(system.gates.find((one) => one.name === name) ?? system.gates[0]), kind: "point", side: 1 };
  if (!part) return { ...bodyPoint(body), kind: "body", side: 1 };
  const moon = body.moons.find((one) => one.name === part);
  if (!moon) return { ...lagrangePoint(system.name, body, Number(part.slice(1))), kind: "point", side: 1 };
  const point = moonPoint(body, moon);
  return { ...point, kind: "moon", side: point.x < bodyPoint(body).x ? -1 : 1 };
}

/** Somebody to draw. `from`: the last trail that said where they were, for a jump; `fromPosition`: MY POSITION, given there. */
export type Traveller = { id: string; name: string; colour: string; team?: string; /** Why they are nowhere: "At the main menu". */ away?: string; you: boolean; old: boolean; trail: readonly string[]; position?: Position; to: string | null; left: string; from: readonly string[]; fromPosition?: Position };
export type Pin = Point & { id: string; name: string; colour: string; you: boolean; old: boolean };
export type Cluster = { key: string; label: string; pins: Pin[]; more: (Point & { count: number }) | null; /** Its name is not on the map without them. */ named: boolean; side: 1 | -1 };
export type Hop = { pin: Pin; path: string; left: string };
export type Drawn = { clusters: Cluster[]; hops: Hop[] };

const STEP = 20;
const EDGE = 12;
/** Past this many at one spot, "+3": the list under the map names them all. */
const MOST = 6;
const MOST_ON_A_MOON = 3;

/** Half of a station's picture on the zoomed map: it grows, slower than the map. */
export const stationSize = (zoom: number) => 11.5 * zoom ** -0.35;
/** From this zoom, stations are the game's own shapes; before, a mark. */
export const SHAPES = SMALL;

const pinOf = ({ id, name, colour, you, old }: Traveller, point: Point): Pin => ({ id, name, colour, you, old, x: point.x, y: point.y });

function cluster(spot: Spot, people: readonly Traveller[]): Cluster {
  const place = placeOf(spot);
  const system = SYSTEMS.find((one) => one.name === spot.system);
  // On its upper edge: the planet, or the moon, stays in sight.
  if (place.kind === "body") place.y -= (system?.bodies.find((one) => one.name === spot.key)?.radius ?? 0) + 4;
  if (place.kind === "moon") place.y -= 8;
  if (system?.stops.some((one) => (one.on ?? one.name) === spot.key)) place.y -= 9;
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
  const named = !spot.at && !system?.bodies.some((one) => one.name === spot.key) && !system?.gates.some((one) => one.name === spot.key) && !system?.belts.some((one) => one.name === spot.key);
  return { key: spot.key, label: spot.label, pins: people.slice(0, shown).map((one, index) => pinOf(one, slot(index))), more, named, side: place.side };
}

/** A jump, in a curve around the star; without a known start, it comes from the star's side. */
function hop(person: Traveller, to: Spot): Hop {
  const end = placeOf(to);
  const left = systemNamed(person.from[0]);
  const given = left && person.fromPosition ? spotAt(left, person.fromPosition, person.id) : null;
  const known = given ?? locate(person.from);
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
  return { pin: pinOf(person, top), path: `M${at(a)}Q${at(control)} ${at(b)}`, left: person.left };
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
    if (systemOf(person) !== system) continue;
    const here = systemNamed(person.trail[0]);
    const given = here?.name === system && person.position ? spotAt(here, person.position, person.id) : null;
    const spot = given ?? (person.to ? null : locate(person.trail)) ?? somewhere(system);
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

export type PlaceKind = "ground" | "station" | "space";
/** `left` is a jump's time left; `kind` null when nothing says it. */
export type Group = { title: string; people: { person: Traveller; where: string; left: string; kind: PlaceKind | null }[] };

/** On the ground, in a station or in open space. `known`: what the game's own data says of a name. Null in between: "Hurston" alone may be its sky. */
export function placeKind({ trail, to, away }: Traveller, known: Record<string, PlaceKind> = {}): PlaceKind | null {
  const system = systemNamed(trail[0]);
  const last = trail[trail.length - 1];
  if (to !== null || away || !last) return null;
  if (known[last]) return known[last];
  if ((system && trail.length === 1) || last.startsWith("Near ")) return "space";
  const same = (name: string) => plain(name) === plain(last);
  if (same("Levski") || system?.stops.some(({ name }) => same(name)) || system?.gates.some(({ name }) => same(name) && !/^transit/i.test(name))) return "station";
  return system?.bodies.some((body) => body.places.some(same)) ? "ground" : null;
}

/** The place in words: a position given says more than "Near …", or than nothing. */
const inWords = (person: Traveller, steps: readonly string[]) => {
  const given = positionText(person.trail, person.position);
  return [...steps.filter((step) => !given || !step.startsWith("Near ")), ...(given ? [given] : [])].join(" › ");
};

/** Everyone in words, by body: what the map cannot show is here too. */
export function groups(people: readonly Traveller[], known: Record<string, PlaceKind> = {}): Group[] {
  const found: Group[] = [];
  const put = (title: string, person: Traveller, where: string) => {
    const one = { person, where, left: person.to === null ? "" : person.left, kind: placeKind(person, known) };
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
      put(under ? trail[1] : (system?.name ?? trail[0]), person, inWords(person, trail.slice(under ? 2 : 1)));
    }
  }
  const last = ["In a jump", "Place not shown", "Not playing"];
  return found.sort((a, b) => last.indexOf(a.title) - last.indexOf(b.title));
}

/** How much smaller names and pins are than the zoomed map: what is close comes apart. */
export const shrunk = (zoom: number) => zoom ** -0.7;

export type LabelKind = "planet" | "star" | "moon" | "gate" | "stop" | "belt" | "spot" | "left";
export type Label = Point & { key: string; text: string; kind: LabelKind; size: number; anchor: "start" | "middle" | "end" };
type Box = [number, number, number, number];
type Side = "below" | "above" | "right" | "left";

const SIZES: Record<LabelKind, number> = { planet: 10, star: 8.5, moon: 8, gate: 8.5, stop: 8.5, belt: 8.5, spot: 9.5, left: 9 };

/**
 * The names on the map at this zoom, the most useful first, each where it covers nothing: one without room waits for
 * more zoom. The planets, and the places where somebody is, are always there.
 */
export function labels(system: StarSystem, zoom: number, { clusters, hops }: Drawn): Label[] {
  const k = shrunk(zoom);
  const found: Label[] = [];
  const square = ({ x, y }: Point, half: number): Box => [x - half, y - half, x + half, y + half];
  const pins = [...clusters.flatMap((one) => [...one.pins, ...(one.more ? [one.more] : [])]), ...hops.map((hop) => hop.pin)];
  const taken: Box[] = [...system.bodies.map((body) => square(bodyPoint(body), body.radius)), square(STAR, 16), ...pins.map((pin) => square(pin, 10 * k))];
  const stops = system.stops.filter((stop) => !stop.small || zoom >= stop.zoom);
  const half = zoom >= SHAPES ? stationSize(zoom) * 0.75 : 3.5 * k;
  taken.push(...system.gates.map((gate) => square(gatePoint(gate), 3.5 * k)), ...stops.map((stop) => square(stopPoint(system, stop), half)));
  if (zoom >= SMALL) taken.push(...system.bodies.flatMap((body) => body.moons.map((moon) => square(moonPoint(body, moon), 3))));
  const busy = (point: Point) => pins.some((pin) => Math.hypot(pin.x - point.x, pin.y - point.y) < 3);

  const put = (kind: LabelKind, key: string, text: string, at: Point, gap: number, sides: Side[], always = false) => {
    const size = SIZES[kind] * k;
    const wide = [...text].length * size * (kind === "planet" || kind === "star" || kind === "belt" ? 0.7 : 0.61);
    const places = sides.map((side) => {
      const middle = side === "below" || side === "above";
      const x = middle ? Math.max(wide / 2 + 3, Math.min(MAP.width - wide / 2 - 3, at.x)) : at.x + (side === "right" ? 1 : -1) * (gap + 3 * k);
      const y = side === "below" ? at.y + gap + size : side === "above" ? at.y - gap - size * 0.35 : at.y + size * 0.35;
      const left = middle ? x - wide / 2 : side === "right" ? x : x - wide;
      const anchor = middle ? "middle" : side === "right" ? "start" : "end";
      return { label: { key, text, kind, size, x, y, anchor } as Label, box: [left, y - size * 0.85, left + wide, y + size * 0.25] as Box };
    });
    const free = places.find(({ box: [a, b, c, d] }) => a > 1 && c < MAP.width - 1 && b > 1 && d < MAP.height - 1 && taken.every(([e, f, g, h]) => c < e || a > g || d < f || b > h));
    const chosen = free ?? (always ? places[0] : null);
    if (!chosen) return;
    found.push(chosen.label);
    taken.push(chosen.box);
  };

  for (const { key, label, pins: here, more, named, side } of clusters) {
    if (!named) continue;
    const last = more ?? here[here.length - 1];
    put("spot", key, label, last, 10 * k, side < 0 ? ["left", "below", "above", "right"] : key.includes("/") && !/\/L\d$/.test(key) ? ["right", "below", "above", "left"] : ["below", "above", "right", "left"], true);
  }
  for (const hop of hops) if (hop.left) put("left", `left:${hop.pin.id}`, hop.left, hop.pin, 10 * k, ["below", "right", "above", "left"], true);
  for (const body of system.bodies) put("planet", body.name, body.name.toUpperCase(), bodyPoint(body), body.moons.length ? moonOrbit(body) + 4 : body.radius + 2, ["below", "above", "right", "left"], true);
  put("star", "star", system.name.toUpperCase(), STAR, 20, ["below", "above"]);
  const spots = new Set(clusters.filter((one) => one.named).map((one) => one.key));
  for (const gate of system.gates) {
    const at = gatePoint(gate);
    put("gate", gate.name, gate.short ?? gate.name, at, (busy(at) ? 10 : 6) * k, ["below", "above", "right", "left"]);
  }
  for (const small of [false, true]) {
    for (const stop of stops) {
      const key = stop.on ?? stop.name;
      if (Boolean(stop.small) === small && zoom >= stop.zoom && !spots.has(key)) put("stop", key, stop.short ?? stop.name, stopPoint(system, stop), half + 1.5 * k, ["below", "right", "left", "above"]);
    }
  }
  if (zoom >= SMALL) {
    for (const body of system.bodies) {
      for (const moon of body.moons) if (!spots.has(`${body.name}/${moon.name}`)) put("moon", `${body.name}/${moon.name}`, moon.name, moonPoint(body, moon), 4.5, ["right", "left", "below", "above"]);
    }
  }
  for (const belt of system.belts) {
    const at = beltPoint(belt);
    put("belt", belt.name, belt.name.toUpperCase(), at, busy(at) ? 10 * k : 5, ["below", "above"]);
  }
  return found;
}

/** Always the same scatter, for the same seed: nothing moves when the map is drawn again. */
function scatter(seed: number): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Dots, as one path: drawn with a round line end, whatever their number. */
const dots = (points: Point[]) => points.map(({ x, y }) => `M${x.toFixed(1)} ${y.toFixed(1)}h0`).join("");

/** The sky behind: many faint stars, a few bright ones. */
export function skyDots(system: StarSystem): { faint: string; bright: string } {
  const next = scatter(system.name.length * 7919 + system.name.charCodeAt(0));
  const some = (count: number) => dots(Array.from({ length: count }, () => ({ x: next() * MAP.width, y: next() * MAP.height })));
  return { faint: some(170), bright: some(26) };
}

/** The rocks of a belt, thicker in its middle. */
export function beltDots(belt: Belt): { small: string; big: string } {
  const next = scatter(belt.orbit * 31 + belt.name.length);
  const some = (count: number, wide: number) => dots(Array.from({ length: count }, () => around(STAR, belt.orbit + (next() + next() - 1) * wide, next() * 360, FLAT)));
  return { small: some(420, 9), big: some(90, 6) };
}
