/** TRADE: what to buy, sell, refine and rent, and where, from the price lists of uexcorp.space (uex.rs). Data only. */

import { fuelFraction, type QuantumRange } from "./fuel.ts";
import { kmBetween, locate, type Spot } from "./partyMap.ts";
import type { Here } from "./whereabouts.ts";

export const UEX_URL = "https://uexcorp.space";

/** The state's `trade`. `revision` changes when the lists do. */
export type TradeStatus = { enabled: boolean; reading: boolean; failed: boolean; revision: number };

export function parseTradeStatus(raw: unknown): TradeStatus | null {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (typeof data.enabled !== "boolean" || typeof data.revision !== "number") return null;
  return { enabled: data.enabled, reading: data.reading === true, failed: data.failed === true, revision: data.revision };
}

/** What a place has. Same order as `services` in uex.rs. */
export const SERVICES = ["REFINERY", "FUEL", "SHIP RENTAL", "SHIPS FOR SALE", "MEDICAL", "WEAPONS & ARMOR", "SHIP PARTS", "FOOD", "FREIGHT ELEVATOR"] as const;

/** `spot`: where it is on the app's map, null for one it does not know. */
export type Place = { id: number; name: string; system: string; around: string; services: string[]; spot: Spot | null };
/** Prices in aUEC for one SCU, 0 when it is not bought or sold there. `scu`: how much the shop has to sell. `stock`: the same, 1 empty to 7 full. `seen`: in seconds since 1970. */
export type Price = { place: Place; good: string; buy: number; scu: number; stock: number; sell: number; /** What the shop still takes: 7 a lot, 1 nearly nothing. */ demand: number; /** The same in SCU, at least; null when UEX cannot tell. */ room: number | null; seen: number };
export type Refinery = { place: Place; ore: string; bonus: number };
export type FuelKind = "hydrogen" | "quantum";
export type Fuel = { place: Place; kind: FuelKind; price: number; seen: number };
export type Offer = { place: Place; ship: string; price: number };
/** `full`: with its maker, as the game says it. */
export type Ship = { name: string; full: string; scu: number };

export type Lists = {
  places: Place[];
  prices: Price[];
  refineries: Refinery[];
  fuel: Fuel[];
  rent: Offer[];
  buy: Offer[];
  ships: Ship[];
  illegal: Set<string>;
};

/** What /api/trade answers; null while there is nothing to show yet. */
export function parseLists(raw: unknown): Lists | null {
  const { places: fixed, prices } = (raw ?? {}) as { places?: Record<string, unknown>; prices?: Record<string, unknown> };
  if (!Array.isArray(fixed?.places) || !Array.isArray(prices?.goods)) return null;
  const places = (fixed.places as [string, string, string, number[]][]).map(([name, system, around, services], id): Place => {
    // A gate's own name is all there is around it.
    const near = around.endsWith("Gateway") || around === name ? "" : around;
    return { id, name, system, around: near, services: services.map((service) => SERVICES[service]).filter(Boolean), spot: locate([system, near, name].filter(Boolean)) };
  });
  const rows = <T>(list: unknown, read: (place: Place, row: never[]) => T): T[] =>
    (Array.isArray(list) ? list : []).flatMap((row) => (places[row[0]] ? [read(places[row[0]], row as never[])] : []));
  const offer = (place: Place, [, ship, price]: never[]): Offer => ({ place, ship, price });
  return {
    places,
    prices: rows(prices.goods, (place, [, good, buy, scu, stock, sell, full, seen, room]) => ({ place, good, buy, scu, stock, sell, demand: full ? 8 - full : 0, room: room ?? null, seen })).filter((one) => !EVENT.test(one.good)),
    refineries: rows(fixed.refine, (place, [, ore, bonus]) => ({ place, ore, bonus })),
    fuel: rows(prices.fuel, (place, [, kind, price, seen]) => ({ place, kind, price, seen })),
    rent: rows(fixed.rent, offer),
    buy: rows(fixed.buy, offer),
    ships: (Array.isArray(fixed.ships) ? (fixed.ships as [string, string, number][]) : []).map(([name, full, scu]) => ({ name, full, scu })),
    illegal: new Set(Array.isArray(fixed.illegal) ? (fixed.illegal as string[]) : [])
  };
}

