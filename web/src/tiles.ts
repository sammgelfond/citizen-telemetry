import type { CockpitButton, Tile } from "./cockpit";
import { countermeasureAmount, recordsAt } from "./weapons.ts";

/**
 * Tiles: the look of a cockpit button with an icon, a big name, a light bar and, if the player
 * wants, a second reading beside its state. `tile` is a field, not a type: a widget without it
 * keeps the classic look, so panels saved before 2.1 do not change.
 */

const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** A chip with room for its number, and the corners of a sight with room for a tool. */
const CHIP = "M6 6h12v12H6ZM10 3v3M14 3v3M10 18v3M14 18v3M3 10h3M3 14h3M18 10h3M18 14h3";
const CORNERS = "M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4";

/** Line drawings on a 24×24 square, by name: the name is what a panel keeps. */
export const TILE_ICONS: Readonly<Record<string, readonly string[]>> = {
  gear: ["M4 3h16M12 3v12M6 3l6 7M8 18h8", ring(6, 18, 3), ring(18, 18, 3)],
  vtol: ["M3 6h18l-3 5H6ZM12 14v7M8.5 17.5 12 21l3.5-3.5M6 14v3M18 14v3"],
  lights: ["M10 5a7 7 0 0 0 0 14h2V5ZM15.5 7l4.5-2M16 12h5M15.5 17l4.5 2"],
  night: ["M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"],
  eye: ["M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z", ring(12, 12, 3)],
  doors: ["M5 21V4l9-1v18M14 5h5v16M3 21h18M11 12v1"],
  lock: ["M5 11h14v10H5ZM8 11V7.5a4 4 0 0 1 8 0V11M12 15v2.5"],
  exit: ["M14 4H5v16h9M10 12h11M17 8l4 4-4 4"],
  takeoff: ["M12 14V3M7.5 7.5 12 3l4.5 4.5M4 20h16M7 16.5h10"],
  landing: ["M12 3v11M7.5 9.5 12 14l4.5-4.5M4 20h16"],
  power: ["M12 3v8M6.5 6.5a8 8 0 1 0 11 0"],
  bolt: ["M13.5 2.5 5.5 13.5H11L10 21.5 18.5 10H13Z"],
  reset: ["M4.5 12a7.5 7.5 0 1 0 2.5-5.6M4 3.5v4.5h4.5"],
  thrust: ["m6 5 6 5 6-5M6 11l6 5 6-5M6 17l6 4 6-4"],
  boost: ["m4 18 6-6-6-6M12 18l6-6-6-6"],
  brake: [ring(12, 12, 8.5), "M8.5 8v8M15.5 8v8"],
  speed: ["M4 18a9.5 9.5 0 1 1 16 0M12 14l4.5-5", ring(12, 14.5, 1.2)],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5"],
  quantum: ["M3.6 16.5C2.2 14 4.9 9.6 9.6 7.1s9.4-2.1 10.8.4-1.3 6.9-6 9.4-9.4 2.1-10.8-.4Z", ring(12, 12, 2)],
  map: ["m9 4-6 2.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5ZM9 4v13.5M15 6.5V20"],
  radio: ["M12 13v8M8.5 9.5a5 5 0 0 1 7 0M5.5 6.5a9.2 9.2 0 0 1 13 0", ring(12, 13, 1)],
  scan: [ring(12, 12, 9), ring(12, 12, 4.5), "M12 12 18.3 5.7", ring(8, 15.5, 0.6)],
  ping: [ring(5, 12, 1.6), "M9.5 8a6 6 0 0 1 0 8M13.2 5a10.5 10.5 0 0 1 0 14M17 2.5a15 15 0 0 1 0 19"],
  shield: ["M12 2.8 19.2 5.8V11c0 4.9-3.1 8.4-7.2 10.2C7.9 19.4 4.8 15.9 4.8 11V5.8Z"],
  crosshair: [ring(12, 12, 6.5), "M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"],
  target: ["M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4", ring(12, 12, 3)],
  missile: ["M20.5 3.5c-3.4.2-6.4 1.7-8.6 4L6 13.4l4.6 4.6 5.9-5.9c2.3-2.2 3.8-5.2 4-8.6ZM8.2 15.8 4.5 19.5"],
  decoy: ["M12 2.5 15.5 9.5 12 8 8.5 9.5Z", "M12 11.5v5M8.8 12 6 16.2M15.2 12 18 16.2", ring(12, 19.3, 1.4), ring(4.8, 18.4, 1.4), ring(19.2, 18.4, 1.4)],
  noise: ["M12 8.5v0M9.3 11v0M14.7 10.8v0M12 13v0M9.5 15v0M14.5 15.2v0M12 5.2v0M12 18.6v0", "M7 7.8a8 8 0 0 0 0 8.4M17 7.8a8 8 0 0 1 0 8.4M4.6 5a12 12 0 0 0 0 14M19.4 5a12 12 0 0 1 0 14"],
  eject: ["m12 4 8 10H4ZM4 19h16"],
  danger: ["M12 3.5 22 20.5H2ZM12 10v5M12 17.5v.5"],
  mining: ["M4 8c5-4.5 11-4.5 16 0M12 5v3M9.5 8h5L14 21h-4Z"],
  salvage: ["m4 20 9-9M11 9l4 4M13 4l7 7-3 2-6-6ZM17 17v4M15 19h4"],
  cargo: ["M12 2.8 20.5 7.3v9.4L12 21.2l-8.5-4.5V7.3ZM3.5 7.3 12 12l8.5-4.7M12 12v9.2"],
  module: ["M7 7h10v10H7ZM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"],
  "module-1": [CHIP, "m10.5 10.2 1.8-1.4v6.6"],
  "module-2": [CHIP, "M10 10.4a2 2 0 0 1 4 0c0 1.8-4 2.7-4 4.9h4.2"],
  "module-3": [CHIP, "M10 8.8h4l-2.3 2.5a2.1 2.1 0 1 1-1.9 3"],
  beam: ["M3 12h10M16.5 8.5 20 5M17.5 12H22M16.5 15.5 20 19", ring(14.5, 12, 1.5)],
  "laser-swap": [ring(4, 6, 1.5), ring(4, 18, 1.5), "M7.5 6H14M7.5 18H14", "M18.5 5v14M15.8 7.8l2.7-2.8 2.7 2.8M15.8 16.2l2.7 2.8 2.7-2.8"],
  fracture: ["M10 4H4v16h5l2-5-3-3 3-4Z", "M14 4h6v16h-7l2-5-3-3 3-4Z"],
  disintegrate: ["M3.5 9.5h6v4.5h4.5v6.5H3.5Z", "M12.5 8h3v3h-3ZM17.8 12h2.7v2.7h-2.7ZM18 4h2.5v2.5H18ZM11.5 3h2v2h-2Z"],
  "focus-fracture": [CORNERS, "M11 7.5H7v9h3.5l1-3-2-1.5 2-2ZM13.5 7.5H17v9h-4l1-3-2-1.5 2-2Z"],
  "focus-disintegrate": [CORNERS, "M7 10h3.5v3.5H14V17H7ZM14 7h3v3h-3Z"],
  wiper: ["M3 16C5.5 8.5 18.5 8.5 21 16M12 19 7 10", ring(12, 19, 1.5)],
  fuel: ["M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3Z"],
  cooling: ["M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"],
  person: [ring(12, 7, 3.5), "M5 21c0-4.5 3-7.5 7-7.5s7 3 7 7.5"],
  heart: ["M12 20.5S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11.5-8.5 11.5Z"],
  camera: ["M3 7h4l2-3h6l2 3h4v13H3Z", ring(12, 13, 3.5)],
  star: ["m12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17.1l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8Z"]
};

