/** The GALLERY: cockpit panels, HUDs, dashboards, widgets and app themes, ours (ours.ts) and the players', from our server through the app (gallery.rs). Data only. */
import {
  fromTemplate, frozenPlaces, gameActionLabel, gridOf, keyText, pageLayout, pressText, type BoundKey, type CockpitButton, type CockpitPanel
} from "./cockpit.ts";
import type { Dashboard, DashboardSetup } from "./dashboards.ts";
import { READY } from "./dashboards/ready.ts";
import { freshId, showText, type Hud, type HudShow } from "./huds.ts";
import { templateFrom, type UserTemplate } from "./templates.ts";
import { isLight, type Look, type MadeTheme } from "./themeShapes.ts";

export const WHATS = ["panel", "hud", "dashboard", "widget", "theme"] as const;
export type What = (typeof WHATS)[number];
/**
 * All travel in the shape of a panel (gallery/src/panel.mjs), so that everything here works for them: a HUD is one page
 * of the fine grid with its window in `hud`; a dashboard is such a page too, with what it is for, its theme and what is
 * behind it in `dash`; a widget is alone on its page, with its `size` in cells of the 8×5 grid;
 * a theme has no widget, but its colours and choices in `look`.
 */
export type Shape = CockpitPanel & {
  hud?: Pick<Hud, "width" | "height" | "background" | "opacity" | "show">; dash?: Omit<DashboardSetup, "auto">; size?: { w: number; h: number }; look?: Look;
};
export const whatOf = (shape: Pick<Shape, "hud" | "dash" | "size" | "look">): What =>
  shape.look ? "theme" : shape.dash ? "dashboard" : shape.hud ? "hud" : shape.size ? "widget" : "panel";

/** Same order as `PANEL_KINDS`, `HUD_KINDS`, `DASHBOARD_KINDS`, `WIDGET_KINDS` and `THEME_KINDS` in gallery.rs. */
export const KINDS = {
  panel: ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "PHONE"],
  hud: ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "ON FOOT"],
  dashboard: ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "ON FOOT"],
  widget: ["BUTTONS", "SWITCHES", "SCREENS", "DASHBOARD", "DECOR"],
  theme: ["DARK", "LIGHT"]
} as const;
export type Kind = (typeof KINDS)[What][number];

/** What each is called on the screens. */
export const WORDS: Record<What, { one: string; many: string; a: string; mine: string; added: string; add: string }> = {
  panel: { one: "PANEL", many: "COCKPIT PANELS", a: "A COCKPIT PANEL", mine: "MY PANEL", added: "✓ IN YOUR COCKPIT", add: "ADD TO MY COCKPIT" },
  hud: { one: "HUD", many: "HUDS", a: "A HUD", mine: "MY HUD", added: "✓ IN YOUR HUDS", add: "ADD TO MY HUDS" },
  dashboard: { one: "DASHBOARD", many: "DASHBOARDS", a: "A DASHBOARD", mine: "MY DASHBOARD", added: "✓ IN YOUR DASHBOARDS", add: "ADD TO MY DASHBOARDS" },
  widget: { one: "WIDGET", many: "WIDGETS", a: "A WIDGET", mine: "MY TEMPLATE", added: "✓ IN YOUR TEMPLATES", add: "ADD TO MY TEMPLATES" },
  theme: { one: "THEME", many: "THEMES", a: "A THEME", mine: "MY THEME", added: "✓ IN YOUR THEMES", add: "ADD TO MY THEMES" }
};
/** The same in the middle of a sentence. */
export const NAMES: Record<What, string> = { panel: "panel", hud: "HUD", dashboard: "dashboard", widget: "widget", theme: "theme" };
export const MAX_ABOUT = 140;
export const MAX_BY = 24;
export const MAX_AT_ONCE = 12;

