/** MY RUNS (TRADE): each purchase of goods put with its sale, from what Game.log says was asked of the shops (runs.rs). Data only. */

import { gainText } from "./logbook.ts";
import { kmBetween, locate } from "./partyMap.ts";
import { money, placeAt, wayText, type Lists } from "./trade.ts";

/** One request to a shop. `at`: ms. */
export type Trade = {
  session: string;
  /** As the PC names it, to speak of it again. */
  key: string;
  at: number;
  kind: "buy" | "sell";
  good: string;
  /** Null when the log does not say it for sure: `count` is then its number, of `pieces` or of an unknown unit. */
  scu: number | null;
  count: number | null;
  pieces: boolean;
  amount: number;
  /** Outermost first; empty when the app was not open. */
  place: string[];
  /** The balance moved by the amount, or not; null when the app could not see it. */
  paid: boolean | null;
  gone: boolean;
};
export type Traded = { trades: Trade[]; names: Record<string, string>; reading: boolean };

const object = (raw: unknown) => (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
const positive = (raw: unknown): number | null => (typeof raw === "number" && raw > 0 ? raw : null);

/** What /api/runs answers. */
export function parseTraded(raw: unknown): Traded | null {
  const { trades, names, reading } = object(raw);
  if (!Array.isArray(trades)) return null;
  const read = (one: unknown): Trade[] => {
    const { session, at, kind, good, scu, count, pieces, amount, place, paid, gone } = object(one);
    const time = typeof at === "string" ? Date.parse(at) : NaN;
    if (typeof session !== "string" || typeof good !== "string" || (kind !== "buy" && kind !== "sell") || typeof amount !== "number" || Number.isNaN(time)) return [];
    return [{
      session, key: at as string, at: time, kind, good, scu: positive(scu), count: positive(count), pieces: pieces === true, amount,
      place: Array.isArray(place) ? place.filter((step) => typeof step === "string") : [], paid: typeof paid === "boolean" ? paid : null, gone: gone === true
    }];
  };
  const named = Object.entries(object(names)).filter((entry): entry is [string, string] => typeof entry[1] === "string");
  return { trades: trades.flatMap(read).sort((a, b) => a.at - b.at), names: Object.fromEntries(named), reading: reading === true };
}

/** Goods bought. `left`: the SCU not sold yet. `gone`: the player says they no longer have it. */
export type Load = { good: string; scu: number; left: number; paid: number; place: string[]; session: string; at: number; last: number; trades: Trade[]; gone: boolean };

/** Goods sold. */
export type Run = {
  id: string;
  good: string;
  session: string;
  /** Of the (last) sale. */
  at: number;
  /** SCU sold; null when nothing says it. `of`: what was bought, 0 when nothing was: mined, or found. */
  scu: number | null;
  of: number;
  /** Where it was bought. */
  from: string[];
  to: string[];
  got: number;
  paid: number;
  /** Null for what was not bought. */
  gain: number | null;
  /** From buying to selling; null across two sessions. */
  minutes: number | null;
  /** The balance moved for it. */
  sure: boolean;
};
export type Book = { loads: Load[]; runs: Run[]; /** Asked, but no money moved. */ refused: Trade[] };
export const NO_BOOK: Book = { loads: [], runs: [], refused: [] };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** What was bought longer ago was lost, or sold with another name: it is neither in the hold nor sold later. */
const KEPT = 7 * DAY;
/** A sale by weight is of a whole load when the prices say about that. */
const WHOLE = 0.85;

const sameTrail = (a: readonly string[], b: readonly string[]) => a.join("/") === b.join("/");
const sum = <T>(list: readonly T[], of: (one: T) => number) => list.reduce((total, one) => total + of(one), 0);

/** How much was sold, when the log does not say it: by what was paid for it, by the price there, else all of it. */
function soldOf({ count, pieces, amount, place, good }: Trade, open: readonly Load[], priceAt: PriceAt): number {
  const left = sum(open, (load) => load.left);
  const each = sum(open, (load) => load.paid) / sum(open, (load) => load.scu);
  const likely = (scu: number) => scu <= left * 1.02 && amount / scu > each * 0.4 && amount / scu < each * 3;
  const known = count !== null && !pieces ? [count / 100, count].find(likely) : undefined;
  if (known) return known;
  const price = priceAt(place, good);
  const scu = price ? amount / price : left;
  return scu >= left * WHOLE ? left : Math.max(1, Math.round(scu));
}

/** What a place pays for one SCU, null when nobody knows. */
export type PriceAt = (place: readonly string[], good: string) => number | null;

export function makeBook(trades: readonly Trade[], priceAt: PriceAt = () => null): Book {
  // Without one answer in a session, the app may not read the balance right: nothing is refused then.
  const answered = new Set(trades.filter((one) => one.paid).map((one) => one.session));
  const book: Book = { loads: [], runs: [], refused: [] };
  /** The run made last, and its loads: what is sold right after may belong to it. */
  let before = null as { run: Run; loads: Load[]; guessed: boolean } | null;

  for (const trade of trades) {
    const { good, session, at, place } = trade;
    if (trade.paid === false && answered.has(session)) {
      book.refused.push(trade);
      continue;
    }
    if (trade.kind === "buy") {
      const { scu } = trade;
      if (scu === null) continue;
      const load = book.loads.findLast((one) => one.good === good);
      if (load && load.session === session && sameTrail(load.place, place) && at - load.last < HOUR && load.left === load.scu && load.gone === trade.gone) {
        Object.assign(load, { scu: load.scu + scu, left: load.left + scu, paid: load.paid + trade.amount, last: at });
        load.trades.push(trade);
      } else {
        book.loads.push({ good, scu, left: scu, paid: trade.amount, place, session, at, last: at, trades: [trade], gone: trade.gone });
      }
      continue;
    }

    // Bought in this session first, the oldest of them; else what was bought last. What the player says is lost comes last.
    const open = book.loads
      .filter((one) => one.good === good && one.left > 0 && at - one.at < KEPT)
      .sort((a, b) => Number(a.gone) - Number(b.gone) || Number(b.session === session) - Number(a.session === session) || (a.session === session ? a.at - b.at : b.at - a.at));
    const scu = trade.scu ?? (open.length ? soldOf(trade, open, priceAt) : null);
    let [rest, paid] = [scu ?? 0, 0];
    const taken: Load[] = [];
    for (const load of open) {
      if (rest <= 0) break;
      const part = Math.min(load.left, rest);
      paid += (load.paid * part) / load.scu;
      load.left = load.left - part < 0.005 ? 0 : load.left - part;
      rest -= part;
      taken.push(load);
    }

    const run = before?.run;
    const goesOn = run && run.good === good && run.session === session && sameTrail(run.to, place) && at - run.at < HOUR;
    if (goesOn && (taken.length ? before!.loads.includes(taken[0]) : run.of === 0 || before!.guessed)) {
      before!.loads.push(...taken.filter((load) => !before!.loads.includes(load)));
      Object.assign(run, { at, got: run.got + trade.amount, paid: run.paid + paid, scu: run.scu === null || scu === null ? run.scu : run.scu + scu, sure: trade.paid === true });
    } else {
      before = {
        run: { id: `${session}/${trade.key}`, good, session, at, scu, of: 0, from: taken[0]?.place ?? [], to: place, got: trade.amount, paid, gain: null, minutes: null, sure: trade.paid === true },
        loads: taken,
        guessed: trade.scu === null
      };
      book.runs.push(before.run);
    }
    const { run: made, loads } = before!;
    if (loads.length) {
      made.of = sum(loads, (load) => load.scu);
      made.gain = Math.round(made.got - made.paid);
      const start = Math.min(...loads.map((load) => load.at));
      made.minutes = loads.every((load) => load.session === session) ? Math.max(1, Math.round((at - start) / 60_000)) : null;
    }
  }
  book.runs.sort((a, b) => b.at - a.at);
  return book;
}

/** For the sales whose size the log leaves out. */
export const pricesOf = (lists: Lists | null, names: Record<string, string>): PriceAt => (trail, good) => {
  const place = lists && placeAt(lists, trail);
  return (place && lists.prices.find((one) => one.place === place && one.good === names[good])?.sell) || null;
};

// --- what it says -----------------------------------------------------------------------------

/** What is in the hold now, by goods, the last bought first. `each`: what one SCU cost. */
export type Held = { good: string; scu: number; paid: number; each: number; place: string[]; at: number; loads: Load[] };

export function heldNow(loads: readonly Load[], now: number): Held[] {
  const here = loads.filter((load) => load.left > 0 && !load.gone && now - load.at < KEPT);
  return [...new Set(here.map((load) => load.good))]
    .map((good) => {
      const mine = here.filter((load) => load.good === good);
      const [scu, paid] = [sum(mine, (load) => load.left), sum(mine, (load) => (load.paid * load.left) / load.scu)];
      const { place, at } = mine.at(-1)!;
      return { good, scu, paid, each: paid / scu, place, at, loads: mine };
    })
    .sort((a, b) => b.at - a.at);
}

/** Said to be lost, and still young enough to be a mistake. */
export const goneNow = (loads: readonly Load[], now: number): Load[] => loads.filter((load) => load.gone && load.left > 0 && now - load.at < KEPT).reverse();

export type Sum = {
  gain: number;
  runs: number;
  losses: number;
  /** What an hour gave, from buying to selling; null when no run has a time. */
  hour: number | null;
  /** From what was not bought. */
  sales: number;
};

export function sumOf(runs: readonly Run[]): Sum {
  const bought = runs.filter((run) => run.gain !== null);
  const timed = bought.filter((run) => run.minutes !== null).sort((a, b) => begun(a) - begun(b));
  // Several goods in the same hold share their time.
  let [spent, until] = [0, 0];
  for (const run of timed) {
    spent += Math.max(0, run.at - Math.max(until, begun(run)));
    until = Math.max(until, run.at);
  }
  return {
    gain: sum(bought, (run) => run.gain!),
    runs: bought.length,
    losses: bought.filter((run) => run.gain! < 0).length,
    hour: spent > 0 ? (sum(timed, (run) => run.gain!) / spent) * HOUR : null,
    sales: sum(runs, (run) => (run.gain === null ? run.got : 0))
  };
}
const begun = (run: Run) => run.at - run.minutes! * 60_000;

/** What this run gave for an hour, when it won something. */
export const hourOf = ({ gain, minutes }: Run): number | null => (gain !== null && gain > 0 && minutes !== null ? (gain / minutes) * 60 : null);

/** The run that gave the most. */
export const bestOf = (runs: readonly Run[]): Run | null => runs.reduce<Run | null>((best, run) => ((run.gain ?? 0) > (best?.gain ?? 0) ? run : best), null);

const dayOf = (at: number) => new Date(at).setHours(0, 0, 0, 0);
const longDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long" });
const shortDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export type Day = { start: number; name: string; runs: Run[] };

/** The last first. */
export function byDay(runs: readonly Run[], now: number): Day[] {
  const days = new Map<number, Run[]>();
  for (const run of runs) {
    const start = dayOf(run.at);
    days.set(start, [...(days.get(start) ?? []), run]);
  }
  const name = (start: number) => (start === dayOf(now) ? "TODAY" : start === dayOf(dayOf(now) - 1) ? "YESTERDAY" : longDay.format(start).toUpperCase());
  return [...days].map(([start, list]) => ({ start, name: name(start), runs: list }));
}

/** The profit of each of the last days, today last. */
export function lastDays(runs: readonly Run[], now: number, count: number): { name: string; gain: number; runs: number }[] {
  const today = new Date(now);
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (count - 1 - index)).getTime();
    const of = runs.filter((run) => run.gain !== null && dayOf(run.at) === start);
    return { name: index === count - 1 ? "TODAY" : shortDay.format(start).toUpperCase(), gain: sum(of, (run) => run.gain!), runs: of.length };
  });
}

