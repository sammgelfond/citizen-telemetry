/**
 * HUDs: see-through windows over the game (hud_layouts.py, hud_windows.py). Each one is a
 * one-page cockpit panel of displays, cards and decorations on the 48×27 grid, with its window:
 * size in CSS pixels, background, opacity, shown or not. Data only (Node tests load this file).
 */
import type { CockpitButton } from "./cockpit";

export const HUD_BACKGROUNDS = ["none", "glass", "solid"] as const;
export type HudBackground = (typeof HUD_BACKGROUNDS)[number];
/** Same as HUD_GRID in hud_layouts.py. */
export const HUD_GRID = { columns: 48, rows: 27 } as const;

export type Hud = {
  id: string;
  name: string;
  shown: boolean;
  width: number;
  height: number;
  background: HudBackground;
  opacity: number;
  x: number | null;
  y: number | null;
  theme: string;
  buttons: CockpitButton[];
};

/** The state's `hudWindows`: whether this app can open them, which are open, MOVE HUDS. */
export type HudWindowsState = { available: boolean; open: string[]; moving: boolean };

export const NO_HUD_WINDOWS: HudWindowsState = { available: false, open: [], moving: false };

/** `?hud=hud-flight` means this window is that HUD; anything else is not a HUD window. */
export function hudIdFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get("hud");
  return value && /^[A-Za-z0-9_-]{1,40}$/.test(value) ? value : null;
}

function isHud(raw: unknown): raw is Hud {
  if (typeof raw !== "object" || raw === null) return false;
  const hud = raw as Record<string, unknown>;
  return (
    typeof hud.id === "string" &&
    typeof hud.name === "string" &&
    typeof hud.shown === "boolean" &&
    typeof hud.width === "number" &&
    typeof hud.height === "number" &&
    (HUD_BACKGROUNDS as readonly unknown[]).includes(hud.background) &&
    typeof hud.opacity === "number" &&
    typeof hud.theme === "string" &&
    Array.isArray(hud.buttons)
  );
}

/** The HUDs from GET /api/huds (the server checked them already; this only drops what is not one). */
export function parseHuds(raw: unknown): Hud[] {
  const list = (raw as { huds?: unknown } | null)?.huds;
  return Array.isArray(list) ? list.filter(isHud) : [];
}

export function parseHudWindows(raw: unknown): HudWindowsState {
  if (typeof raw !== "object" || raw === null) return NO_HUD_WINDOWS;
  const { available, open, moving } = raw as Record<string, unknown>;
  return {
    available: available === true,
    open: Array.isArray(open) ? open.filter((id): id is string => typeof id === "string") : [],
    moving: moving === true
  };
}

/** A value as a HUD shows it: short, since a HUD is small ("—" when the game sends nothing). */
export function formatHudValue(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "boolean") return value ? "ON" : "OFF";
  if (typeof value === "number") {
    // The game's "no value" float (about 3.4e38), sent for altitude and air density in space.
    if (!Number.isFinite(value) || Math.abs(value) >= 1e30) return "—";
    return new Intl.NumberFormat("en-US", { maximumSignificantDigits: 5 }).format(value);
  }
  return String(value);
}

/** Where each widget sits: CSS grid-area on the HUD's 48×27 grid; null when it has no place. */
export function hudArea(button: Pick<CockpitButton, "pos">): string | null {
  const pos = button.pos;
  if (!pos) return null;
  return `${pos.y + 1} / ${pos.x + 1} / span ${pos.h} / span ${pos.w}`;
}

/** Most HUDs: same as MAX_HUDS in hud_layouts.py. */
export const MAX_HUDS = 8;
/** HUD files (EXPORT, then + NEW HUD → IMPORT FILE): same as hud_layouts.py. */
export const HUD_PACK_FORMAT = "citizen-telemetry-hud";
export const MAX_HUD_FILE_BYTES = 48 * 1024 * 1024;
const MAX_NAME = 40;
/** Widget types a HUD may hold: it only shows (same as HUD_WIDGET_TYPES in hud_layouts.py). */
export const HUD_WIDGET_TYPES = ["display", "card", "decor"] as const;

/** A widget of a ready-made HUD: an INSERT template (templates.ts) at a place on the 48×27 grid. */
type PresetWidget = { template: string; x: number; y: number; w: number; h: number };
export type HudPreset = { id: string; name: string; width: number; height: number; background: HudBackground; widgets: PresetWidget[] };

/** + NEW HUD starting points; every one opens in the HUD editor to be changed at will. */
export const HUD_PRESETS: readonly HudPreset[] = [
  { id: "empty", name: "NEW HUD", width: 400, height: 120, background: "glass", widgets: [] },
  {
    id: "strip",
    name: "STRIP HUD",
    width: 520,
    height: 76,
    background: "glass",
    widgets: [
      { template: "speed", x: 0, y: 0, w: 12, h: 27 },
      { template: "altitude", x: 12, y: 0, w: 12, h: 27 },
      { template: "hydrogen-bar", x: 24, y: 0, w: 12, h: 27 },
      { template: "quantum-bar", x: 36, y: 0, w: 12, h: 27 }
    ]
  },
  {
    id: "tiles",
    name: "TILES HUD",
    width: 300,
    height: 200,
    background: "solid",
    widgets: [
      { template: "speed", x: 0, y: 0, w: 24, h: 13 },
      { template: "g-gauge", x: 24, y: 0, w: 24, h: 13 },
      { template: "hydrogen-bar", x: 0, y: 13, w: 24, h: 14 },
      { template: "quantum-bar", x: 24, y: 13, w: 24, h: 14 }
    ]
  },
  {
    id: "column",
    name: "COLUMN HUD",
    width: 170,
    height: 300,
    background: "glass",
    widgets: [
      { template: "speed", x: 0, y: 0, w: 48, h: 7 },
      { template: "altitude", x: 0, y: 7, w: 48, h: 7 },
      { template: "hydrogen-bar", x: 0, y: 14, w: 48, h: 7 },
      { template: "quantum-bar", x: 0, y: 21, w: 48, h: 6 }
    ]
  }
];

