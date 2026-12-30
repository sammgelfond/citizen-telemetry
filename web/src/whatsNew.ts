// WHAT'S NEW (after an update, PC only): the recap of each version. Data and rules only, for the tests.

export type Recap = {
  /** "X.Y.Z", also a heading of CHANGELOG.md (a test checks). */
  version: string;
  /** What a player notices, the biggest first: a name, then one line. */
  items: readonly { name: string; text: string }[];
};

/** The newest first. Each X.Y.0 gets one before its release, and so does a fix version with something to show. */
export const RECAPS: readonly Recap[] = [
  {
    version: "2.12.0",
    items: [
      { name: "TWO NEW LOOKS FOR COCKPIT AND HUDS", text: "STARFIGHTER and FAST JET, after the dashboards of the same names: panels, buttons and cards, in your theme's colours. What you have does not change." },
      { name: "EVERYTHING READY IN THE GALLERY", text: "Each list starts with ★ OURS, then what players made. + PANEL and ADD A HUD lead there, and + ADD brings you back with it in place." },
      { name: "QUICKER COCKPIT ON PHONE AND TABLET", text: "A button sends its key as you touch it, no longer when you lift your finger. Slide to change page: nothing is sent." },
      { name: "SMOOTHER PHONES AND TABLETS", text: "The page keeps up with your flight, and a slow device gets a lighter one by itself. Your ship in 3D turns with your finger, then comes back." },
      { name: "TEXT SIZE ON EVERY DASHBOARD", text: "FAST JET, STARFIGHTER and your own follow it too. SETTINGS → APPEARANCE on the PC, Aa on the phone." },
      { name: "FULL SCREEN, ALWAYS AT THE SAME PLACE", text: "In the bar at the top, on the PC and the phone. The pages of LOGBOOK, BLUEPRINTS and TRADE are at the right of the title." },
      { name: "TITLES, ONE AT A TIME", text: "Your ship's name each time you sit in it, and only once. None when you get up, and a station is no longer followed by its system." },
      { name: "↻ ON THE PHONE'S PAGE", text: "It loads the page again, and says UPDATE when your PC has a newer one. On another PC, ↑ ↓ turn the pages of the COCKPIT." }
    ]
  },
  {
    version: "2.11.0",
    items: [
      { name: "DASHBOARDS OF YOUR OWN", text: "DASHBOARD → DASHBOARDS ▾ (it was STYLE): start from one of our nine or an empty one, and lay it out like a HUD. ORIGINAL, BRIDGE and your layouts stay." },
      { name: "SCREENS LIKE A COCKPIT'S", text: "FAST JET has a fighter jet's screens, STARFIGHTER those of a Star Citizen ship. Press a name on the edge of a screen: it changes page." },
      { name: "YOUR SHIP IN 3D", text: "On those dashboards, in the middle of its shields. Its model comes from FleetYards.net the first time you fly it." },
      { name: "DASHBOARDS IN THE GALLERY", text: "TRY IT shows one with your own values: keep it, or go back to yours. SHARE sends yours to the other players." },
      { name: "HOLOGRAM, RADAR AND AMBER", text: "Three new themes for the whole app, in SETTINGS → APPEARANCE." },
      { name: "TITLES FOR WHAT YOU EARN", text: "A mission's money and items, and a blueprint you receive, over the game. With TITLES on, in HUDS: untick them under REWARDS if you prefer." },
      { name: "A BETTER PAGE ON YOUR PHONE", text: "The screen stays on, Aa sets the text size, and you can write LOGBOOK notes. A page left open since before this update needs one last refresh." },
      { name: "HYDROGEN AND FLIGHT", text: "FUEL says how long your hydrogen lasts even at rest. FLIGHT shows COUPLED and CRUISE beside the speed." }
    ]
  },
  {
    version: "2.10.0",
    items: [
      { name: "BLUEPRINTS HAS ITS TAB", text: "Between LOGBOOK and TRADE: those you have, those still to get with the missions that give them, and those you want to craft." },
      { name: "TO CRAFT", text: "BLUEPRINTS → TO CRAFT: pick what you want to make. All its materials are added up, with the fewest places to mine them." },
      { name: "WHAT QUALITY CHANGES", text: "Each recipe has a bar for each material: move it and see what you win, or lose, with a better one." },
      { name: "LINK WITH SCMDB", text: "In BLUEPRINTS: three steps, and your blueprints are the same in the app and on scmdb.net, both ways. Off until you turn it on." },
      { name: "WHERE IS CONNECT TO SCMDB?", text: "It left the top of the LOGBOOK for LINK WITH SCMDB, with the file of your past missions. If you were connected, you still are." }
    ]
  },
  {
    version: "2.9.0",
    items: [
      { name: "TITLES", text: "The name of the place you reach, or of the ship you get into, a few seconds over the game, with a sound if you like. Turn it on in HUDS." },
      { name: "MAKE YOUR OWN THEME", text: "SETTINGS → APPEARANCE → + MAKE YOURS. Pick six colours, see them live on a dashboard, and FIX IT mends what could not be read." },
      { name: "THEMES IN THE GALLERY", text: "Those of other players, and 8 of ours. TRY IT wears one at once: keep it, or put yours back." },
      { name: "THE GALLERY HAS ITS TAB", text: "At the top, between HUDS and LOGBOOK: panels, HUDs, widgets and themes in one place." },
      { name: "A TOUR OF THE APP", text: "What each tab is for, shown in the app itself. SETTINGS → HELP → TAKE THE TOUR." },
      { name: "SETTINGS STAYS IN SIGHT", text: "In a small window, the bar at the top shortens itself instead of pushing its last button out." }
    ]
  },
  {
    version: "2.8.0",
    items: [
      { name: "THE GALLERY", text: "Cockpit panels, HUDs and widgets made by players, and 28 of ours to begin with. COCKPIT → GALLERY: see what each button presses, then add it in one click." },
      { name: "SHARE YOURS", text: "GALLERY → SHARE MINE. No account needed, and your player name is never sent. TAKE BACK removes it whenever you want." },
      { name: "ONLY THE WIDGET YOU LIKE", text: "In a panel of the GALLERY, click a widget, then SAVE AS TEMPLATE: it waits for you in INSERT → MINE." },
      { name: "A NEW VERSION? YOU CHOOSE", text: "When its maker changes a panel you took, the GALLERY shows both. Replace yours, keep both, or keep yours." },
      { name: "AN ACCOUNT, IF YOU WANT ONE", text: "Connect with Discord to find what you shared on any PC. The app never sees your password, and everything works without it." },
      { name: "CLOUD SAVE", text: "SETTINGS → CLOUD SAVE, with that account: your panels, HUDs, dashboards and alerts on your other PC. Pictures and voice lines stay here." }
    ]
  },
  {
    version: "2.7.0",
    items: [
      { name: "LANDING CALLS", text: "Your height read aloud as you come down to land, with \"Check gear\" and \"Too fast\". ALERTS & SOUNDS → LANDING CALLS. Off until you turn it on." },
      { name: "TRADE: THE WAY BACK TOO", text: "TRADE → ROUTES → ROUND TRIP: what to sell there, what to bring back, and the total for both. The best one is on the TRADE card." },
      { name: "BACKUP", text: "SETTINGS → HELP: everything you set up in one file. Restore it after a mistake, or on a new PC." },
      { name: "YOUR SETTINGS SURVIVE A POWER CUT", text: "The app keeps a copy of its settings, puts it back when a file is damaged, and tells you." },
      { name: "LIGHTER HUDS", text: "With four HUDs, the app uses about a third less memory. Nothing to do." },
      { name: "FIXED, FROM YOUR REPORTS", text: "Missions you no longer have, a false THRUST ALERT in a quantum jump, FUEL LOW with the engines off, and more." }
    ]
  },
  {
    version: "2.6.2",
    items: [
      { name: "CHRISTMAS, A NEW THEME", text: "Pine green and gold, snow on the cards and a string of lights, on the phone too. Pick it in SETTINGS → APPEARANCE. Happy holidays!" }
    ]
  },
  {
    version: "2.6.1",
    items: [
      { name: "HOW MANY SCU?", text: "TRADE says how many SCU a shop has to sell, and at least how many it still buys (\"600+ SCU\"), when UEX's players saw it." },
      { name: "ROUTES YOU CAN REALLY SELL", text: "ROUTES no longer counts more than the shop at the other end still buys. WHERE TO SELL advises one that takes your whole load." }
    ]
  },
  {
    version: "2.6.0",
    items: [
      { name: "TRADE, A NEW TAB", text: "Prices from UEX, reported by players: what your place buys and sells, where to sell, routes, refineries, fuel and ships. Off until you press TURN ON." },
      { name: "MY RUNS", text: "TRADE → MY RUNS: what each trade run really earned, what is in your hold and your best routes. Keep the app open while you trade." },
      { name: "HOW FAR YOUR TANK GOES", text: "The FUEL card gives your quantum range in Gm. It gets exact after your first jump of 3 Gm or more." },
      { name: "A TRADE CARD", text: "EDIT LAYOUT → + ADD CARD: the prices where you are, or where you are jumping to. On the phone too." },
      { name: "LOW FUEL? THE NEAREST PUMP", text: "With TRADE on, a strip names the nearest pump when a tank is at 25 % or less." }
    ]
  },
  {
    version: "2.5.1",
    items: [
      { name: "RESIZING A HUD WORKS AGAIN", text: "HUDS → MOVE HUDS: dragging a HUD's corner only resizes it, and stops when you let go. If one of yours has a wrong size, drag its corner again." }
    ]
  },
  {
    version: "2.5.0",
    items: [
      { name: "HUDS REDRAWN", text: "HUDS → ADD A HUD: seven HUDs with big digits. + ADD puts one over the game at once. Yours do not change." },
      { name: "HUDS STAY OVER THE GAME", text: "A HUD could end up behind Star Citizen: the app now puts it back on top. The game has to be in Borderless window mode." },
      { name: "A SECOND DASHBOARD: BRIDGE", text: "DASHBOARDS ▾, at the top: the flight in a band, and a NOW card that follows the fight, the jump or the landing. ORIGINAL and your layout stay as they are." },
      { name: "ALERTS IN ONE CLICK", text: "ALERTS & SOUNDS: twelve ready-made alerts to add, and SOUNDS ON to turn everything off at once. Your alerts are kept." },
      { name: "YOUR STATS", text: "LOGBOOK → STATS: hours a week, the ships you fly most, your missions and your best sessions." },
      { name: "STREAM CARD, FOR OBS", text: "HUDS, at the bottom → COPY OBS LINK: your ship, shields, speed and fuel on your stream, never your name. Off until you turn it on." }
    ]
  },
  {
    version: "2.4.1",
    items: [
      { name: "SHARE YOUR DASHBOARD", text: "EDIT LAYOUT → EXPORT writes your layout in a file, IMPORT… opens one from another player. UNDO brings yours back." },
      { name: "YOUR JUMP ON THE MAP", text: "Your pin follows the distance left, and no longer stops halfway." }
    ]
  },
  {
    version: "2.4.0",
    items: [
      { name: "MAP, A NEW CARD", text: "Your system, your place and your jump as it goes. DASHBOARD: EDIT LAYOUT → + ADD CARD. Also for your cockpit panels, the HUDs and the phone." },
      { name: "A MAP IN 3D, IN TWO STYLES", text: "NIGHT SKY, in your theme's colours, or STAR MAP, like the game's own: SETTINGS → APPEARANCE → Map style." },
      { name: "HOW FAR IS IT?", text: "On the DASHBOARD's map, click a place for its distance, zoom with the wheel, drag to move, or look at STANTON, PYRO or NYX." },
      { name: "YOUR MISSIONS ON THE MAP", text: "A flag at the planet or moon a mission sends you to, when the game marks it on one." },
      { name: "IT CONNECTS BY ITSELF", text: "Open the app and the game in any order: no more CONNECT at each start. DISCONNECT or STOP WAITING stops it." },
      { name: "SOCIAL IS PAUSED", text: "We are asking CIG whether players may share their telemetry in a party. Until they answer, no party can be created or joined." }
    ]
  },
  {
    version: "2.3.0",
    items: [
      { name: "BLUEPRINTS YOU WANT", text: "The BLUEPRINTS tab: click a ☆ and see which missions give that blueprint, for whom, where, and the reputation they ask for." },
      { name: "TOLD ON THE RIGHT MISSION", text: "A strip and a chime when a mission you accept can give a blueprint you want, and a strip when you receive it. ♪ SOUND, in WANTED, turns the chime off." },
      { name: "MISSIONS: WHAT THEY CAN GIVE", text: "The MISSIONS card lists the blueprints of the mission: ★ those you want, ✓ those you have. In the cockpit, the HUDs and on the phone too." },
      { name: "STREAM DECK", text: "Your cockpit buttons and any game value on an Elgato Stream Deck. SETTINGS → STREAM DECK → INSTALL THE PLUGIN. Off until you turn it on." },
      { name: "FIVE THEMES REDONE", text: "SALVAGE, STRIKE, HAULER and PRESTIGE have a new look, and CRIMSON replaces STARLINER. SETTINGS → APPEARANCE." },
      { name: "CLEARER SHIELDS", text: "Each side now empties towards its middle: left and right look alike, and the weak side stands out." }
    ]
  },
  {
    version: "2.2.0",
    items: [
      { name: "PLAY WITH FRIENDS: SOCIAL", text: "Create a party, give its code: see each other's ship, shields, health, mission and the latest news. Up to 16 players, in teams if you like." },
      { name: "A MAP OF WHERE EVERYONE IS", text: "The game's own planets and stations. MY POSITION places you exactly: type /showlocation in the game's chat, then press it." },
      { name: "YOU CHOOSE WHAT YOU SHARE", text: "SOCIAL → WHAT I SHARE. Nothing is sent outside a party, and alone in one only your name goes." },
      { name: "SCMDB.NET LIVE", text: "BLUEPRINTS → LINK WITH SCMDB: the site follows your missions and blueprints from this app. Off until you turn it on." },
      { name: "FEEDBACK", text: "The new button at the top sends a bug or an idea, without a GitHub account. You read exactly what is sent first." },
      { name: "ON FOOT STATUS: A NEW BODY", text: "Each part takes a colour where you are hurt, yellow to red." },
      { name: "START WITH WINDOWS", text: "SETTINGS → GAME, off by default: the app opens when you sign in to Windows." }
    ]
  },
  {
    version: "2.1.1",
    items: [
      { name: "DOUBLE TAPS IN THE COCKPIT", text: "A bind that is a double tap in Star Citizen works from one press: the app sends both taps. FROM GAME sets it (×2), or PRESS → DOUBLE TAP." },
      { name: "BLUEPRINTS STILL TO GET", text: "The BLUEPRINTS tab: the ones you received, and beside them those missions can give that you still have to get, by kind." },
      { name: "GROUND VEHICLES", text: "In an Ursa the game sends no vehicle data: the app finds it from your seat, with its name, picture and cockpit profile." },
      { name: "MEDICAL BED", text: "ON FOOT STATUS: a surgery in a medical bed clears the injuries it treats." }
    ]
  },
  {
    version: "2.1.0",
    items: [
      { name: "A DASHBOARD YOU CAN SHAPE", text: "EDIT LAYOUT has ready-made layouts, UNDO, FIT TO WINDOW, other looks (⋯) and new cards, such as a big SHIP & SHIELDS. A layout you saved does not change." },
      { name: "COCKPIT TILES", text: "Buttons with an icon, the state of the game and a second reading. EDIT PANELS → MAKE TILES turns a panel you already have into tiles." },
      { name: "READY-MADE PANELS REDONE", text: "COMPLETE is the whole ship in two pages. SALVAGE and MINING follow the order of the work. They are in EDIT PANELS → + PANEL." },
      { name: "YOUR OWN KEYS", text: "COCKPIT tells you when a button still has the game's default key and you changed it in Star Citizen: USE MY KEYS puts yours." },
      { name: "ONE BAR AT THE TOP", text: "Tabs, LIVE light and buttons on one line. The address and CONNECT are in SETTINGS → TELEMETRY: click LIVE." },
      { name: "A BETTER LOGBOOK", text: "Restarts joined, real playing time, the blueprints you received, aUEC won or spent, a search, COPY FOR DISCORD, and a short summary when you quit the game." },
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
