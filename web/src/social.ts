import { PART_NAMES, type BodyPart, type InjuryTier } from "./injuries.ts";

/** SOCIAL: the party the app is in, and what each member shows (party.rs). Data only. */

/** The state's `social`: the names and the code only come from GET /api/social, which a phone cannot ask. */
export type SocialStatus = { revision: number; members: number | null };

export type MemberCard = {
  name: string;
  ship?: { class: string; name: string };
  posture?: string;
  role?: string;
  mode?: string;
  shields?: number;
  /** The shields one by one, as the game orders them. */
  faces?: (number | null)[];
  hull?: number;
  health?: number;
  food?: number;
  water?: number;
  /** The last ones the game announced: it does not always say when one is treated. */
  injuries?: { part: BodyPart; tier: InjuryTier }[];
  place?: string[];
  jump?: { phase: string; to: string | null; eta: number | null };
  mission?: { title: string; done: number | null; total: number | null };
};

export type ShareId = "ship" | "state" | "seat" | "place" | "mission";
export type Choices = { name: string | null } & Record<ShareId, boolean>;
export type Member = { id: string; card: MemberCard; seen: number };
/** A line of LATEST NEWS: `id` is a member's, or "me". */
export type NewsLine = { at: number; id: string; name: string; text: string };
export type SocialParty = { code: string; id: string; since: number; connected: boolean; members: Member[]; news: NewsLine[] };
export type Social = {
  choices: Choices;
  gameName: string | null;
  me: MemberCard | null;
  party: SocialParty | null;
  lost: string | null;
  now: number;
};

export const MAX_MEMBERS = 16;
export const MAX_NAME = 24;

export const SHARES: readonly { id: ShareId; label: string; hint: string }[] = [
  { id: "ship", label: "My ship", hint: "Its name and picture" },
  { id: "state", label: "Its state and mine", hint: "Shields, hull, my health and injuries, food and water" },
  { id: "seat", label: "My role", hint: "Pilot, gunner or on foot; SCM or NAV" },
  { id: "place", label: "Where I am", hint: "The place's name, and my quantum jump" },
  { id: "mission", label: "The mission I track", hint: "Its title, and how far it is" }
];

export function parseSocialStatus(raw: unknown): SocialStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const { revision, members } = raw as Record<string, unknown>;
  return typeof revision === "number" ? { revision, members: typeof members === "number" ? members : null } : null;
}

/** "K7QM4RXW2P" → "K7QM 4RXW 2P". */
export function codeText(code: string): string {
  return code.match(/.{1,4}/g)?.join(" ") ?? "";
}

/** "PILOT · SCM", "GUNNER"; nothing on foot, which the card says in large. */
export function seatText(card: MemberCard): string {
  const roles: Record<string, string> = { pilot: "PILOT", gunner: "GUNNER", crew: "CREW" };
  return [roles[card.role ?? ""], card.mode].filter(Boolean).join(" · ");
}

const MAKERS: Record<string, string> = {
  AEGS: "Aegis Dynamics", ANVL: "Anvil Aerospace", ARGO: "ARGO Astronautics", BANU: "Banu", CNOU: "Consolidated Outland",
  CRUS: "Crusader Industries", DRAK: "Drake Interplanetary", ESPR: "Esperia", GAMA: "Gatac Manufacture", GRIN: "Greycat Industrial",
  KRIG: "Kruger Intergalactic", MISC: "MISC", MRAI: "Mirai", ORIG: "Origin Jumpworks", RSI: "Roberts Space Industries",
  TMBL: "Tumbril", VNCL: "Vanduul", XIAN: "Aopoa", XNAA: "Aopoa"
};

/** The maker the class starts with; "" for one we do not know. */
export function makerName(shipClass: string): string {
  return MAKERS[shipClass.split("_")[0].toUpperCase()] ?? "";
}

export type Tone = "good" | "caution" | "danger";
export type Level = { label: string; value: number; tone: Tone };

