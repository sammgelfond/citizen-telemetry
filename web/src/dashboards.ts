/**
 * The player's own dashboards (DASHBOARD → DASHBOARDS): each is one page of the 48×27 grid, laid out like a HUD, with
 * something behind its instruments and the theme worn while it is shown. It only shows: nothing on it presses a key.
 * Data only (Node tests load this file); same rules as dashboards.rs.
 */
import { isInstrument, type InstrumentName } from "./cards.ts";
import type { CockpitButton } from "./cockpit";
import type { DashboardView } from "./dashboardViews";
import { SHOW_ALWAYS, type Hud } from "./huds.ts";
import { PAGES, RULES, type Auto, type Page, type Skin } from "./mfd/pages.ts";

/** Same as in dashboards.rs. */
export const MAX_DASHBOARDS = 16;
export const DASHBOARD_PACK_FORMAT = "citizen-telemetry-free-dashboard";

/** The numbers the row of numbers can show, in the order the editor lists them. */
export const NUMBERS = ["SPEED", "GROUND", "G-FORCE", "BOOST", "HYDROGEN", "QUANTUM", "SHIELDS", "HULL", "HEART"] as const;
export type NumberName = (typeof NUMBERS)[number];
/** Those of a new row. */
export const USUAL_NUMBERS: readonly NumberName[] = ["SPEED", "GROUND", "BOOST", "HYDROGEN", "QUANTUM", "HULL"];

/** The choices of one instrument; an instrument keeps only those it has. */
export type Piece = {
  /** The page a screen opens on. */
  page?: Page;
  /** Which alerts, or which gauge. */
  side?: "left" | "right";
  /** The glass panel behind it; there unless false. */
  glass?: boolean;
  numbers?: NumberName[];
};

export const BACK_KINDS = ["planet", "photo", "map", "stars", "plain", "metal"] as const;
export type BackKind = (typeof BACK_KINDS)[number];
/** In the editor, then in a sentence of the gallery. */
export const BACK_NAMES: Readonly<Record<BackKind, readonly [string, string]>> = {
  planet: ["PLANET", "THE PLANET YOU ARE AT"],
  photo: ["YOUR SHIP", "THE PHOTO OF YOUR SHIP"],
  map: ["MAP", "THE MAP OF THE SYSTEM"],
  stars: ["STARS", "STARS"],
  plain: ["PLAIN", "PLAIN"],
  metal: ["METAL", "A DARK PANEL"]
};
export type Shade = "none" | "left" | "bottom";
export type Back = {
  kind: BackKind;
  /** The planet or moon drawn; null: the one the player is at. */
  world: string | null;
  /** Its width on a page 1440 wide, and its middle, in percent of the page. */
  size: number;
  x: number;
  y: number;
  /** Where its star is: across, down, towards us. */
  light: [number, number, number];
  /** Darker under the text. */
  shade: Shade;
};
export const DEFAULT_BACK: Readonly<Back> = { kind: "stars", world: null, size: 1150, x: 70, y: 70, light: [-0.55, -0.62, 0.5], shade: "none" };

/** What a dashboard has besides its instruments. */
export type DashboardSetup = {
  view: DashboardView;
  /** The app theme worn while it is shown; null: the app's own. */
  theme: string | null;
  back: Back;
  auto: Auto;
};
export type Dashboard = DashboardSetup & { id: string; name: string; buttons: CockpitButton[] };
export type Dashboards = {
  /** The one shown in each view; null: ORIGINAL or BRIDGE. */
  shown: Record<DashboardView, string | null>;
  dashboards: Dashboard[];
};
export const NO_DASHBOARDS: Dashboards = { shown: { ship: null, foot: null }, dashboards: [] };

const isView = (value: unknown): value is DashboardView => value === "ship" || value === "foot";

