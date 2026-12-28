import type { Shape, What } from "./gallery";

/** The words of the owner's page of the gallery (`OwnerPage.svelte`), in the two languages they can choose. */
const en = {
  queue: "TO ANSWER",
  gallery: "IN THE GALLERY",
  out: "TAKEN OUT",
  history: "HISTORY",
  settings: "SETTINGS",
  running: "Everything is running",
  sendsOff: "Sends are stopped",
  allOff: "The gallery is stopped",
  whats: {
    panel: "COCKPIT PANEL",
    hud: "HUD",
    dashboard: "DASHBOARD",
    widget: "WIDGET",
    theme: "THEME"
  },
  all: "ALL",
  many: {
    panel: "PANELS",
    hud: "HUDS",
    dashboard: "DASHBOARDS",
    widget: "WIDGETS",
    theme: "THEMES"
  },
  by: "by",
  nobody: "anonymous",
  ours: "★ Citizen Telemetry",
  states: {
    waiting: "Hidden, it waits for you",
    hidden: "Hidden after reports",
    online: "In the gallery",
    refused: "Refused",
    gone: "Taken out"
  },
  doubt: "WHY THE ROBOT ASKS YOU",
  reports: "WHY PLAYERS REPORT IT",
  told: "WHAT YOU TOLD ITS MAKER",
  accept: "ACCEPT",
  keep: "KEEP IT",
  back: "PUT BACK IN THE GALLERY",
  refuse: "REFUSE…",
  remove: "TAKE OUT…",
  erase: "DELETE…",
  reason: "Why? Its maker reads it in SHARE MINE.",
  none: "Without a reason",
  cancel: "CANCEL",
  sure: "DELETE FOR GOOD",
  sureWhat: "It can never be put back, nor sent again as it is.",
  reasons: {
    words: "A word is insulting or shocking",
    honest: "It does not do what it says",
    broken: "It is empty, broken or hard to read",
    personal: "It shows someone's name or address",
    other: "It does not fit the gallery"
  },
  presses: "WHAT IT PRESSES",
  nothing: "✓ It presses nothing.",
  shows: "When it shows",
  showsWhen: {
    always: "All the time",
    ship: "In a ship",
    foot: "On foot",
    value: "During a jump",
    other: "When a value of the game says so"
  },
  size: "Size",
  facts: "ABOUT IT",
  text: "Its text",
  maker: "Its maker",
  kind: "Kind",
  sent: "Sent",
  added: "Added",
  never: "not added yet",
  times: (n: number) => (!n ? "not yet" : n === 1 ? "once" : `${n} times`),
  version: "Version",
  others: (n: number) => `see the ${n} of this name`,
  checks: "WHAT THE ROBOT CHECKED",
  check: {
    panel: "No program, no link, no hidden file",
    keys: "Every key is one of the game's",
    full: "Not empty, not broken",
    words: "No insult in its names",
    honest: "Its names say what it presses",
    read: "Everything can be read",
    danger: "A danger cannot be missed",
    new: "Not in the app nor the gallery already"
  },
  now: "THE NEW ONE",
  before: "WHAT YOU REFUSED",
  find: "Find a name or a player",
  newest: "NEWEST",
  most: "MOST ADDED",
  clear: "Nothing waits for you",
  clearWhat: "The robot takes care of the rest. Discord tells you when it needs you.",
  undo: "UNDO",
  did: {
    yes: "is in the gallery.",
    no: "is refused.",
    gone: "is taken out.",
    delete: "is deleted for good.",
    back: "is back in the gallery.",
    keep: "stays in the gallery."
  },
  reads: "Its maker reads:",
  outWhat: "Players do not see them any more. Those who had already added one keep it.",
  empty: "Nothing here.",
  list: "← THE LIST",
  nums: ["sent today", "accepted by the robot", "refused by the robot", "asked you"],
  who: {
    you: "YOU",
    robot: "ROBOT",
    players: "PLAYERS"
  },
  kept: "Kept 30 days, never with who sent it.",
  open: "OPEN",
  more: "SHOW MORE",
  game: "game",
  sends: "THE SENDS",
  sendsWhat: "Stopped: nobody can send anything, but the gallery can still be seen.",
  whole: "THE WHOLE GALLERY",
  wholeWhat: "Stopped: nobody sees or sends anything. For a serious problem.",
  stop: "STOP",
  start: "START AGAIN",
  on: "Running",
  off: "Stopped",
  lang: "LANGUAGE",
  langWhat: "Of this page and of the Discord messages.",
  address: "THIS PAGE'S ADDRESS",
  addressWhat: "Whoever has it can use this page. If someone else saw it, change it: the new one comes on Discord, and this one stops working.",
  move: "CHANGE THE ADDRESS",
  moved: "Done: look on Discord.",
  minutes: "In the players' app, the list may take a minute or two to change.",
  title: "VALIDATION",
  pageN: "PAGE",
  reported: (n: number) => `Reported ${n === 1 ? "once" : `${n} times`}`,
  risk: {
    eject: "EJECT",
    destruct: "SELF-DESTRUCT"
  },
  log: {
    online: "accepted",
    waiting: "asks you",
    refused: "refused",
    update: "new version, accepted",
    reported: "reported",
    yes: "accepted",
    no: "refused",
    gone: "taken out",
    back: "put back",
    keep: "kept",
    delete: "deleted for good",
    "sends-off": "The sends are stopped",
    "sends-on": "The sends run again",
    "gallery-off": "The gallery is stopped",
    "gallery-on": "The gallery runs again"
  },
  errors: {
    address: "This address is not the right one any more: the last one is on Discord.",
    "not-found": "It is not there any more: its maker took it back or changed it.",
    discord: "Discord does not answer: the address did not change.",
    other: "It did not work. Try again."
  },
  loading: "Loading…",
  yesterday: "yesterday",
  moment: "just now"
};