/** The drawing of a tile's icon; nothing when it has none, or one this version does not know. */
export const iconPaths = (name: string | null | undefined): readonly string[] =>
  name && Object.hasOwn(TILE_ICONS, name) ? TILE_ICONS[name] : [];

const FLIGHT = "vehicle.state.flight";
/** A number the game means: in space it sends about 3.4e38 for a height that does not exist. */
const number = (value: unknown) => (typeof value === "number" && Math.abs(value) < 1e30 ? value : null);
const percent = (name: string, value: unknown) => (number(value) === null ? "" : `${name} ${Math.round(number(value)! * 100)}%`);
const counted = (values: Record<string, unknown>, type: string) => {
  const amount = countermeasureAmount(recordsAt("weapons.countermeasures.", values), type);
  return amount === null ? "" : `${amount} LEFT`;
};

/** Readings with words of their own. Any other telemetry field can be picked too: it shows as it is. */
export const TILE_READINGS: readonly { field: string; label: string; text: (values: Record<string, unknown>) => string }[] = [
  {
    field: `${FLIGHT}.state.is_landed`,
    label: "On ground / in flight",
    text: (values) => {
      const landed = values[`${FLIGHT}.state.is_landed`];
      return typeof landed === "boolean" ? (landed ? "ON GROUND" : "IN FLIGHT") : "";
    }
  },
  {
    field: `${FLIGHT}.instruments.radar_altitude`,
    label: "Height above ground",
    text: (values) => {
      const height = number(values[`${FLIGHT}.instruments.radar_altitude`]);
      return height === null ? "" : `GROUND ${Math.round(height)} m`;
    }
  },
  {
    field: `${FLIGHT}.instruments.speed`,
    label: "Speed",
    text: (values) => {
      const speed = number(values[`${FLIGHT}.instruments.speed`]);
      return speed === null ? "" : `${Math.round(speed)} m/s`;
    }
  },
  { field: `${FLIGHT}.instruments.quantum_fuel`, label: "Quantum fuel", text: (values) => percent("QT FUEL", values[`${FLIGHT}.instruments.quantum_fuel`]) },
  { field: `${FLIGHT}.instruments.hydrogen_fuel`, label: "Hydrogen fuel", text: (values) => percent("H2", values[`${FLIGHT}.instruments.hydrogen_fuel`]) },
  // Not fields: the game lists the countermeasures in no fixed order, so they are found by kind.
  { field: "decoys", label: "Decoys left", text: (values) => counted(values, "COUNTERMEASURE_TYPE_DECOY") },
  { field: "noise", label: "Noise left", text: (values) => counted(values, "COUNTERMEASURE_TYPE_NOISE") }
];