export const inLastDays = (runs: readonly Run[], now: number, days: number): Run[] => runs.filter((run) => now - run.at < days * DAY);

export type Way = { good: string; from: string; to: string; count: number; average: number; hour: number };

/** The same goods between the same two places, by what an hour gave. */
export function bestWays(runs: readonly Run[]): Way[] {
  const ways = new Map<string, Run[]>();
  for (const run of runs) {
    if (run.gain === null || run.minutes === null || !run.from.length || !run.to.length) continue;
    const key = [run.good, placeName(run.from), placeName(run.to)].join("/");
    ways.set(key, [...(ways.get(key) ?? []), run]);
  }
  return [...ways.values()]
    .map((list) => {
      const gain = sum(list, (run) => run.gain!);
      const [{ good, from, to }] = list;
      return { good, from: placeName(from)!, to: placeName(to)!, count: list.length, average: gain / list.length, hour: (gain / sum(list, (run) => run.minutes!)) * 60 };
    })
    .filter((way) => way.average > 0)
    .sort((a, b) => b.hour - a.hour);
}

// --- texts ------------------------------------------------------------------------------------

/** "Everus Harbor"; null when the app was not open. */
export const placeName = (trail: readonly string[]): string | null => trail.at(-1)?.replace(/^near /i, "") ?? null;

