/** The panel gallery (COCKPIT → GALLERY): panels made by players, from our server through the app (gallery.rs). Data only. */
import {
  frozenPlaces, gameActionLabel, gridOf, keyText, pageLayout, pressText, type BoundKey, type CockpitButton, type CockpitPanel
} from "./cockpit.ts";

export type Kind = "FLYING" | "COMBAT" | "HAULING" | "MINING & SALVAGE" | "PHONE";
/** Same order as `KINDS` in gallery.rs. */
export const KINDS: readonly Kind[] = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "PHONE"];
export const MAX_ABOUT = 140;
export const MAX_BY = 24;
export const MAX_AT_ONCE = 12;

export type RiskId = "eject" | "destruct";
export type SharedPanel = {
  id: string; title: string; by: string; kind: Kind; about: string; at: number; added: number; risks: RiskId[];
  /** How many times its maker changed it. */
  version: number;
  /** Made by us. */
  ours: boolean;
};
export type SentStatus = "online" | "waiting" | "refused" | "hidden" | "gone";
/** What was sent from this PC. The server says the rest: all null when it did not. */
export type Sent = {
  id: string; title: string;
  /** The one in the cockpit it was made from. */
  panel: string | null;
  status: SentStatus | null; reason: ReasonId | null; kind: Kind | null; about: string | null; by: string | null;
};
export type GalleryList = {
  open: boolean;
  sends: boolean;
  panels: SharedPanel[];
  mine: Sent[];
  /** The gallery's panels added here, with their identifier in the cockpit. */
  added: Record<string, string>;
  /** The last version the player took of each, or chose not to. */
  versions: Record<string, number>;
  /** What this player said of a panel, for themselves only. */
  marks: Record<string, Mark>;
};
/** Same as `MARKS` in gallery.rs: a panel is never both. */
export const MARKS = ["favourite", "hidden"] as const;
export type Mark = (typeof MARKS)[number];

export const SENT_STATUS: Record<SentStatus, { text: string; tone: "ok" | "maybe" | "bad" | "quiet" }> = {
  online: { text: "IN THE GALLERY", tone: "ok" },
  waiting: { text: "ONE OF US WILL LOOK AT IT", tone: "maybe" },
  refused: { text: "NOT ACCEPTED", tone: "bad" },
  hidden: { text: "HIDDEN: PLAYERS REPORTED IT, WE WILL LOOK AT IT", tone: "maybe" },
  gone: { text: "NOT THERE ANY MORE", tone: "quiet" }
};

/** Why a panel was not accepted, for its maker. Same as `REASONS` in gallery.rs. */
export const REASONS = {
  words: "A word in it is insulting or shocking.",
  honest: "A button does not do what it says.",
  broken: "It is empty, broken or hard to read.",
  personal: "It shows someone's name or address.",
  other: "It does not fit the gallery."
} as const;
export type ReasonId = keyof typeof REASONS;

/** What a player can say is wrong with a panel. */
export const REPORTS: readonly { id: string; text: string }[] = [
  { id: "words", text: "It is insulting or shocking" },
  { id: "honest", text: "Its buttons do not do what they say" },
  { id: "broken", text: "It is empty or broken" }
];

// --- the list ----------------------------------------------------------------------------------

export type Sort = "MOST ADDED" | "NEWEST";

export type Maker = Pick<SharedPanel, "by" | "ours">;
/** Two players may use the same name: it is only what they typed. Ours is ours alone. */
const sameMaker = (one: Maker, other: Maker) => one.ours === other.ours && one.by.toLowerCase() === other.by.toLowerCase();

/** Panels of the cockpit (`inCockpit`) their maker changed since; not those the player hid. */
export const newerPanels = (list: Pick<GalleryList, "panels" | "versions" | "marks">, inCockpit: ReadonlySet<string>): Set<string> =>
  new Set(list.panels.filter((one) => inCockpit.has(one.id) && one.version > (list.versions[one.id] ?? 0) && list.marks[one.id] !== "hidden").map((one) => one.id));

/** `only`: the favourites, what the player hid, or those with a `newer` version; without it, everything they did not hide. */
export function shownPanels(panels: readonly SharedPanel[], { kind, find, sort, marks = {}, only = null, newer = new Set(), maker = null }: {
  kind: Kind | "ALL"; find: string; sort: Sort; marks?: Record<string, Mark>; only?: Mark | "newer" | null; newer?: ReadonlySet<string>; maker?: Maker | null;
}): SharedPanel[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const found = panels.filter((one) => {
    const text = `${one.title} ${one.by} ${one.about}`.toLowerCase();
    const mark = marks[one.id];
    return (only === "newer" ? newer.has(one.id) : only ? mark === only : mark !== "hidden") && (!maker || sameMaker(one, maker)) && (kind === "ALL" || one.kind === kind) && words.every((word) => text.includes(word));
  });
  return found.sort((a, b) => (sort === "NEWEST" ? b.at - a.at : b.added - a.added || b.at - a.at));
}

