import type { BodyPart, InjuryTier } from "./injuries.ts";

/** The player on foot: a flat, abstract body of plain shapes, one group for each part that can be hurt. */

export type Hurt = { part: BodyPart; tier: InjuryTier };
export type FigureTone = "good" | "caution" | "danger" | "none";

/** Points from the body's middle line, for one side of it: the other side is the same, turned over. */
const HEAD = ["-13,42 13,42 19,54 17,75 8,89 -8,89 -17,75 -19,54"];
const NECK = ["-8,93 8,93 12,101 -12,101"];
const HALF_TORSO = [
  "1.5,106 24,103 43,112 40,150 30,172 1.5,179",
  "1.5,184 29,177 26,202 28,221 1.5,227",
  "1.5,232 29,226 35,246 32,257 9,273 1.5,273"
];
const ARM = ["47,112 59,116 67,131 70,181 59,186 46,152", "60,191 71,186 77,206 76,246 67,248 61,216", "67,253 77,251 80,268 74,285 67,276"];
const LEG = [
  "36,261 41,290 37,349 17,352 9,302 8,279",
  "17,357 37,354 34,369 26,375 18,369",
  "16,374 26,380 36,374 40,400 33,443 21,443 15,406",
  "21,448 33,448 41,461 37,467 18,467 17,460"
];

const turned = (shapes: readonly string[]) => shapes.map((shape) => shape.replace(/(-?)([\d.]+),/g, (_, minus, x) => `${minus ? "" : "-"}${x},`));

/** The figure faces us: the player's left is on our right. */
export const SHAPES: Record<BodyPart, readonly string[]> = {
  head: HEAD,
  torso: [...NECK, ...HALF_TORSO, ...turned(HALF_TORSO)],
  "left-arm": ARM,
  "right-arm": turned(ARM),
  "left-leg": LEG,
  "right-leg": turned(LEG)
};

type Palette = { body: string; caution: string; danger: string; tiers: Record<InjuryTier, string> };
const DARK: Palette = { body: "#5fd3ee", caution: "#ffa52b", danger: "#ff4638", tiers: { 3: "#ffc44a", 2: "#ff8c26", 1: "#ff4638" } };
/** On a light card. */
const LIGHT: Palette = { body: "#146892", caution: "#ba6200", danger: "#c8201a", tiers: { 3: "#b07400", 2: "#c45400", 1: "#c8201a" } };

/** The colour of each part: a hurt one is filled with its tier's, a low health colours the others. */
export function look(hurt: readonly Hurt[], tone: FigureTone, onLight: boolean): { part: BodyPart; colour: string; hurt: boolean }[] {
  const palette = onLight ? LIGHT : DARK;
  const calm = tone === "caution" || tone === "danger" ? palette[tone] : palette.body;
  return (Object.keys(SHAPES) as BodyPart[]).map((part) => {
    const injury = hurt.find((one) => one.part === part);
    return { part, colour: injury ? palette.tiers[injury.tier] : calm, hurt: !!injury };
  });
}
