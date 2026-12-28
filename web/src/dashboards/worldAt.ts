import { locate } from "../partyMap";
import { hasLook } from "../worlds";

/** The planet or moon at the end of a trail of places ("Stanton", "Hurston", "Lorville"), one that can be drawn; null without one. */
export function worldAt(trail: readonly string[]): string | null {
  const named = [...trail].reverse().find(hasLook);
  if (named) return named;
  // A station: its planet, or the moon it is at.
  const steps = locate(trail)?.key.split("/") ?? [];
  return steps.reverse().find(hasLook) ?? null;
}
