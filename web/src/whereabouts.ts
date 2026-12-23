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
  #jumps = new Map<string, { to: string; longest: number }>();

  follow(people: readonly Person[]): void {
    for (const known of [this.#places, this.#jumps]) {
      for (const id of known.keys()) if (!people.some((one) => one.id === id)) known.delete(id);
    }
    for (const { id, card } of people) {
      const flying = card.jump?.phase === "traveling";
      if (!card.place) this.#places.delete(id);
      else if (!flying && (card.pos || locate(card.place))) this.#places.set(id, { trail: card.place, position: card.pos });
      if (!flying) this.#jumps.delete(id);
      else if (card.jump?.eta) {
        const [to, eta] = [card.jump.to ?? "", card.jump.eta];
        const known = this.#jumps.get(id);
        this.#jumps.set(id, { to, longest: known?.to === to ? Math.max(known.longest, eta) : eta });
      }
    }
  }

  traveller({ id, card, seen }: Person, now: number, colour: string, team = ""): Traveller {
    const flying = card.jump?.phase === "traveling" ? jumpView(card, seen, now) : null;
    const [last, jump] = [this.#places.get(id), this.#jumps.get(id)];
    const left = flying && card.jump?.eta ? Math.max(0, card.jump.eta - (now - seen) / 1000) : null;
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
      done: jump && left !== null ? 1 - left / jump.longest : undefined,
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
