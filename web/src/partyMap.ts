/**
 * WHERE EVERYONE IS: the party's places on a drawn map of the system. The game only names the place somebody is at, so
 * the map is not to scale. Data and geometry only.
 */

import { REAL } from "./partyPlaces.ts";
import { SKY } from "./sky.ts";

export const MAP = { width: 500, height: 300, x: 250, y: 112 };
/** The orbits lie flat and are seen from above their edge: what is in front is lower, larger and farther apart. */
const TILT = (28 * Math.PI) / 180;
const EYE = 546;
const SCALE = 0.93;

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
  /** No globe: this much wider than its radius. */
  wide?: number;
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
  /** The star's colour (G, K and F: the game's three are not alike), and the sky's behind it: its clouds, and their hearts. */
  star: string;
  sky: string;
  glow: string;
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
    sky: "#3a62a0",
    glow: "#9a78b8",
    bodies: [
      { name: "Hurston", orbit: 72, angle: 0, radius: 16, colour: "#9a8a68", air: "#cdb68c", code: "HUR", places: ["Lorville"], moons: moons(["Arial", "Aberdeen", "Magda", "Ita"], [37, -37, 128, -100]) },
      { name: "Crusader", orbit: 134, angle: 172, radius: 22, colour: "#dba6b2", air: "#f3cfd6", gas: true, code: "CRU", places: ["Orison"], moons: moons(["Cellin", "Daymar", "Yela"], [120, -60, -140]) },
      { name: "ArcCorp", orbit: 166, angle: 50, radius: 15, colour: "#7f7069", air: "#d79a6c", code: "ARC", places: ["Area18"], moons: moons(["Lyria", "Wala"], [-15, -144]) },
      // Clio and Euterpe are 5° apart in the game: too close to be told apart here.
      { name: "microTech", orbit: 200, angle: -59, radius: 16, colour: "#dcd5cc", air: "#d4e7f5", code: "MIC", places: ["New Babbage"], moons: moons(["Calliope", "Clio", "Euterpe"], [165, 100, 58]) }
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
    sky: "#8a3a22",
    glow: "#e08a3c",
    bodies: [
      { name: "Pyro I", orbit: 70, angle: 78, radius: 10, colour: "#1f4478", code: "PYR1", places: [], moons: [] },
      { name: "Monox", orbit: 98, angle: -30, radius: 13, colour: "#94484a", air: "#c98a78", code: "PYR2", places: [], moons: [] },
      { name: "Bloom", orbit: 126, angle: 120, radius: 14, colour: "#6d6a72", air: "#b9c4d4", code: "PYR3", places: [], moons: [] },
      {
        name: "Pyro V", orbit: 162, angle: 10, radius: 24, colour: "#c3cc42", air: "#dfe58a", gas: true, code: "PYR5", places: [],
        moons: moons(["Ignis", "Vatra", "Adir", "Fairo", "Fuego", "Vuur", "Pyro IV"], [78, -158, -102, 20, -58, 133, -29])
      },
      { name: "Terminus", orbit: 222, angle: 140, radius: 16, colour: "#738682", air: "#a9c6c4", code: "PYR6", places: [], moons: [] }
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
    sky: "#24606e",
    glow: "#6fb8a8",
    bodies: [
      { name: "Nyx I", orbit: 84, angle: 30, radius: 15, colour: "#6b7168", air: "#9fb2d0", code: "NYX1", places: [], moons: [] },
      { name: "Delamar", orbit: 128, angle: 130, radius: 8, wide: 1.2, colour: "#66727f", code: "DEL", places: ["Levski"], moons: [] }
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

/** The part of the map around `at`: a place with what is near it. */
export const NEAR_ZOOM = 2.6;
export const nearView = (at: Point): View => kept({ ...at, zoom: NEAR_ZOOM });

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

/** A place on the orbits' plane, as it is seen. `depth`: how much larger things are there than beside the star. */
export function onPlane(orbit: number, degrees: number): Point & { depth: number } {
  const angle = (degrees * Math.PI) / 180;
  const front = orbit * Math.sin(angle);
  const depth = EYE / (EYE - front * Math.cos(TILT));
  return { x: STAR.x + orbit * Math.cos(angle) * depth * SCALE, y: STAR.y + front * Math.sin(TILT) * depth * SCALE, depth };
}

/** A whole orbit: seen like this it is still an ellipse, but its middle is in front of the star. */
export function orbitShape(orbit: number): { cx: number; cy: number; rx: number; ry: number } {
  const [back, front] = [onPlane(orbit, -90).y, onPlane(orbit, 90).y];
  return { cx: STAR.x, cy: (back + front) / 2, rx: (orbit * SCALE) / Math.sqrt(1 - ((orbit * Math.cos(TILT)) / EYE) ** 2), ry: (front - back) / 2 };
}

export const bodyPoint = (body: Body) => onPlane(body.orbit, body.angle);
export const bodyRadius = (body: Body): number => body.radius * 1.14 * bodyPoint(body).depth;
/** The moons' own circle, less flat than the orbits: none is hidden behind its planet. */
export const MOONS_FLAT = 0.72;
export const moonOrbit = (body: Body): number => bodyRadius(body) + 17;
export const moonRadius = (body: Body): number => 3.6 * bodyPoint(body).depth;
export const moonPoint = (body: Body, moon: Moon): Point => around(bodyPoint(body), moonOrbit(body), moon.angle, MOONS_FLAT);
/** Half of a gate's width. */
export const GATE = 7.5;
export const gatePoint = (gate: Gate): Point => onPlane(gate.orbit, gate.angle);
export const beltPoint = (belt: Belt): Point => onPlane(belt.orbit, belt.angle);

/** The five points of a body: before it, behind it, across the star, ahead and behind; those three where the game has them. */
export function lagrangePoint(system: string, body: Body, number: number): Point {
  if (number === 1 || number === 2) {
    // On its line to the star, past its moons.
    const at = bodyPoint(body);
    const far = Math.hypot(at.x - STAR.x, at.y - STAR.y);
    const [x, y] = [(at.x - STAR.x) / far, (at.y - STAR.y) / far];
    const gap = body.moons.length ? moonOrbit(body) / Math.hypot(x, y / MOONS_FLAT) + 5 : bodyRadius(body) + 12;
    const by = number === 1 ? -Math.min(gap, far - 16) : gap;
    return { x: at.x + x * by, y: at.y + y * by };
  }
  const real = REAL[system]?.[`${body.name}/L${number}`];
  return onPlane(body.orbit, real ? direction(real[0], real[1]) : body.angle + (number === 3 ? 180 : number === 4 ? -60 : 60));
}

/** On the map, from the game's x and y: it counts its angles the other way. */
const direction = (x: number, y: number) => (-Math.atan2(y, x) * 180) / Math.PI;

export function stopPoint(system: StarSystem, stop: Stop): Point {
  const [name, part] = (stop.on ?? stop.beside?.[0] ?? "").split("/");
  const body = system.bodies.find((one) => one.name === name);
  if (body && stop.on) return lagrangePoint(system.name, body, Number(part.slice(1)));
  if (body && stop.beside) {
    const moon = body.moons.find((one) => one.name === part);
    return moon ? around(moonPoint(body, moon), stop.beside[2], stop.beside[1]) : around(bodyPoint(body), bodyRadius(body) + stop.beside[2] - body.radius, stop.beside[1]);
  }
  return onPlane(stop.orbit ?? 0, stop.angle ?? 0);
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

/** `game`: in Gm, a million km, as the game's own star map says it. */
const kmText = (km: number, game = false) =>
  km < 10_000 ? `${Math.round(km).toLocaleString("en-US")} km` : km < 1e6 ? `${Math.round(km / 1000).toLocaleString("en-US")},000 km` : `${(km / 1e6).toFixed(1)} ${game ? "Gm" : "million km"}`;

/** "30 km from Transit Bravo"; "" without a position, or in a system the map does not know. */
export function positionText(trail: readonly string[], position: Position | undefined): string {
  const system = systemNamed(trail[0]);
  const near = system && position ? nearest(system.name, position) : null;
  return near ? `${kmText(near.km)} from ${near.label}` : "";
}

/** Something of the map to ask the distance of. `radius`: as drawn. */
export type Place = Point & { key: string; name: string; radius: number; body: boolean };

/** Every place with a point of its own: a belt has none. The small stations only once drawn, unless `all`. */
export function placesOf(system: StarSystem, zoom: number, k = shrunk(zoom), all = false): Place[] {
  const stops = system.stops.filter((stop) => all || !stop.small || zoom >= stop.zoom);
  return [
    ...system.bodies.map((body) => ({ ...bodyPoint(body), key: body.name, name: body.name, radius: bodyRadius(body), body: true })),
    ...system.bodies.flatMap((body) => body.moons.map((moon) => ({ ...moonPoint(body, moon), key: `${body.name}/${moon.name}`, name: moon.name, radius: moonRadius(body), body: true }))),
    ...system.gates.map((gate) => ({ ...gatePoint(gate), key: gate.name, name: gate.name, radius: GATE * k, body: false })),
    ...stops.map((stop) => ({ ...stopPoint(system, stop), key: stop.on ?? stop.name, name: stop.short ?? stop.name, radius: zoom >= SHAPES ? stationSize(zoom) * 0.75 : 3.5 * k, body: false }))
  ];
}

/** The place under a point of the map, or within `reach` of it. */
export function placeAt(places: readonly Place[], at: Point, reach: number): Place | null {
  const far = (place: Place) => Math.hypot(place.x - at.x, place.y - at.y) - place.radius;
  const nearestOne = [...places].sort((a, b) => far(a) - far(b))[0];
  return nearestOne && far(nearestOne) <= reach ? nearestOne : null;
}

/** Nearer than this to a place known only by its planet, in km, a distance would say nothing. */
const TOO_NEAR = 5_000;

/**
 * How far a place is from the player, in a straight line. To the km from MY POSITION; else from the place the game names,
 * and "about": it says a planet or a station, not where on it.
 */
export function distanceText(system: StarSystem, place: Pick<Place, "key" | "body">, me: Traveller | undefined, game = false): string {
  const mine = me ? systemOf(me) : null;
  if (!me || !mine || me.away) return "Shows once your place is known";
  if (mine !== system.name) return `You are in ${mine}`;
  if (me.to !== null) return "Shows at the end of your jump";
  const far = distance(system, place, me);
  if (far === HERE) return "You are here";
  if (!far) return "The game does not say where you are here";
  if (!far.exact && far.km < TOO_NEAR) return "Close to you";
  return `${far.exact ? "" : "About "}${kmText(far.km, game)} from ${far.exact && place.body && far.km <= AT ? "its centre" : "you"}`;
}

const HERE = "here";

/** In km. `exact`: from MY POSITION, to a place whose own position is known. Null when nothing says where the player is. */
function distance(system: StarSystem, place: Pick<Place, "key">, me: Traveller): typeof HERE | { km: number; exact: boolean } | null {
  // A station beside a planet or a moon is taken where that one is.
  const real = (key: string) => REAL[system.name][key] ?? REAL[system.name][system.stops.find((one) => one.name === key)?.beside?.[0] ?? ""];
  const [to, from] = [real(place.key), me.position ? null : locate(me.trail)?.key];
  const start = me.position ? [me.position.x, me.position.y, me.position.z] : from && real(from);
  if (from === place.key) return HERE;
  return to && start ? { km: away(start, to), exact: me.position !== undefined && REAL[system.name][place.key] !== undefined } : null;
}

/**
 * Between two places of the map, in km, in a straight line; to another system, through the gate that leads there. A station
 * beside a planet or a moon is taken where that one is. Null for a place without a position (a belt).
 */
export function kmBetween(from: Spot, to: Spot): number | null {
  const real = ({ system, key }: Spot) => REAL[system]?.[key] ?? REAL[system]?.[SYSTEMS.find((one) => one.name === system)?.stops.find((one) => one.name === key)?.beside?.[0] ?? ""];
  const [start, end] = [real(from), real(to)];
  if (!start || !end) return null;
  if (from.system === to.system) return away(start, end);
  const [out, into] = [REAL[from.system][`${to.system} Gateway`], REAL[to.system][`${from.system} Gateway`]];
  return out && into ? away(start, out) + away(into, end) : null;
}

/** What is written under each planet: how far it is, in a few letters. Nothing for one too close to say it. */
export function distanceNotes(system: StarSystem, me: Traveller | undefined, game = false): Record<string, string> {
  if (!me || me.away || me.to !== null || systemOf(me) !== system.name) return {};
  return Object.fromEntries(
    system.bodies.flatMap(({ name }) => {
      const far = distance(system, { key: name }, me);
      if (far === HERE) return [[name, "You are here"]];
      if (!far || far.km < 1e6) return [];
      const count = (far.km / 1e6).toFixed(far.km < 1e7 ? 1 : 0);
      return [[name, `${count}${game ? " Gm" : "M km"}`]];
    })
  );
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
    return own(around(bodyPoint(body), moonOrbit(body) + 14, direction(position.x - bx, position.y - by), MOONS_FLAT));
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
  return own(onPlane(low[1] + (Math.max(low[1], high[1]) - low[1]) * part, direction(position.x, position.y)));
}

/** Where a spot is; `side` is where its name and its next pins go: away from the body for a moon. */
function placeOf(spot: Spot): Point & { kind: "body" | "moon" | "point"; side: 1 | -1 } {
  if (spot.at) return { ...spot.at, kind: "point", side: 1 };
  if (spot.key === SOMEWHERE) return { x: 436, y: 268, kind: "point", side: 1 };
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
export type Traveller = { id: string; name: string; colour: string; team?: string; /** Why they are nowhere: "At the main menu". */ away?: string; you: boolean; old: boolean; trail: readonly string[]; position?: Position; to: string | null; left: string; /** How much of the jump is behind, from 0 to 1. */ done?: number; from: readonly string[]; fromPosition?: Position };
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
  const body = place.kind === "body" ? system?.bodies.find((one) => one.name === spot.key) : null;
  // On its upper edge; clear of Delamar, small enough to be hidden by it.
  if (body) place.y -= bodyRadius(body) + (body.wide ? 8 : 4);
  if (place.kind === "moon") place.y -= 8;
  if (system?.stops.some((one) => (one.on ?? one.name) === spot.key)) place.y -= 9;
  const most = place.kind === "moon" ? MOST_ON_A_MOON : MOST;
  const shown = people.length > most ? most - 1 : people.length;
  const slots = Math.min(people.length, most);
  // Two by two on a planet: its moons are close.
  const wide = place.kind === "body" ? 2 : 3;
  // Room for its rows, near the top of the map.
  place.y = Math.max(place.y, EDGE + (place.kind === "moon" ? 0 : Math.ceil(slots / wide) - 1) * STEP);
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
  // On its line, as far as the jump is; in the middle when nothing says it.
  const part = Math.min(0.88, Math.max(0.2, person.done ?? 0.5));
  const along = (axis: "x" | "y") => (1 - part) ** 2 * a[axis] + 2 * part * (1 - part) * control[axis] + part ** 2 * b[axis];
  const top = { x: along("x"), y: along("y") };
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
/** `note`: a second line, smaller. */
export type Label = Point & { key: string; text: string; kind: LabelKind; size: number; anchor: "start" | "middle" | "end"; note?: string };
export type Box = [number, number, number, number];
type Side = "below" | "above" | "right" | "left";

const SIZES: Record<LabelKind, number> = { planet: 11.8, star: 8.6, moon: 8.6, gate: 8.4, stop: 8.6, belt: 8.4, spot: 10, left: 9.6 };
/** In capitals: they are wider. */
const CAPITALS: readonly LabelKind[] = ["planet", "star", "gate", "belt"];
export const NOTE = 0.8;
/** How far around the player's planet the game's ring is. */
export const RING = 6;

/**
 * The names on the map at this zoom, the most useful first, each where it covers nothing: one without room waits for
 * more zoom. The planets, and the places where somebody is, are always there. `seen`: the part on screen, where names stay
 * whole; `covered`: what is written over the map; `notes`: under the planets' names; `game`: as on the game's star map,
 * the system's name in large above its star, a ring around the player's place and an arrow over it; `mark`: the size of the
 * pins and gates, when it is not the names'; `few`: a small card, with the names of the planets and of the people's places only.
 */
export function labels(system: StarSystem, zoom: number, { clusters, hops }: Drawn, k = shrunk(zoom), seen: Box = [0, 0, MAP.width, MAP.height], covered: readonly Box[] = [], { notes = {}, game = false, mark = k, few = false }: { notes?: Record<string, string>; game?: boolean; mark?: number; few?: boolean } = {}): Label[] {
  const found: Label[] = [];
  const square = ({ x, y }: Point, half: number): Box => [x - half, y - half, x + half, y + half];
  const pins = [...clusters.flatMap((one) => [...one.pins, ...(one.more ? [one.more] : [])]), ...hops.map((hop) => hop.pin)];
  const over = ([a, b, c, d]: Box, [e, f, g, h]: Box) => c >= e && a <= g && d >= f && b <= h;
  const taken: Box[] = [...covered, ...system.bodies.map((body) => square(bodyPoint(body), bodyRadius(body))), square(STAR, 11), ...pins.map((pin): Box => (game && "you" in pin && pin.you ? [pin.x - 7 * mark, pin.y - 19 * mark, pin.x + 7 * mark, pin.y - 3 * mark] : square(pin, 10 * mark)))];
  /** The names already there: another one over them, and neither can be read. */
  const written: Box[] = [];
  const stops = system.stops.filter((stop) => !stop.small || zoom >= stop.zoom);
  const half = zoom >= SHAPES ? stationSize(zoom) * 0.75 : 3.5 * mark;
  // A station still too far for its name is a faint dot: a name may cover it.
  taken.push(...system.gates.map((gate) => square(gatePoint(gate), GATE * mark)), ...stops.filter((stop) => zoom >= stop.zoom).map((stop) => square(stopPoint(system, stop), half)));
  if (zoom >= SMALL) taken.push(...system.bodies.flatMap((body) => body.moons.map((moon) => square(moonPoint(body, moon), moonRadius(body)))));
  const busy = (point: Point) => pins.some((pin) => Math.hypot(pin.x - point.x, pin.y - point.y) < 3);

  /** `beside`: the gap on its left and right, when it is another one. */
  const put = (kind: LabelKind, key: string, text: string, at: Point, gap: number, sides: Side[], always = false, beside = gap) => {
    const size = SIZES[kind] * k * (game && kind === "star" ? 1.5 : 1);
    const note = kind === "planet" ? notes[key] : undefined;
    const under = note ? size : 0;
    const wide = Math.max([...text].length * (CAPITALS.includes(kind) ? 0.7 : 0.61), [...(note ?? "")].length * 0.56 * NOTE) * size;
    // Off the screen, a place has no name: a piece of it would show at the edge.
    const [low, top, high, bottom] = seen;
    if (at.x < low || at.x > high || at.y < top || at.y > bottom) return;
    // One that must be there may also go a little farther.
    const places = (always ? [0, size, 2 * size] : [0]).flatMap((more) => sides.map((side) => {
      const middle = side === "below" || side === "above";
      const x = middle ? Math.max(low + wide / 2 + 5 * k, Math.min(high - wide / 2 - 5 * k, at.x)) : at.x + (side === "right" ? 1 : -1) * (beside + more + 3 * k);
      const y = side === "below" ? at.y + gap + more + size : side === "above" ? at.y - gap - more - size * 0.35 - under : at.y + size * 0.35 - under / 2;
      const left = middle ? x - wide / 2 : side === "right" ? x : x - wide;
      const anchor = middle ? "middle" : side === "right" ? "start" : "end";
      return { label: { key, text, kind, size, x, y, anchor, ...(note ? { note } : {}) } as Label, box: [left, y - size * 0.85, left + wide, y + size * 0.25 + under] as Box };
    }));
    const whole = places.filter(({ box: [a, b, c, d] }) => a > low + k && c < high - k && b > top + k && d < bottom - k);
    // Without room, one that must be there goes where it covers the least, and never under what is written over the map.
    const count = (box: Box, boxes: readonly Box[]) => boxes.filter((one) => over(box, one)).length;
    const crossed = ({ box }: { box: Box }) => count(box, taken) + 10 * count(box, written) + 100 * count(box, covered);
    const best = [...whole].sort((a, b) => crossed(a) - crossed(b))[0];
    const chosen = best && !crossed(best) ? best : always ? (best ?? places[0]) : null;
    // Two names one over the other: neither can be read. The planet's own drawing stays.
    if (!chosen || (kind === "planet" && count(chosen.box, written))) return;
    found.push(chosen.label);
    taken.push(chosen.box);
    written.push(chosen.box);
  };

  const mine = game ? clusters.find((one) => one.pins.some((pin) => pin.you))?.key : null;
  for (const { key, label, pins: here, more, named, side } of clusters) {
    if (!named) continue;
    const ringed = key === mine ? placesOf(system, zoom, mark, true).find((one) => one.key === key) : undefined;
    const last = ringed ?? more ?? here[here.length - 1];
    put("spot", key, label, last, ringed ? ringed.radius + RING * mark + 2 : 10 * mark, side < 0 ? ["left", "below", "above", "right"] : ringed ? ["right", "left", "below", "above"] : key.includes("/") && !/\/L\d$/.test(key) ? ["right", "below", "above", "left"] : ["below", "above", "right", "left"], true);
  }
  for (const hop of hops) if (hop.left) put("left", `left:${hop.pin.id}`, hop.left, hop.pin, 10 * mark, ["below", "right", "above", "left"], true);
  // The player's own planet first: in a small card, the last one may stay without its name.
  for (const body of [...system.bodies].sort((a, b) => Number(b.name === mine) - Number(a.name === mine))) {
    const [radius, ring] = [bodyRadius(body), body.name === mine ? RING * mark : 0];
    const [below, beside] = body.moons.length ? [moonOrbit(body) * MOONS_FLAT + 5, moonOrbit(body) + 4] : [radius + 3, radius * (body.wide ?? 1) + 3];
    put("planet", body.name, body.name.toUpperCase(), bodyPoint(body), Math.max(below, radius + ring + 3), ["below", "right", "left", "above"], true, Math.max(beside, radius + ring + 2));
  }
  if (few) return found;
  put("star", "star", system.name.toUpperCase(), STAR, 15, game ? ["above", "below"] : ["below", "above"]);
  const spots = new Set(clusters.filter((one) => one.named).map((one) => one.key));
  for (const gate of system.gates) {
    const at = gatePoint(gate);
    put("gate", gate.name, (gate.short ?? gate.name).toUpperCase(), at, (busy(at) ? 10 : GATE + 3.5) * mark, ["below", "above", "right", "left"]);
  }
  for (const small of [false, true]) {
    for (const stop of stops) {
      const key = stop.on ?? stop.name;
      if (Boolean(stop.small) === small && zoom >= stop.zoom && !spots.has(key)) put("stop", key, stop.short ?? stop.name, stopPoint(system, stop), half + 1.5 * k, ["below", "right", "left", "above"]);
    }
  }
  if (zoom >= SMALL) {
    for (const body of system.bodies) {
      for (const moon of body.moons) if (!spots.has(`${body.name}/${moon.name}`)) put("moon", `${body.name}/${moon.name}`, moon.name, moonPoint(body, moon), moonRadius(body) + 1.5, ["right", "left", "below", "above"]);
    }
  }
  for (const belt of system.belts) {
    const at = beltPoint(belt);
    put("belt", belt.name, belt.name.toUpperCase(), at, busy(at) ? 10 * mark : 5, ["below", "above"]);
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

/** The sky behind: many faint stars, some brighter ones, cold or warm. */
export function skyDots(system: StarSystem): { faint: string; cold: string; warm: string } {
  const next = scatter(system.name.length * 7919 + system.name.charCodeAt(0));
  const some = (count: number) => Array.from({ length: count }, () => ({ x: SKY.x + next() * SKY.width, y: SKY.y + next() * SKY.height }));
  return { faint: dots(some(900)), cold: dots(some(110)), warm: dots(some(60)) };
}

/** An orbit's bright part, behind its body as it goes: short arcs, the last ones hardly seen. */
export function orbitTrail({ orbit, angle }: Body): { path: string; light: number }[] {
  const [steps, wide] = [16, 7.5];
  const { rx, ry } = orbitShape(orbit);
  const at = (degrees: number) => {
    const { x, y } = onPlane(orbit, degrees);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };
  // The game's planets turn the other way from the map's angles.
  return Array.from({ length: steps }, (_, step) => ({
    path: `M${at(angle + step * wide)}A${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${at(angle + (step + 1) * wide)}`,
    light: (1 - step / steps) ** 1.6
  }));
}

/** The rocks of a belt, thicker in its middle: small and faint behind the star, larger and brighter in front. */
export function beltDots(belt: Belt): { path: string; size: number; light: number }[] {
  const next = scatter(belt.orbit * 31 + belt.name.length);
  const parts = [0.8, 1.05, 1.4].flatMap((size, step) => [1, 1.7].map((more) => ({ rocks: [] as Point[], size: size * more, light: 0.3 + step * 0.2 + (more - 1) * 0.25 })));
  for (let rock = 0; rock < 1000; rock++) {
    const at = onPlane(belt.orbit + (next() + next() - 1) * 9, next() * 360);
    const step = at.depth < 0.85 ? 0 : at.depth < 1.2 ? 1 : 2;
    parts[step * 2 + (next() < 0.14 ? 1 : 0)].rocks.push(at);
  }
  return parts.map(({ rocks, size, light }) => ({ path: dots(rocks), size, light }));
}
