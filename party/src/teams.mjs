/**
 * The teams of a party: {list: [{id, name}], places: {member: team}, order: [member]}. The first of `order` who is
 * connected leads: they make, name and remove teams, and move anyone. Everyone picks their own.
 * `reborn`: the party started again after everyone was cut off, so a member may say what it was.
 */

import { line } from "./card.mjs";

export const MAX_TEAMS = 8;
export const MAX_TEAM_NAME = 16;
/** Members remembered, those cut off included: they find their place again. */
const MAX_KNOWN = 32;

export const noTeams = () => ({ list: [], places: {}, order: [] });

const isId = (id) => typeof id === "string" && /^[0-9a-f]{12}$/.test(id);

/** `id` is in the party. `present`: who is connected; the others are forgotten first, the oldest one before. */
export function arrived(teams, id, present) {
  if (teams.order.includes(id)) return teams;
  const order = [...teams.order, id];
  while (order.length > MAX_KNOWN) order.splice(order.findIndex((known) => known !== id && !present.includes(known)), 1);
  return { ...teams, order, places: Object.fromEntries(Object.entries(teams.places).filter(([known]) => order.includes(known))) };
}

/** `id` pressed LEAVE: not a cut. */
export function departed(teams, id) {
  const { [id]: _, ...places } = teams.places;
  return { ...teams, places, order: teams.order.filter((known) => known !== id) };
}

export const leaderOf = (teams, present) => teams.order.find((id) => present.includes(id)) ?? null;

function placed(teams, who, team) {
  const { [who]: _, ...places } = teams.places;
  if (team === null) return { ...teams, places };
  return teams.list.some(({ id }) => id === team) ? { ...teams, places: { ...places, [who]: team } } : null;
}

/** The teams after what `id` asks, or null when they may not or it means nothing (a team just removed, say). */
export function changed(teams, asked, id, present) {
  if (asked.do === "pick") return placed(teams, id, asked.team);
  if (asked.do === "restore") return teams.reborn ? restored(teams, asked.teams) : null;
  if (leaderOf(teams, present) !== id) return null;
  const { list } = teams;
  const known = list.some((team) => team.id === asked.team);
  const name = line(asked.name, MAX_TEAM_NAME);
  switch (asked.do) {
    case "move":
      return present.includes(asked.who) ? placed(teams, asked.who, asked.team) : null;
    case "add": {
      if (!name || list.length >= MAX_TEAMS) return null;
      const free = Array.from({ length: MAX_TEAMS }, (_, one) => one).find((one) => list.every((team) => team.id !== one));
      return { ...teams, list: [...list, { id: free, name }] };
    }
    case "rename":
      return known && name ? { ...teams, list: list.map((team) => (team.id === asked.team ? { ...team, name } : team)) } : null;
    case "remove":
      return known
        ? { ...teams, list: list.filter((team) => team.id !== asked.team), places: Object.fromEntries(Object.entries(teams.places).filter(([, team]) => team !== asked.team)) }
        : null;
    default:
      return null;
  }
}

/** What a member remembers of the party, checked, with those who came back before it. */
function restored(teams, said) {
  if (!Array.isArray(said?.list) || !Array.isArray(said.order)) return null;
  const list = [];
  for (const { id, name } of said.list.slice(0, MAX_TEAMS).filter(Boolean)) {
    const clean = line(name, MAX_TEAM_NAME);
    if (clean && Number.isInteger(id) && id >= 0 && id < MAX_TEAMS && list.every((team) => team.id !== id)) list.push({ id, name: clean });
  }
  const order = [...new Set([...said.order.filter(isId).slice(0, MAX_KNOWN - teams.order.length), ...teams.order])];
  const right = ([id, team]) => order.includes(id) && list.some((one) => one.id === team);
  return { list, order, places: Object.fromEntries(Object.entries({ ...said.places }).filter(right)) };
}