// --- where the player is ----------------------------------------------------------------------

/** "Area18" and "Area 18", "Seraphim" and "Seraphim Station". */
const plain = (name: string) => name.toLowerCase().replace(/^near /, "").replace(/ station$/, "").replace(/[^a-z0-9]/g, "");

/** UEX's place for what the game says, outermost first ("Stanton", "Hurston", "Everus Harbor"); null for one without a shop. */
export function placeAt(lists: Lists, trail: readonly string[]): Place | null {
  const system = locate(trail)?.system ?? null;
  for (const name of [...trail].reverse()) {
    const wanted = plain(name);
    const found = lists.places.filter((place) => plain(place.name) === wanted && (!system || place.system === system));
    // A name alone that two systems have says neither.
    if (found.length === 1) return found[0];
  }
  return null;
}

/** Where distances are counted from. */
export type From = { place: Place | null; spot: Spot | null; system: string | null };
export const fromPlace = (place: Place): From => ({ place, spot: place.spot, system: place.system });
export function fromHere(lists: Lists, { place: trail = [] }: Here): From {
  const [place, spot] = [placeAt(lists, trail), locate(trail)];
  return { place, spot, system: place?.system ?? spot?.system ?? lists.places.find(({ system }) => system === trail[0])?.system ?? null };
}

/** Where a jump under way goes, when it is a place with prices. */
export function goingTo(lists: Lists, { place = [], jump }: Here): Place | null {
  if (!jump?.to || (jump.phase !== "traveling" && jump.phase !== "aligning")) return null;
  return placeAt(lists, place[0] && place[0] !== jump.to ? [place[0], jump.to] : [jump.to]);
}

/** In km; null when one of the two is not on the map. */
export function far(from: From, place: Place): number | null {
  if (from.place === place) return 0;
  return from.spot && place.spot ? kmBetween(from.spot, place.spot) : null;
}

/** Through a gate: kilometres say nothing there. */
const elsewhere = (from: From, place: Place): boolean => from.system !== null && from.system !== place.system;

/** In km. The game's own unit for the way to a planet. */
const GM = 1e6;
/** Moons, stations and cities of one planet: a short flight. */
const NEARBY = GM;

export const wayText = (km: number): string => (km < NEARBY ? "NEARBY" : `${Math.round(km / GM)} Gm`);

export function farText(from: From, place: Place): string {
  if (from.place === place) return "HERE";
  if (elsewhere(from, place)) return "OTHER SYSTEM";
  const km = far(from, place);
  return km === null ? "—" : wayText(km);
}

/** The player's own system first. */
const byDistance = (from: From) => (a: { place: Place }, b: { place: Place }) => {
  const away = Number(elsewhere(from, a.place)) - Number(elsewhere(from, b.place));
  if (away) return away;
  const [one, other] = [far(from, a.place) ?? Infinity, far(from, b.place) ?? Infinity];
  return one === other ? Number(b.place === from.place) - Number(a.place === from.place) : one - other;
};

// --- goods ------------------------------------------------------------------------------------

export type SystemFilter = string | null;
const inSystem = (system: SystemFilter) => ({ place }: { place: Place }) => !system || place.system === system;

/** Bought by weight at a counter, not carried from place to place. */
const NOT_CARGO = /^Ship (Ammunition|\w+ Countermeasures)|\bFuel$/;
/** From the game's events: not to be had all year. */
const EVENT = /\b(Gift|Envelope)$/;

/** The fullest shelves first. */
export const soldAt = ({ prices }: Lists, place: Place): Price[] =>
  prices.filter((one) => one.place === place && one.buy > 0 && !NOT_CARGO.test(one.good)).sort((a, b) => b.stock - a.stock || b.buy - a.buy);

/** The dearest first. */
export const boughtAt = ({ prices }: Lists, place: Place): Price[] => prices.filter((one) => one.place === place && one.sell > 0).sort((a, b) => b.sell - a.sell);

/** Almost full: it may refuse a load. */
export const TAKES = 3;
const takes = ({ demand }: Price) => demand >= TAKES;
/** Not known counts as enough: an empty shop, most of the time. */
export const takesAll = ({ room }: Price, load: number): boolean => room === null || room >= load;
export const roomText = ({ room }: Price): string => (room === null ? "" : room < 1 ? "FULL" : `${Math.floor(room).toLocaleString("en-US")}+ SCU`);