function isDashboard(raw: unknown): raw is Dashboard {
  if (typeof raw !== "object" || raw === null) return false;
  const { id, name, view, back, auto, buttons } = raw as Record<string, unknown>;
  const kind = (back as { kind?: unknown } | null | undefined)?.kind;
  return (
    typeof id === "string" &&
    typeof name === "string" &&
    isView(view) &&
    (BACK_KINDS as readonly unknown[]).includes(kind) &&
    typeof auto === "object" &&
    auto !== null &&
    Array.isArray(buttons)
  );
}

/** GET /api/dashboards (the server checked them already; this only drops what is not one). */
export function parseDashboards(raw: unknown): Dashboards {
  const { shown, dashboards } = (raw ?? {}) as { shown?: Record<string, unknown>; dashboards?: unknown };
  const kept = Array.isArray(dashboards) ? dashboards.filter(isDashboard) : [];
  const known = (view: DashboardView) => kept.find((one) => one.id === shown?.[view] && one.view === view)?.id ?? null;
  return { shown: { ship: known("ship"), foot: known("foot") }, dashboards: kept };
}

/** Laid out in a wide window; it grows and shrinks with the player's. */
export const PAGE = { width: 1440, height: 838 } as const;

/** As a HUD: HudFace draws it, HudEditor changes it. */
export type DashboardHud = Hud & { dash: DashboardSetup };
export function toHud({ id, name, buttons, view, theme, back, auto }: Dashboard): DashboardHud {
  const page = { shown: true, ...PAGE, background: "none", opacity: 100, x: null, y: null, theme: "clear", show: SHOW_ALWAYS } as const;
  return { id, name, ...page, buttons, dash: { view, theme, back, auto } };
}
export const fromHud = ({ id, name, buttons, dash }: DashboardHud): Dashboard => ({ id, name, ...dash, buttons });

/** `name`, or `name 2`, `name 3`… when it is taken; never longer than the server takes. */
export function freshName(name: string, taken: readonly { name: string }[], longest = 30): string {
  const free = (wanted: string) => !taken.some((one) => one.name === wanted);
  if (free(name)) return name;
  for (let next = 2; ; next++) {
    const wanted = `${name.slice(0, longest - String(next).length - 1).trimEnd()} ${next}`;
    if (free(wanted)) return wanted;
  }
}

// --- the screens ---------------------------------------------------------------------------------------------------

/** "dash-jet-screen" is a jet's; "dash-speed" is of no kind. */
export function skinOf(card: string | null | undefined): Skin | null {
  return card?.startsWith("dash-jet-") ? "jet" : card?.startsWith("dash-sc-") ? "sc" : null;
}
export const isScreen = (card: string | null | undefined): boolean => skinOf(card) !== null && card!.endsWith("-screen");

/** The instruments with a choice between two sides, and what the two are. */
export const SIDES: Readonly<Partial<Record<InstrumentName, readonly [string, string, string]>>> = {
  "dash-sc-gauge": ["WHICH GAUGE", "SPEED", "BOOST"],
  "dash-sc-lamps": ["WHICH ALERTS", "SHIP", "DANGER"]
};

/** Its screens, the most to the right first: that is the one that turns by itself. */
export function screensOf({ buttons }: Pick<Dashboard, "buttons">): CockpitButton[] {
  const at = (button: CockpitButton) => button.pos ?? { x: 0, y: 0 };
  return buttons.filter((button) => isScreen(button.card) && !button.hidden).sort((a, b) => at(b).x - at(a).x || at(a).y - at(b).y);
}

/** The page a screen opens on. */
export const pageOf = (button: Pick<CockpitButton, "piece">): Page => PAGES.find(([page]) => page === button.piece?.page)?.[0] ?? "FLT";

export const isAutoMoment = (when: string): boolean => RULES.some((rule) => rule.when === when);

/** What it is made of, each once, for the gallery: `names` gives the words of an instrument. */
export function partsOf({ buttons }: Pick<Dashboard, "buttons">, names: (card: InstrumentName) => string): string[] {
  return [...new Set(buttons.flatMap(({ card }) => (isInstrument(card) ? [names(card)] : [])))];
}
