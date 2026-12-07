/**
 * LOCATION: where the player is, from `actor.state.location` and `actor.state.crime_stat`
 * (PTU 13359551 and later), drawn at the top of the ENVIRONMENT card. Data only.
 *
 * LIVE sends no location, so the block never shows there. CrimeStat is read only when a location
 * came too: when the app's own schema decodes a LIVE frame, `crime_stat` prints a 0 the game never
 * sent (CLAUDE.md, telemetry schema).
 */

const L = "actor.state.location.";

export interface LocationView {
  /** The place itself, the innermost name ("Lorville"), else null. */
  place: string | null;
  /** The places around it, outermost first ("Stanton", "Hurston"). */
  around: string[];
  jurisdiction: string | null;
  armistice: boolean;
  /** The player's CrimeStat (0–5), or null when not sent. */
  crimeStat: number | null;
}

function name(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The block to show, or null when the game sends no location. */
export function locationView(values: Record<string, unknown>): LocationView | null {
  const paths = Object.keys(values).filter((path) => path.startsWith(L));
  if (paths.length === 0) return null;
  const steps = new Map<number, string>();
  for (const path of paths) {
    const match = /^actor\.state\.location\.hierarchy\.(\d+)\.display_name$/.exec(path);
    const shown = match ? name(values[path]) : null;
    if (match && shown) steps.set(Number(match[1]), shown);
  }
  const names = [...steps.entries()].sort(([a], [b]) => a - b).map(([, shown]) => shown);
  const crime = values["actor.state.crime_stat"];
  const crimeStat = typeof crime === "number" && Number.isInteger(crime) && crime >= 0 ? crime : null;
  return {
    place: names.at(-1) ?? null,
    around: names.slice(0, -1),
    jurisdiction: name(values[`${L}jurisdiction.display_name`]),
    armistice: values[`${L}armistice_zone`] === true,
    crimeStat
  };
}