/** For a short list: what a cargo ship can carry and sell there now. */
export const worthSelling = (lists: Lists, place: Place): Price[] => boughtAt(lists, place).filter((one) => takes(one) && !lists.illegal.has(one.good));

export const goodsBought = ({ prices }: Lists): string[] => [...new Set(prices.filter((one) => one.sell > 0).map((one) => one.good))].sort();

export function buyersOf({ prices }: Lists, good: string, from: From, system: SystemFilter, order: "price" | "near"): Price[] {
  const near = byDistance(from);
  const dear = (a: Price, b: Price) => b.sell - a.sell;
  const found = prices.filter((one) => one.good === good && one.sell > 0).filter(inSystem(system));
  return found.sort(order === "price" ? (a, b) => dear(a, b) || near(a, b) : (a, b) => near(a, b) || dear(a, b));
}

/** The best price among those that still buy, and the nearest of them: the whole load if any does. */
export function bestBuyers(buyers: readonly Price[], from: From, load = 1): { best: Price | null; nearest: Price | null } {
  const some = buyers.filter((one) => takes(one) && far(from, one.place) !== null);
  const all = some.filter((one) => takesAll(one, load));
  const open = all.length ? all : some;
  const near = byDistance(from);
  const best = [...open].sort((a, b) => b.sell - a.sell || near(a, b))[0] ?? null;
  const nearest = [...open].sort((a, b) => near(a, b) || b.sell - a.sell)[0] ?? null;
  return { best, nearest: nearest === best ? null : nearest };
}

export type Route = { good: string; buy: Price; sell: Price; scu: number; cost: number; gain: number; km: number };
/** `money`: null for no limit. `order`: the most profit, or the most for the way. */
export type RouteChoice = { hold: number; money: number | null; system: SystemFilter; illegal: boolean; order: "profit" | "distance" };

/** About what a jump costs in time besides its length, in km: a short way must not win for its shortness alone. */
const ONE_JUMP = 10e6;
/** To the gate, through it, then to the place. */
const JUMPS_ELSEWHERE = 3;
/** The same goods to one more place says little. */
const SAME_GOODS = 4;

const wayOf = (from: From, place: Place, km: number) => km + ONE_JUMP * (elsewhere(from, place) ? JUMPS_ELSEWHERE : 1);

/** Every load that pays, from the place to those of `sells`. */
function loads(lists: Lists, from: From, sells: readonly Price[], { hold, money, illegal }: Pick<RouteChoice, "hold" | "money" | "illegal">): Route[] {
  if (!from.place) return [];
  const routes: Route[] = [];
  for (const buy of soldAt(lists, from.place)) {
    const most = Math.floor(Math.min(hold, buy.scu, money === null ? Infinity : money / buy.buy));
    // Stock 1: the shelf is empty.
    if (most < 1 || buy.stock < 2 || (!illegal && lists.illegal.has(buy.good))) continue;
    for (const sell of sells) {
      if (sell.good !== buy.good || sell.sell <= buy.buy || sell.place === from.place || !takes(sell)) continue;
      const km = far(from, sell.place);
      const scu = Math.min(most, Math.floor(sell.room ?? most));
      if (km !== null && scu >= 1) routes.push({ good: buy.good, buy, sell, scu, cost: scu * buy.buy, gain: scu * (sell.sell - buy.buy), km });
    }
  }
  return routes;
}

export function routesFrom(lists: Lists, from: From, choice: RouteChoice): Route[] {
  const { system, order } = choice;
  const routes = loads(lists, from, lists.prices.filter(inSystem(system)), choice);
  const way = ({ km, sell }: Route) => wayOf(from, sell.place, km);
  const worth = (route: Route) => (order === "profit" ? route.gain : route.gain / way(route));
  const count = new Map<string, number>();
  return routes
    .sort((a, b) => worth(b) - worth(a) || way(a) - way(b))
    .filter(({ good }) => {
      count.set(good, (count.get(good) ?? 0) + 1);
      return count.get(good)! <= SAME_GOODS;
    });
}

/** To `place` and home. `out`: what to take there, `back`: what to bring home; null when nothing pays that way, and the ship flies empty. */
export type Trip = { place: Place; out: Route | null; back: Route | null; gain: number };

