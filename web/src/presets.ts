/**
 * Our panels since before the GALLERY, which shows them with the others of ours (ours.ts); COMPLETE is a new player's first cockpit. Each widget is an INSERT template (templates.ts) at a place on
 * a page. Data only: `panelFromPreset()` in cockpit.ts builds the panel. A template with a
 * key keeps the game's default key; the others come without one, to set with FROM GAME.
 */
import type { GridName, ThemeName } from "./cockpit";

/** One widget: the template's id and its place, in the cells of the panel's grid; `accent` colours it by its role. */
export type PresetWidget = { template: string; x: number; y: number; w: number; h: number; accent?: string };

export type PanelPreset = {
  id: string;
  /** The panel's title. */
  title: string;
  theme: ThemeName;
  /** 8x5 when not given. */
  grid?: GridName;
  /** The widgets of each page, page 1 first. */
  pages: readonly (readonly PresetWidget[])[];
};

const at = (template: string, x: number, y: number, w: number, h: number, accent?: string): PresetWidget => ({
  template,
  x,
  y,
  w,
  h,
  ...(accent ? { accent } : {})
});

/** What attacks, and what protects. */
const ATTACK = "#ff5a4a";
const DEFENCE = "#5dd39e";

export const PRESETS: readonly PanelPreset[] = [
  {
    id: "complete",
    title: "COMPLETE",
    theme: "standard",
    grid: "16x10",
    pages: [
      [
        // What you watch on the left, what you press on the right. Also the first cockpit of a new player
        // (src-tauri/src/default-cockpit.json, written from here by `UPDATE=1 node --test` on presets.test.mjs).
        // POWER and NAV / SCM are parts of SHIP SYSTEMS: no button of their own here.
        at("card-flight", 0, 0, 7, 4),
        at("card-ship-shields", 0, 4, 4, 6),
        at("star-map", 4, 4, 3, 2),
        at("night-vision", 4, 6, 3, 2),
        at("hydrogen-bar", 4, 8, 3, 1),
        at("quantum-bar", 4, 9, 3, 1),
        at("flight-ready", 7, 0, 3, 2),
        at("atc", 10, 0, 3, 2),
        at("gear", 13, 0, 3, 2),
        at("vtol", 7, 2, 3, 2),
        at("doors", 10, 2, 3, 2),
        at("door-locks", 13, 2, 3, 2),
        at("lights", 7, 4, 3, 2),
        at("coupled", 10, 4, 3, 2),
        at("cruise", 13, 4, 3, 2),
        at("ship-systems", 7, 6, 9, 4)
      ],
      [
        // Attack on the left, the ship with its power levels under it in the middle, defence on the right.
        at("target-pad", 0, 0, 5, 6, ATTACK),
        at("card-ship-shields", 5, 0, 6, 6),
        at("decoy", 11, 0, 3, 4, DEFENCE),
        at("decoy-burst", 14, 0, 2, 4, DEFENCE),
        at("noise", 11, 4, 5, 2, DEFENCE),
        at("missiles-arm", 0, 6, 2, 4, ATTACK),
        at("quantum", 2, 6, 3, 2),
        at("power-reset", 2, 8, 3, 2),
        at("weapons-level", 5, 6, 2, 4),
        at("engines-level", 7, 6, 2, 4),
        at("shields-level", 9, 6, 2, 4),
        at("eject", 11, 6, 3, 4),
        at("emergency-exit", 14, 6, 2, 4)
      ]
    ]
  },
  {
    id: "salvage",
    title: "SALVAGE",
    theme: "industrial",
    grid: "16x10",
    pages: [
      [
        // Your ship on the left, the beams in the middle, the hull to break on the right: pick the tool, then fire it.
        at("card-ship-shields", 0, 0, 5, 6),
        at("head-focus", 5, 0, 5, 6),
        at("focus-fracture", 10, 0, 3, 3),
        at("salvage-fracture", 13, 0, 3, 3, ATTACK),
        at("focus-disintegrate", 10, 3, 3, 3),
        at("salvage-disintegrate", 13, 3, 3, 3, ATTACK),
        at("salvage-mode", 0, 6, 5, 2),
        at("cargo-loading", 0, 8, 5, 2),
        at("beam-spacing", 5, 6, 2, 4),
        at("salvage-module", 7, 6, 3, 4),
        at("salvage-gimbal", 10, 6, 6, 2),
        at("salvage-gimbal-reset", 10, 8, 6, 2)
      ]
    ]
  },
  {
    id: "mining",
    title: "MINING",
    theme: "industrial",
    grid: "16x10",
    pages: [
      [
        // Same places as SALVAGE. Your ship on the left, finding the rock in the middle, breaking it on the right.
        at("card-ship-shields", 0, 0, 5, 6),
        at("scan-mode", 5, 0, 5, 2),
        at("scan-ping", 5, 2, 3, 4),
        at("scan-angle", 8, 2, 2, 4),
        at("mining-beam", 10, 0, 6, 2),
        at("laser-type", 13, 4, 3, 2),
        at("module-1", 10, 2, 3, 2),
        at("module-2", 13, 2, 3, 2),
        at("module-3", 10, 4, 3, 2),
        at("mining-mode", 0, 6, 5, 2),
        at("cargo-loading", 0, 8, 5, 2),
        at("star-map", 5, 6, 5, 2),
        at("atc", 5, 8, 5, 2),
        at("jettison", 10, 6, 6, 4)
      ]
    ]
  },
  {
    id: "starfighter",
    title: "STARFIGHTER",
    theme: "starfighter",
    grid: "16x10",
    pages: [
      [
        at("card-flight", 0, 0, 6, 4),
        at("star-map", 0, 4, 3, 2),
        at("cruise", 3, 4, 3, 2),
        at("card-ship-shields", 6, 0, 4, 6),
        at("flight-ready", 10, 0, 3, 2),
        at("atc", 13, 0, 3, 2),
        at("gear", 10, 2, 3, 2),
        at("vtol", 13, 2, 3, 2),
        at("lights", 10, 4, 3, 2),
        at("night-vision", 13, 4, 3, 2),
        at("coupled", 0, 6, 3, 2),
        at("hydrogen-bar", 0, 8, 3, 1),
        at("quantum-bar", 0, 9, 3, 1),
        at("ship-systems", 3, 6, 10, 4),
        at("doors", 13, 6, 3, 2),
        at("door-locks", 13, 8, 3, 2)
      ],
      [
        at("target-pad", 0, 0, 6, 6, ATTACK),
        at("card-ship-shields", 6, 0, 4, 6),
        at("decoy", 10, 0, 4, 3, DEFENCE),
        at("noise", 10, 3, 4, 3, DEFENCE),
        at("decoy-burst", 14, 0, 2, 6, DEFENCE),
        at("missiles-arm", 0, 6, 2, 4, ATTACK),
        at("quantum", 2, 6, 3, 2),
        at("power-reset", 2, 8, 3, 2),
        at("weapons-level", 5, 6, 2, 4),
        at("engines-level", 7, 6, 2, 4),
        at("shields-level", 9, 6, 2, 4),
        at("eject", 11, 6, 3, 4),
        at("emergency-exit", 14, 6, 2, 4)
      ]
    ]
  },
  {
    id: "fast-jet",
    title: "FAST JET",
    theme: "fast-jet",
    grid: "16x10",
    pages: [
      [
        at("card-flight", 0, 0, 5, 4),
        at("flight-ready", 5, 0, 3, 2),
        at("atc", 8, 0, 3, 2),
        at("star-map", 5, 2, 3, 2),
        at("night-vision", 8, 2, 3, 2),
        at("card-ship-shields", 11, 0, 5, 4),
        at("gear", 0, 4, 3, 2),
        at("vtol", 3, 4, 3, 2),
        at("lights", 6, 4, 4, 2),
        at("coupled", 10, 4, 3, 2),
        at("cruise", 13, 4, 3, 2),
        at("hydrogen-bar", 0, 6, 3, 2),
        at("quantum-bar", 0, 8, 3, 2),
        at("ship-systems", 3, 6, 10, 4),
        at("doors", 13, 6, 3, 2),
        at("door-locks", 13, 8, 3, 2)
      ],
      [
        at("target-pad", 0, 0, 5, 6, ATTACK),
        at("weapons-level", 5, 0, 2, 4),
        at("engines-level", 7, 0, 2, 4),
        at("shields-level", 9, 0, 2, 4),
        at("card-ship-shields", 5, 4, 6, 6),
        at("decoy", 11, 0, 3, 4, DEFENCE),
        at("decoy-burst", 14, 0, 2, 4, DEFENCE),
        at("noise", 11, 4, 5, 2, DEFENCE),
        at("missiles-arm", 0, 6, 2, 4, ATTACK),
        at("quantum", 2, 6, 3, 2),
        at("power-reset", 2, 8, 3, 2),
        at("eject", 11, 6, 3, 4),
        at("emergency-exit", 14, 6, 2, 4)
      ]
    ]
  }
];