export type RiskId = "eject" | "destruct";
export type SharedPanel = {
  id: string; what: What; title: string; by: string; kind: Kind; about: string; at: number; added: number; risks: RiskId[];
  /** How many times its maker changed it. */
  version: number;
  /** Made by us. */
  ours: boolean;
};
export type SentStatus = "online" | "waiting" | "refused" | "hidden" | "gone";
/** What was sent from this PC. The server says the rest: all null when it did not. */
export type Sent = {
  id: string; what: What; title: string;
  /** The player's own it was made from. */
  panel: string | null;
  status: SentStatus | null; reason: ReasonId | null; kind: Kind | null; about: string | null; by: string | null;
  /** Null when the gallery does not answer. */
  at: number | null; added: number | null; version: number | null;
  /** In the player's account; sent from this PC, which can change it without one. */
  tied: boolean; here: boolean;
};
export type GalleryList = {
  open: boolean;
  sends: boolean;
  panels: SharedPanel[];
  mine: Sent[];
  /** What was added here from the gallery, with its identifier among the player's own. */
  added: Record<string, string>;
  /** The last version the player took of each, or chose not to. */
  versions: Record<string, number>;
  /** What this player said of a panel, for themselves only. */
  marks: Record<string, Mark>;
};
/**
 * The cockpit's panels for the gallery, wherever it is open (CockpitTab gives it): they may be in the editor, with changes not
 * saved yet. HUDs and templates are only in the app's files: GalleryView reads and writes them itself.
 */
export type PanelShelf = {
  readonly panels: CockpitPanel[];
  /** What is added is kept by DONE. */
  readonly editing: boolean;
  readonly busy: boolean;
  /** The new panel's identifier in the cockpit, or why it was not added. */
  add: (panel: CockpitPanel) => Promise<{ id: string } | { error: string }>;
  /** The new version in the place of theirs, which was saved in `file` first; `old` goes back with `put`. */
  replace: (id: string, panel: CockpitPanel) => Promise<{ old: CockpitPanel; file: string } | { error: string }>;
  put: (panel: CockpitPanel) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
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
  honest: "It does not do what it says.",
  broken: "It is empty, broken or hard to read.",
  personal: "It shows someone's name or address.",
  other: "It does not fit the gallery."
} as const;
export type ReasonId = keyof typeof REASONS;

/** What a player can say is wrong with something. */
export const REPORTS: readonly { id: string; text: string }[] = [
  { id: "words", text: "It is insulting or shocking" },
  { id: "honest", text: "It does not do what it says" },
  { id: "broken", text: "It is empty or broken" }
];

// --- the list ----------------------------------------------------------------------------------

export type Sort = "MOST ADDED" | "NEWEST";

export type Maker = Pick<SharedPanel, "by" | "ours">;
/** Two players may use the same name: it is only what they typed. Ours is ours alone. */
const sameMaker = (one: Maker, other: Maker) => one.ours === other.ours && one.by.toLowerCase() === other.by.toLowerCase();

/** What the player has (`here`) and its maker changed since; not what they hid. */
export const newerPanels = (list: Pick<GalleryList, "panels" | "versions" | "marks">, here: ReadonlySet<string>): Set<string> =>
  new Set(list.panels.filter((one) => here.has(one.id) && one.version > (list.versions[one.id] ?? 0) && list.marks[one.id] !== "hidden").map((one) => one.id));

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
/** On a card; a widget is that button itself. */
export const riskTag = (risk: RiskId, what: What) => (what === "widget" ? RISK_TAGS[risk].replace("HAS ", "") : RISK_TAGS[risk]);
export const RISK_TAGS: Record<RiskId, string> = { eject: "HAS EJECT", destruct: "HAS SELF-DESTRUCT" };
export const RISK_TITLES: Record<RiskId, string> = { eject: "can eject you", destruct: "can destroy your ship" };

export type Press = { name: string; does: string; risk: RiskId | null; covered: boolean };

