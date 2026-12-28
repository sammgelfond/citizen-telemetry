/**
 * The robot: it looks at each panel, HUD, dashboard, widget or theme sent, and answers "online", "waiting" (it is not sure: the owner decides) or "refused".
 * The player reads `checks` (English); the owner reads `doubts` (French, as they do).
 */
import { isLight, problemsOf } from "./theme.mjs";
import { NotAPanel, WHATS, cleaners, keyText, presses, texts, whatOf, words } from "./panel.mjs";

export const PANEL_KINDS = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "PHONE"];
export const HUD_KINDS = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "ON FOOT"];
/** ON FOOT is found here: a dashboard says what it is for. */
export const DASHBOARD_KINDS = HUD_KINDS;
/** Where INSERT has such a widget: found here, never asked. */
export const WIDGET_KINDS = ["BUTTONS", "SWITCHES", "SCREENS", "DASHBOARD", "DECOR"];
/** Found here too, from its background. */
export const THEME_KINDS = ["DARK", "LIGHT"];
export const KINDS = { panel: PANEL_KINDS, hud: HUD_KINDS, dashboard: DASHBOARD_KINDS, widget: WIDGET_KINDS, theme: THEME_KINDS };
export const themeKind = (look) => (isLight(look.colors.background) ? "LIGHT" : "DARK");
/** The same as `widgetKind()` in `web/src/gallery.ts`. */
export const widgetKind = ({ type, control }) => ({ display: "SCREENS", card: "DASHBOARD", decor: "DECOR" })[type] ?? (type === "button" && (!control || control === "keypad") ? "BUTTONS" : "SWITCHES");
const NAMES = { panel: { en: "panel", fr: "panneaux" }, hud: { en: "HUD", fr: "HUDs" }, dashboard: { en: "dashboard", fr: "dashboards" }, widget: { en: "widget", fr: "widgets" }, theme: { en: "theme", fr: "thèmes" } };
export const MAX_ABOUT = 140;
export const MAX_BY = 24;
/** Fewer than this many parts that press or show something: nothing to share. */
const FEWEST = { panel: 3, hud: 1, dashboard: 1, widget: 1 };
/** From this many sent the same day, of each sort, a person's next ones wait. */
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
export const print = (panel) => (panel.look ? ["theme", JSON.stringify(panel.look)] : panel.dash ? printDashboard(panel) : whatOf(panel) === "panel" ? printPanel(panel) : [
  // A HUD or a widget is small: any difference makes another one, but its title and its size.
  whatOf(panel), panel.theme, ...(panel.hud ? [panel.hud.background, panel.hud.opacity, JSON.stringify(panel.hud.show)] : []), ...panel.buttons.map(({ id, ...one }) => JSON.stringify(one)).sort()
]);
/** Its theme is chosen in one press: alone, it does not make another dashboard. */
const printDashboard = ({ dash, buttons }) => ["dashboard", dash.view, JSON.stringify(dash.back), ...buttons.map(({ id, piece, ...one }) => JSON.stringify([one, piece ?? {}])).sort()];
const printPanel = (panel) => [panel.theme, ...panel.buttons.filter((one) => one.type !== "decor").map((one) => {
  const does = presses({ buttons: [one] }).map(({ key, action }) => action ?? keyText(key));
  const colors = [one.style.accent, one.style.backlight, one.style.shape, one.look && JSON.stringify(one.look)];
  return [one.card ?? one.control ?? one.type, one.state.field, does.join(","), Object.values(one.pos).join("."), one.label, ...colors].join("|");
}).sort()];

// --- the answer ------------------------------------------------------------------------------------------------------------

/** Asked for, or found when what was sent says it. */
const kindOf = (what, panel, kind) => {
  if (what === "widget") return widgetKind(panel.buttons[0]);
  if (what === "theme") return themeKind(panel.look);
  if (what === "dashboard" && panel.dash.view === "foot") return "ON FOOT";
  return KINDS[what].includes(kind) && !(what === "dashboard" && kind === "ON FOOT") ? kind : null;
};
/** As the THEME MAKER calls them. */
const COLOUR_NAMES = { text: "Text", muted: "Quiet text", accent: "Main colour", signal: "ALL IS WELL", warning: "WORTH A LOOK", error: "DANGER" };
const quote = (text) => `“${text}”`;

/** `others`: [{title, print, insert}] of the gallery and of what waits (`insert`: every player has it in INSERT or ADD A HUD). `sentToday`: how many this person sent before this one. */
export function look(data, others = [], sentToday = 0) {
  const checks = [];
  const doubts = [];
  const add = (id, state, note = null) => checks.push({ id, state, note });
  const ends = (answer, more = {}) => {
    for (const id of what === "theme" ? ["panel", "read", "danger", "words", "new"] : ["panel", "keys", "full", "words", "honest", "new"]) if (!checks.some((one) => one.id === id)) add(id, "skipped");
    return { answer, checks, doubts, ...more };
  };

  const what = WHATS.includes(data.what) ? data.what : "panel";
  let panel, about;
  try {
    panel = cleaners[what](data.panel);
    about = {
      kind: kindOf(what, panel, data.kind),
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

  if (what === "theme") {
    // Both are said at once: FIX IT, in the app, repairs them.
    const { read, danger } = problemsOf(panel.look.colors);
    add("read", read.length ? "bad" : "ok", read.length ? `Hard to read on the cards: ${read.map((token) => COLOUR_NAMES[token]).join(", ")}` : null);
    add("danger", danger.length ? "bad" : "ok", danger.length ? `${danger.map((token) => COLOUR_NAMES[token]).join(" and ")} ${danger.length > 1 ? "look" : "looks"} like DANGER` : null);
    if (read.length || danger.length) return ends("refused");
  }

  const pressed = presses(panel);
  const closing = pressed.find(closesTheGame);
  if (closing) {
    add("keys", "bad", `${quote(closing.name)} closes the game (ALT + F4)`);
    return ends("refused");
  }
  if (what !== "theme") add("keys", "ok");

  const parts = panel.buttons.filter((one) => one.type !== "decor");
  const works = (what === "widget" ? panel.buttons : parts).filter((one) => ["card", "display", "decor"].includes(one.type) || presses({ buttons: [one] }).length);
  if (what !== "theme" && works.length < FEWEST[what]) {
    add("full", "bad", { panel: `${works.length} of its buttons ${works.length === 1 ? "does" : "do"} something: ${FEWEST.panel} at least`, hud: "It shows nothing", dashboard: "It shows nothing", widget: "It has no key and shows nothing" }[what]);
    return ends("refused");
  }
  if (works.length < parts.length / 2) {
    add("full", "bad", "Most of its buttons have no key");
    return ends("refused");
  }
  if (what !== "theme") add("full", "ok");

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
  } else if (what !== "theme") add("honest", "ok");

  const mine = print(panel);
  // Twice the very same would only fill the list. One that starts from another is welcome.
  const same = others.find((one) => one.print.join() === mine.join());
  if (same) {
    add("new", "bad", same.insert ? `${{ hud: "ADD A HUD", theme: "The app" }[what] ?? "INSERT"} already has it: ${quote(same.title)}` : `${quote(same.title)} is the same ${NAMES[what].en}`);
    return ends("refused");
  }
  add("new", "ok");

  if (sentToday >= MANY) doubts.push({ en: `The same person already sent ${sentToday} ${NAMES[what].en}s today.`, fr: `La même personne a déjà envoyé ${sentToday} ${NAMES[what].fr} aujourd'hui.` });
  return ends(doubts.length ? "waiting" : "online", { what, panel, print: mine, ...about });
}
