/** The dashboards made for the player to start from (DASHBOARDS → GALLERY). Data only (Node tests load this file). */
import type { InstrumentName } from "../cards";
import { fromTemplate, type CockpitButton, type WidgetStyle } from "../cockpit.ts";
import { DEFAULT_BACK, type Back, type Dashboard, type Piece } from "../dashboards.ts";
import { PIECES } from "./pieces.ts";

/** `about`: what it is for, in a sentence. */
export type Ready = Dashboard & { about: string };

type Part = readonly [card: InstrumentName, x: number, y: number, w: number, h: number, piece?: Piece | null, textSize?: WidgetStyle["textSize"]];

/** Its widget, as INSERT would make it, at its place. */
function part([card, x, y, w, h, piece, textSize]: Part): CockpitButton {
  const made = fromTemplate(PIECES.find((one) => one.id === card)!.widget, []);
  return {
    ...made,
    id: `${card}-${x}-${y}`,
    pos: { page: 0, x, y, w, h },
    style: { ...made.style, textSize: textSize ?? "normal" },
    ...(piece ? { piece } : {})
  };
}

type Given = Pick<Ready, "id" | "name" | "about"> & { view?: "foot"; back: Partial<Back> & Pick<Back, "kind">; parts: readonly Part[] };
const ready = ({ view, back, parts, ...rest }: Given): Ready => ({
  ...rest,
  view: view ?? "ship",
  // The app's own.
  theme: null,
  back: { ...DEFAULT_BACK, ...back },
  auto: { on: false, not: [] },
  buttons: parts.map(part)
});

