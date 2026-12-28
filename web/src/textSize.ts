/** SETTINGS → TEXT SIZE: the size every text of the app's windows and of the phone's page follows (they are in rem). The HUDs have their own. */

import { writable } from "svelte/store";

export type TextSizeId = "normal" | "large" | "larger";

/** `pixels` is the root's font size. */
export const TEXT_SIZES: readonly { id: TextSizeId; label: string; pixels: number }[] = [
  { id: "normal", label: "NORMAL", pixels: 16 },
  { id: "large", label: "LARGE", pixels: 18 },
  { id: "larger", label: "LARGER", pixels: 20 }
];

/** How much bigger than usual the texts are: the cockpit's cards take it back, their own SIZE rules there. */
export const textScale = writable(1);

export function textSize(raw: unknown): TextSizeId {
  return TEXT_SIZES.find((size) => size.id === raw)?.id ?? "normal";
}

const OWN_KEY = "own-text-size";

/** The size chosen on this phone or tablet, for it only; null: the PC's. */
export function storedOwnTextSize(): TextSizeId | null {
  return TEXT_SIZES.find((size) => size.id === localStorage.getItem(OWN_KEY))?.id ?? null;
}

export function storeOwnTextSize(id: TextSizeId | null): void {
  if (id) localStorage.setItem(OWN_KEY, id);
  else localStorage.removeItem(OWN_KEY);
}

export function applyTextSize(id: TextSizeId): void {
  const { pixels } = TEXT_SIZES.find((size) => size.id === id) ?? TEXT_SIZES[0];
  const root = document.documentElement;
  root.style.fontSize = `${pixels}px`;
  root.dataset.textSize = id;
  textScale.set(pixels / 16);
}
