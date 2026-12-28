/** The instruments made for a dashboard, as INSERT offers them and as the gallery names them. Data only (Node tests load this file). */
import type { InstrumentName } from "../cards";
import type { WidgetTemplate } from "../templates";

/** The label it comes with, its name in INSERT, its words in the gallery, and its size in eighths and fifths of the page. */
const PARTS: Readonly<Record<InstrumentName, readonly [label: string, name: string, words: string, w: number, h: number]>> = {
  "dash-jet-screen": ["SCREEN", "Jet: a screen", "Screens, nine pages each", 3, 3.4],
  "dash-jet-lamps": ["CAUTION LIGHTS", "Jet: caution lights", "Caution lights", 3, 0.8],
  "dash-jet-ufc": ["UP FRONT", "Jet: heading and moment", "Up-front display", 3, 0.8],
  "dash-jet-advisory": ["ADVISORY LIGHTS", "Jet: advisory lights", "Advisory lights", 3, 0.8],
  "dash-jet-ifei": ["FIGURES", "Jet: row of figures", "Row of figures", 8, 0.9],
  "dash-sc-screen": ["SCREEN", "Starfighter: a screen", "Screens, nine pages each", 3, 3.6],
  "dash-sc-disc": ["HOLOGRAM", "Starfighter: your ship in hologram", "Hologram of your ship", 2, 2],
  "dash-sc-core": ["MODE AND MOMENT", "Starfighter: mode and moment", "Mode and moment", 2, 1.7],
  "dash-sc-gauge": ["GAUGE", "Starfighter: speed or boost", "Speed and boost", 3, 0.6],
  "dash-sc-tape": ["HEADING", "Starfighter: heading", "Heading", 2, 0.6],
  "dash-sc-lamps": ["ALERT KEYS", "Starfighter: alert keys", "Alert keys", 0.5, 2],
  "dash-sc-keys": ["STATE KEYS", "Starfighter: state keys", "State keys", 8, 0.8],
  "dash-place": ["PLACE", "The place you are at", "Your place", 3, 1],
  "dash-heading": ["HEADING", "Heading tape", "Heading", 3, 1],
  "dash-speed": ["SPEED", "Speed, large", "Speed", 2, 1.2],
  "dash-ground": ["HEIGHT", "Height, large", "Height", 2, 1.2],
  "dash-tactical": ["SHIP, TACTICAL", "Your ship, tactical", "Your ship", 4, 4],
  "dash-ring": ["SHIP AND SHIELDS", "Your ship in its shields", "Your ship", 3, 3],
  "dash-sides": ["SHIELDS", "Shields, side by side", "Shields", 2, 1.2],
  "dash-guns": ["WEAPONS", "Weapons and decoys", "Weapons", 2, 2.2],
  "dash-g": ["G-FORCE", "G-force, two minutes", "G-force", 2, 1.4],
  "dash-warnings": ["WARNINGS", "Warnings", "Warnings", 2, 1.3],
  "dash-energy": ["FUEL", "Fuel and boost", "Fuel and boost", 2, 1.5],
  "dash-route": ["ROUTE", "Quantum route", "Quantum route", 2, 1.6],
  "dash-mission": ["MISSION", "Mission and its steps", "Mission", 2, 1.3],
  "dash-vitals": ["PILOT", "Pilot", "Pilot", 2, 1],
  "dash-air": ["OUTSIDE", "Outside air", "Outside air", 2, 1.3],
  "dash-body": ["BODY", "Your body", "Your body", 1.5, 3],
  "dash-title": ["SHIP'S NAME", "Your ship's name", "Ship's name", 3, 1.3],
  "dash-vsi": ["VERTICAL SPEED", "Vertical speed", "Vertical speed", 1.2, 2],
  "dash-money": ["SESSION", "This session", "Session", 2, 0.7],
  "dash-clock": ["CLOCK", "Clock", "Clock", 2, 0.8],
  "dash-numbers": ["NUMBERS", "Row of numbers", "Row of numbers", 8, 0.9],
  "dash-strip": ["SYSTEMS", "Ship's systems", "Systems", 8, 0.5]
};

export const wordsOf = (card: InstrumentName): string => PARTS[card][2];
export const labelOf = (card: InstrumentName): string => PARTS[card][0];

/** INSERT → INSTRUMENTS. */
export const PIECES: readonly WidgetTemplate[] = (Object.keys(PARTS) as InstrumentName[]).map((card) => {
  const [label, name, , w, h] = PARTS[card];
  return { id: card, tab: "pieces", name, size: { w, h }, widget: { label, type: "card", card, key: null, actions: [] } };
});
