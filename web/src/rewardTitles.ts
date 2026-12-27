/**
 * TITLES (titles.ts) for what the player earns: the money and the items of a mission just completed, and a blueprint
 * just received. Data and rules only.
 *
 * Game.log says that a mission is over and names the blueprints, never the money: that is what the balance gained at
 * that moment. The items (MG Scrip…) are those the game's files give for that very contract (rewards.rs).
 */

import type { MissionInfo, MissionsState } from "./missions.ts";
import type { Title, TitleChoices } from "./titles.ts";

/** Ended or received longer ago (the app has just opened), it is no news. */
const NEWS_MS = 30_000;
/** Game.log is read once a second: the money may come before the end of the mission is known. */
const BEFORE_MS = 4000;
/** The title waits this long for the money, then goes without. */
const WAIT_MS = 6000;
/** Several missions may end together, and be paid one after the other. */
const SETTLE_MS = 700;
/** Money that comes after the title, until then, has one of its own. */
const LATE_MS = 30_000;
/** What holds on one line, at the largest size. */
const MOST_LETTERS = 44;
const MOST_ITEMS = 2;

type Gift = { name: string; amount: number };

export interface RewardFacts {
  missions: Pick<MissionsState, "missions" | "received">;
  /** The player's aUEC, as the game sends it. */
  balance: unknown;
}

export interface RewardWatch {
  /** The titles to show after this frame, in order. */
  update(facts: RewardFacts, choices: Pick<TitleChoices, "enabled" | "missions" | "items" | "blueprints">, now: number): Title[];
  /** The game stopped sending: the next balance is a start. */
  reset(): void;
}

const cut = (text: string, most = MOST_LETTERS) => ([...text].length > most ? `${[...text].slice(0, most - 1).join("").trimEnd()}…` : text);

/** "Clear the Board [50 Rep] [BP]*" → "Clear the Board": the marks StarStrings adds. */
const bare = (title: string) => title.replace(/(\s*\[[^\]]*\]\*?)+\s*$/, "").trim() || title;

const count = ({ name, amount }: Gift) => (amount > 1 ? `${amount.toLocaleString("en-US")} ${name}` : name);

/** `gain`: null when the game did not say it. */
export function missionReward(missions: readonly Pick<MissionInfo, "title" | "gives">[], gain: number | null, withItems = true): Title {
  const gifts: Gift[] = [];
  for (const { name, amount } of withItems ? missions.flatMap((mission) => mission.gives ?? []) : []) {
    const known = gifts.find((gift) => gift.name === name);
    if (known) known.amount += amount;
    else gifts.push({ name, amount });
  }
  const items = gifts.map((gift) => cut(count(gift), 36));
  // Capitals here, not in the style sheet: "aUEC" keeps its own.
  const name = gain ? `+${gain.toLocaleString("en-US")} aUEC` : (items.shift()?.toUpperCase() ?? "MISSION COMPLETE");
  const more = items.length - MOST_ITEMS;
  const title = missions.length === 1 ? missions[0].title : null;
  const around = missions.length > 1 ? `${missions.length} missions complete` : title ? cut(bare(title)) : name === "MISSION COMPLETE" ? null : "Mission complete";
  return { kind: "mission", name, around: around ? [around] : [], low: more > 0 ? [...items.slice(0, MOST_ITEMS), `${more} more`] : items, law: null, picture: null };
}

export const blueprintTitle = (name: string, wanted: boolean): Title => ({
  kind: "blueprint", name: cut(name, 80), around: ["Blueprint received"], low: wanted ? ["You wanted it"] : [], law: null, picture: null
});

export function createRewardWatch(): RewardWatch {
  /** Every mission ended and blueprint received that was looked at. */
  const seen = new Set<string>();
  let balance: number | null = null;
  let gains: { by: number; at: number }[] = [];
  let ended: { ids: string[]; missions: MissionInfo[]; since: number } | null = null;
  /** Blueprints received: they come after the title of their mission. */
  let blueprints: Title[] = [];
  /** Told without its money. */
  let unpaid: { missions: MissionInfo[]; until: number } | null = null;

  const isNews = (id: string, at: string | null, now: number) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return at !== null && Math.abs(now - Date.parse(at)) <= NEWS_MS;
  };

  return {
    reset() {
      balance = null;
      gains = [];
      ended = null;
      unpaid = null;
      blueprints = [];
    },
    update({ missions, balance: sent }, choices, now) {
      const titles: Title[] = [];
      const next = sent === null || sent === undefined || sent === "" ? NaN : Number(sent);
      // 0 is also what the game sends before it knows.
      if (next > 0) {
        if (balance !== null && next > balance) gains.push({ by: next - balance, at: now });
        balance = next;
      }

      for (const { name, at, wanted } of missions.received) {
        if (isNews(`blueprint ${at} ${name}`, at, now) && choices.blueprints) blueprints.push(blueprintTitle(name, wanted));
      }
      const over = missions.missions.filter((mission) => mission.state === "completed" && isNews(mission.id, mission.endedAt, now));
      if (over.length) {
        ended ??= { ids: [], missions: [], since: now };
        ended.ids.push(...over.map((mission) => mission.id));
        ended.missions.push(...over);
      }

      const since = ended ? ended.since : now;
      gains = gains.filter((gain) => gain.at >= since - BEFORE_MS);
      const last = gains.at(-1);
      if (ended) {
        if (last ? now - Math.max(last.at, since) >= SETTLE_MS : now - since >= WAIT_MS) {
          const { ids } = ended;
          // As they are known now: their items may have been read since.
          const told = ended.missions.map((mission, index) => missions.missions.find((one) => one.id === ids[index]) ?? mission);
          const gain = last ? gains.reduce((sum, one) => sum + one.by, 0) : null;
          if (choices.missions || (choices.items && told.some((mission) => mission.gives?.length))) {
            titles.push(missionReward(told, choices.missions ? gain : null, choices.items));
          }
          unpaid = last ? null : { missions: told, until: since + LATE_MS };
          ended = null;
          gains = [];
        }
      } else if (unpaid) {
        if (last) {
          if (choices.missions) titles.push(missionReward(unpaid.missions, last.by, false));
          gains = [];
          unpaid = null;
        } else if (now > unpaid.until) unpaid = null;
      }
      if (!ended) titles.push(...blueprints.splice(0));
      return choices.enabled ? titles : [];
    }
  };
}