/** There and back again, once for each place: the best load to it, then the best one home, paid with what the first gave. */
export function roundTrips(lists: Lists, from: From, choice: RouteChoice): Trip[] {
  const { money, system, order } = choice;
  const home = from.place;
  if (!home) return [];
  const better = (known: Route | null, one: Route) => (known && known.gain >= one.gain ? known : one);
  const outs = new Map<Place, Route>();
  for (const one of loads(lists, from, lists.prices.filter(inSystem(system)), choice)) outs.set(one.sell.place, better(outs.get(one.sell.place) ?? null, one));
  const sells = lists.prices.filter((one) => one.place === home && one.sell > 0);
  const trips = lists.places.flatMap((place): (Trip & { way: number })[] => {
    const km = far(from, place);
    if (place === home || km === null || !inSystem(system)({ place })) return [];
    const out = outs.get(place) ?? null;
    const back = loads(lists, fromPlace(place), sells, { ...choice, money: money === null ? null : money + (out?.gain ?? 0) }).reduce(better, null);
    return out || back ? [{ place, out, back, gain: (out?.gain ?? 0) + (back?.gain ?? 0), way: wayOf(from, place, km) }] : [];
  });
  const worth = ({ gain, way }: Trip & { way: number }) => (order === "profit" ? gain : gain / way);
  return trips.sort((a, b) => worth(b) - worth(a) || a.way - b.way).map(({ way: _, ...trip }) => trip);
}

/** The load, out of what the shop has. Short: a phone cuts the end. */
export const loadText = ({ scu, buy }: Route, hold: number): string =>
  `${scu.toLocaleString("en-US")} OF ${Math.floor(buy.scu).toLocaleString("en-US")} SCU${scu < hold ? " · NOT A FULL HOLD" : ""}`;

/** The best way for each of the goods, for a short list. */
export const bestRoutes = (routes: readonly Route[]): Route[] => routes.filter((one, index) => routes.findIndex(({ good }) => good === one.good) === index);

/** Profit for what it costs: less is not worth a detour. */
const WORTH = 0.1;

/** The nearest place with a load that pays; `from` itself counts. */
export function nearestLoad(lists: Lists, from: From, choice: RouteChoice): Place | null {
  const selling = [...new Set(lists.prices.filter((one) => one.buy > 0).map((one) => one.place))].filter((place) => far(from, place) !== null && !elsewhere(from, place));
  const near = byDistance(from);
  return selling.sort((a, b) => near({ place: a }, { place: b })).find((place) => routesFrom(lists, fromPlace(place), choice).some((one) => one.gain >= one.cost * WORTH)) ?? null;
}

/** Where to take goods that cost `each`: the best prices, and the nearest place where they win. */
export function placesFor(lists: Lists, good: string, each: number, from: From, count: number): Price[] {
  const buyers = buyersOf(lists, good, from, null, "price").filter(takes);
  const nearest = buyersOf(lists, good, from, null, "near").find((one) => takes(one) && one.sell > each && far(from, one.place) !== null);
  const best = buyers.slice(0, count);
  if (nearest && best.length === count && !best.includes(nearest)) best[count - 1] = nearest;
  return best;
}

// --- quantum fuel -----------------------------------------------------------------------------

/** `left`: the share of the tank once there. `tone`: good, fair for not without filling up, poor for too far. */
export type RouteFuel = { left: number; tone: "good" | "fair" | "poor"; text: string };

/** Whether the quantum tank takes the ship there; through a gate it can be filled on the way. */
export function routeFuel(lists: Lists, from: From, place: Place, { now, full }: QuantumRange): RouteFuel | null {
  const km = far(from, place);
  if (km === null) return null;
  const gm = km / GM;
  const left = (now - gm) / full;
  const gate = elsewhere(from, place) ? lists.places.find((one) => one.system === from.system && one.name === `${place.system} Gateway`) : undefined;
  if (left < 0) {
    const first = ((gate && far(from, gate)) ?? km) / GM;
    if (gate && now >= first) return { left: (now - first) / full, tone: "fair", text: "FILL UP AT THE GATE" };
    return { left: 0, tone: "poor", text: full < first ? "STOP FOR FUEL ON THE WAY" : "TOO FAR: FILL UP HERE" };
  }
  const arrive = `ARRIVE WITH ${Math.round(left * 100)}%`;
  return now >= 2 * gm || elsewhere(from, place) ? { left, tone: "good", text: arrive } : { left, tone: "fair", text: `${arrive} · NOT BACK` };
}

