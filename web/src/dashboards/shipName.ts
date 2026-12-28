import { gameName, type ItemNames } from "../weapons";
import { shipDisplayName } from "../visuals";

/** The ship as its owner named it, else as the game calls it; null without a ship. */
export function nameOfShip(names: ItemNames, values: Record<string, unknown>): string | null {
  for (const field of ["name", "class_name"]) {
    const value = values[`vehicle.state.${field}`];
    const name = gameName(names, value)?.name ?? shipDisplayName(value);
    if (name) return name;
  }
  return null;
}
