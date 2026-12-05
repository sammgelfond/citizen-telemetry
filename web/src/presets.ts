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
    description: "Take off, fly and land: gear, VTOL, lights, quantum, the flight instruments and fuel.",
    theme: "standard",
    pages: [
      [
        at("card-flight", 0, 0, 4, 3),
        at("gear", 4, 0, 2, 2),
        at("vtol", 6, 0, 2, 2),
        at("lights", 4, 2, 2, 2),
        at("quantum", 6, 2, 2, 1),
        at("atc", 6, 3, 2, 1),
        at("card-fuel", 0, 3, 2, 2),
        at("speed", 2, 3, 2, 1),
        at("altitude", 2, 4, 2, 1),
        at("flight-ready", 4, 4, 2, 1),
        at("doors-open-all", 6, 4, 2, 1)
      ],
      [
        at("card-flight-settings", 0, 0, 4, 3),
        at("esp", 4, 0, 2, 2),
        at("speed-rocker", 6, 0, 1, 2),
        at("boost", 7, 0, 1, 1),
        at("quantum-spooled", 7, 1, 1, 1),
        at("g-gauge", 4, 2, 2, 2),
        at("heading", 6, 2, 2, 1),
        at("vertical-speed", 6, 3, 2, 1),
        at("radar-altitude", 0, 3, 2, 1),
        at("air-density", 2, 3, 2, 1),
        at("hydrogen-bar", 0, 4, 4, 1),
        at("quantum-bar", 4, 4, 4, 1)
      ]
    ]
  },
  {
    id: "combat",
    title: "COMBAT",
    description: "Fight: weapons and countermeasures, shields, targets, missiles, then the power triangle.",
    theme: "military",
    pages: [
      [
        at("card-weapons", 0, 0, 4, 3),
        at("card-shields", 4, 0, 2, 2),
        at("target-lock", 6, 0, 2, 1),
        at("target-cycle", 6, 1, 2, 1),
        at("missile-launch", 4, 2, 2, 2),
        at("missile-mode", 6, 2, 2, 2),
        at("shields-segments", 0, 3, 4, 1),
        at("hull-bar", 0, 4, 4, 1),
        at("missile-next", 4, 4, 2, 1),
        at("scan-ping", 6, 4, 1, 1),
        at("boost", 7, 4, 1, 1)
      ],
      [
        at("card-power", 0, 0, 3, 2),
        at("master-mode", 3, 0, 2, 2),
        at("g-gauge", 5, 0, 2, 2),
        at("decoy", 7, 0, 1, 1),
        at("noise", 7, 1, 1, 1),
        at("engines-power", 0, 2, 2, 2),
        at("shields-power", 2, 2, 2, 2),
        at("weapons-power", 4, 2, 2, 2),
        at("power", 6, 2, 2, 2),
        at("pilot-health", 0, 4, 2, 1),
        at("speed", 2, 4, 2, 1),
        at("quantum", 4, 4, 2, 1)
      ]
    ]
  },
  {
    id: "systems",
    title: "SYSTEMS",
    description: "Run the ship: power and systems, gear, doors, fuel, then the pilot, the outside and the work modes.",
    theme: "industrial",
    pages: [
      [
        at("ship-systems", 0, 0, 4, 2),
        at("gear-vtol", 4, 0, 3, 2),
        at("landed", 7, 0, 1, 1),
        at("quantum-spooled", 7, 1, 1, 1),
        at("power-hold", 0, 2, 2, 2),
        at("doors", 2, 2, 2, 2),
        at("lights", 4, 2, 2, 2),
        at("card-fuel", 6, 2, 2, 2),
        at("hydrogen-status", 0, 4, 2, 1),
        at("pilot-health", 2, 4, 2, 1),
        at("oxygen", 4, 4, 2, 1),
        at("outside-temp", 6, 4, 2, 1)
      ],
      [
        at("card-vitals", 0, 0, 3, 2),
        at("card-environment", 3, 0, 2, 2),
        at("card-events", 5, 0, 3, 2),
        at("eject", 0, 2, 2, 2),
        at("self-destruct", 2, 2, 2, 2),
        at("salvage-mode", 4, 2, 2, 2),
        at("mining-mode", 6, 2, 2, 2),
        at("radiation", 0, 4, 2, 1),
        at("gravity", 2, 4, 2, 1),
        at("pressure", 4, 4, 2, 1),
        at("breathable", 6, 4, 1, 1)
      ]
    ]
  }
];
