/** SETTINGS → TEXT SIZE on the screens: they are drawn, not written in rem. Data only (Node tests load this file). */

/** A text's size once grown: the small ones follow in full, the large figures less, they are read from afar already. */
export function grown(size: number, scale: number): number {
  const share = Math.max(0.4, Math.min(1, 1 - (size - 15) * 0.04));
  return size * (1 + (scale - 1) * share);
}

/** That size, or less in a place too short for it. `wide`: the text's width at size 1. */
export const fitted = (size: number, wide: number, room: number): number => (wide * size > room ? room / wide : size);

/** About as wide as a text is at size 1 in the letters of the "sc" screens (Electrolize), a little more to be safe. */
export function widthAtOne(text: string): number {
  let wide = 0;
  for (const letter of text) wide += /[ .:,'·|1]/.test(letter) ? (letter === "1" ? 0.42 : 0.26) : letter === "%" ? 0.98 : /[a-z]/.test(letter) ? 0.55 : 0.68;
  return wide;
}