/** "23 Gm", "STANTON → NYX"; null when one of the places is not known. */
export function runWay({ from, to }: Run): string | null {
  const [start, end] = [locate(from), locate(to)];
  if (!start || !end) return null;
  if (start.system !== end.system) return `${start.system} → ${end.system}`.toUpperCase();
  const km = kmBetween(start, end);
  return km === null ? null : wayText(km);
}

const tenths = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
export const scuText = (scu: number): string => tenths.format(scu);

/** "46 SCU of Titanium", "Titanium" */
export const loadText = (scu: number | null, name: string): string => (scu === null ? name : `${scuText(scu)} SCU of ${name}`);

/** The strip of a sale just made. */
export function soldNews(run: Run, name: string): { gain: string; loss: boolean; load: string; detail: string } {
  const [from, to] = [placeName(run.from), placeName(run.to)];
  const places = from && to ? `${from} → ${to}` : to ? `SOLD AT ${to}` : "";
  const detail = [places, run.gain === null ? "NOT BOUGHT: MINED OR FOUND" : run.minutes === null ? "" : `${run.minutes} MIN`, run.gain === null ? "" : `YOU GOT ${money(run.got)}`];
  return { gain: gainText(run.gain ?? run.got), loss: run.gain !== null && run.gain < 0, load: loadText(run.scu, name), detail: detail.filter(Boolean).join(" · ").toUpperCase() };
}