/** What everyone knows in each system, the best known first. */
const LANDMARKS: Record<string, string[]> = {
  Stanton: ["New Babbage", "Orison", "Area18", "Lorville", "Nyx Gateway", "Pyro Gateway"],
  Pyro: ["Checkmate", "Ruin Station", "Orbituary", "Stanton Gateway", "Nyx Gateway"],
  Nyx: ["Levski", "Stanton Gateway", "Pyro Gateway"]
};
const LANDMARK_NAMES: Record<string, string> = { Area18: "AREA 18" };
export type Landmark = { name: string; gm: number; /** Along the ruler, 0 to 1. */ at: number; low: boolean };
/** Two names on one side of the ruler are this far apart, or they touch. */
const APART = 0.17;

/** What to read a range by: places of the player's system, on a ruler as long as a full tank. Above it, else under it. */
export function landmarks(spot: Spot | null, full: number): Landmark[] {
  const marks: Landmark[] = [];
  for (const name of spot ? (LANDMARKS[spot.system] ?? []) : []) {
    const to = locate([spot!.system, name]);
    const km = to && kmBetween(spot!, to);
    if (!km || km < NEARBY || km / GM > full) continue;
    const at = km / GM / full;
    const low = [false, true].find((side) => marks.every((one) => one.low !== side || Math.abs(one.at - at) >= APART));
    if (low !== undefined) marks.push({ name: LANDMARK_NAMES[name] ?? name.toUpperCase(), gm: km / GM, at, low });
  }
  return marks;
}

/**
 * The jump being prepared is longer than the quantum tank takes the ship. `metres`: what the game says is left to go, before
 * the map's own distance.
 */
export function tooFar(lists: Lists | null, { now, measured }: QuantumRange, here: Here, metres: unknown): { to: string; title: string; detail: string } | null {
  const { jump, place = [] } = here;
  if (jump?.phase !== "aligning" || !jump.to) return null;
  const [start, end] = [locate(place), locate(place[0] && place[0] !== jump.to ? [place[0], jump.to] : [jump.to])];
  const km = Number(metres) > 0 ? Number(metres) / 1e3 : start && end ? kmBetween(start, end) : null;
  if (km === null || km / GM <= now) return null;
  const nearest = lists && fuelPlaces(lists, "quantum", fromHere(lists, here), "near")[0];
  const fuel = nearest ? ` · NEAREST FUEL: ${nearest.place.name.toUpperCase()}, ${farText(fromHere(lists!, here), nearest.place)}` : "";
  return {
    to: jump.to,
    title: measured ? `Not enough quantum fuel for ${jump.to}` : `Quantum fuel may not be enough for ${jump.to}`,
    // Never the same number twice: "38 Gm to go, 38 left" says nothing.
    detail: `${Math.round(km / GM)} Gm TO GO, ABOUT ${Math.max(0, Math.min(Math.round(now), Math.round(km / GM) - 1))} LEFT${fuel}`
  };
}

// --- refineries, fuel, ships ------------------------------------------------------------------

export const oresOf = ({ refineries }: Lists): string[] => [...new Set(refineries.map((one) => one.ore))].sort();

export function refineriesFor({ refineries }: Lists, ore: string, from: From): Refinery[] {
  const near = byDistance(from);
  return refineries.filter((one) => one.ore === ore).sort((a, b) => b.bonus - a.bonus || near(a, b));
}

/** "Quantainium (Raw)" is sold as "Quantainium". */
export const refined = (ore: string): string => ore.replace(/ \([^)]*\)$/, "");

/** A price far under the others is an old mistake: it would be "the cheapest" for ever. */
export function fuelPlaces({ fuel }: Lists, kind: FuelKind, from: From, order: "near" | "price"): Fuel[] {
  const all = fuel.filter((one) => one.kind === kind);
  const middle = all.map((one) => one.price).sort((a, b) => a - b)[all.length >> 1] ?? 0;
  const near = byDistance(from);
  const cheap = (a: Fuel, b: Fuel) => a.price - b.price;
  return all.filter((one) => one.price > middle / 2).sort(order === "near" ? (a, b) => near(a, b) || cheap(a, b) : (a, b) => cheap(a, b) || near(a, b));
}

