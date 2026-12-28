/** The screens' pages and moments. Data only (Node tests load this file); same names as dashboards.rs. */

/** The two kinds of screens: a fighter jet's, and those of a Star Citizen ship. */
export type Skin = "jet" | "sc";

export const PAGES = [
  ["FLT", "FLIGHT"],
  ["WPN", "WEAPONS"],
  ["DEF", "SELF STATUS"],
  ["FUEL", "FUEL"],
  ["SYS", "SYSTEMS"],
  ["NAV", "NAVIGATION"],
  ["LDG", "LANDING"],
  ["MSN", "MISSION"],
  ["PLT", "PILOT"]
] as const;
export type Page = (typeof PAGES)[number][0];

export type When = "fire" | "fault" | "jump" | "land";
/** SCREENS THAT CHANGE BY THEMSELVES, an option of a dashboard, off at first. `not`: the moments left out. */
export type Auto = { on: boolean; not: When[] };
/** The most pressing first. `stay`: how long the page stays once the moment is over, so that it does not come and go. */
export const RULES: readonly { when: When; says: string; page: Page; shows: string; stay: number }[] = [
  { when: "fire", says: "UNDER FIRE OR SHIELDS LOW", page: "DEF", shows: "SELF STATUS", stay: 5000 },
  { when: "fault", says: "SOMETHING BREAKS DOWN", page: "SYS", shows: "SYSTEMS", stay: 4000 },
  { when: "jump", says: "QUANTUM JUMP", page: "NAV", shows: "NAVIGATION", stay: 3000 },
  { when: "land", says: "GEAR DOWN, NEAR THE GROUND", page: "LDG", shows: "LANDING", stay: 8000 }
];

