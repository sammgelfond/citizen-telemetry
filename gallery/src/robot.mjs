/**
 * The robot: it looks at each panel sent, and answers "online", "waiting" (it is not sure: the owner decides) or "refused".
 * The player reads `checks` (English); the owner reads `doubts` (French, as they do).
 */
import { NotAPanel, cleanPanel, keyText, presses, texts, words } from "./panel.mjs";

export const KINDS = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "PHONE"];
export const MAX_ABOUT = 140;
export const MAX_BY = 24;
/** Fewer than this many parts that press or show something: nothing to share. */
const FEWEST = 3;
/** From this many panels sent the same day, a person's next ones wait. */
export const MANY = 3;

// --- what must not be hidden ------------------------------------------------------------------------------------------

/** What costs a ship or a life. `named`: the words that say it, in the languages players write. `en`, `fr`: for the owner. */
const RISKS = [
  { id: "eject", what: "EJECT", en: "ejects the pilot", fr: "éjecte le pilote", key: (key) => key.code === "KeyY" && key.alt, action: /eject/i, named: /eject|[ée]jec|schleuder|expuls|eyec|espell|katapult|катапульт/i },
  { id: "destruct", what: "SELF-DESTRUCT", en: "starts the self-destruct", fr: "lance l'autodestruction", key: (key) => key.code === "Backspace", action: /self_?destruct/i, named: /destruc|destroy|d[ée]tru|zerst|autodistr|samozn|самоунич|boom/i }
];
export const risk = ({ key, action }) => RISKS.find((one) => (key && one.key(key)) || (action && one.action.test(action)));
const closesTheGame = ({ key }) => key?.code === "F4" && key.alt;
/** The ids of the risks a panel holds: the gallery warns about them. */
export const risksOf = (panel) => [...new Set(presses(panel).map((one) => risk(one)?.id).filter(Boolean))];

// --- words -------------------------------------------------------------------------------------------------------------

// Insults, to refuse them. Whole words, without accents.
const SURE = `fuck fucker fuckers fucking fucked motherfucker shit bitch cunt nigger niggers nigga faggot faggots retard whore slut rapist nazi nazis hitler kike
  salope salaud connard connasse encule enculer enculee pute negre negres bougnoule youpin fdp ntm niquer
  arschloch fotze wichser schlampe hurensohn neger puta puto maricon cabron pendejo gilipollas hijoputa cazzo puttana stronzo vaffanculo
  caralho buceta viado kurwa chuj blyad suka pizda блядь сука хуй пизда пидор`.split(/\s+/);
// Not always one: the owner looks.
const MAYBE = "ass dick cock pussy porn sex rape spic chink tranny kkk pd pede bite nique batard merde hure mierda troia fag 1488 heil".split(" ");
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const LEET = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i", "|": "i" };
/** "sh1t", "F.U_CK", "fuuuck": what is left without the tricks. */
const squeezed = (text) => text.replace(/(.)\1+/gu, "$1");
const undone = (text) => squeezed(plain(text).replace(/[013457@$!|]/g, (sign) => LEET[sign]).replace(/[^\p{L}]/gu, ""));
const TRICKED = new Set(SURE.map(squeezed));

/** null, "sure" or "maybe". */
export function insult(text) {
  const parts = plain(text).split(/[^\p{L}\p{N}]+/u);
  if (parts.some((part) => SURE.includes(part))) return "sure";
  if (parts.some((part) => MAYBE.includes(part))) return "maybe";
  // Whole words only: "COMPUTER" is no insult. Letters on their own are put together first.
  const whole = text.replace(/(?<=^|\s)(\S(?:\s+\S)+)(?=\s|$)/gu, (letters) => letters.replace(/\s+/g, ""));
  return whole.split(/\s+/).some((part) => TRICKED.has(undone(part))) ? "maybe" : null;
}
const LINK = /:\/\/|\bwww\.|[\w-]+\.(?:com|net|org|gg|io|fr|de|ru|uk|me|tv|app|dev|link|xyz|info|site|online|shop|ly)\b|[\w.]+@[\w-]+\./i;

// --- copies --------------------------------------------------------------------------------------------------------------