/** The cheapest first; UEX rounds the same price up or down by one. */
export function offersOf(offers: readonly Offer[], ship: string, from: From): Offer[] {
  const near = byDistance(from);
  return offers.filter((one) => one.ship === ship).sort((a, b) => (Math.abs(a.price - b.price) > 2 ? a.price - b.price : near(a, b)));
}

export type ShipLine = { name: string; rent: number | null; buy: number | null };

export function shipLines({ rent, buy }: Lists): ShipLine[] {
  const lines = new Map<string, ShipLine>();
  const least = (known: number | null, price: number) => (known === null ? price : Math.min(known, price));
  for (const [key, offers] of [["rent", rent], ["buy", buy]] as const) {
    for (const { ship, price } of offers) {
      const line = lines.get(ship) ?? { name: ship, rent: null, buy: null };
      lines.set(ship, { ...line, [key]: least(line[key], price) });
    }
  }
  return [...lines.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The ship flown, by the game's own name for it: "Drake Cutlass Black", or an edition of one UEX knows. */
export function shipNamed({ ships }: Lists, name: string | null | undefined): Ship | null {
  if (!name) return null;
  const words = (text: string) => `${text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const wanted = words(name);
  return ships.filter((ship) => wanted.startsWith(words(ship.full))).sort((a, b) => b.full.length - a.full.length)[0] ?? null;
}

// --- low on fuel ------------------------------------------------------------------------------

/** Told under this share of a tank; again only once it was filled past the second. */
export const LOW = 0.25;
export const FILLED = 0.35;
const TANKS: Record<FuelKind, string> = { hydrogen: "vehicle.state.flight.instruments.hydrogen_fuel", quantum: "vehicle.state.flight.instruments.quantum_fuel" };

export const tankLevel = (values: Record<string, unknown>, kind: FuelKind): number | null => fuelFraction(values[TANKS[kind]]);

/** The tanks to fill, given those that were a moment ago. A tank the game says nothing of stays as it was. */
export function lowTanks(values: Record<string, unknown>, before: readonly FuelKind[]): FuelKind[] {
  return (["hydrogen", "quantum"] as const).filter((kind) => {
    const level = tankLevel(values, kind);
    return level === null ? before.includes(kind) : level <= (before.includes(kind) ? FILLED : LOW);
  });
}

/** "Hydrogen at 22%", and the nearest place that fills it, when the app knows where the player is. */
export function fuelAdvice(lists: Lists | null, kind: FuelKind, level: number, here: Here): { title: string; detail: string } {
  const title = `${kind === "hydrogen" ? "Hydrogen" : "Quantum fuel"} at ${Math.round(level * 100)}%`;
  if (!lists) return { title, detail: "" };
  const from = fromHere(lists, here);
  const nearest = fuelPlaces(lists, kind, from, "near")[0];
  if (!nearest || far(from, nearest.place) === null) return { title, detail: "" };
  return { title, detail: `NEAREST FUEL: ${nearest.place.name.toUpperCase()} · ${farText(from, nearest.place)} · ${money(nearest.price)} aUEC / SCU` };
}

// --- texts ------------------------------------------------------------------------------------

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const money = (amount: number): string => whole.format(Math.round(amount));
/** "1.43M", "336K", "9,050". */
export const shortMoney = (amount: number): string => (amount >= 1e6 ? `${(amount / 1e6).toFixed(2)}M` : amount >= 1e4 ? `${Math.round(amount / 1e3)}K` : money(amount));

const HOUR = 3600;
/** After a week, a price is to be taken with care. */
export const isOld = (seen: number, now: number): boolean => now / 1000 - seen > 7 * 24 * HOUR;

export function seenText(seen: number, now: number): string {
  const hours = Math.max(0, now / 1000 - seen) / HOUR;
  return hours < 1 ? "NOW" : hours < 48 ? `${Math.floor(hours)} H AGO` : `${Math.floor(hours / 24)} D AGO`;
}

/** "Hurston · Stanton"; a gate has its system only. */
export const aroundText = ({ around, system }: Place): string => [around, system].filter(Boolean).join(" · ");
