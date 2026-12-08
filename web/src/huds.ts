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