export type OwnerTexts = typeof en;
const fr: OwnerTexts = {
  queue: "À RÉPONDRE",
  gallery: "DANS LA GALERIE",
  out: "RETIRÉS",
  history: "HISTORIQUE",
  settings: "RÉGLAGES",
  running: "Tout est en marche",
  sendsOff: "Envois coupés",
  allOff: "Galerie coupée",
  whats: {
    panel: "PANNEAU DE COCKPIT",
    hud: "HUD",
    dashboard: "DASHBOARD",
    widget: "WIDGET",
    theme: "THÈME"
  },
  all: "TOUT",
  many: {
    panel: "PANNEAUX",
    hud: "HUDS",
    dashboard: "DASHBOARDS",
    widget: "WIDGETS",
    theme: "THÈMES"
  },
  by: "par",
  nobody: "anonyme",
  ours: "★ Citizen Telemetry",
  states: {
    waiting: "Caché, il t'attend",
    hidden: "Caché après des signalements",
    online: "Dans la galerie",
    refused: "Refusé",
    gone: "Retiré"
  },
  doubt: "POURQUOI LE ROBOT TE DEMANDE",
  reports: "POURQUOI DES JOUEURS LE SIGNALENT",
  told: "CE QUE TU AS DIT À SON AUTEUR",
  accept: "ACCEPTER",
  keep: "LE GARDER",
  back: "REMETTRE DANS LA GALERIE",
  refuse: "REFUSER…",
  remove: "RETIRER…",
  erase: "SUPPRIMER…",
  reason: "Pourquoi ? Son auteur le lit dans SHARE MINE.",
  none: "Sans raison",
  cancel: "ANNULER",
  sure: "SUPPRIMER POUR TOUJOURS",
  sureWhat: "Impossible de le remettre ensuite, ni de le renvoyer tel quel.",
  reasons: {
    words: "Un mot est insultant ou choquant",
    honest: "Il ne fait pas ce qu'il dit",
    broken: "Il est vide, cassé ou illisible",
    personal: "Il montre le nom ou l'adresse de quelqu'un",
    other: "Il n'a pas sa place dans la galerie"
  },
  presses: "SUR QUOI IL APPUIE",
  nothing: "✓ Il n'appuie sur rien.",
  shows: "S'affiche",
  showsWhen: {
    always: "Tout le temps",
    ship: "Dans un vaisseau",
    foot: "À pied",
    value: "Pendant un saut",
    other: "Selon une valeur du jeu"
  },
  size: "Taille",
  facts: "À SON SUJET",
  text: "Son texte",
  maker: "Son auteur",
  kind: "Sorte",
  sent: "Envoyé",
  added: "Ajouté",
  never: "pas encore ajouté",
  times: (n: number) => (!n ? "pas encore" : `${n} fois`),
  version: "Version",
  others: (n: number) => `voir les ${n} de ce nom`,
  checks: "CE QUE LE ROBOT A VÉRIFIÉ",
  check: {
    panel: "Pas de programme, de lien ni de fichier caché",
    keys: "Toutes les touches sont celles du jeu",
    full: "Ni vide, ni cassé",
    words: "Pas d'insulte dans ses noms",
    honest: "Ses noms disent sur quoi il appuie",
    read: "Tout se lit",
    danger: "Un danger se voit",
    new: "Pas déjà dans l'app ni dans la galerie"
  },
  now: "LE NOUVEAU",
  before: "CELUI QUE TU AS REFUSÉ",
  find: "Chercher un nom ou un joueur",
  newest: "LES DERNIERS",
  most: "LES PLUS AJOUTÉS",
  clear: "Rien ne t'attend",
  clearWhat: "Le robot s'occupe du reste. Discord te prévient quand il a besoin de toi.",
  undo: "ANNULER",
  did: {
    yes: "est dans la galerie.",
    no: "est refusé.",
    gone: "est retiré.",
    delete: "est supprimé pour toujours.",
    back: "est de nouveau dans la galerie.",
    keep: "reste dans la galerie."
  },
  reads: "Son auteur lit :",
  outWhat: "Les joueurs ne les voient plus. Ceux qui en avaient déjà ajouté un le gardent.",
  empty: "Rien ici.",
  list: "← LA LISTE",
  nums: ["envoyés aujourd'hui", "acceptés par le robot", "refusés par le robot", "pour toi"],
  who: {
    you: "TOI",
    robot: "ROBOT",
    players: "JOUEURS"
  },
  kept: "Gardé 30 jours, jamais avec qui l'a envoyé.",
  open: "OUVRIR",
  more: "EN VOIR PLUS",
  game: "jeu",
  sends: "LES ENVOIS",
  sendsWhat: "Coupés : plus personne ne peut rien envoyer, mais on voit encore la galerie.",
  whole: "TOUTE LA GALERIE",
  wholeWhat: "Coupée : plus personne ne voit ni n'envoie rien. Pour un problème grave.",
  stop: "COUPER",
  start: "REMETTRE EN MARCHE",
  on: "En marche",
  off: "Coupé",
  lang: "LANGUE",
  langWhat: "De cette page et des messages Discord.",
  address: "L'ADRESSE DE CETTE PAGE",
  addressWhat: "Qui l'a peut se servir de cette page. Si quelqu'un d'autre l'a vue, change-la : la nouvelle arrive sur Discord, et celle-ci ne marche plus.",
  move: "CHANGER L'ADRESSE",
  moved: "C'est fait : regarde sur Discord.",
  minutes: "Dans l'app des joueurs, la liste peut mettre une ou deux minutes à changer.",
  title: "VALIDATION",
  pageN: "PAGE",
  reported: (n: number) => `Signalé ${n} fois`,
  risk: {
    eject: "ÉJECTE",
    destruct: "AUTODESTRUCTION"
  },
  log: {
    online: "accepté",
    waiting: "te demande",
    refused: "refusé",
    update: "nouvelle version, acceptée",
    reported: "signalé",
    yes: "accepté",
    no: "refusé",
    gone: "retiré",
    back: "remis",
    keep: "gardé",
    delete: "supprimé pour toujours",
    "sends-off": "Les envois sont coupés",
    "sends-on": "Les envois sont remis en marche",
    "gallery-off": "La galerie est coupée",
    "gallery-on": "La galerie est remise en marche"
  },
  errors: {
    address: "Cette adresse n'est plus la bonne : la dernière est sur Discord.",
    "not-found": "Il n'est plus là : son auteur l'a repris ou l'a changé.",
    discord: "Discord ne répond pas : l'adresse n'a pas changé.",
    other: "Ça n'a pas marché. Réessaie."
  },
  loading: "Chargement…",
  yesterday: "hier",
  moment: "à l'instant"
};

