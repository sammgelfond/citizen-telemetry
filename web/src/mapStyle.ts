/** SETTINGS → MAP STYLE: how every map of the app is drawn (the same map, with the same places). */

import { writable } from "svelte/store";

export type MapStyleId = "night" | "starmap";

export const MAP_STYLES: readonly { id: MapStyleId; label: string }[] = [
  { id: "night", label: "NIGHT SKY" },
  { id: "starmap", label: "STAR MAP" }
];

/** Set from the state message in each window; the maps follow it. */
export const mapStyle = writable<MapStyleId>("night");

export function mapStyleOf(raw: unknown): MapStyleId {
  return MAP_STYLES.find((style) => style.id === raw)?.id ?? "night";
}
