/**
 * Ready-made panels for "+ PANEL": each widget is an INSERT template (templates.ts) at a place on
 * an 8×5 page. Data only: `panelFromPreset()` in cockpit.ts builds the panel. A template with a
 * key keeps the game's default key; the others come without one, to set with FROM GAME.
 */
import type { ThemeName } from "./cockpit";

/** One widget: the template's id and its place, in 8×5 cells. */
export type PresetWidget = { template: string; x: number; y: number; w: number; h: number };

export type PanelPreset = {
  id: string;
  /** Panel title, and the name in the menu. */
  title: string;
  description: string;
  theme: ThemeName;
  /** The widgets of each page, page 1 first. */
  pages: readonly (readonly PresetWidget[])[];
};

const at = (template: string, x: number, y: number, w: number, h: number): PresetWidget => ({ template, x, y, w, h });

export const PRESETS: readonly PanelPreset[] = [
  {
    id: "flight",
    title: "FLIGHT",
    description: "Page 1, depart and land: start up, gear, VTOL, landing request. Page 2, cruise: flight modes, quantum, fuel and instruments.",
    theme: "standard",
    pages: [
      [
        // What you watch on the left, what you press on the right.
        at("card-flight", 0, 0, 4, 3),
        at("card-fuel", 0, 3, 2, 2),
        at("lights", 2, 3, 2, 2),
        at("flight-ready", 4, 0, 2, 1),
        at("atc", 4, 1, 2, 1),
        at("power", 6, 0, 2, 2),
        at("gear", 4, 2, 2, 2),
        at("vtol", 6, 2, 2, 2),
        at("landed", 4, 4, 1, 1),
        at("port-locks", 5, 4, 2, 1),
        at("star-map", 7, 4, 1, 1)
      ],
      [
        at("card-flight-settings", 0, 0, 4, 2),
        at("quantum", 4, 0, 2, 1),
        at("quantum-spooled", 6, 0, 1, 1),
        at("boost", 7, 0, 1, 1),
        at("spacebrake", 4, 1, 2, 1),
        at("visor-wipe", 6, 1, 2, 1),
        at("quantum-bar", 0, 2, 4, 1),
        at("hydrogen-bar", 0, 3, 4, 1),
        at("speed", 0, 4, 2, 1),
        at("altitude", 2, 4, 2, 1),
        at("g-gauge", 4, 2, 2, 2),
        at("vertical-speed", 6, 2, 2, 1),
        at("radar-altitude", 6, 3, 2, 1),
        at("heading", 4, 4, 2, 1),
        at("air-density", 6, 4, 2, 1)
      ]
    ]
  },
  {
    id: "combat",
    title: "COMBAT",
    description: "Page 1, fight: weapons, shields, the targeting keypad, missiles and countermeasures. Page 2, power: the weapons, engines and shields levels.",
    theme: "military",
    pages: [
      [
        at("card-weapons", 0, 0, 4, 3),
        at("card-shields", 4, 0, 2, 2),
        at("gimbal-lock", 6, 0, 2, 1),
        at("aim-mode", 6, 1, 2, 1),
        at("target-pad", 4, 2, 4, 3),
        at("missiles-arm", 0, 3, 1, 2),
        at("decoy-burst", 1, 3, 1, 2),
        at("hull-bar", 2, 3, 2, 1),
        at("scan-ping", 2, 4, 1, 1),
        at("hail", 3, 4, 1, 1)
      ],
      [
        at("card-power", 0, 0, 3, 2),
        at("weapons-level", 3, 0, 1, 2),
        at("engines-level", 4, 0, 1, 2),
        at("shields-level", 5, 0, 1, 2),
        at("power-reset", 6, 0, 2, 1),
        at("power", 6, 1, 2, 2),
        at("weapons-power", 0, 2, 2, 2),
        at("engines-power", 2, 2, 2, 2),
        at("shields-power", 4, 2, 2, 2),
        at("g-gauge", 6, 3, 2, 2),
        at("shields-segments", 0, 4, 4, 1),
        at("pilot-health", 4, 4, 2, 1)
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
        at("ship-systems", 0, 0, 4, 2),
        at("gear-vtol", 4, 0, 2, 2),
        at("card-fuel", 6, 0, 2, 2),
        at("lights", 0, 2, 2, 2),
        at("night-vision", 2, 2, 2, 2),
        at("scan-mode", 4, 2, 2, 2),
        at("mining-mode", 6, 2, 2, 2),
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
    description: "Salvage: the heads and tools, head focus, gimbal, fuel and hull, cargo loading.",
    theme: "industrial",
    pages: [
      [
        at("salvage-left", 0, 0, 2, 2),
        at("salvage-right", 2, 0, 2, 2),
        at("salvage-fracture", 4, 0, 2, 2),
        at("salvage-disintegrate", 6, 0, 2, 2),
        at("head-focus", 0, 2, 2, 2),
        at("focus-fracture", 2, 2, 2, 1),
        at("salvage-gimbal", 2, 3, 2, 1),
        at("salvage-gimbal-reset", 4, 2, 2, 1),
        at("mining-mode", 4, 3, 2, 1),
        at("card-fuel", 6, 2, 2, 2),
        at("spacebrake", 0, 4, 2, 1),
        at("hull-bar", 2, 4, 4, 1),
        at("cargo-loading", 6, 4, 2, 1)
      ]
    ]
  },
  {
    id: "mining",
    title: "MINING",
    description: "Mining: industrial and scan modes, ping, the beam and the three modules, fuel, shields and hull.",
    theme: "industrial",
    pages: [
      [
        at("mining-mode", 0, 0, 2, 2),
        at("scan-mode", 2, 0, 2, 2),
        at("scan-ping", 4, 0, 2, 2),
        at("mining-beam", 6, 0, 2, 2),
        at("module-1", 0, 2, 2, 1),
        at("module-2", 2, 2, 2, 1),
        at("module-3", 4, 2, 2, 1),
        at("spacebrake", 6, 2, 2, 1),
        at("card-fuel", 0, 3, 2, 2),
        at("shields-segments", 2, 3, 4, 1),
        at("hull-bar", 2, 4, 4, 1),
        at("cargo-loading", 6, 3, 2, 1),
        at("atc", 6, 4, 2, 1)
      ]
    ]
  }
];