export const OWNER_TEXTS = { en, fr };
export type OwnerLang = keyof typeof OWNER_TEXTS;
/** What the server says in both. */
export type Both = Record<OwnerLang, string>;

/** One line of the lists, as the server gives it (`desk` in `gallery/src/store.mjs`). */
export interface OwnerItem {
  id: string; title: string; by: string | null; kind: string; about: string | null; what: What; status: "waiting" | "hidden" | "online" | "refused" | "gone";
  ours: boolean; risks: string[]; at: number; added: number; version: number; reason: keyof OwnerTexts["reasons"] | null; before: boolean; why: Both[] | null; reported: boolean; reports: number;
}
export interface OwnerLine {
  at: number; who: "robot" | "players" | "you"; did: string; id: string | null; title: string; why: Both[];
}
export interface OwnerData {
  open: boolean; sends: boolean; lang: OwnerLang; undo: string | null; items: OwnerItem[]; log: OwnerLine[];
}

/** One of them whole (`one` there). */
export interface OwnerWhole {
  panel: Shape; before: Shape | null; keys: { name: string; key: string | null; action: string | null; risk: Both | null }[]; checks: { id: keyof OwnerTexts["check"]; state: string }[];
}

export const waits = (one: OwnerItem) => one.why !== null;
export const isOut = (one: OwnerItem) => (one.status === "refused" || one.status === "gone") && !waits(one);
/** The one to open after an answer: the next in the list as it was, else the first that still waits. */
export function nextOf(before: readonly OwnerItem[], after: readonly OwnerItem[], id: string): string | null {
  const left = after.filter(waits);
  const later = before.slice(before.findIndex((one) => one.id === id) + 1).find((one) => left.some((other) => other.id === one.id));
  return (later ?? left[0])?.id ?? null;
}

