import { writable } from "svelte/store";

/** TRY IT, in the GALLERY: a theme on the whole app until the player keeps it or puts theirs back. This window only, and nothing is saved. */
export type ThemeTrial = {
  title: string;
  by: string;
  /** As lookText writes it. */
  text: string;
  /** Adds it to the player's themes and has the app wear it: what it wears then, or why it did not work. */
  keep: () => Promise<{ worn: string } | { error: string }>;
};
export const themeTrial = writable<ThemeTrial | null>(null);