const toneOf = (value: number, caution: number, danger: number): Tone => (value < danger ? "danger" : value < caution ? "caution" : "good");
const level = (label: string, value: number | undefined, caution = 60, danger = 30): Level[] =>
  value === undefined ? [] : [{ label, value, tone: toneOf(value, caution, danger) }];
// Under the same limits as in VITALS.
const needs = (card: MemberCard): Level[] => [...level("FOOD", card.food, 30, 15), ...level("WATER", card.water, 30, 15)];

/** The card's bars. In a ship, food and water only show once they are low. */
export function levels(card: MemberCard): Level[] {
  const onFoot = card.posture === "foot" || card.posture === "eva";
  return [
    ...level("SHIELDS", card.shields),
    ...level("HULL", card.hull),
    ...level("HEALTH", card.health),
    ...needs(card).filter((need) => onFoot || need.tone !== "good")
  ];
}

/** What the others should know first. Shields go down and come back: only when nearly gone, and not in NAV, where they are off. */
export function problemOf(card: MemberCard): Level | null {
  const shields = card.mode === "NAV" ? [] : level("SHIELDS", card.shields, 30, 0);
  const all = [...level("HULL", card.hull), ...level("HEALTH", card.health), ...shields, ...needs(card)];
  return all.find(({ tone }) => tone === "danger") ?? all.find(({ tone }) => tone === "caution") ?? null;
}

/** "Right leg T1 · Left arm T3": the worst first, with the medical bed each needs. */
export function hurtText(injuries: NonNullable<MemberCard["injuries"]>): string {
  const name = (part: BodyPart) => PART_NAMES[part][0] + PART_NAMES[part].slice(1).toLowerCase();
  return [...injuries].sort((a, b) => a.tier - b.tier).map(({ part, tier }) => `${name(part)} T${tier}`).join(" · ");
}

function secondsText(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

/** The jump under way; the time left goes on between two cards. */
export function jumpView(card: MemberCard, seen: number, now: number): { text: string; left: string } | null {
  const { jump } = card;
  if (!jump || (jump.phase !== "aligning" && jump.phase !== "traveling")) return null;
  const to = jump.to ? ` to ${jump.to}` : "";
  if (jump.phase === "aligning") return { text: `Ready to jump${to}`, left: "" };
  return { text: `Jumping${to}`, left: jump.eta === null ? "" : secondsText(Math.max(0, jump.eta - (now - seen) / 1000)) };
}

/** How many of the others track the player's own mission. */
export function onMyMission(me: MemberCard | null, members: readonly Member[]): number {
  const title = me?.mission?.title;
  return title ? members.filter(({ card }) => card.mission?.title === title).length : 0;
}

/** A card comes every 30 s at least: past a minute, something is wrong there. */
export function silentText(seen: number, now: number): string | null {
  const minutes = Math.floor((now - seen) / 60_000);
  return minutes < 1 ? null : `NO NEWS FOR ${minutes} MIN`;
}

/** "14:05", on this PC's clock. */
export function clockText(at: number): string {
  const time = new Date(at);
  return `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
}

export function togetherText(since: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - since) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

const COLOURS = [
  "#8fc3e8", "#c0a4e8", "#ee9b7a", "#a8e0b2", "#e8a4c4", "#e8d47a", "#7ad9cf", "#b9c46a",
  "#f0b8a0", "#9aa8f0", "#d99ae0", "#74c98f", "#d8b27a", "#9fd0b8", "#e07f8f", "#b8bccb"
];
export const MY_COLOUR = "#f0d7a2";

/** A colour each, which a member mostly keeps when others come and go. */
export function memberColours(ids: readonly string[]): Record<string, string> {
  const free = [...COLOURS];
  const found: Record<string, string> = {};
  for (const id of ids) {
    const start = [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7) % COLOURS.length;
    const wanted = COLOURS.map((_, step) => COLOURS[(start + step) % COLOURS.length]).find((colour) => free.includes(colour));
    found[id] = wanted ?? COLOURS[start];
    if (wanted) free.splice(free.indexOf(wanted), 1);
  }
  return found;
}
