/**
 * NEW TELEMETRY: the values the game sends that the app does not know yet (`game_schema.py`
 * compares the schema built into StarCitizen.exe with the app's own at each connection).
 * Data and text only.
 */

export interface TelemetrySchemaState {
  /** "game": decoded with StarCitizen.exe's own schema; "app": with the app's. */
  source: "game" | "app";
  /** Every value only the game knows, as the pickers name it ("vehicle.state.x"; "*" for 0, 1, 2…). */
  newFields: string[];
  /** Those the player has not pressed OK for yet. */
  unseen: string[];
}

/** Names written out in the notice; the rest is "+N MORE". */
export const NOTICE_NAMES = 3;

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function parseTelemetrySchema(value: unknown): TelemetrySchemaState | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.source !== "game" && record.source !== "app") return null;
  return { source: record.source, newFields: strings(record.newFields), unseen: strings(record.unseen) };
}

function values(count: number): string {
  return `${count} NEW VALUE${count === 1 ? "" : "S"}`;
}

/** The notice under the header: what is new and not seen yet, else null. */
export function newTelemetryNotice(state: TelemetrySchemaState | null): { title: string; names: string } | null {
  if (!state || state.unseen.length === 0) return null;
  const shown = state.unseen.slice(0, NOTICE_NAMES).join(", ");
  const more = state.unseen.length - NOTICE_NAMES;
  return {
    title: `NEW TELEMETRY · THE GAME SENDS ${values(state.unseen.length)}`,
    names: more > 0 ? `${shown} +${more} MORE` : shown
  };
}

/** SETTINGS → TELEMETRY: one line on which schema decodes the stream. */
export function telemetrySchemaText(state: TelemetrySchemaState | null): string {
  if (!state) return "Not connected to the game yet";
  if (state.source === "app") return "The app's own (StarCitizen.exe could not be read)";
  return state.newFields.length
    ? `Read from StarCitizen.exe · ${values(state.newFields.length).toLowerCase()} the app does not show yet`
    : "Read from StarCitizen.exe · nothing new";
}
