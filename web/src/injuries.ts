/**
 * Injuries the game announced in its Game.log (injuries.py), sent as `injuries` in each state
 * message, for the ON FOOT STATUS card. Data only. The last one for each part of the body: the
 * game says when one starts, not when it is treated.
 */

export type BodyPart = "head" | "torso" | "left-arm" | "right-arm" | "left-leg" | "right-leg";
/** The medical bed it needs: 3 for a minor injury, 1 for a severe one. */
export type InjuryTier = 1 | 2 | 3;
export type Injury = { part: BodyPart; tier: InjuryTier; severity: string; at: string };

/** Same parts as BODY_PARTS in injuries.py (a test reads them). */
export const PART_NAMES: Readonly<Record<BodyPart, string>> = {
  head: "HEAD",
  torso: "TORSO",
  "left-arm": "LEFT ARM",
  "right-arm": "RIGHT ARM",
  "left-leg": "LEFT LEG",
  "right-leg": "RIGHT LEG"
};

export function parseInjuries(raw: unknown): Injury[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (typeof item !== "object" || item === null) return [];
    const { part, tier, severity, at } = item as Record<string, unknown>;
    if (typeof part !== "string" || !Object.hasOwn(PART_NAMES, part)) return [];
    if (tier !== 1 && tier !== 2 && tier !== 3) return [];
    return [{ part: part as BodyPart, tier, severity: typeof severity === "string" ? severity : "", at: typeof at === "string" ? at : "" }];
  });
}

/** When it was announced, on the player's clock ("19:24"), or "" when the log gave no time. */
export function injuryTime(at: string): string {
  const time = new Date(at);
  if (Number.isNaN(time.getTime())) return "";
  return `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
}
