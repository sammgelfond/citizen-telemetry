/** The tabs of the page a phone, a tablet or another PC opens, in their order. */
export const PHONE_TABS = ["cockpit", "dashboard", "logbook", "blueprints", "trade"] as const;
export type PhoneTab = (typeof PHONE_TABS)[number];

/** The tab the ← and → keys go to from this one; null at either end, or for another key. */
export function phoneTabByKey(tab: string, key: string): PhoneTab | null {
  const step = key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0;
  const at = (PHONE_TABS as readonly string[]).indexOf(tab);
  return step === 0 || at < 0 ? null : (PHONE_TABS[at + step] ?? null);
}

/** Where ↑ and ↓ turn the cockpit's pages: -1 back, 1 on; 0 for another key. */
export function pageStepByKey(key: string): -1 | 0 | 1 {
  return key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
}
