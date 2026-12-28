import { APP_THEMES } from "../appThemes";
import type { Colors } from "../themeShapes";
import { screenLook } from "./tones";

/** The theme the page wears now: App.svelte tells, the screens follow. */
class Worn {
  #colors = $state.raw<Colors>(APP_THEMES[0].colors);
  look = $derived(screenLook(this.#colors));
  wear = (colors: Colors): void => {
    this.#colors = colors;
  };
}
export const worn = new Worn();
