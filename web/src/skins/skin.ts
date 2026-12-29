/** The looks of the dashboards' screens (mfd/), for the COCKPIT's widgets and the HUDs: "sc" is STARFIGHTER, "jet" is FAST JET. Data only (Node tests load this file). */
export type Skin = "jet" | "sc";

/** The look a panel theme gives, or null for those made of plain CSS (themes.css). */
export const skinOf = (theme: string | undefined): Skin | null => (theme === "fast-jet" ? "jet" : theme === "starfighter" ? "sc" : null);

/** The colours of the ready-made widgets (templates.ts, presets.ts): here they are the theme's own. One the player chose stays. */
const OURS: Readonly<Record<string, "ok" | "warn" | "bad">> = { "#5dd39e": "ok", "#ffb347": "warn", "#ff5a4a": "bad" };

export function skinAccent(color: string | null, skin: Skin | null): string | null {
  const ours = color && skin ? OURS[color.toLowerCase()] : undefined;
  return ours ? `var(--${ours})` : color;
}

/** The same for a reading, a bar or a band of a gauge: what is well has no colour of its own (""). */
export function skinReading(color: string | null, skin: Skin | null): string | null {
  const ours = color && skin ? OURS[color.toLowerCase()] : undefined;
  return ours === "ok" ? "" : ours ? `var(--${ours})` : color;
}

/** A path with cut corners: `where` names them (tl, tr, br, bl). */
export function cut(x: number, y: number, w: number, h: number, c = 10, where = "tlbr"): string {
  const [tl, tr, br, bl] = ["tl", "tr", "br", "bl"].map((corner) => (where.includes(corner) ? c : 0));
  return `M${x + tl} ${y}H${x + w - tr}l${tr} ${tr}V${y + h - br}l${-br} ${br}H${x + bl}l${-bl} ${-bl}V${y + tl}Z`;
}

/** The same place with round ends: a widget whose shape is ROUND. */
export function pill(x: number, y: number, w: number, h: number): string {
  const r = Math.min(w, h) / 2;
  const arc = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `M${x + r} ${y}H${x + w - r}${arc(r, r)}V${y + h - r}${arc(-r, r)}H${x + r}${arc(-r, -r)}V${y + r}${arc(r, -r)}Z`;
}
