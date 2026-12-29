// THE TOUR (after WELCOME, or from SETTINGS → HELP; PC main window only): what each stop shows and says. Data and rules only, for the tests.
import { mainTabs, TAB_NAMES, type MainTab } from "./windowing.ts";

export type TourStop = {
  id: string;
  title: string;
  /** What it is for. */
  text: string;
  /** One thing to do there. */
  start: string;
  /** What is lit, in the top bar: a CSS selector. */
  target: string;
  /** The tab opened behind the card; none: the one of the stop before stays. */
  opens?: MainTab;
};

const TAB_STOPS: Record<MainTab, { text: string; start: string; opens: boolean }> = {
  dashboard: {
    text: "Your ship and your character, live: speed, shields, fuel, weapons, health, missions. It fills in by itself once you are in the game.",
    start: "SHIP and ON FOOT are two pages. With AUTO, the right one shows when you sit down or get up.",
    opens: true
  },
  alerts: {
    text: "The app warns you out loud: shields down, fuel low, gear out. A beep, a voice, or your own file.",
    start: "Add one of the ready-made alerts, then listen to it. LANDING CALLS reads your height as you land.",
    opens: true
  },
  cockpit: {
    text: "Buttons for your ship. Each one presses a key of the game when you press it, and lights up with what the ship really does.",
    start: "Try the ready-made panel first. EDIT PANELS changes the buttons, and + PANEL adds one from the GALLERY.",
    opens: true
  },
  huds: {
    text: "Small windows over the game: shields, landing, mission… The game must be in Borderless mode.",
    start: "★ FROM THE GALLERY gives you a ready one, then MOVE HUDS puts it where you want.",
    opens: true
  },
  // Not opened: the app promises to read the gallery only when the player opens it.
  gallery: {
    text: "Everything ready to use: cockpit panels, HUDs, dashboards, widgets and themes. Ours come first, then what players share.",
    start: "+ ADD puts one in your app, and you can change it. No account needed.",
    opens: false
  },
  logbook: {
    text: "Every game session, read from the game's logs on this PC, past ones too: ships, missions, blueprints, money.",
    start: "Click a session for its details, to add a note or to copy it for Discord. STATS adds them all up.",
    opens: true
  },
  blueprints: {
    text: "The blueprints you have and those still to get: which missions give them, what they take to craft, and where to mine it.",
    start: "TO GET: click a ☆ on the one you want. TO CRAFT: pick yours. On scmdb.net already? LINK WITH SCMDB brings your list.",
    opens: true
  },
  trade: {
    text: "Prices reported by the players of UEX: where to sell, the best routes, fuel, ships. MY RUNS tells what you really earned.",
    start: "It is off until you press TURN ON.",
    opens: true
  },
  // Not opened: opening it asks the party's server whether it is open.
  social: {
    text: "Play as a party: create one, give its code to your friends, and see each other's ship, health and place on a map.",
    start: "Nothing about you is sent until you create or join a party. The tab says so when parties are paused.",
    opens: false
  }
};

/** Every stop, in the order of the top bar. `gallery`: this app has the GALLERY. */
export function tourStops(gallery: boolean): TourStop[] {
  const tabs = mainTabs(gallery).map((tab): TourStop => {
    const { text, start, opens } = TAB_STOPS[tab];
    return { id: tab, title: TAB_NAMES[tab], text, start, target: `#${tab}-tab`, ...(opens ? { opens: tab } : {}) };
  });
  const layout: TourStop = {
    id: "layout",
    title: "✎ EDIT LAYOUT",
    text: "The dashboard is yours: move the cards, resize them, remove some, add others.",
    start: "Press ✎, drag a card, then DONE. DASHBOARDS has others: take one in its GALLERY, or make your own.",
    target: '[data-tour="layout"]',
    opens: "dashboard"
  };
  return [
    ...tabs.flatMap((stop) => (stop.id === "dashboard" ? [stop, layout] : [stop])),
    {
      id: "phone",
      title: "PHONE",
      text: "A phone or a tablet on the same Wi-Fi becomes a second screen: dashboard, cockpit buttons, logbook.",
      start: "Press PHONE, TURN ON, then scan the code.",
      target: '[data-tour="phone"]',
      // Its bar is the shortest: PHONE and SETTINGS are whole in the smallest window.
      opens: "cockpit"
    },
    {
      id: "settings",
      title: "⚙ SETTINGS",
      text: "Themes, text size, connection, updates, and a backup of everything you set up.",
      start: "This tour is in ⚙ → HELP. Something wrong, or an idea? ✉ FEEDBACK, just beside, needs no account.",
      target: '[data-tour="settings"]'
    }
  ];
}

/** The stop a key leads to: null for another key, or at either end. */
export function tourKey(key: string, at: number, count: number): number | null {
  const next = key === "ArrowRight" ? at + 1 : key === "ArrowLeft" ? at - 1 : -1;
  return next >= 0 && next < count ? next : null;
}
