<img src="assets/logo.svg" width="88" alt="Citizen Telemetry logo: a brass dial">

# Citizen Telemetry

**Live dashboard and cockpit panels for Star Citizen, on your PC and your phone.**

[English](README.md) · [Français](README.fr.md) · [Website](https://sammgelfond.github.io/citizen-telemetry/) · [Roadmap](ROADMAP.md) · [![Telemetry: LIVE 5.0 active](https://img.shields.io/badge/Telemetry%20%C2%B7%20LIVE%205.0-ACTIVE-2ea043)](ROADMAP.md#telemetry-status) · [![Downloads](https://img.shields.io/github/downloads/sammgelfond/citizen-telemetry/total?label=Downloads&color=2ea043)](https://github.com/sammgelfond/citizen-telemetry/releases) · [Voices tool](https://github.com/sammgelfond/citizen-telemetry-voices) · [X](https://x.com/CitizenTelemApp) · [TikTok](https://www.tiktok.com/@citizentelemetry) · [![Support me on Ko-fi](https://img.shields.io/badge/Ko--fi-Support%20me-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/sammgelfond)

[![Watch the video: Citizen Telemetry in 48 seconds](screenshots/video.png)](https://youtu.be/uQ0nOKeJuWk)

**[▶ Watch the video (48 seconds, with sound)](https://youtu.be/uQ0nOKeJuWk)**

View your ship, flight instruments, shields, systems, weapons, and more in a local desktop app. Written in Rust (Tauri), it receives the game's telemetry over gRPC; the Svelte dashboard runs inside a native window.

> **Compatibility:** Star Citizen LIVE 5.0 needs Citizen Telemetry **2.0.0 or later**: from 5.0 the game asks apps for a passphrase, which older versions do not send. Game updates may change telemetry compatibility.

## Dashboard preview

The screenshots show illustrative preview data.

| Live dashboard | Layout editing |
| --- | --- |
| ![The dashboard: the ship inside its four shields, flight instruments, fuel, power, weapons, missions and the session](screenshots/dashboard.png) | ![Dashboard layout editing, with the ready-made layouts and the cards on a 12-column grid](screenshots/dashboard-edit.png) |

| STARFIGHTER, a dashboard to start from | FAST JET, another one |
| --- | --- |
| ![The STARFIGHTER dashboard: the ship in 3D inside its shields, between the screens of a Star Citizen ship](screenshots/dashboard-starfighter.png) | ![The FAST JET dashboard: three screens of a fighter jet, with names to press on their edges, under its warning lights](screenshots/dashboard-fast-jet.png) |

| Cockpit button panels | Sequences and ship profiles |
| --- | --- |
| ![The ready-made COMPLETE panel: tiles with their key and the state of the game, beside dashboard cards](screenshots/cockpit.png) | ![Sequence button editor with steps, and the per-ship profile picker](screenshots/cockpit-sequence.png) |

| The STARFIGHTER look for the COCKPIT | The FAST JET look |
| --- | --- |
| ![The ready-made STARFIGHTER panel: the ship in 3D in the middle, the buttons around it, in glass like the screens of a Star Citizen ship](screenshots/cockpit-starfighter.png) | ![The ready-made FAST JET panel: a fighter jet's screen on each side, and the buttons between them](screenshots/cockpit-fast-jet.png) |

| The gallery | HUDs, ready to use |
| --- | --- |
| ![The GALLERY: cockpit panels of ours, each with its picture and what it is for](screenshots/gallery.png) | ![The GALLERY's HUDs, each drawn with made-up values](screenshots/gallery-huds.png) |

| Titles over the game | Make your own theme |
| --- | --- |
| ![TITLES in the HUDS tab: the name of the place reached on the picture of the screen, and the four styles](screenshots/titles.png) | ![The THEME MAKER: the colours on one side, the dashboard wearing them on the other](screenshots/theme-maker.png) |

| Sound alerts | Alert rule |
| --- | --- |
| ![ALERTS & SOUNDS: the player's alerts, the editor, and the ready-made ones to add](screenshots/sound-alerts.png) | ![A sound alert that speaks: the Gear down line in Heart's voice, after a cockpit chime](screenshots/sound-alert-rule.png) |

| Dashboard, BRIDGE style | Logbook statistics |
| --- | --- |
| ![The BRIDGE style: the flight in a band on top, a NOW card for the landing, the map, the ship in its shields](screenshots/dashboard-bridge.png) | ![LOGBOOK STATS: hours a week, the ships flown most, missions done and failed](screenshots/logbook-stats.png) |

| HUDs over the game | Logbook |
| --- | --- |
| ![The HUDS tab: the screen with four HUDs in place, their list, and the ways to add one](screenshots/huds.png) | ![The LOGBOOK: every session read from the game's logs, with totals, and one open with its missions and blueprints](screenshots/logbook.png) |

| Blueprints: what to craft, and where to mine it |
| --- |
| ![TO CRAFT, in the BLUEPRINTS tab: the materials of three blueprints, the places to mine them, and a recipe with a quality bar for each material](screenshots/blueprints.png) |

| Trade, with UEX prices | Trade routes |
| --- | --- |
| ![The TRADE tab: what you can buy and sell where you are, the best loads, fuel and ships to rent](screenshots/trade.png) | ![TRADE ROUTES, there and back: what to take to each place, what to bring home, and the total](screenshots/trade-routes.png) |

## What you can do

- Monitor ship status, flight data, shields, landing gear, weapons, and other telemetry.
- Click **EDIT LAYOUT** to shape the dashboard: start from **STANDARD**, **COMBAT**, **MINIMAL** or **CLASSIC**, place cards anywhere on a 12-column grid, resize them, add or remove them, and pick another look with **⋯** (a dial or a number, rings or bars…). **UNDO** takes back any change, **FIT TO WINDOW** shares the height so nothing scrolls, and **SAVE AS MINE** keeps your own. **EXPORT** puts your layout in a file for another player, who opens it with **IMPORT…**.
- Prefer another dashboard? **DASHBOARDS ▾** switches between **ORIGINAL**, **BRIDGE** and your own. BRIDGE has the flight in a band on top, and a **NOW** card that follows the moment (a fight, a jump, a landing, your next objective). Each keeps its own layout. A tablet or another PC follows your choice between the two; a small phone shows ORIGINAL.
- Make dashboards of your own, up to 16, for the ship or on foot: start from an empty one or from one of our nine in the **GALLERY**, and lay it out like a HUD, with **EDIT**. Screens like a fighter jet's (**FAST JET**) or a Star Citizen ship's (**STARFIGHTER**) change page when you press a name on their edge, or by themselves if you turn that on: under fire, on a breakdown, in a jump, near the ground. Your ship is there in 3D. They only show: the keys stay in COCKPIT. Phones and tablets have them too, each with its own choice.
- See at a glance what needs a look: the frame of a card turns orange, then red, on low hull, shields, fuel or boost, a system alert or a vital sign.
- Know where you are with the **MAP** card: your system in 3D, your place, your jump as it goes, and a flag where a mission sends you. Click a place for its distance, zoom with the wheel, look at Stanton, Pyro or Nyx. Add it with **EDIT LAYOUT → + ADD CARD**; it also goes in the cockpit, the HUDs and on the phone. Two styles in **⚙ SETTINGS → APPEARANCE**.
- Switch the DASHBOARD between **SHIP** and **ON FOOT**. ON FOOT shows only what matters out of a seat (your health, oxygen, food and water, the environment, missions and recent activity) with its own layout. With **AUTO** on, it switches by itself when you stand up or sit down. You can also swipe sideways on a touch screen.
- Click **⛶ FULL SCREEN**, in the bar at the top, to show the dashboard alone on the whole screen. It does the same for the COCKPIT's pages.
- Press **F11** to put any window of the app full screen, with no title bar; **F11** or **Esc** brings it back. Each window opens again where you left it, full screen if it was.
- Put **HUDs** over the game: see-through windows the mouse goes through. In the **HUDS** tab, **ADD A HUD → ★ FROM THE GALLERY** has 19 of ours (FLIGHT, COMBAT, QUANTUM, LANDING, ON FOOT, MISSION, MAP…), with their picture. Or build your own, choose when it shows, and place it with **MOVE HUDS**. Star Citizen has to be in **Borderless** window mode.
- See the name of the place you reach, or of the ship you get into, for a few seconds over the game: **TITLES**, in the **HUDS** tab. Also what you earn: a mission's money and items, a blueprint received. Four styles, six sounds or your own, and what is low in that ship. Off until you turn it on.
- Add one of twelve ready-made alerts in one click (shields low, fuel low, gear down, oxygen low…), or create sound alerts for telemetry values and game events, with repeat intervals and per-alert volume. Type in the list's search box to find a value fast.
- Make an alert speak instead of beeping: pick one of 49 ready-made lines ("Shields down", "Fuel low", "Gear down"…) in three voices, plain, after a cockpit chime or over the radio. Need another line? Make it with **[Citizen Telemetry Voices](https://github.com/sammgelfond/citizen-telemetry-voices)**, a free companion tool with the same voices: one click and it shows up under **MY LINES**.
- Hear your height as you come down to land with **LANDING CALLS**, in **ALERTS & SOUNDS**: from 100 m to 5 m, with "Check gear", "Too fast" and "Pull up" when they are needed, then "Touchdown". Off until you turn it on.
- Save and load named sound profiles, and turn every sound off at once with **SOUNDS ON**.
- Click **⧉** beside the tabs to move the open tab to its own window, for example the COCKPIT on a second screen. Only the main window opens at launch; a detached window reopens where you last left it.
- Build your own button panels in the **COCKPIT** tab: each button presses one of your Star Citizen keybinds (tap or hold, with Ctrl/Shift/Alt) and lights up from the real game state, for example LANDING GEAR glows when the gear is down and blinks while it moves.
- Pick a button's key **FROM GAME** instead of pressing it: the app reads the binds you changed in Star Citizen (`actionmaps.xml`, LIVE or PTU, read only) and fills in the game's own default keys, read from its `Data.p4k`. Check them in **Options → Keybindings** if a key seems wrong. Binds the app cannot send (mouse buttons) are listed but greyed out. A double tap in the game (shown **×2**) works too: one press of the button sends the two taps. If a ready-made button still has the game's default key and you changed it, COCKPIT says so: **USE MY KEYS** puts yours.
- Make a COCKPIT button press several keys in a row: choose **SEQUENCE** in its settings and add up to 10 steps, each with a key, tap or hold, and a wait before the next one (10 seconds at most in total). The first key brings Star Citizen to the front (from the phone, the game must already be in front); if you switch to another window during the sequence, it stops instead of typing there. Press the button again to stop it. Sending several keys from one press may fall under CIG's rules on automation; use it at your own discretion.
- Let a COCKPIT button ask the game itself (Star Citizen 5.0): set **SEND** to **GAME ACTION** and pick one the game allows (landing gear, VTOL, doors, power…). One press, one action; if the game cannot do it, the key is pressed instead. The game has no such action for firing, missiles or countermeasures.
- Let COCKPIT pages turn up by themselves: **SHOW WHEN** shows a page ON FOOT, IN A SHIP, IN A TURRET, in NAV or in SCM mode.
- Give a ship its own COCKPIT panels: in the editor, pick **+ MARAUDER ONLY** (with your ship's name) while flying it. The app switches to that ship's panels whenever you fly it and uses the **ALL SHIPS** panels for every other ship.
- Design COCKPIT panels in the editor, laid out the same on the PC and the phone:
  - tiles: an icon, a big name, the state the game reports and a second reading; **MAKE TILES** turns a panel you already have into tiles;
  - any DASHBOARD card, at the size you want;
  - controls: switches, guarded buttons, hold rings, rockers, rotary knobs, 3-position selectors and keypads;
  - screens that show a game value as a number, a bar, a gauge or a lamp, coloured by thresholds you set;
  - frames, text and pictures;
  - up to 6 pages per panel, with eight looks and your own colours. **STARFIGHTER** and **FAST JET** are those of the dashboards of the same names; HUDs have them too.
  Start from a ready-made panel (**+ PANEL → ★ FROM THE GALLERY**: COMPLETE, SALVAGE, MINING, STARFIGHTER, FAST JET…) or from an empty one, and fill it from **INSERT**: drag a widget onto the grid, and drag it back onto INSERT to delete it. Save your own widgets as templates, and move a whole panel, with its pictures, as a file with **EXPORT** and **+ PANEL → IMPORT FROM FILE**.
- Find everything ready-made in the **GALLERY** tab, ours first, then what other players made: cockpit panels, each with what its buttons press, HUDs, dashboards, single widgets and themes, added in one click. The 58 of ours come with the app. **SHARE MINE** sends yours, without an account, and **TAKE BACK** removes it. When the maker of a panel you took changes it, you compare and choose.
- Find your shares and your settings on another PC with an account, if you want one: **CONNECT WITH DISCORD**, then **⚙ SETTINGS → CLOUD SAVE** keeps your panels, HUDs, dashboards, alerts, themes and choices (the 3 last saves). Pictures, voice lines and the sound file of your TITLES are not in it, the LOGBOOK only if you turn it on, and nothing comes to a PC by itself.
- Read in the FUEL card how long your hydrogen lasts, at the current burn rate or, at rest, the way you usually fly this ship, and how far your quantum fuel still takes you, in Gm: measured on your own jumps.
- See your actual ship from above in the SHIP & SHIELDS, SHIELDS and SHIP & SYSTEMS cards, tinted to match the app; with its shields around it, it turns orange, then red, with your hull. Images come from [FleetYards.net](https://fleetyards.net). If a ship shows the wrong picture or none, click **⚙ SETTINGS → CLEAR CACHE**.
- Look back at every session in the **LOGBOOK** tab: when and how long you played, the ships you flew and lost, your missions and how they ended, the blueprints you received, quantum jumps, the aUEC won or spent with the app open, and what you bought and sold at the terminals, with totals on top and a note of your own on each session. Find a ship or a mission, and copy a session to paste in Discord. The app reads them from the game's own logs (`Game.log` and `logbackups`, read only), past sessions included, so it fills in from the first start. Filter by branch (LIVE, PTU…); starting the game again within 10 minutes carries on with the same session, Arena Commander is left out, and sessions where nothing happened are hidden unless you ask for them. Blueprints need the game in English. When you quit the game, a short summary of the session shows in a corner of the app.
- See how you play in **LOGBOOK → STATS**: hours a week, the ships you fly most, missions done and failed, and your best sessions.
- Hunt a blueprint in the **BLUEPRINTS** tab: **TO GET** lists those you received beside those the missions can still give you, by kind. Click a **☆** and see which missions give it, for whom, where, and the reputation they ask for. When you accept a mission that can give one you want, the app tells you with a strip and a chime, and again when you receive it. The game's files do not say which missions are offered right now, and a mission usually gives one blueprint of several.
- Craft it: in **BLUEPRINTS → TO CRAFT**, pick the ones you want to make. The app adds up their materials, you tick what you have, and it finds the fewest places where the rest is mined. Each recipe has a bar for each material, to see what its quality changes. All of it is read from the game's own files.
- Keep the same blueprints here and on [scmdb.net](https://scmdb.net), the community's mission database by Krovax: **LINK WITH SCMDB**, in **BLUEPRINTS**, takes you through it in three steps. The site then follows your missions and blueprints from this app instead of its own Log Watcher (with its author's agreement), and what you tick there comes to the app. Off until you turn it on. Its **OPTIONS** keep one way only, read a file exported there, or write one of the missions you completed on LIVE, for the site's import.
- Trade with the prices of [UEX](https://uexcorp.space), reported by its players, in the **TRADE** tab: what your place buys and sells, where to sell what you carry, the best routes for your hold and your money, one way or there and back, refineries, fuel, and where to buy or rent a ship. Also a card for the dashboard, and on the phone. Off until you press **TURN ON**.
- Know what your trade runs really earn: **TRADE → MY RUNS** puts each purchase with its sale, with the profit, what is still in your hold and your best routes. Keep the app open while you trade, so that it can check that the money moved.
- **Paused for now, while we [ask CIG](https://github.com/cig-oss/starcitizen-sdk/issues/12) whether players may share their telemetry in a party.** Play with friends in the **SOCIAL** tab: create a party, give them its code, and see each other's ship, shields, hull, health and injuries, a map of where everyone is (the game's own planets and stations; **MY POSITION** places you exactly, after `/showlocation` in the game's chat), the mission they track and the latest news (who jumps, who is hit, who arrives). Up to 16 players, each with the app, in teams if you like (Alpha 1, Bravo 1, or your own names). You choose what you share, and nothing is sent outside a party.
- Follow your missions in the MISSIONS card: the app reads the game's `Game.log` (read only) and shows the mission you are most likely tracking, with its objectives, the blueprints it can give and the game's brief, then your other active missions.
- See the real names of your ship and weapons, and your ship's specs (career and role, crew, size, speeds, fuel tank sizes) in the SHIP, FLIGHT, FUEL and WEAPONS cards. The app reads them from the game's `Data.p4k` on your PC; after a patch, **⚙ SETTINGS → RELOAD GAME DATA** reads them again.
- Pick a look for the whole app in **⚙ SETTINGS → APPEARANCE**: BRASS (the default), or eleven other dark themes, one of them for Christmas. Or make yours with **+ MAKE YOURS**: six colours are enough, you see it live on a dashboard, and **FIX IT** mends what could not be read. The phone follows the PC. **TEXT SIZE**, beside it, makes the text larger, on every dashboard, on the PC and on the phone. **Aa**, at the top of the phone's page, gives that device its own size.
- Optionally record telemetry changes to timestamped JSONL log files.
- Keep everything you set up in one file with **BACKUP**, in **⚙ SETTINGS → HELP**: cockpit, dashboards, HUDs, alerts, voice lines, pictures and LOGBOOK. Restore it after a mistake or on a new PC. The passphrase, your phones, the Stream Deck's key, your party and your account are never in it. It holds what makes your shares in the gallery yours: do not give the file to anyone.
- Turn on **START WITH WINDOWS** in **⚙ SETTINGS → GAME** to have the app open when you sign in to Windows. Closing its window still closes it.
- Put your COCKPIT buttons, and any game value, on an Elgato **Stream Deck**: turn it on in **⚙ SETTINGS → STREAM DECK**, click **INSTALL THE PLUGIN**, and drag **COCKPIT BUTTON** or **VALUE** onto a key. The key shows what the cockpit button shows. It works only while Star Citizen is the active window.
- Show your ship on your stream with the **STREAM CARD**: at the bottom of the **HUDS** tab, **COPY OBS LINK**, then add a browser source in OBS. Shields, speed, altitude and fuel, banners for a mission, a blueprint or a jump, and a summary for the end of the stream. Off until you turn it on.
- Use your phone (Android or iPhone) on the same Wi-Fi as a second screen: click **PHONE**, turn access on, and scan the QR code. The phone shows the dashboard, your COCKPIT buttons, the LOGBOOK, BLUEPRINTS and TRADE. See [Phone access](#phone-access).

Reading the telemetry changes nothing in the game. A COCKPIT button brings the Star Citizen window to the front and simulates the key you bound in the game, exactly like your keyboard would; with **SEND: GAME ACTION**, it asks the game to do one of the actions it allows. It works best with the game in borderless window mode and this app on a second screen. If Star Citizen runs as administrator, run this app the same way, or Windows blocks the key. The telemetry API does not provide ammunition counts or firing history.

## Feature status

What the game sends today decides what shows. For Star Citizen LIVE 5.0:

| Works | Feature |
| --- | --- |
| ✅ | Flight instruments: speed, vertical speed, G-force, altitude, heading, boost, air density |
| ✅ | Landing gear and VTOL, ship systems, power, fuel and quantum fuel, weapons, decoys and noise |
| ✅ | On foot: pilot vitals (health, oxygen, hunger, thirst, temperature), environment, recent activity |
| ✅ | Missions and the LOGBOOK (from `Game.log`), real ship and weapon names, ship specs (from `Data.p4k`) |
| ✅ | COCKPIT buttons and panels, keybinds, game actions, HUDs, sound alerts, phone, full screen, themes |
| ✅ | **New with 5.0**: shields, hull, NAV / SCM mode, FPS |
| 🧪 | **New with 5.0**: quantum travel, location and CrimeStat, the tracked contract, ping and server |
| ❌ | Ammunition counts and firing history: the telemetry does not provide them |

🧪 means the app is ready and the game's telemetry has these values since 5.0, but they have not been tried much in play: [tell us](../../issues/new/choose) if one stays empty or looks wrong.

## Get started

**Requirements:** Windows 10 or 11. Nothing else to install.

1. Download `CitizenTelemetry-VERSION-setup.exe` from the [releases](../../releases) and run it. The first time, Windows SmartScreen may say it does not know the app (it is not signed): click **More info**, then **Run anyway**. It installs for your Windows account only (no administrator), in `%LOCALAPPDATA%\Programs\CitizenTelemetry`, adds Citizen Telemetry to the Start menu and, if you leave the box ticked, to your desktop. Uninstall it from Windows **Settings → Apps**; your settings stay.
2. Start **Citizen Telemetry** from its shortcut. The first time, a welcome screen checks that the game is found and its telemetry answers, and offers to pair a phone; **TAKE THE TOUR** then shows what each tab is for, and **SKIP** closes it (both are also in **⚙ SETTINGS → HELP**).

**Rather not install?** Download `CitizenTelemetry-VERSION-windows.zip` instead, unzip it anywhere (not in `Program Files`) and double-click `CitizenTelemetry.exe`. Both update themselves the same way.

3. Turn on the game's telemetry (see below), then enter the game. The app connects by itself, whichever of the two you start first. Data normally becomes available after your character spawns.

### Turn on the game's telemetry

The game sends no telemetry until you turn it on:

1. In the game's options, at the very bottom of **Comms, FOIP, VR & Head Tracking**, turn on **Game Telemetry**, and keep **Local Services Access** on **Local Only** (the phone goes through your PC).
2. To use **GAME ACTION** on cockpit buttons, turn on **Game Telemetry Actions** there too.

The game then makes a **passphrase** that apps must send. Citizen Telemetry reads it from the game's settings on its own at each connection, so there is nothing to copy; if it ever cannot, paste it in **⚙ SETTINGS → TELEMETRY**. After **Regenerate** in the game, the app tries again on its own.

If the app still says "THE GAME IS OPEN · WAITING FOR ITS TELEMETRY" while you are in the game, also turn on the switch that game versions before 5.0 needed. In PowerShell, run this once, then close and reopen the RSI Launcher (only programs started afterwards see it):

```powershell
setx GRPC_CLIENT_SERVER_ENABLED true
```

To turn it off again: `[Environment]::SetEnvironmentVariable("GRPC_CLIENT_SERVER_ENABLED", $null, "User")`, then reopen the launcher.

These switches belong to the game, not to this app, and a patch may change them. If neither helps, check the patch notes or the [issues](../../issues).

**Updates:** the app finds new versions by itself, downloads them in the background and checks them, then shows **INSTALL & RESTART** at the top. Nothing is installed until you click it; the app then closes, puts the new version in place and opens again. Your settings and what you exported are kept: they are in `%LOCALAPPDATA%\CitizenTelemetry`, not in the app's folder (**⚙ SETTINGS → HELP → YOUR FILES** opens it). **⚙ SETTINGS → UPDATES** turns the automatic check off or checks now. To update by hand, run the new installer, or unzip the new version and delete the old folder.

**Coming from 1.0.0 or older?** 2.0 is the same app rewritten in Rust. It updates like any other version and keeps your panels, HUDs, alerts, layouts and paired phones. The first time, it copies your settings to `backup-before-2.0` in the settings folder, and your exports from the old `config\saves` to `saves` there. If you use the zip and update by hand, put the new version in the old folder the first time, so that it finds them.

The app connects to `127.0.0.1:2942` by default. You can enter another server address in the app or pass one when launching:

```powershell
.\CitizenTelemetry.exe --address 127.0.0.1:2942
```

## Phone access

1. In the app, click **PHONE** at the top, then **TURN ON**.
2. Click **PAIR A PHONE** and scan the QR code with the phone's camera, or open the address shown in Chrome on the phone and type the 6-digit code.
3. The phone stays paired. Remove it at any time from the same panel.

A tablet or another PC works the same way. Its browser must be from 2023 or later (Chrome or Edge 111, Firefox 113, Safari 16.2): an older one does not draw the ship nor the gauges. The screen stays on while the page is linked to the PC; on an iPhone, an iPad or in Safari, touch **KEEP SCREEN ON** first. **↻**, at the top, loads the page again: it says **UPDATE** when the PC has a newer one. With a keyboard, **← →** change the tab and **↑ ↓** the page of the COCKPIT.

The first time, Windows asks whether Citizen Telemetry may use the network: allow it on **private networks** only. The phone and the PC must be on the same Wi-Fi, and that network's profile must be **Private** in Windows settings. If the PC has several addresses (for example with a VPN), pick the one of your home Wi-Fi (usually `192.168…`).

From the phone you can view telemetry, press COCKPIT buttons (the key leaves as you touch one; slide to change page, nothing is sent) and write the notes of your LOGBOOK. Panels, alerts and the telemetry connection are only changed on the PC. A phone button only presses its key while Star Citizen is the active window on the PC; it never brings the game to the front.

## Privacy and safety

In short, what leaves your PC, what is kept and how to have it erased: the [privacy page](https://sammgelfond.github.io/citizen-telemetry/privacy.html).

- The telemetry server binds to `127.0.0.1` by default. Keep it local; do not expose it to your network.
- Sound files, alert rules, and dashboard layout are saved on your computer (in `%LOCALAPPDATA%\CitizenTelemetry`) and restored at every launch.
- The COCKPIT tab only sends the keys and game actions saved on its buttons, one press at a time, and only to Star Citizen.
- The telemetry passphrase never leaves your PC: it is not shown, logged, put in the diagnostic file or sent to the phone.
- The app reads some of Star Citizen's own files and never changes them: your keybinds (`actionmaps.xml`), the game's logs (`Game.log` and its `logbackups`) for missions and the LOGBOOK, and `Data.p4k` for default keys, mission briefs, names, ship specs, and what blueprints take. What it reads stays on your PC (cached in `%LOCALAPPDATA%\CitizenTelemetry\game-data`; the LOGBOOK in `logbook.json` there). The LOGBOOK never keeps your handle, your player ids or the server addresses the log also holds.
- Phone access is off until you turn it on. It then listens on port 2950 of your home network, answers only devices with a private (home-network) address, and only phones paired with a one-time code that expires after 5 minutes; only a hash of each phone's key is saved. The connection is plain HTTP on your Wi-Fi: use it on a network you trust, and turn it off when you do not need it.
- Ship images: the app downloads the public FleetYards.net ship list about once a week and the top view of a ship the first time you fly it (with a dashboard of your own that shows them, its 3D model and its photo too), then keeps them in `%LOCALAPPDATA%\CitizenTelemetry\ship-images`. These requests contain nothing about you. To stay fully offline, click **⚙ SETTINGS** and untick **SHIP IMAGES**.
- Updates: the packaged app asks GitHub (`api.github.com`, then GitHub's download servers) for this project's releases at start and every 6 hours. These requests contain nothing about you, and a download is installed only when you click **INSTALL & RESTART**, after its SHA-256 checksum matched the one GitHub publishes. To turn it off, click **⚙ SETTINGS** and untick it under **UPDATES**.
- Feedback: when you press **SEND** in the **FEEDBACK** window, your text, the app's version and Windows' version go to the project's own small server (at Cloudflare), which publishes them as an issue on this GitHub page. The window shows all of it first. To stop spam, the server counts messages per network address: it keeps a scrambled form of the address until the next day, never the address itself.
- Party (paused: the server lets nobody in for now): nothing about you or your game is sent until you create or join a party in the **SOCIAL** tab; opening the tab only asks the server whether it is open. Alone in one, only your name goes. With others, your name and what you leave on under **WHAT I SHARE** go, with your team, to the project's own small server (at Cloudflare), which passes them to the members of your party and keeps nothing. Anyone with the code can join: give it only to people you trust.
- Gallery: the app reads it only when you open it, and sends something only when you press **SEND**: the panel, HUD, dashboard, widget or theme, what you wrote, and the name you typed, if any. Everyone can see them. Never your player name, your settings or your own pictures. The server checks each one, then your app checks it again before showing it; we look ourselves at one it is unsure of, or that a player reports. It keeps no address: only a scrambled form of it, erased the next day, or once a report is answered.
- Account and CLOUD SAVE: optional, and nothing is sent until you connect. Discord tells our server who you are; it keeps only a scrambled form of your Discord number, never your name, your picture or your e-mail. You must be 13 or older, or the age your country asks for if it is higher. The saves are kept in the European Union, and no other player can see them; the person who runs the server technically could. **DELETE MY ACCOUNT** erases everything.
- Stream Deck: off until you turn it on. The app then answers only programs on this PC that hold a key it makes anew each time, which the plugin reads in the settings folder. Nothing goes to the internet.
- Stream card: off until you turn it on. The app then answers on port 23470 of this PC only. What it shows is seen by everyone who watches your stream: never your name nor a place, except in a mission's title if you turn that banner on.
- TRADE: off until you turn it on. The app then downloads UEX's public price lists (uexcorp.space), whole and the same for everyone, only while something shows them. These requests contain nothing about you, neither your place nor your ship. MY RUNS stays on your PC.
- SCMDB: off until you press **LINK WITH SCMDB** and open the site. The app then answers on port 23456 of this PC only, and only scmdb.net's pages, with what the game's log says of your missions and blueprints. Never your name nor the telemetry. The connection goes from your browser to the app: the app itself sends nothing to scmdb.net. For the blueprints you tick there, scmdb.net's page writes to port 23471 of this PC, with a link that is yours alone: do not share it. Its messages also hold your SCMDB account and name: the app reads the blueprints, and never keeps the rest.
- Logging is off until you choose **⚙ SETTINGS → HELP → RECORD TELEMETRY**. Logs can contain your aUEC balance, ship name, and game-provided identifiers; treat them as private.

## Troubleshooting

- **The app closes at once or shows a blank window on Windows 10:** install the free **Microsoft Edge WebView2 Runtime** from Microsoft's website (Windows 11 already has it).
- **Windows says it protected your PC:** the app is not signed. Click **More info**, then **Run anyway**.
- **The dashboard has no telemetry:** check that the telemetry is turned on in the game ([Turn on the game's telemetry](#turn-on-the-games-telemetry)), that your version is 2.0.0 or later (**⚙ SETTINGS → UPDATES**), that the address is `127.0.0.1:2942`, and that your character has spawned.
- **The phone cannot connect:** check that both are on the same Wi-Fi (not mobile data or a guest network), that the Wi-Fi profile is Private in Windows, and that Citizen Telemetry is allowed on private networks (2.0 is a new program for the firewall: Windows may ask again) in Windows Firewall. Pause any VPN on the phone.
- **The window does not open:** a message tells what went wrong, and the details are in `%LOCALAPPDATA%\CitizenTelemetry\logs\app.log`.

## Development

You need Node.js 24, [Rust](https://rustup.rs) and the Visual Studio C++ Build Tools. The web interface goes into the `.exe`, so build it first:

```powershell
cd .\web
npm.cmd ci
npm.cmd run check
npm.cmd test
npm.cmd run build
cd ..\src-tauri
cargo test
cargo build --release
```

The app is then `src-tauri\target\release\CitizenTelemetry.exe`. Built this way, it keeps its settings apart, in `%LOCALAPPDATA%\CitizenTelemetryRust`, and only links to new versions. To try it without the game and without sending any key, set `CT_GAME_FOLDER` to an empty folder before starting it.

Build the app for players, its zip and, when [Inno Setup 6](https://jrsoftware.org/isinfo.php) is installed (`winget install JRSoftware.InnoSetup`), its installer from Git Bash. That build uses your real settings and updates itself:

```bash
tools/build_app.sh OUT_DIR
```

GitHub runs the checks on every push. The Python app (1.0.0 and older) stays on the [`python`](../../tree/python) branch.

## Share your panels

The **GALLERY** tab has the panels, HUDs, dashboards, widgets and themes players share: add one in a click, and send yours with **SHARE MINE**, without an account. For a panel with its own pictures, use a file and the [Panels discussions](../../discussions/categories/panels):

- **To install one:** download its file, then in the COCKPIT editor click **+ PANEL → IMPORT FROM FILE** and **DONE**. Check its keys before you fly: they may differ from your own binds.
- **To share yours:** click **EXPORT** in the panel's header (the file goes to `saves\panels` in the settings folder: **⚙ SETTINGS → HELP → YOUR FILES**), then [start a new discussion](../../discussions/new?category=panels) and attach the file with a screenshot.

## Report a bug or suggest an idea

- **From the app, without an account:** click **FEEDBACK** at the top, write in English or French, read what is sent, then **SEND**. Your message is public.
- **With a GitHub account:** [open an issue](../../issues/new/choose) and pick **Bug report** or **Idea or request**. The form asks for what helps: your version (**⚙ SETTINGS → UPDATES**), where it happens and how to make it happen again. Attach the diagnostic file from **⚙ SETTINGS → HELP → SAVE DIAGNOSTIC FILE**: it holds the app's log and state, with your Windows user name, PC name and addresses taken out. Hide your Windows user name and your handle in screenshots.
- **What changed in each version:** [CHANGELOG.md](CHANGELOG.md).
- **What is planned next:** [ROADMAP.md](ROADMAP.md).
- **A security problem:** please report it privately, as [SECURITY.md](SECURITY.md) explains, not in a public issue.

## Support the project

Citizen Telemetry is free and will stay free, with no paid features. If it makes your flights better, you can [buy me a coffee on Ko-fi](https://ko-fi.com/sammgelfond): it helps keep the app working after every patch. Donations are voluntary, go to sammgelfond, the app's developer, and give no extra features. Cloud Imperium Games and Roberts Space Industries neither collect nor endorse them.

[![Buy me a coffee on Ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/sammgelfond)

## Credits

- **[FleetYards.net](https://fleetyards.net)**: the ship pictures and 3D models.
- **[UEX](https://uexcorp.space)** and the players who report prices there: the prices of the TRADE tab.
- **[SCMDB](https://scmdb.net)**, by Krovax: the community's mission database, connected with its author's agreement.
- **[Kokoro](https://huggingface.co/hexgrad/Kokoro-82M)**, by hexgrad: the voice model behind the spoken alerts.

## License

Citizen Telemetry is free to download and use for personal, non-commercial purposes. It is not open source, but you may change it and share your changed version for free, as long as you keep the license, credit the original project with a link to this repository, say that it is a changed version, and never use it for anything commercial (no selling, no paywall, no paid product or service). If you publish changes, the author may reuse them in the official app. See [LICENSE](LICENSE) for the exact terms. Third-party libraries keep their own licenses: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

This is an independent community project and is not affiliated with Cloud Imperium Games.