/** The second reading of a tile; "" when it has none, or when the game does not send it now. */
export function tileDetail(tile: Tile | null | undefined, values: Record<string, unknown>, format: (value: unknown) => string): string {
  if (!tile?.detail) return "";
  const known = TILE_READINGS.find((reading) => reading.field === tile.detail);
  if (known) return known.text(values);
  const value = values[tile.detail];
  return value === undefined || value === null ? "" : format(value);
}

/** What presses, and a dashboard card (its name goes in a strip). A display and a decoration have their own looks. */
export const canBeTile = (button: Pick<CockpitButton, "type">) => button.type !== "display" && button.type !== "decor";

type Known = { widget: { key?: CockpitButton["key"]; state?: CockpitButton["state"]; label: string; tile?: Tile | null } };

/**
 * The tile a classic button becomes: the one of the INSERT template that shows the same state,
 * else presses the same key, else has the same name. No match: a tile without an icon.
 */
export function guessTile(button: CockpitButton, templates: readonly Known[]): Tile {
  if (button.type === "card") return { icon: null, detail: null };
  const tiles = templates.filter((template) => template.widget.tile?.icon);
  const combo = (key: CockpitButton["key"] | undefined) =>
    key ? [key.code, !!key.ctrl, !!key.shift, !!key.alt, !!(key as { rightAlt?: boolean }).rightAlt].join() : null;
  const name = button.label.trim().toUpperCase();
  const found =
    (button.state.field && tiles.find(({ widget }) => widget.state?.field === button.state.field)) ||
    (button.key && button.press !== "sequence" && tiles.find(({ widget }) => combo(widget.key) === combo(button.key))) ||
    tiles.find(({ widget }) => widget.label === name);
  return found ? { ...found.widget.tile! } : { icon: null, detail: null };
}

/** Every button of a panel as a tile; those that are tiles already stay as they are. */
export function withTiles(buttons: readonly CockpitButton[], templates: readonly Known[]): CockpitButton[] {
  return buttons.map((button) => (canBeTile(button) && !button.tile ? { ...button, tile: guessTile(button, templates) } : button));
}
