/** From what the app says of the player and their party to the people drawn on the map. Data only. */

import type { MissionsState } from "./missions.ts";
import { locate, type Position, type Traveller } from "./partyMap.ts";
import { awayText, jumpView, silentText, type MemberCard, type Person } from "./social.ts";
import { worldNamed } from "./worlds.ts";

/** The state's `here`: where the player is, for their own windows. It has no name in it. */
export type Here = Pick<MemberCard, "place" | "pos" | "jump">;
export const NOWHERE: Here = {};

export function parseHere(raw: unknown): Here {
  if (!raw || typeof raw !== "object") return NOWHERE;
  const { place, pos, jump } = raw as Record<string, unknown>;
  const here: Here = { place: Array.isArray(place) ? place.filter((step) => typeof step === "string") : [] };
  if (pos && typeof pos === "object") here.pos = pos as MemberCard["pos"];
  if (jump && typeof jump === "object") here.jump = jump as MemberCard["jump"];
  return here;
}

/** An active mission whose marker is on a planet or a moon of the map. */
export type MissionMark = { system: string; key: string; title: string; tracked: boolean };

/** The tracked one first. */
export function missionMarks({ missions }: Pick<MissionsState, "missions">): MissionMark[] {
  const marks = missions.flatMap(({ state, world, title, tracked }) => {
    const name = state === "active" && world ? worldNamed(world) : null;
    const spot = name && locate([name]);
    return spot ? [{ system: spot.system, key: spot.key, title: title ?? "Mission", tracked }] : [];
  });
  return marks.sort((a, b) => Number(b.tracked) - Number(a.tracked));
}

/** Remembers where each one was before their jump, and how long it was, for its line on the map. */
export class Travels {
  #places = new Map<string, { trail: string[]; position?: Position }>();
  /** `eta`, `distance`: the most seen of each. `done`: how far along the line, 0 to 1, once something said it. */
  #jumps = new Map<string, { to: string; eta: number; distance: number; done?: number }>();

  follow(people: readonly Person[]): void {
    for (const known of [this.#places, this.#jumps]) {
      for (const id of known.keys()) if (!people.some((one) => one.id === id)) known.delete(id);
    }
    for (const { id, card } of people) {
      const flying = card.jump?.phase === "traveling";
      if (!card.place) this.#places.delete(id);
      else if (!flying && (card.pos || locate(card.place))) this.#places.set(id, { trail: card.place, position: card.pos });
      if (!flying) this.#jumps.delete(id);
      else if (card.jump) {
        const { eta, distance } = card.jump;
        const before = this.#jumps.get(id);
        const to = card.jump.to ?? before?.to ?? "";
        const known = before && (before.to === to || !before.to) ? before : { eta: 0, distance: 0 };
        this.#jumps.set(id, { ...known, to, eta: Math.max(known.eta, eta ?? 0), distance: Math.max(known.distance, distance ?? 0) });
      }
    }
  }

  /**
   * How far a jump is: by the distance left, else by the time left (a ship speeds up, then slows down, so time says it
   * less well). Never backwards, and the last one known when the game says nothing: the pin does not go back to the middle.
   */
  #done(id: string, distance: number | undefined, left: number | null): number | undefined {
    const jump = this.#jumps.get(id);
    if (!jump) return undefined;
    const by = (rest: number | null | undefined, most: number) => (typeof rest === "number" && most > 0 ? 1 - rest / most : undefined);
    const done = by(distance, jump.distance) ?? by(left, jump.eta);
    if (done !== undefined) jump.done = Math.max(jump.done ?? 0, done);
    return jump.done;
  }

  traveller({ id, card, seen }: Person, now: number, colour: string, team = ""): Traveller {
    const flying = card.jump?.phase === "traveling" ? jumpView(card, seen, now) : null;
    const last = this.#places.get(id);
    const left = typeof card.jump?.eta === "number" ? Math.max(0, card.jump.eta - (now - seen) / 1000) : null;
    // Between two cards of somebody else, the distance goes down with the time.
    const { eta, distance: km } = card.jump ?? {};
    const distance = km !== undefined && eta && left !== null ? (km * left) / eta : km;
    return {
      id,
      name: card.name,
      colour,
      team,
      away: awayText(card)?.title,
      you: id === "me",
      old: silentText(seen, now) !== null,
      trail: card.place ?? [],
      position: card.pos,
      to: flying ? (card.jump?.to ?? "") : null,
      left: flying?.left ?? "",
      done: flying ? this.#done(id, distance, left) : undefined,
      from: last?.trail ?? card.place ?? [],
      fromPosition: last?.position
    };
  }
}

/** The line on the map: "Hurston › Lorville", or where the jump goes. "" when nothing says it. */
export function hereText({ place = [], jump }: Here): string {
  if (jump?.phase === "traveling") return jump.to ? `To ${jump.to}` : "In a jump";
  return place.slice(place.length > 1 ? 1 : 0).slice(-2).join(" › ");
}