const UNITS = [["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000]] as const;
export function ago(at: number, now: number, lang: OwnerLang): string {
  const [unit, size] = UNITS.find(([, ms]) => now - at >= ms) ?? [];
  return unit ? new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(-Math.floor((now - at) / size), unit) : OWNER_TEXTS[lang].moment;
}
/** The hour today, "yesterday 21:14", then the date. */
export function moment(at: number, now: number, lang: OwnerLang): string {
  const date = new Date(at), start = new Date(now).setHours(0, 0, 0, 0);
  const hour = date.toLocaleTimeString(lang === "fr" ? "fr-FR" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  if (at >= start) return hour;
  const eve = new Date(start);
  eve.setDate(eve.getDate() - 1);
  return `${at >= eve.getTime() ? OWNER_TEXTS[lang].yesterday : date.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "short" })} ${hour}`;
}
/** What the robot did since midnight here: sent, accepted, refused, asked. */
export function today(log: readonly OwnerLine[], now: number): number[] {
  const start = new Date(now).setHours(0, 0, 0, 0);
  const did = log.filter((one) => one.who === "robot" && one.at >= start).map((one) => one.did);
  const count = (...kinds: string[]) => did.filter((one) => kinds.includes(one)).length;
  return [did.length, count("online", "update"), count("refused"), count("waiting")];
}
