// WHAT'S NEW (after an update, PC only): the recap of each version. Data and rules only, for the tests.

export type Recap = {
  /** "X.Y.0", also a heading of CHANGELOG.md (a test checks). */
  version: string;
  /** What a player notices, the biggest first: a name, then one line. */
  items: readonly { name: string; text: string }[];
};

/** The newest first. Each version with something to show gets one before its release. */
export const RECAPS: readonly Recap[] = [
  {
    version: "2.1.0",
    items: [
      { name: "A DASHBOARD YOU CAN SHAPE", text: "EDIT LAYOUT has ready-made layouts, UNDO, FIT TO WINDOW, new cards, and another look for a card (⋯). A layout you saved does not change." },
      { name: "SHIP & SHIELDS", text: "A big card: your ship inside its four shields. It turns orange, then red, with the hull." },
      { name: "COCKPIT TILES", text: "Buttons with an icon, the state of the game and a second reading. EDIT PANELS → MAKE TILES turns a panel you already have into tiles." },
      { name: "READY-MADE PANELS REDONE", text: "COMPLETE is the whole ship in two pages. SALVAGE and MINING follow the order of the work. They are in EDIT PANELS → + PANEL." },
      { name: "ONE BAR AT THE TOP", text: "Tabs, LIVE light and buttons on one line. The address and CONNECT are in SETTINGS → TELEMETRY: click LIVE." },
      { name: "A BETTER LOGBOOK", text: "Restarts joined, real playing time, a search, and COPY FOR DISCORD." },
      { name: "TEXT SIZE", text: "NORMAL, LARGE or LARGER, in SETTINGS → APPEARANCE." },
      { name: "QUIETER SHIELD ALERTS", text: "No more false “shields low” in NAV mode." }
    ]
  }
];

const numbers = (version: string): number[] => version.split("-")[0].split(".").map(Number);

function isNewer(version: string, than: string): boolean {
  const [left, right] = [numbers(version), numbers(than)];
  const index = left.findIndex((part, at) => part !== (right[at] ?? 0));
  return index >= 0 && left[index] > (right[index] ?? 0);
}

/** The recaps the player has not seen; `seen` is null for one who comes from a version without them. */
export function unseenRecaps(seen: string | null): readonly Recap[] {
  return seen === null ? RECAPS : RECAPS.filter((recap) => isNewer(recap.version, seen));
}