export function whenText(at: number, now: number): string {
  const days = Math.floor((now - at) / 86_400_000);
  if (days < 1) return "TODAY";
  if (days < 2) return "YESTERDAY";
  if (days < 60) return `${days} DAYS AGO`;
  return `${Math.floor(days / 30)} MONTHS AGO`;
}

/** Nothing is said of a panel nobody added yet. */
export const newsText = (one: Pick<SharedPanel, "added" | "at">, now: number) =>
  [one.added > 0 ? `ADDED ${countText(one.added, "TIME")}` : "", whenText(one.at, now)].filter(Boolean).join(" · ");
export const countText = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "S"}`;
export const makerText = (one: Pick<SharedPanel, "by">) => one.by || "ANONYMOUS";

// --- what a panel presses ----------------------------------------------------------------------

/** Same rules as the server's robot (gallery/src/robot.mjs), whatever name the button has. */
const RISKS: { id: RiskId; name: string; key: (key: BoundKey) => boolean; action: RegExp }[] = [
  { id: "eject", name: "EJECT", key: (key) => key.code === "KeyY" && key.alt, action: /eject/i },
  { id: "destruct", name: "SELF-DESTRUCT", key: (key) => key.code === "Backspace", action: /self_?destruct/i }
];
export const RISK_TAGS: Record<RiskId, string> = { eject: "HAS EJECT", destruct: "HAS SELF-DESTRUCT" };
export const RISK_TITLES: Record<RiskId, string> = { eject: "This panel can eject you", destruct: "This panel can destroy your ship" };

export type Press = { name: string; does: string; risk: RiskId | null; covered: boolean };

function pressOf(button: CockpitButton, name: string, key: BoundKey | null, action: string | null | undefined, does: string): Press {
  const risk = RISKS.find((one) => (key && one.key(key)) || (action && one.action.test(action)))?.id ?? null;
  return { name, does, risk, covered: button.type === "guarded" };
}

const doesText = (key: BoundKey | null, action: string | null | undefined) =>
  [action ? `GAME: ${gameActionLabel(action)}` : "", key ? keyText(key) : ""].filter(Boolean).join(" · ");

/** Everything a panel can press; what costs a ship or a life comes first. */
export function pressesOf(panel: CockpitPanel): Press[] {
  const all = panel.buttons.flatMap((button) => {
    const steps = button.press === "sequence" ? button.steps.map((step, index) => pressOf(button, `${button.label} · ${index + 1}`, step.key, null, doesText(step.key, null))) : [];
    const own = button.press !== "sequence" && (button.key || button.gameAction)
      ? [pressOf(button, button.label, button.key, button.gameAction, button.gameAction ? doesText(button.key, button.gameAction) : pressText(button, null))]
      : [];
    const zones = (button.actions ?? []).filter((zone) => zone.key || zone.gameAction)
      .map((zone) => pressOf(button, `${button.label} · ${zone.label || zone.id.toUpperCase()}`, zone.key, zone.gameAction, doesText(zone.key, zone.gameAction)));
    return [...steps, ...own, ...zones];
  });
  return [...all.filter((one) => one.risk), ...all.filter((one) => !one.risk)];
}

export function riskText(press: Press): string {
  const name = RISKS.find((one) => one.id === press.risk)?.name ?? "";
  return `Its button “${press.name}” presses ${press.does}: ${name} in the game.${press.covered ? " It is under a cover." : ""}`;
}

/** What `next` presses that `mine` does not, and the other way round, by the names of the buttons. */
export function changesOf(mine: CockpitPanel, next: CockpitPanel): { name: string; was: string | null; now: string | null }[] {
  const read = (panel: CockpitPanel) => {
    const found = new Map<string, string[]>();
    for (const one of pressesOf(panel)) found.set(one.name, [...(found.get(one.name) ?? []), one.does]);
    return new Map([...found].map(([name, all]) => [name, all.sort().join(", ")]));
  };
  const [before, after] = [read(mine), read(next)];
  return [...new Set([...after.keys(), ...before.keys()])].map((name) => ({ name, was: before.get(name) ?? null, now: after.get(name) ?? null })).filter((one) => one.was !== one.now);
}

/** `next` in the place of `mine`: the player's own SHOW WHEN stays, unless `next` has its own. */
export function inPlaceOf(mine: CockpitPanel, next: CockpitPanel): CockpitPanel {
  const rules = next.pageShow?.some(Boolean) ? next.pageShow : (mine.pageShow ?? []).slice(0, pageLayout(next.buttons, gridOf(next)).length);
  return { ...next, id: mine.id, pageShow: rules.slice(0, rules.findLastIndex(Boolean) + 1) };
}

// --- a panel to share ----------------------------------------------------------------------------

/**
 * The panel as it is shared: every widget at the place it is seen, without the player's pictures nor the hidden
 * layers. `left`: what was taken out, in words.
 */
export function forGallery(panel: CockpitPanel): { panel: CockpitPanel; left: string[] } {
  const made: CockpitPanel = JSON.parse(JSON.stringify(panel));
  const places = frozenPlaces(made.buttons, gridOf(made));
  let pictures = 0;
  const hidden = made.buttons.filter((button) => button.hidden).length;
  made.buttons = made.buttons.filter((button) => !button.hidden);
  for (const button of made.buttons) {
    button.pos = places.get(button.id) ?? button.pos;
    for (const state of [button.look?.idle, button.look?.active]) {
      if (!state?.background?.image) continue;
      state.background.image = null;
      pictures += 1;
    }
  }
  // A PICTURE without its picture is an empty frame.
  made.buttons = made.buttons.filter((button) => button.decor !== "image");
  return { panel: made, left: [pictures && countText(pictures, "picture").toLowerCase(), hidden && `${hidden} hidden ${hidden === 1 ? "widget" : "widgets"}`].filter((text) => typeof text === "string") };
}

// --- the robot's answer ----------------------------------------------------------------------------

export type Check = { id: string; state: "ok" | "doubt" | "bad" | "skipped"; note: string | null };
export type Answer = { answer: "online" | "waiting" | "refused"; checks: Check[]; id: string | null };

/** In the order of the robot's work. */
export const CHECKS: readonly { id: string; text: string }[] = [
  { id: "panel", text: "Only a panel: no program, no link, no hidden file" },
  { id: "keys", text: "Every key is one of the game's" },
  { id: "full", text: "Not empty, not broken" },
  { id: "words", text: "No insult in its names" },
  { id: "honest", text: "Its buttons do what they say" },
  { id: "new", text: "Not in the gallery already" }
];

export const ANSWERS: Record<Answer["answer"], { tone: "signal" | "warning" | "error"; title: string; text: string }> = {
  online: { tone: "signal", title: "It is in the gallery", text: "Every player can see it now. You can take it back whenever you want, from this PC." },
  waiting: { tone: "warning", title: "One of us will look at it first", text: "Something is not clear, so it waits. You will see the answer in SHARE MINE." },
  refused: { tone: "error", title: "Not accepted", text: "Change what is marked here, then send it again." }
};

/** The same, for a new version of a panel already sent; a refusal changes nothing in the gallery. */
export const UPDATED: Record<Answer["answer"], { title: string; text: string }> = {
  online: { title: "The new version is in the gallery", text: "It keeps its place and how many times it was added. Players who added the old one keep it as it was." },
  waiting: { title: "One of us will look at it first", text: "The panel is out of the gallery until we answer. You will see the answer in SHARE MINE." },
  refused: { title: "New version not accepted", text: "What you sent before did not change. Change what is marked here, then send it again." }
};

export function parseAnswer(raw: unknown): Answer | null {
  const { answer, checks, id } = (raw ?? {}) as Record<string, unknown>;
  if (answer !== "online" && answer !== "waiting" && answer !== "refused") return null;
  const said = Array.isArray(checks) ? (checks as Record<string, unknown>[]) : [];
  const states = ["ok", "doubt", "bad", "skipped"];
  return {
    answer,
    id: typeof id === "string" ? id : null,
    checks: CHECKS.map((check) => {
      const found = said.find((one) => one?.id === check.id);
      const state = states.includes(found?.state as string) ? (found?.state as Check["state"]) : "skipped";
      return { id: check.id, state, note: typeof found?.note === "string" ? found.note : null };
    })
  };
}

export const checkText = (check: Check) => check.note ?? { ok: "OK", doubt: "NOT SURE", bad: "NO", skipped: "NOT CHECKED" }[check.state];