/** Every HUD and HUD widget id in use (new ones must differ from all of them). */
export function hudIds(huds: readonly Hud[]): Set<string> {
  return new Set(huds.flatMap((hud) => [hud.id, ...hud.buttons.map((button) => button.id)]));
}

export function freshId(prefix: string, taken: Set<string>): string {
  for (;;) {
    const id = `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
    if (!taken.has(id)) {
      taken.add(id);
      return id;
    }
  }
}

function blankHud(name: string, width: number, height: number, background: HudBackground, taken: Set<string>): Hud {
  return { id: freshId("hud", taken), name, shown: false, width, height, background, opacity: 90, x: null, y: null, theme: "standard", buttons: [] };
}

/**
 * A ready-made HUD. `make` builds a widget from an INSERT template id (fromTemplate with TEMPLATES,
 * passed in: this module cannot import them); null when the template is gone.
 */
export function hudFromPreset(preset: HudPreset, make: (template: string) => CockpitButton | null, taken: Set<string>): Hud {
  const hud = blankHud(preset.name, preset.width, preset.height, preset.background, taken);
  for (const { template, x, y, w, h } of preset.widgets) {
    const button = make(template);
    if (!button) continue;
    hud.buttons.push({ ...button, id: freshId("button", taken), pos: { page: 0, x, y, w, h } });
  }
  return hud;
}

/** DUPLICATE: the same HUD under new ids, hidden, not placed yet. */
export function duplicateHud(hud: Hud, taken: Set<string>): Hud {
  const name = `${hud.name.slice(0, MAX_NAME - 5)} COPY`;
  return {
    ...structuredClone(hud),
    id: freshId("hud", taken),
    name,
    shown: false,
    x: null,
    y: null,
    buttons: hud.buttons.map((button) => ({ ...structuredClone(button), id: freshId("button", taken) }))
  };
}

/** A widget place on another grid: edges scaled and rounded (the HUD grid is finer than any page). */
export function scalePos(
  pos: { x: number; y: number; w: number; h: number },
  from: { columns: number; rows: number },
  to: { columns: number; rows: number } = HUD_GRID
): { page: number; x: number; y: number; w: number; h: number } {
  const across = (value: number) => Math.round((value * to.columns) / from.columns);
  const down = (value: number) => Math.round((value * to.rows) / from.rows);
  const x = across(pos.x);
  const y = down(pos.y);
  return { page: 0, x, y, w: Math.max(1, across(pos.x + pos.w) - x), h: Math.max(1, down(pos.y + pos.h) - y) };
}

/**
 * FROM A PANEL: the readings of one cockpit page (displays, cards, decorations; never a key) as a
 * HUD, same places, the page's shape (2.2:1, as the cockpit pages).
 */
export function hudFromPage(
  name: string,
  placed: readonly { button: CockpitButton; pos: { x: number; y: number; w: number; h: number } }[],
  grid: { columns: number; rows: number },
  theme: string,
  taken: Set<string>
): Hud {
  const hud = { ...blankHud(name.slice(0, MAX_NAME), 660, 300, "solid", taken), theme };
  for (const { button, pos } of placed) {
    if (!showsOnly(button)) continue;
    hud.buttons.push({ ...structuredClone(button), id: freshId("button", taken), actions: [], hidden: false, locked: false, pos: scalePos(pos, grid) });
  }
  return hud;
}

/** Whether a cockpit widget can go on a HUD (it shows, never presses). */
export function showsOnly(button: Pick<CockpitButton, "type">): boolean {
  return (HUD_WIDGET_TYPES as readonly string[]).includes(button.type);
}

/** A HUD file, checked before the server checks it again; the error says what the file is instead. */
export function readHudPack(text: string): { pack: Record<string, unknown> } | { error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This file is not a Citizen Telemetry HUD (it is not JSON)." };
  }
  if (typeof data !== "object" || data === null) return { error: "This file is not a Citizen Telemetry HUD." };
  const format = (data as { format?: unknown }).format;
  if (format === "citizen-telemetry-cockpit-panel") return { error: "This file is a cockpit panel: import it in COCKPIT → + PANEL." };
  if (format === "citizen-telemetry-cockpit-templates") return { error: "This file is a template pack: import it in INSERT → MINE." };
  if (format !== HUD_PACK_FORMAT) return { error: "This file is not a Citizen Telemetry HUD." };
  const hud = (data as { hud?: unknown }).hud;
  if (typeof hud !== "object" || hud === null) return { error: "This HUD file is damaged." };
  return { pack: data as Record<string, unknown> };
}