export const READY: readonly Ready[] = [
  ready({
    id: "fast-jet",
    name: "FAST JET",
    about: "The screens of a fighter jet. Press a name on the edge: that screen changes page.",
    back: { kind: "metal" },
    parts: [
      ["dash-jet-lamps", 0, 0, 16, 4],
      ["dash-jet-ufc", 16, 0, 16, 4],
      ["dash-jet-advisory", 32, 0, 16, 4],
      ["dash-jet-screen", 0, 4, 16, 18, { page: "WPN" }],
      ["dash-jet-screen", 16, 4, 16, 18, { page: "FLT" }],
      ["dash-jet-screen", 32, 4, 16, 18, { page: "DEF" }],
      ["dash-jet-ifei", 0, 22, 48, 5]
    ]
  }),
  ready({
    id: "starfighter",
    name: "STARFIGHTER",
    about: "The screens of a Star Citizen ship, around your own ship in hologram.",
    back: { kind: "metal" },
    parts: [
      ["dash-sc-gauge", 0, 0, 17, 3, { side: "left" }],
      ["dash-sc-tape", 18, 0, 12, 3],
      ["dash-sc-gauge", 31, 0, 17, 3, { side: "right" }],
      ["dash-sc-screen", 0, 3, 16, 21, { page: "DEF" }],
      ["dash-sc-lamps", 16, 4, 2, 10, { side: "left" }],
      ["dash-sc-disc", 18, 3, 12, 12],
      ["dash-sc-core", 18, 15, 12, 9],
      ["dash-sc-lamps", 30, 4, 2, 10, { side: "right" }],
      ["dash-sc-screen", 32, 3, 16, 21, { page: "NAV" }],
      ["dash-sc-keys", 0, 24, 48, 3]
    ]
  }),
  ready({
    id: "orbit",
    name: "ORBIT",
    about: "The planet you are flying over, large, and only what you need around it.",
    back: { kind: "planet", x: 70, y: 70, size: 1150, light: [-0.55, -0.62, 0.5], shade: "left" },
    parts: [
      ["dash-place", 1, 1, 21, 6],
      ["dash-heading", 24, 1, 23, 3],
      ["dash-speed", 1, 8, 13, 6],
      ["dash-ground", 1, 15, 13, 6],
      ["dash-mission", 35, 8, 12, 6],
      ["dash-sides", 35, 14, 12, 7],
      ["dash-numbers", 0, 23, 48, 4, { numbers: ["G-FORCE", "BOOST", "HYDROGEN", "QUANTUM", "HULL"] }]
    ]
  }),
  ready({
    id: "dogfight",
    name: "DOGFIGHT",
    about: "For a fight: your ship and its four shields in the middle, warnings on the left, guns on the right.",
    back: { kind: "plain" },
    parts: [
      ["dash-warnings", 0, 0, 12, 7],
      ["dash-g", 0, 7, 12, 8],
      ["dash-energy", 0, 15, 12, 9],
      ["dash-tactical", 12, 0, 24, 24],
      ["dash-guns", 36, 0, 12, 12],
      ["dash-vitals", 36, 12, 12, 5],
      ["dash-mission", 36, 17, 12, 7],
      ["dash-strip", 0, 24, 48, 3]
    ]
  }),
  ready({
    id: "long-haul",
    name: "LONG HAUL",
    about: "For long trips: the map, the time left, your fuel and your mission.",
    back: { kind: "map" },
    parts: [
      ["dash-route", 0, 0, 11, 9],
      ["dash-mission", 0, 9, 11, 7],
      ["dash-money", 0, 16, 11, 4],
      ["dash-energy", 37, 0, 11, 9],
      ["dash-sides", 37, 9, 11, 6],
      ["dash-vitals", 37, 15, 11, 5],
      ["dash-numbers", 0, 23, 48, 4, { numbers: ["SPEED", "BOOST", "HYDROGEN", "QUANTUM", "SHIELDS", "HULL"] }]
    ]
  }),
  ready({
    id: "my-ship",
    name: "MY SHIP",
    about: "A large photo of the ship you fly, with its name, its specs and its state.",
    back: { kind: "photo" },
    parts: [
      ["dash-title", 1, 2, 24, 8, null, "large"],
      ["dash-sides", 1, 13, 13, 7],
      ["dash-numbers", 0, 23, 48, 4]
    ]
  }),
  ready({
    id: "boots-on",
    name: "BOOTS ON",
    about: "On foot: your body, your air, the cold outside and your mission.",
    view: "foot",
    back: { kind: "planet", x: 88, y: 68, size: 1180, light: [-0.75, -0.5, 0.3], shade: "left" },
    parts: [
      ["dash-place", 1, 1, 14, 6, null, "large"],
      ["dash-air", 1, 9, 13, 8],
      ["dash-vitals", 1, 17, 13, 7],
      ["dash-body", 15, 1, 12, 25],
      ["dash-mission", 35, 13, 12, 6],
      ["dash-money", 35, 19, 12, 5]
    ]
  }),
  ready({
    id: "touchdown",
    name: "TOUCHDOWN",
    about: "To land: the ground, your height and how fast you go down.",
    back: { kind: "planet", x: 50, y: 172, size: 2300, light: [-0.5, -0.86, -0.12], shade: "bottom" },
    parts: [
      ["dash-place", 1, 1, 13, 6],
      ["dash-ring", 14, 0, 20, 22],
      ["dash-ground", 1, 11, 12, 7, null, "large"],
      ["dash-vsi", 38, 3, 9, 17],
      ["dash-numbers", 0, 23, 48, 4, { numbers: ["SPEED", "G-FORCE", "BOOST", "HYDROGEN", "SHIELDS", "HULL"] }]
    ]
  }),
  ready({
    id: "crescent",
    name: "CRESCENT",
    about: "Quiet, for a second screen: the time, the place, and a planet at dusk.",
    back: { kind: "planet", x: 70, y: 56, size: 1300, light: [0.9, -0.4, -0.16] },
    parts: [
      ["dash-clock", 2, 2, 24, 8],
      ["dash-place", 2, 10, 24, 6, null, "small"],
      ["dash-speed", 2, 18, 13, 6, null, "small"],
      ["dash-energy", 35, 18, 12, 8]
    ]
  })
];
