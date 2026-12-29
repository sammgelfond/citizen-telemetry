/**
 * A dashboard on a phone, or a tablet held upright: its instruments one under the other, each as high as it needs, two
 * side by side when both are small. Data only (Node tests load this file).
 */
import { isInstrument, type InstrumentName } from "../cards.ts";
import type { CockpitButton } from "../cockpit";
import { PAGE } from "../dashboards.ts";

/** A phone is two columns of about this width; a tablet, four. */
const COLUMN = 200;

/** Columns taken, and height in pixels on a phone. */
const SIZES: Readonly<Record<InstrumentName, readonly [1 | 2, number]>> = {
  "dash-jet-screen": [2, 420],
  "dash-jet-lamps": [2, 96],
  "dash-jet-ufc": [2, 96],
  "dash-jet-advisory": [2, 96],
  "dash-jet-ifei": [2, 70],
  "dash-sc-screen": [2, 460],
  "dash-sc-disc": [2, 340],
  "dash-sc-core": [2, 250],
  "dash-sc-gauge": [2, 80],
  "dash-sc-tape": [2, 120],
  "dash-sc-lamps": [1, 260],
  "dash-sc-keys": [2, 70],
  "dash-place": [2, 150],
  "dash-title": [2, 200],
  "dash-heading": [2, 76],
  "dash-speed": [1, 130],
  "dash-ground": [1, 130],
  "dash-tactical": [2, 390],
  "dash-ring": [2, 380],
  "dash-sides": [2, 170],
  "dash-guns": [2, 330],
  "dash-g": [2, 200],
  "dash-warnings": [2, 190],
  "dash-energy": [2, 200],
  "dash-route": [2, 240],
  "dash-mission": [2, 180],
  "dash-vitals": [2, 130],
  "dash-air": [2, 190],
  "dash-body": [2, 420],
  "dash-vsi": [2, 280],
  "dash-money": [2, 92],
  "dash-clock": [2, 130],
  "dash-numbers": [2, 0],
  "dash-strip": [2, 150]
};

export type Placed = { button: CockpitButton; /** Columns of the page. */ span: number; height: number };

/** How many columns a page this wide has: 2, 4 or 6. */
export const columnsOf = (width: number): number => 2 * Math.max(1, Math.min(3, Math.round(width / (2 * COLUMN))));

function sizeOf(button: CockpitButton): readonly [1 | 2, number] {
  const { card, pos, piece } = button;
  if (card === "dash-numbers") return [2, 14 + 72 * Math.ceil((piece?.numbers?.length ?? 6) / 3)];
  if (isInstrument(card)) return SIZES[card];
  // A card of the cockpit or a value: its own shape, as wide as the page or half of it.
  const [w, h] = [((pos?.w ?? 12) * PAGE.width) / 48, ((pos?.h ?? 8) * PAGE.height) / 27];
  const span = button.type === "card" || w > 300 ? 2 : 1;
  return [span, Math.round(Math.max(80, Math.min(420, (span * COLUMN * h) / w)))];
}

/** Drawings: larger letters do not make them higher. */
const DRAWN = /^dash-(jet-|sc-|tactical|ring|body)/;

/**
 * What shows, in the order it is read: from the top, then from the left. Decorations only make sense at their place.
 * `text`: how much larger than usual the letters are (TEXT SIZE).
 */
export function stacked(buttons: readonly CockpitButton[], columns = 2, text = 1): Placed[] {
  const read = buttons.filter((button) => !button.hidden && button.type !== "decor" && button.pos);
  read.sort((a, b) => a.pos!.y - b.pos!.y || a.pos!.x - b.pos!.x);
  const placed: Placed[] = [];
  let used = 0;
  for (const button of read) {
    const [span, height] = sizeOf(button);
    // No hole beside a small one: it takes the rest of its line, and the next one a new line.
    const last = placed.at(-1);
    if (used + span > columns) {
      if (last && used < columns) last.span += columns - used;
      used = 0;
    }
    placed.push({ button, span, height: isInstrument(button.card) && !DRAWN.test(button.card) ? Math.round(height * text) : height });
    used = (used + span) % columns;
  }
  const last = placed.at(-1);
  if (last && used) last.span += columns - used;
  return placed;
}