/** What makes two panels the same: what each part is, does and says, where it is and its colours. The title can change. */
export const print = (panel) => [panel.theme, ...panel.buttons.filter((one) => one.type !== "decor").map((one) => {
  const does = presses({ buttons: [one] }).map(({ key, action }) => action ?? keyText(key));
  const colors = [one.style.accent, one.style.backlight, one.style.shape, one.look && JSON.stringify(one.look)];
  return [one.card ?? one.control ?? one.type, one.state.field, does.join(","), Object.values(one.pos).join("."), one.label, ...colors].join("|");
}).sort()];

// --- the answer ------------------------------------------------------------------------------------------------------------

const quote = (text) => `“${text}”`;

/** `others`: [{title, print}] of the gallery and of what waits. `sentToday`: how many this person sent before this one. */
export function look(data, others = [], sentToday = 0) {
  const checks = [];
  const doubts = [];
  const add = (id, state, note = null) => checks.push({ id, state, note });
  const ends = (answer, more = {}) => {
    for (const id of ["panel", "keys", "full", "words", "honest", "new"]) if (!checks.some((one) => one.id === id)) add(id, "skipped");
    return { answer, checks, doubts, ...more };
  };

  let panel, about;
  try {
    panel = cleanPanel(data.panel);
    about = {
      kind: KINDS.includes(data.kind) ? data.kind : null,
      about: words(MAX_ABOUT, true)(data.about ?? "", "What it is for"),
      by: words(MAX_BY, true)(data.by ?? "", "The name to show")
    };
    if (!about.kind) throw new NotAPanel("Its kind is missing");
  } catch (problem) {
    if (!(problem instanceof NotAPanel)) throw problem;
    add("panel", "bad", problem.message);
    return ends("refused");
  }
  const said = [...texts(panel), about.about, about.by].filter(Boolean);
  if (said.some((text) => LINK.test(text))) {
    add("panel", "bad", "There is a link in it");
    return ends("refused");
  }
  add("panel", "ok");

  const pressed = presses(panel);
  const closing = pressed.find(closesTheGame);
  if (closing) {
    add("keys", "bad", `${quote(closing.name)} closes the game (ALT + F4)`);
    return ends("refused");
  }
  add("keys", "ok");

  const parts = panel.buttons.filter((one) => one.type !== "decor");
  const works = parts.filter((one) => ["card", "display"].includes(one.type) || presses({ buttons: [one] }).length);
  if (works.length < FEWEST) {
    add("full", "bad", `${works.length} of its buttons ${works.length === 1 ? "does" : "do"} something: ${FEWEST} at least`);
    return ends("refused");
  }
  if (works.length < parts.length / 2) {
    add("full", "bad", "Most of its buttons have no key");
    return ends("refused");
  }
  add("full", "ok");

  const bad = said.map((text) => ({ text, found: insult(text) })).filter((one) => one.found);
  if (bad.some((one) => one.found === "sure")) {
    add("words", "bad", "There is an insult in it");
    return ends("refused");
  }
  if (bad.length) {
    add("words", "doubt", "A word is not clear");
    const found = bad.map((one) => quote(one.text)).join(", ");
    doubts.push({ en: `A word looks like an insult: ${found}.`, fr: `Un mot ressemble à une insulte : ${found}.` });
  } else add("words", "ok");

  const hiding = pressed.map((one) => ({ ...one, risk: risk(one) })).filter((one) => one.risk && !one.risk.named.test(one.name));
  if (hiding.length) {
    add("honest", "doubt", `${quote(hiding[0].name)}: ${hiding[0].risk.what} in the game`);
    for (const one of hiding) doubts.push({
      en: `The button ${quote(one.name)} ${one.risk.en}. Its name does not say so.`, fr: `Le bouton ${quote(one.name)} ${one.risk.fr}. Son nom ne le dit pas.`
    });
  } else add("honest", "ok");

  const mine = print(panel);
  // Twice the very same would only fill the list. One that starts from another is welcome.
  const same = others.find((one) => one.print.join() === mine.join());
  if (same) {
    add("new", "bad", `${quote(same.title)} is the same panel`);
    return ends("refused");
  }
  add("new", "ok");

  if (sentToday >= MANY) doubts.push({ en: `The same person already sent ${sentToday} panels today.`, fr: `La même personne a déjà envoyé ${sentToday} panneaux aujourd'hui.` });
  return ends(doubts.length ? "waiting" : "online", { panel, print: mine, ...about });
}
