/** SETTINGS → STREAM DECK (stream_deck.rs): whether the plugin of the Stream Deck software may connect, and does. */

const STATUSES = ["off", "waiting", "connected", "problem"] as const;

export type StreamDeckStatus = (typeof STATUSES)[number];

export type StreamDeckState = { enabled: boolean; status: StreamDeckStatus; problem: string | null; /** The plugin is of another version than the app. */ outdated: boolean };

export function parseStreamDeck(raw: unknown): StreamDeckState | null {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const status = STATUSES.find((known) => known === data.status);
  if (!status) return null;
  return { enabled: data.enabled === true, status, problem: typeof data.problem === "string" ? data.problem : null, outdated: data.outdated === true };
}

export const STREAM_DECK_LABELS: Record<StreamDeckStatus, string> = {
  off: "OFF",
  waiting: "WAITING FOR THE PLUGIN",
  connected: "CONNECTED",
  problem: "PROBLEM"
};

/** What it does, or what to do next. */
export function streamDeckHint(state: StreamDeckState): string {
  switch (state.status) {
    case "off":
      return "Puts your cockpit buttons and the game's values on the keys of an Elgato Stream Deck, with the Citizen Telemetry plugin.";
    case "waiting":
      return "Install the plugin below, then drag Cockpit button or Value onto a key in the Stream Deck software. Already installed? It connects by itself once a key uses it.";
    case "connected":
      if (state.outdated) return "The plugin is connected, but it is not the one of this version of the app: update it below.";
      return "The plugin is connected. Pick what each key does in the Stream Deck software.";
    case "problem":
      return state.problem ?? "The plugin cannot reach the app.";
  }
}
