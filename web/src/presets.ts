/**
 * Ready-made panels for "+ PANEL": each widget is an INSERT template (templates.ts) at a place on
 * a page. Data only: `panelFromPreset()` in cockpit.ts builds the panel. A template with a
 * key keeps the game's default key; the others come without one, to set with FROM GAME.
 */
import type { GridName, ThemeName } from "./cockpit";

/** One widget: the template's id and its place, in the cells of the panel's grid. */
export type PresetWidget = { template: string; x: number; y: number; w: number; h: number };

export type PanelPreset = {
  id: string;
  /** Panel title, and the name in the menu. */
  title: string;
  description: string;
  theme: ThemeName;
  /** 8x5 when not given. */
  grid?: GridName;
  /** The widgets of each page, page 1 first. */
  pages: readonly (readonly PresetWidget[])[];
};

const at = (template: string, x: number, y: number, w: number, h: number): PresetWidget => ({ template, x, y, w, h });

export const PRESETS: readonly PanelPreset[] = [
  {
    id: "flight",
    title: "FLIGHT",
    description: "Page 1, depart and land: your ship, gear, VTOL, flight modes, systems. Page 2, cruise: quantum, fuel, your missions and instruments.",
    theme: "standard",
    grid: "16x10",
    pages: [
      [
        // What you watch on the left, what you press on the right. Also the first cockpit of a new player
        // (src-tauri/src/default-cockpit.json, written from here by `UPDATE=1 node --test` on presets.test.mjs).
        at("card-ship-shields", 0, 0, 4, 5),
        at("card-flight", 0, 5, 4, 5),
        at("gear", 4, 0, 3, 2),
        at("vtol", 7, 0, 3, 2),
        at("lights", 10, 0, 3, 2),
        at("coupled", 13, 0, 3, 2),
        at("flight-ready", 4, 2, 3, 2),
        at("atc", 7, 2, 3, 2),
        at("quantum", 10, 2, 3, 2),
        at("spacebrake", 13, 2, 3, 2),
        at("ship-systems", 4, 4, 8, 4),
        at("power", 12, 4, 4, 4),
        at("star-map", 4, 8, 3, 2),
        at("port-locks", 7, 8, 3, 2),
        at("night-vision", 10, 8, 3, 2),
        at("visor-wipe", 13, 8, 3, 2)
      ],
      [
        at("card-flight-settings", 0, 0, 7, 4),
        at("card-fuel", 7, 0, 4, 4),
        at("quantum", 11, 0, 5, 2),
        at("cruise", 11, 2, 5, 2),
        at("card-missions", 0, 4, 4, 4),
        at("speed", 4, 4, 4, 2),
        at("altitude", 8, 4, 4, 2),
        at("heading", 12, 4, 4, 2),
        at("vertical-speed", 4, 6, 4, 2),
        at("radar-altitude", 8, 6, 4, 2),
        at("air-density", 12, 6, 4, 2),
        at("quantum-spooled", 0, 8, 2, 2),
        at("boost", 2, 8, 2, 2),
        at("spacebrake", 4, 8, 4, 2),
        at("star-map", 8, 8, 4, 2),
        at("visor-wipe", 12, 8, 4, 2)
      ]
    ]
  },
  {
    id: "combat",
    title: "COMBAT",
    description: "Page 1, fight: weapons, shields, the targeting keypad, missiles and countermeasures. Page 2, power: the weapons, engines and shields levels.",
    theme: "military",
    grid: "16x10",
    pages: [
      [
        at("card-ship-shields", 0, 0, 5, 5),
        at("card-weapons", 0, 5, 6, 5),
        at("missiles-arm", 5, 0, 2, 5),
        at("decoy-burst", 7, 0, 2, 5),
        at("target-pad", 9, 0, 7, 5),
        at("decoy", 6, 5, 3, 3),
        at("noise", 9, 5, 3, 3),
        at("gimbal-lock", 12, 5, 4, 2),
        at("aim-mode", 12, 7, 4, 2),
        at("scan-ping", 6, 8, 3, 2),
        at("hail", 9, 8, 3, 2),
        at("hydrogen-bar", 12, 9, 4, 1)
      ],
      [
        at("card-power", 0, 0, 6, 4),
        at("weapons-level", 6, 0, 2, 4),
        at("engines-level", 8, 0, 2, 4),
        at("shields-level", 10, 0, 2, 4),
        at("power", 12, 0, 4, 4),
        at("weapons-power", 0, 4, 3, 2),
        at("engines-power", 3, 4, 3, 2),
        at("shields-power", 6, 4, 3, 2),
        at("power-reset", 9, 4, 3, 2),
        at("card-vitals", 12, 4, 4, 4),
        at("card-fuel", 0, 6, 4, 4),
        at("card-shields", 4, 6, 4, 4),
        at("hull-bar", 8, 6, 4, 2),
        at("speed", 8, 8, 4, 2),
        at("star-map", 12, 8, 4, 2)
      ]
    ]
  },
  {
    id: "systems",
    title: "SYSTEMS",
    description: "Page 1, the ship: power and systems, gear, fuel, lights and work modes. Page 2, safety: the pilot, the outside, eject and self-destruct.",
    theme: "industrial",
    pages: [
      [
        at("ship-systems", 0, 0, 4, 3),
        at("gear-vtol", 4, 0, 2, 3),
        at("card-fuel", 6, 0, 2, 3),
        at("lights", 0, 3, 2, 1),
        at("night-vision", 2, 3, 2, 1),
        at("scan-mode", 4, 3, 2, 1),
        at("mining-mode", 6, 3, 2, 1),
        at("flight-ready", 0, 4, 2, 1),
        at("port-locks", 2, 4, 2, 1),
        at("landed", 4, 4, 1, 1),
        at("quantum-spooled", 5, 4, 1, 1),
        at("star-map", 6, 4, 2, 1)
      ],
      [
        at("card-vitals", 0, 0, 3, 2),
        at("card-environment", 3, 0, 2, 2),
        at("card-events", 5, 0, 3, 2),
        at("eject", 0, 2, 2, 3),
        at("self-destruct", 2, 2, 2, 3),
        at("emergency-exit", 4, 2, 2, 3),
        at("visor-wipe", 6, 2, 2, 1),
        at("power", 6, 3, 2, 2)
      ]
    ]
  },
  {
    id: "salvage",
    title: "SALVAGE",
    description: "Salvage: the heads and tools, head focus, gimbal, your ship, fuel, cargo loading.",
    theme: "industrial",
    pages: [
      [
        at("salvage-left", 0, 0, 2, 1),
        at("salvage-right", 2, 0, 2, 1),
        at("salvage-fracture", 4, 0, 2, 1),
        at("salvage-disintegrate", 6, 0, 2, 1),
        at("card-ship-shields", 0, 1, 4, 3),
        at("head-focus", 4, 1, 2, 2),
        at("card-fuel", 6, 1, 2, 2),
        at("focus-fracture", 4, 3, 2, 1),
        at("salvage-gimbal-reset", 6, 3, 2, 1),
        at("salvage-gimbal", 0, 4, 2, 1),
        at("mining-mode", 2, 4, 2, 1),
        at("spacebrake", 4, 4, 2, 1),
        at("cargo-loading", 6, 4, 2, 1)
      ]
    ]
  },
  {
    id: "mining",
    title: "MINING",
    description: "Mining: industrial and scan modes, ping, the beam and the three modules, your ship and fuel.",
    theme: "industrial",
    pages: [
      [
        at("mining-mode", 0, 0, 2, 1),
        at("scan-mode", 2, 0, 2, 1),
        at("scan-ping", 4, 0, 2, 1),
        at("mining-beam", 6, 0, 2, 1),
        at("module-1", 0, 1, 2, 1),
        at("module-2", 2, 1, 2, 1),
        at("module-3", 4, 1, 2, 1),
        at("spacebrake", 6, 1, 2, 1),
        at("card-ship-shields", 0, 2, 3, 3),
        at("card-fuel", 3, 2, 3, 3),
        at("cargo-loading", 6, 2, 2, 1),
        at("atc", 6, 3, 2, 1),
        at("star-map", 6, 4, 2, 1)
      ]
    ]
  }
];
