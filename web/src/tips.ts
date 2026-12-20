/** TIPS: one line the first time a new player opens a tab. Keep the ids in step with TIPS in preferences.rs. */
export const TIPS = {
  cockpit: "Each button presses one key of the game, when you press it. EDIT PANELS changes them, and PHONE turns your phone into this cockpit.",
  huds: "A HUD is a small window over the game, in Borderless mode. Show one, then MOVE HUDS puts it where you want.",
  logbook: "Your game sessions, read from the game's logs on this PC. Click one for its missions and purchases, to add a note or to copy it for Discord."
} as const;

export type TipId = keyof typeof TIPS;
export const TIP_IDS = Object.keys(TIPS) as TipId[];

/** The state's `tips`: those not closed yet. */
export function parseTips(raw: unknown): TipId[] {
  return Array.isArray(raw) ? TIP_IDS.filter((id) => raw.includes(id)) : [];
}
