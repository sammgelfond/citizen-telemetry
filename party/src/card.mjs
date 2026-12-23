/**
 * What a player shows their party (protocol 1). Only these fields go through, checked here and again in the app that
 * receives them (`party.rs`, same limits): someone may have made a client of their own.
 */

export const MAX_MESSAGE = 4096;
export const MAX_NAME = 24;
const MAX_TEXT = 120;
const MAX_PLACES = 6;
const MAX_FACES = 8;
/** In km from the star. */
const MAX_AWAY = 1000000000;
/** Not playing: the game is closed (or not heard by the app), at its main menu, or loading. */
export const GAMES = ["off", "menu", "loading"];
export const POSTURES = ["seated", "foot", "eva"];
export const ROLES = ["pilot", "gunner", "crew"];
export const PARTS = ["head", "torso", "left-arm", "right-arm", "left-leg", "right-leg"];
export const PHASES = ["aligning", "traveling", "cooldown"];

/** One line, without control characters nor those that turn the direction of the text. */
export function line(value, most = MAX_TEXT) {
  if (typeof value !== "string") return null;
  const clean = value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "").trim();
  return [...clean].slice(0, most).join("").trim() || null;
}

const whole = (value, most) => (Number.isInteger(value) && value >= 0 && value <= most ? value : null);
const oneOf = (value, known) => (known.includes(value) ? value : null);
const object = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : null);

/** The card with only the fields we know, or null without a name. A field not shared is not there. */
export function checked(data) {
  const name = line(object(data)?.name, MAX_NAME);
  if (!name) return null;
  const card = { name };
  const put = (key, value) => {
    if (value !== null && value !== undefined) card[key] = value;
  };
  const ship = object(data.ship);
  const shipClass = line(ship?.class);
  if (shipClass) card.ship = { class: shipClass, name: line(ship.name) ?? shipClass };
  put("game", oneOf(data.game, GAMES));
  put("posture", oneOf(data.posture, POSTURES));
  put("role", oneOf(data.role, ROLES));
  put("mode", line(data.mode, 24));
  for (const level of ["shields", "hull", "health", "food", "water"]) put(level, whole(data[level], 100));
  if (Array.isArray(data.faces) && data.faces.length > 0 && data.faces.length <= MAX_FACES) card.faces = data.faces.map((face) => whole(face, 100));
  if (Array.isArray(data.injuries)) {
    // The tier is the medical bed it needs; one for each part.
    const right = data.injuries.slice(0, 20).filter((injury) => PARTS.includes(injury?.part) && [1, 2, 3].includes(injury.tier));
    const injuries = PARTS.flatMap((part) => right.filter((injury) => injury.part === part).slice(0, 1)).map(({ part, tier }) => ({ part, tier }));
    if (injuries.length > 0) card.injuries = injuries;
  }
  if (Array.isArray(data.place)) {
    const place = data.place.slice(0, MAX_PLACES).map((step) => line(step)).filter(Boolean);
    if (place.length > 0) card.place = place;
  }
  const pos = object(data.pos);
  if (pos && card.place && [pos.x, pos.y, pos.z].every((away) => Number.isInteger(away) && Math.abs(away) <= MAX_AWAY) && Number.isSafeInteger(pos.at)) {
    card.pos = { x: pos.x, y: pos.y, z: pos.z, at: pos.at };
  }
  const phase = oneOf(object(data.jump)?.phase, PHASES);
  if (phase) {
    card.jump = { phase, to: line(data.jump.to), eta: whole(data.jump.eta, 86_400) };
    // The km left. Apps up to 2.4.0 do not send it.
    const distance = whole(data.jump.distance, MAX_AWAY);
    if (distance !== null) card.jump.distance = distance;
  }
  const title = line(object(data.mission)?.title);
  if (title) card.mission = { title, done: whole(data.mission.done, 999), total: whole(data.mission.total, 999) };
  return card;
}