function pressOf(button: CockpitButton, name: string, key: BoundKey | null, action: string | null | undefined, does: string): Press {
  const risk = RISKS.find((one) => (key && one.key(key)) || (action && one.action.test(action)))?.id ?? null;
  return { name, does, risk, covered: button.type === "guarded" };
}

const doesText = (key: BoundKey | null, action: string | null | undefined) =>
  [action ? `GAME: ${gameActionLabel(action)}` : "", key ? keyText(key) : ""].filter(Boolean).join(" · ");

/** Everything a panel can press; what costs a ship or a life comes first. */
export function pressesOf(panel: Pick<CockpitPanel, "buttons">): Press[] {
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

/** Where INSERT has such a widget. The same as `widgetKind()` in gallery/src/robot.mjs, which has the last word. */
export function widgetKind({ type, control }: Pick<CockpitButton, "type" | "control">): (typeof KINDS.widget)[number] {
  if (type === "display") return "SCREENS";
  if (type === "card") return "DASHBOARD";
  if (type === "decor") return "DECOR";
  return type === "button" && (!control || control === "keypad") ? "BUTTONS" : "SWITCHES";
}

/** What a widget does, on its card. */
export function doesTag(shape: Pick<Shape, "buttons">): string {
  const count = pressesOf(shape).length;
  return count ? `PRESSES ${countText(count, "KEY")}` : shape.buttons[0]?.type === "decor" ? "DECORATION" : "ONLY SHOWS";
}

/** When a HUD shows, in words ("" when it always does); the player's app may not have seen the value yet. */
export function whenShows(show: HudShow, fields: readonly { path: string; label: string }[], enumLabels: Record<string, string>): string {
  if (show.field === "vehicle.state.quantum_travel.state" && show.equals === "QUANTUM_TRAVEL_STATE_TRAVELING") return "during a jump";
  const vague = ["state", "enabled", "current", "level"];
  const name = (field: string) => (field.split(".").findLast((part) => !vague.includes(part)) ?? field).replaceAll("_", " ");
  return showText(show, (field) => fields.find((one) => one.path === field)?.label ?? name(field), (value) => enumLabels[value] ?? value.replace(/^.*_STATE_/, "").replaceAll("_", " ").toLowerCase());
}
/** The same in a sentence: "It shows …". */
export const inSentence = (when: string) => (!when ? "all the time" : /^(when|during) /.test(when) ? when : `when you are ${when}`);

/** The names of what a HUD shows, once each. */
export const showsOf = (shape: Pick<Shape, "buttons">): string[] =>
  [...new Set(shape.buttons.filter((button) => button.type !== "decor").map((button) => button.label.trim() || (button.card ?? button.type).toUpperCase()))];

/** `next` in the place of `mine`: the player's own SHOW WHEN stays, unless `next` has its own. */
export function inPlaceOf(mine: CockpitPanel, next: CockpitPanel): CockpitPanel {
  const rules = next.pageShow?.some(Boolean) ? next.pageShow : (mine.pageShow ?? []).slice(0, pageLayout(next.buttons, gridOf(next)).length);
  return { ...next, id: mine.id, pageShow: rules.slice(0, rules.findLastIndex(Boolean) + 1) };
}

// --- the player's HUDs and templates in the gallery's shape, and back -----------------------------------------------

export function shapeOfHud({ id, name, theme, buttons, width, height, background, opacity, show }: Hud): Shape {
  return { id, title: name, grid: "48x27", theme: theme as Shape["theme"], buttons, hud: { width, height, background, opacity, show } };
}

/** Hidden and not placed yet, with identifiers of its own. */
export function hudOfShape(shape: Shape, taken: Set<string>): Hud {
  if (!shape.hud) throw new Error("This is not a HUD.");
  const buttons = shape.buttons.map((button) => ({ ...structuredClone(button), id: freshId("button", taken) }));
  return { id: freshId("hud", taken), name: shape.title, shown: false, x: null, y: null, theme: shape.theme ?? "clear", ...structuredClone(shape.hud), buttons };
}

export function shapeOfDashboard({ id, name, buttons, view, theme, back }: Dashboard): Shape {
  // A theme the player made stays with them (keep_own_theme() in dashboards.rs).
  return { id, title: name, grid: "48x27", theme: "clear", pageShow: [], buttons, dash: { view, theme: theme?.startsWith("theme-") ? null : theme, back } };
}
/** The others are for FLYING. */
const OUR_KINDS: Readonly<Record<string, Kind>> = { "fast-jet": "COMBAT", dogfight: "COMBAT", "long-haul": "HAULING", "boots-on": "ON FOOT" };
/**
 * Our own dashboards, in the gallery as any other (gallery/make-ours.mjs sends these very ones). They come with the app: they are
 * there when the server is not.
 */
export const OUR_DASHBOARDS: readonly { panel: SharedPanel; shape: Shape }[] = READY.map((one) => {
  const id = `ours-dashboard-${one.id}`;
  const panel: SharedPanel = { id, what: "dashboard", title: one.name, by: "Citizen Telemetry", kind: OUR_KINDS[one.id] ?? "FLYING", about: one.about, at: Date.UTC(2026, 11, 28), added: 0, risks: [], version: 0, ours: true };
  return { panel, shape: shapeOfDashboard({ ...one, id }) };
});
/** Its screens do not change by themselves until the player asks for it. */
export function dashboardOfShape(shape: Shape, id = shape.id): Dashboard {
  if (!shape.dash) throw new Error("This is not a dashboard.");
  return { id, name: shape.title, ...structuredClone(shape.dash), auto: { on: false, not: [] }, buttons: structuredClone(shape.buttons) };
}
/** What a dashboard is for: ON FOOT is found, the rest is chosen. */
export const kindsFor = (what: What, shape: Shape | null): readonly Kind[] =>
  what !== "dashboard" || !shape?.dash ? KINDS[what] : shape.dash.view === "foot" ? ["ON FOOT"] : KINDS.dashboard.filter((kind) => kind !== "ON FOOT");

export function shapeOfTemplate({ id, name, size, widget }: UserTemplate): Shape {
  return { id, title: name, grid: "8x5", theme: "standard", buttons: [{ ...fromTemplate(widget, []), id: "widget", pos: { page: 0, x: 0, y: 0, w: 8, h: 5 } }], size };
}

export function templateOfShape(shape: Shape, id: string): UserTemplate {
  if (!shape.size) throw new Error("This is not a widget.");
  return { ...templateFrom(shape.buttons[0], null, gridOf(shape), shape.title, id), size: { ...shape.size } };
}

export function shapeOfTheme({ id, name, ...look }: MadeTheme): Shape {
  return { id, title: name, grid: "8x5", theme: "standard", pageShow: [], buttons: [], look };
}
/** Without an identifier: the app gives it one. */
export function themeOfShape(shape: Shape): Omit<MadeTheme, "id"> {
  if (!shape.look) throw new Error("This is not a theme.");
  return { name: shape.title, ...shape.look };
}
/** The same as `themeKind()` in gallery/src/robot.mjs, which has the last word. */
export const themeKind = (look: Look): (typeof KINDS.theme)[number] => (isLight(look.colors.background) ? "LIGHT" : "DARK");

/** Something can be sent: a panel, a HUD or a widget needs a part, a theme is one whole. */
export const hasSomething = (shape: Shape): boolean => shape.look !== undefined || shape.buttons.length > 0;

// --- something to share ----------------------------------------------------------------------------

/**
 * The panel, HUD or widget as it is shared: everything at the place it is seen, without the player's pictures nor the hidden
 * layers. `left`: what was taken out, in words. A widget from which something was taken out is not worth sharing.
 */
export function forGallery(panel: Shape): { panel: Shape; left: string[] } {
  const made: Shape = JSON.parse(JSON.stringify(panel));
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
export const CHECKS: Record<What, readonly { id: string; text: string }[]> = {
  panel: [
    { id: "panel", text: "Only a panel: no program, no link, no hidden file" },
    { id: "keys", text: "Every key is one of the game's" },
    { id: "full", text: "Not empty, not broken" },
    { id: "words", text: "No insult in its names" },
    { id: "honest", text: "Its buttons do what they say" },
    { id: "new", text: "Not in the gallery already" }
  ],
  hud: [
    { id: "panel", text: "Only a HUD: no program, no link, no hidden file" },
    { id: "keys", text: "It presses nothing" },
    { id: "full", text: "Not empty, not broken" },
    { id: "words", text: "No insult in its names" },
    { id: "new", text: "Neither in the app nor in the gallery already" }
  ],
  dashboard: [
    { id: "panel", text: "Only a dashboard: no program, no link, no hidden file" },
    { id: "keys", text: "It presses nothing" },
    { id: "full", text: "Not empty, not broken" },
    { id: "words", text: "No insult in its names" },
    { id: "new", text: "Neither ready-made nor in the gallery already" }
  ],
  widget: [
    { id: "panel", text: "Only a widget: no program, no link, no hidden file" },
    { id: "keys", text: "Every key is one of the game's" },
    { id: "full", text: "It does something: a key, a value or a drawing" },
    { id: "words", text: "No insult in its names" },
    { id: "honest", text: "Its name says what it presses" },
    { id: "new", text: "Neither in INSERT nor in the gallery already" }
  ],
  theme: [
    { id: "panel", text: "Only colours and choices from the lists: no program, no link" },
    { id: "read", text: "Everything can be read" },
    { id: "danger", text: "A danger cannot be missed" },
    { id: "words", text: "No insult in its name or its text" },
    { id: "new", text: "Neither in the app nor in the gallery already" }
  ]
};

export const ANSWERS: Record<Answer["answer"], { tone: "signal" | "warning" | "error"; title: string; text: string }> = {
  online: { tone: "signal", title: "It is in the gallery", text: "Every player can see it now. You can take it back whenever you want, from this PC." },
  waiting: { tone: "warning", title: "One of us will look at it first", text: "Something is not clear, so it waits. You will see the answer in SHARE MINE." },
  refused: { tone: "error", title: "Not accepted", text: "Change what is marked here, then send it again." }
};

/** The same, for a new version of what was already sent; a refusal changes nothing in the gallery. */
export const UPDATED: Record<Answer["answer"], { title: string; text: string }> = {
  online: { title: "The new version is in the gallery", text: "It keeps its place and how many times it was added. Players who added the old one keep it as it was." },
  waiting: { title: "One of us will look at it first", text: "It is out of the gallery until we answer. You will see the answer in SHARE MINE." },
  refused: { title: "New version not accepted", text: "What you sent before did not change. Change what is marked here, then send it again." }
};

export function parseAnswer(raw: unknown, what: What = "panel"): Answer | null {
  const { answer, checks, id } = (raw ?? {}) as Record<string, unknown>;
  if (answer !== "online" && answer !== "waiting" && answer !== "refused") return null;
  const said = Array.isArray(checks) ? (checks as Record<string, unknown>[]) : [];
  const states = ["ok", "doubt", "bad", "skipped"];
  return {
    answer,
    id: typeof id === "string" ? id : null,
    checks: CHECKS[what].map((check) => {
      const found = said.find((one) => one?.id === check.id);
      const state = states.includes(found?.state as string) ? (found?.state as Check["state"]) : "skipped";
      return { id: check.id, state, note: typeof found?.note === "string" ? found.note : null };
    })
  };
}

export const checkText = (check: Check) => check.note ?? { ok: "OK", doubt: "NOT SURE", bad: "NO", skipped: "NOT CHECKED" }[check.state];
