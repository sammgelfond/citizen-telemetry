# Plan

Goal: the whole app in Rust, to replace the Python one (decided 2026-12-18: a full port, no longer a trial).
The Python app stays the one players get until the Rust one does everything it does.

## Choices

- Window: Tauri 2 (WebView2, like today). Interface: the existing Svelte 5 code, copied at step 2.
- Server for the windows and the phone: axum, same routes and messages as the Python app.
- Telemetry: tonic + prost-reflect (the schema is read from the game's .exe at run time).
- Windows parts (keys, HUD key, window styles): the `windows` crate.
- Settings: `%LOCALAPPDATA%\CitizenTelemetry` in a build for players, `CitizenTelemetryRust` in any other (step 12).

## Steps

- [x] 0. Install the tools: Rust (rustup, 1.100.1) and the Visual Studio 2022 C++ Build Tools (2026-12-18).
- [x] 1. Measure the Python app (2026-12-18, below).
- [x] 2. Core: a window, the telemetry from the fake game (`../citizen_telemetry/tools/perf/fake_game.py`), the
      DASHBOARD live (2026-12-18; code in `src-tauri/`, its window is the real app, not a test).
      Build: `npm ci && npm run build` in `web/`, then `cargo build --release` in `src-tauri/`.
      Parts not ported answer 404 or an empty state: `Live::message()` in `server.rs`.
- [x] 3. One see-through HUD window, clicks going through, never taking the focus from the game. Written and checked
      over a fake game window (2026-12-18): the built-in FLIGHT HUD, shown from the HUDS tab, MOVE HUDS, size.
      Tried by the player in game on LIVE 5.0 (2026-12-19).
- [x] 4. Settings: layouts, grid, themes, welcome, animations, game folder, sounds and alerts, voices, telemetry
      logs (2026-12-18). Sound profiles (`saves`) and `logs` are in the settings folder for now; the Python app has
      them beside its .exe (kept so at step 11).
- [x] 5. The game's schema and passphrase, reconnections (2026-12-18, made-up files; not yet with the real game).
      Tools and end-to-end tests set `CT_GAME_FOLDER` to a made-up folder: never the player's game.
- [x] 6. Cockpit:
  - [x] panels, editor, profiles per ship, templates, panel files, images; HUDs made, edited, exported and imported
        (2026-12-18). Same answers as the Python app on 290 made-up cockpits and HUDs (`tools/controls_cases.py`).
  - [x] keys, sequences, game actions, keybinds (FROM GAME, with the defaults read from `Data.p4k`) (2026-12-18).
        Checked with a fake keyboard, a fake game and a made-up archive: with `CT_GAME_FOLDER` set, the app only
        prints the keys.
  - [x] the player's try in game, on LIVE 5.0: a real key, a game action, FROM GAME, HUDs, missions, LOGBOOK, phone
        (2026-12-19).
- [x] 7. Game.log: missions, injuries, logbook (2026-12-18). Same answers as the Python app on made-up logs, tracked
      contracts and logbooks (`tools/game_log_cases.py`); not yet with the player's real logs.
      Unlike the Python app, a damaged `logbook.json` is kept aside (`logbook.damaged.json`) with its notes.
- [x] 8. Game data (p4k): mission texts, item names, ship specs. Ship pictures (2026-12-18). Same answers as the Python
      app on made-up databases (`tools/game_tables_cases.py`); not yet with the real `Data.p4k`.
      Unlike the Python app, the database is read once for the three tables, kept in one file (`game-tables-LIVE.json`).
      Memory: the whole database is held during that reading, after a patch; then 7 to 16 MB (private), the most with
      30,000 made-up names.
- [x] 9. Detached windows, every HUD feature, the HUD key (2026-12-18). Windows come back where they were, full screen
  too; same `windows.json` and `hud-hotkey.json` as the Python app. Never Tauri's `set_focus()` nor a window built full
  screen: both may press Alt. Not tried yet: the HUD key pressed by hand in game, two screens with different scales.
- [x] 10. Phone access (2026-12-19, `phone.rs`): same routes, port (2950) and `phone-access.json` as the Python app. Checked
  with a phone-sized browser on the PC's home-network address; not yet with a real phone, nor from another device.
  Unlike the Python app, a phone must ask for the very address it is connected to (no list to refresh when the PC's
  address changes), and OFF and REMOVE hold until the app closes even when they cannot be saved.
  Both apps use port 2950: only one can have phone access on at a time.
- [ ] 11. Bug report, packaging, installer, measurements.
  - [x] Bug report (`diagnostics.rs`) and the app's own log, `logs/app.log`, with the one of the run before (2026-12-19).
        A name of two words is taken out whole; the Python app's `scrub()` leaves the second one in paths.
  - [x] `tools/build_app.sh OUT_DIR`: the .exe, its licences, the zip and the installer. The version is the one of
        `web/package.json`. It stops when the build names this PC or its user.
  - [x] Exports (`saves`) and `logs` stay in the settings folder, not beside the .exe (SETTINGS → HELP → YOUR FILES).
  - [ ] Install and uninstall tried by hand. It replaces the installed Python app (step 12).
  - Measuring both apps in the same session was dropped by the user (2026-12-19); `tools/perf/measure_app.py --rust EXE` can.
- [ ] 12. Taking the Python app's place (2.0.0).
  - [x] Updates (`updates.rs`): same tag, asset names and `--apply-update PID DIR` as every version since 0.1.12; the old
        files come back when it fails, and the app starts again.
  - [x] Settings: a build for players (Cargo feature `players`) uses the Python app's folder as it is. First start
        (`moving_in.rs`): a copy in `backup-before-2.0`, the exports of `config/saves` copied to `saves`.
  - [x] The Python app's identity in `tools/installer.iss`.
  - [ ] The installer over an installed 1.0.0: done on the player's PC, settings kept, live on LIVE 5.0 (2026-12-19).
        Its uninstall, by hand, is left.
  - [x] The public files, version 2.0.0 (2026-12-19): READMEs, CHANGELOG, ROADMAP, issue and discussion templates,
        `checks.yml` (not yet run on GitHub), `SECURITY.md`, `.gitattributes`, `screenshots/` (taken again), and in
        `tools/`: `make_icon.py`, `brand`, `voices`.
        Left with the Python app, which they import: `perf/fake_game.py`, `telemetry_schema.py`,
        `list_game_actions.py`. `tools/*_cases.py` and `tools/perf/measure_app.py` read `../citizen_telemetry`: keep it.
  - [x] The release (2026-12-19): the Python app on the branch `python`, this code on `main`, `v2.0.0` with the zip and
        the setup. No testers before it (the user's choice).
- [x] 13. 2.1.0: the improved interface (BRASS), with the fixes below. No 2.0.1 (the user's choice, 2026-12-19).
  - Released (2026-12-20): version 2.1.0, the READMEs, the roadmap, the pictures (`tools/screenshots/shoot.py`, which runs
    the real app). The update from 2.0.0 tried with `tools/try_update.py`.
  - Links to web pages open in the browser (`open_link` in `windows.rs`); left to try: a real click, up to the browser.
  - One copy of the app at a time (`one_copy.rs`).
  - A Windows mutex named after the settings folder, taken before the log and the settings. The second start asks the
    first to show its window, then ends; when the first is closing, it waits and takes its place.
  - Tried with the real app on a hidden desktop: three starts at the same moment, a minimized window, a start while the
    first closes, a start after a crash. Not tried: the setup over a running app.
- [x] 14. 2.1.1: double taps, LOGBOOK → BLUEPRINTS, a vehicle found from its seat, a medical bed's surgery (the user's
      choice, 2026-12-20). Released (2026-12-20): version 2.1.1, `CHANGELOG.md`, the roadmap, a WHAT'S NEW recap. The
      update from 2.1.0 tried with `tools/try_update.py`. README pictures not redone.
- [x] 15. 2.2.0: SOCIAL (party by code, teams, map, MY POSITION), SCMDB, FEEDBACK, START WITH WINDOWS, the new body in
      ON FOOT STATUS (the user's choice, 2026-12-21). Version, `CHANGELOG.md`, READMEs, roadmap, a WHAT'S NEW recap.
- [x] 16. 2.3.0: fixes, and five themes redone (the user's choice from pictures, 2026-12-22): SALVAGE, STRIKE, HAULER,
      PRESTIGE (dark now), and CRIMSON in STARLINER's place (a saved STARLINER becomes CRIMSON). Version, `CHANGELOG.md`,
      READMEs, roadmap, site and the WHAT'S NEW recap written (2026-12-22), with 17 and STREAM DECK in it.
- [x] 17. WANTED BLUEPRINTS (the user's go, 2026-12-22):
  - [x] The missions, places and ranks read from the game's files (`rewards.rs`).
  - [x] The WANTED screen in LOGBOOK → BLUEPRINTS. The user still has to try it.
  - [x] (2026-12-22) When a mission is accepted: a strip and a chime if it can give a wanted one; what it can give on the
        MISSIONS card; a green strip when a wanted one is received. Tried in the real app with a made-up game; to see in game.
  - [x] The phone, the 8 themes, `CHANGELOG.md` and the WHAT'S NEW recap.
- [x] 18. 2.4.0 (2026-12-23): the MAP card and the map in perspective, the automatic connection. SOCIAL is paused for every
      version (`PAUSED` in `party/wrangler.jsonc`) until CIG answers cig-oss/starcitizen-sdk issue 12.
- [x] 19. 2.4.1 (2026-12-23): DASHBOARD files and the pin in a jump. The STREAM CARD is kept out of the builds for players (`OFFERED`).
- [x] 20. 2.5.0 (2026-12-23): HUDS, ALERTS & SOUNDS, BRIDGE, LOGBOOK STATS, STREAM CARD for players.
- [x] 21. 2.5.1 (2026-12-24): the corner of a HUD, in MOVE HUDS, only resizes it.
- [x] 22. 2.6.0 (2026-12-24): TRADE with UEX's prices, MY RUNS, the quantum range in Gm. Released before a try in the real game.
- [x] 23. 2.6.1 (2026-12-24): TRADE in SCU, what a shop has and still buys; ROUTES limited by it.
- [x] 24. 2.6.2 (2026-12-24): the CHRISTMAS theme.
- [x] 25. 2.7.0: LANDING CALLS, ROUND TRIP, BACKUP, lighter HUDs, settings kept after a power cut, and the fixes (the user's choice, 2026-12-27).
      Released 2026-12-27; to see in the real game.
- [x] 26. 2.8.0 (2026-12-27): the PANEL GALLERY (cockpit panels, HUDs, widgets), the owner's page, 28 of ours, the optional account with
      Discord and CLOUD SAVE. The gallery, the account and a save tried by the user with the real server, the real Discord and the real game.
- [x] 27. 2.9.0 (2026-12-27): TITLES (place reached, ship entered), the THEME MAKER, THEMES in the gallery, THE TOUR (after WELCOME, and in SETTINGS → HELP). Written 2026-12-27, from approved mockups, tried with
      made-up values. To see in the real game: when exactly the game names a place and a ship, and the sounds. The gallery's server is
      online with the themes since 2026-12-27. Prepared 2026-12-27: version, README, CHANGELOG,
      the WHAT'S NEW recap, ROADMAP, pictures, the site and its privacy pages; the update from 2.8.0 tried. Released 2026-12-27.
- [x] 28. TO CRAFT (2026-12-27, from an approved mockup): BLUEPRINTS → TO CRAFT, recipes and mining places from the game's
      files, a quality bar for each material, IMPORT FROM SCMDB by file (`crafting.rs`). Tried in the real app with a made-up game and
      the user's own SCMDB file: 1,706 recipes opened one by one. To see: by the player, in their app. For its release: README,
      CHANGELOG, WHAT'S NEW, the site, pictures.
- [x] 29. KEEP IN STEP (2026-12-27, from an approved mockup): the blueprints ticked on scmdb.net reach the app by themselves (`scmdb_sync.rs`).
      Tried in the real app with made-up messages, then by the player with their real account (2026-12-27): it works. A browser may ask
      before it reaches this PC. For its release: as for 28, and the privacy words of the README.
- [x] 30. The BLUEPRINTS tab and LINK WITH SCMDB (2026-12-27, from an approved mockup): TO GET and TO CRAFT out of the LOGBOOK, and one
      button with a guide of three steps for the two ways with scmdb.net, in place of the LOGBOOK's strip and of IMPORT FROM SCMDB.
      Tried in the real app with a made-up scmdb.net page, then by the player (2026-12-27): it works. Released with 28.
- [x] 31. 2.10.0 (2026-12-27): 28, 29 and 30 together. Prepared 2026-12-27: version, README, CHANGELOG, the WHAT'S NEW recap, ROADMAP, pictures,
      the site and its privacy pages (CLOUD SAVE holds the blueprints too); the update from 2.9.0 tried. Released 2026-12-27.
- [x] 32. 2.11.0 (2026-12-29): the player's own DASHBOARDS, the ship in 3D, HOLOGRAM, RADAR and AMBER, TITLES for what is earned, the phone page,
      FUEL and FLIGHT. Prepared 2026-12-29: version, README, CHANGELOG, the WHAT'S NEW recap, ROADMAP, pictures, the site and its privacy pages; the
      update from 2.10.0 tried. Found while preparing it: the ship in 3D was never kept on the PC (its POST had no type the server takes),
      so no phone could show it; corrected, with a test on every POST of the pages. To see: in the real game, on a real phone, and
      KEEP SCREEN ON on a real iPhone or iPad. Released 2026-12-29.
- [x] 33. 2.12.0 (2026-12-30): the STARFIGHTER and FAST JET looks for COCKPIT and HUDS, everything ready-made in the GALLERY, quicker phones and tablets, TEXT SIZE on
      every dashboard, the same things at the same place on every tab, one title for each arrival. Prepared 2026-12-30: version, README, CHANGELOG, the
      WHAT'S NEW recap, ROADMAP, pictures and the site. The gallery's server is online with the two
      looks, and the update from 2.11.0 tried. Released 2026-12-30.

## The interface of 2.1.0

From the two BRASS mockups (kept outside the repository). Each lot is shown to the user in the real app before the next.
For every lot: the eight themes keep their colours, saved layouts are read as they are, the phone and FULL SCREEN still
work, no new default over a layout the player saved.

- [x] A. (2026-12-19; to see on a real phone and in a tab's own window; the READMEs and pictures wait for the release)
      One top bar instead of four (masthead, address, tabs, layout bar): emblem, tabs, LIVE, SHIP | ON FOOT, EDIT LAYOUT,
      FULL SCREEN, PHONE, SETTINGS. The address, CONNECT and DISCONNECT go to SETTINGS → TELEMETRY; LIVE opens it, and they
      come back by themselves in a strip when there is no telemetry. AUTO goes beside SHIP | ON FOOT; OPEN IN NEW WINDOW,
      a ⧉ on the tab. Slimmer card headers.
- [x] B. (2026-12-19) The big SHIP & SHIELDS card: a new card, beside SHIP and SHIELDS, which stay. In no default layout yet:
      lot C's STANDARD has it.
- [x] C. (2026-12-19; to see in game and on a real phone) Cards the player shapes: a look per card (DIAL/NUMBER,
      COLUMNS/BARS, RINGS/BARS, SHIELDS/SHIP ONLY), title hidden, one-number cards, SYSTEMS, MY SESSION,
      STANDARD/COMBAT/MINIMAL/CLASSIC, SAVE AS MINE, UNDO, FIT TO WINDOW, the frame orange or red on a problem.
      STANDARD is the default for a player without a saved layout; CLASSIC is the old default.
- [x] D. (2026-12-19) Text size, in SETTINGS → APPEARANCE: NORMAL, LARGE, LARGER. No smaller one: the smallest texts are
      9 px already.
- [x] E. (2026-12-19; to see in game and on a real phone) COCKPIT, the "Riche" mockup: tiles (an icon, a big name, the state
      with a second reading, a light bar), strips with the name on cards and controls, a red cover, the steps of a sequence.
      A field of the widget (`tile`): saved panels keep their look, MAKE TILES changes a whole panel. The ready-made panels
      are denser; FLIGHT is the first cockpit of a new player. One row above the pages instead of three.
- [x] WHAT'S NEW (2026-12-20): the recap after an update, and the old ready-made panels replaced or kept. Tried in the real app
      on made-up 2.0.0 settings (hidden desktop), not yet through a real update.
- [x] (2026-12-20) The key check in COCKPIT, the summary when the game quits with the aUEC of each session, tips for a new
      player. Tried in the real app with a made-up game; to see in game: the balance the game sends, and a real quit.
- [x] (2026-12-20) Blueprints received, in the LOGBOOK. Tried in the real app with a made-up game; to see in game: one received
      while the app is open. SCMDB: see below.
- [x] (2026-12-20, after 2.1.0) Double taps: one press of a button sends the two taps of a bind that is a double tap in the
      game. Tried in game by the player (LIVE 5.0).
- [x] (2026-12-20, after 2.1.0) LOGBOOK → BLUEPRINTS: received, and still to get (what missions give, read from the game's
      database). Tried in the real app with the player's game files (read only); to see: a blueprint received while it is open.
- [x] (2026-12-21, after 2.1.1) SCMDB: scmdb.net follows the missions and blueprints through this app, off by default. Its
      author agreed (Discord, 2026-12-21). Tried by the player: it works. Also a file of
      the past missions, for the site's own import. Tried by the player: it works.
- [x] (2026-12-21, after 2.1.1) FEEDBACK: the window, the button and the Worker (`feedback/`), online since that day. Tried
      by the player with a real message (issue #9). The Worker's GitHub token ends one day: replace the secret
      `GITHUB_TOKEN` in Cloudflare before, or every message fails (the app then offers GitHub).
- [ ] SOCIAL, a party by code, for 2.2.0. Four steps: (1) the relay, create, join, leave and a plain list; (2) a card for each
      member, with food and water on foot; (3) the map of places; (4) LATEST NEWS and finishing.
      All four written (2026-12-21; the player tried 1 and approved 2 and 3), tried on this PC with made-up teammates. The relay is
      online since 2026-12-21 (`check-relay.mjs` passes against it). To see in the game: the place names it really sends
      (tried in Nyx on 2026-12-21: "Nyx System" alone in open space, so the map says "Somewhere in Nyx"; its directions are now
      the game's own, read in its files; the map knows English names only), and what LATEST NEWS
      says in a real fight. Teams (2026-12-21, the user approved the mockup): written, tried in the real app with made-up
      teammates; to try with friends. Left for the release: its recap in `whatsNew.ts`, and a picture for the README.
- [ ] STREAM DECK (2026-12-22, the user's choice). (1) SETTINGS → STREAM DECK and `stream_deck.rs`: written. (2) The plugin
      (`stream-deck/`), COCKPIT BUTTON and VALUE: written, passes Elgato's `validate`, tried with the real app, a made-up Stream
      Deck software and a made-up game. To see: on a real deck or Stream Deck Mobile, and in game. (3) INSTALL THE
      PLUGIN: the plugin is in the .exe; the user installed it that way. (4) README,
      `CHANGELOG.md` and the WHAT'S NEW recap: written for 2.3.0. Left, maybe: Elgato's Marketplace.
- [ ] STREAM CARD (2026-12-23, the user liked the mockup; for players from 2.5.0, off by default: their choice): `stream_card.rs` and the bottom of the HUDS tab, written, with
      banners, TEST and an end-of-stream summary (`/summary`). The card in a ship seen in OBS over the real game. To see: a real
      banner, the card on foot, and the summary after a session in the universe.
- [ ] DASHBOARD files (2026-12-23, issue #10): EXPORT and IMPORT in EDIT LAYOUT, written. Texts written
      for 2.4.1; answer the issue once it is out.
- [ ] The pin on the MAP card in a jump (2026-12-23): the user saw it stay in the middle. It follows the distance left now, in SOCIAL too
      (the relay has to be put online again when SOCIAL opens, `party/src/card.mjs` changed); tried
      with made-up values only: to see in a real jump.
- [ ] ALERTS & SOUNDS redone (2026-12-23, the user approved the mockup): `AlertsTab.svelte`, 12 ready-made alerts, SOUNDS ON / OFF,
      "played … ago". Tried in the real app with a made-up game. To see: in the real game, above all TOUCHDOWN and OXYGEN LOW.
- [ ] DASHBOARD style BRIDGE (2026-12-23, the user approved the mockup, on condition that the present style stays): ORIGINAL is the default and
      untouched. Tried in the real app with a made-up game, at every moment of the NOW card. To see: in the real game, above all NOW in a
      fight and at landing.
- [ ] After a tour of the app (2026-12-23): LOGBOOK STATS, its counters in line and SCMDB in one line; SOCIAL says it is paused; LAYERS folded
      in the editors; ready-made HUDs on the empty screen; the smallest labels a little bigger. Tried with a made-up game and relay. To see:
      STATS with the player's own sessions.
- [ ] TRADE (2026-12-24, the user approved the mockup without its MAP): prices from UEX in a tab, on a card and on the phone, and a strip when a
      tank is low. Off by default. Tried with UEX's real lists and a made-up game. To see: in the real game, above all the place's name, the
      card in a jump and the hold of the ship. For its release: README (features, privacy, credits), CHANGELOG, WHAT'S NEW, the site;
      then ask UEX how an app gets into its Community Tools.
- [ ] MY RUNS and the quantum range in Gm (2026-12-24, the user approved the whole mockup): TRADE → MY RUNS (what each trade run gave, the hold,
      the best routes), a ruler and a fuel column in ROUTES, a strip after a sale and before a jump that is too far, Gm on the FUEL card, the
      load on the TRADE card, the runs in the session summary. Tried in the real app with a made-up game. To see: in the real game, one small
      purchase and its sale (the lines, the balance), one real jump (the range), and whether the destination is known before the jump. For its
      release: README (the FUEL card no longer counts jumps), CHANGELOG, WHAT'S NEW, the site.
- [x] Lighter HUDs (2026-12-26): one page process for all the windows. With 4 HUDs, live at 20 frames/s with a made-up game:
      405 → 274 MB (private working set, app and WebView2), same CPU. A HUD may pause once, about 0.2 s, when a big tab opens for
      the first time. To see: in the real game.
- [x] BACKUP (2026-12-26): every setting in one file, and its return (`backup.rs`, SETTINGS → HELP). Tried with the real buttons and a
      made-up game, restart included. To see: with the player's own settings. For its release: README, WHAT'S NEW.
- [x] TRADE, ROUND TRIP (2026-12-26): a load there and one back (`roundTrips()`), in ROUTES and on the TRADE card. Tried with UEX's
      real prices and a made-up game. To see: with a real trip. For its release: README, WHAT'S NEW, pictures.
- [ ] TITLES for what is earned (2026-12-27, asked for by the user, who tried it: "it works"): a mission completed with its money and its items (MG Scrip, Council
      Scrip…), and a blueprint received. Tried with a made-up game; the contracts of the user's 69 completed missions are all found in the
      game's files. To see in the real game: how soon the balance moves after a mission, a mission that gives Scrip, one shared by a
      friend. For its release: README, CHANGELOG, WHAT'S NEW, the site.
- [ ] TITLES, one title for each arrival (2026-12-29, two bugs seen in the real game by the user): "Galaxy Pilot" then "Galaxy · Modular" (the
      first name came from the seat's, before the game sent the ship's), and a station, Delta, then "Nyx". Corrected in `frame.rs` and
      `titles.ts`, with tests; the order in which the game names Delta and Nyx was not seen, so each possible one is tested. Tried in
      the real game by the user the same day: "it works". For its release: CHANGELOG, WHAT'S NEW.
- [x] TITLES, none when getting up from a ship (2026-12-29, seen in the real game by the user: "GOLEM" on leaving a Golem WWS). Its cause was worked out from
      Game.log and a screenshot, the telemetry of that moment was not seen. Corrected in `titles.ts`, with tests. In the quick build of
      2026-12-29. Tried in the real game by the user (2026-12-30). For its release: CHANGELOG, WHAT'S NEW.
- [x] TITLES, a ship told each time the player sits in it (2026-12-30, asked for by the user, who saw nothing on coming back in an M60 10 s after a
      death in Arena Commander): the wait of 1 minute is gone, the seat's number tells a new ship from the same one (`titles.ts`, with tests).
      Tried in the real game by the user the same day. For its release: CHANGELOG, WHAT'S NEW.
- [ ] THE PLAYER'S OWN DASHBOARDS (2026-12-28, mockups approved by the user): nine of ours in the GALLERY, screens like a jet's or a ship's of the game, the
      ship in 3D, the editor, the phone and the tablet, the GALLERY. Tried in a browser with made-up values and a made-up gallery only. To see: in the
      app's own window, in the real game, on a real phone. Before its release: the gallery's server online again (`build:owner` first; the
      user's OK). For its release: README (STYLE is now DASHBOARDS ▾; privacy: the 3D models), CHANGELOG, WHAT'S NEW, the site, pictures.
      Then, asked by the user the same day: no colours of their own on the screens, which follow the app's theme, and three new themes, HOLOGRAM, RADAR
      and AMBER (twelve in all: README says "eight other dark themes" until the release).
- [ ] The looks of the new dashboards (FAST JET, STARFIGHTER) for the COCKPIT panels, their buttons and the HUDS (asked by the user, 2026-12-28): mockups first,
      colours from the app's theme, saved panels and HUDs unchanged. Mockup approved by the user (2026-12-29). Coded the same day, two more panel themes (`web/src/skins/`, see the note) and a ready-made panel for each. A panel and a
      HUD tried in the real game by the user (2026-12-30). To see: the panel on a real phone. Before its release: the gallery's server online again (the user's OK). For its release: README, CHANGELOG, WHAT'S NEW, pictures.
      Then four ready-made HUDs in these looks, in the GALLERY (asked by the user, 2026-12-29).
- [x] TEXT SIZE on every dashboard: the new ones ignored it (the user, 2026-12-29); now a rule, with a test. LARGE and LARGER
      tried by the user on the PC and the phone (2026-12-30). For its release: CHANGELOG, WHAT'S NEW.
- [ ] Everything ready to use in the GALLERY, ours first, + PANEL and ADD A HUD down to three and four choices (asked by the user, mockup approved, coded
      2026-12-29; `web/src/ours.ts`, see the note). To see: in the app's own window, a panel and HUDs added: done in a quick build with a made-up game (2026-12-30), not yet by the user. The server's ours did not change. For its release:
      README (+ PANEL, INSERT, the HUDS picture), CHANGELOG, WHAT'S NEW, the site's words, pictures (`huds`, `gallery`, `gallery-huds`).
- [ ] The phone page's ↻ button, UPDATE when the PC has a newer page (asked by the user, 2026-12-29, after 2.11.0). To see on a real iPhone, in Safari,
      at the next update. For its release: CHANGELOG, WHAT'S NEW.
- [ ] The ship in 3D turns better on a tablet and comes back by itself (asked by the user, 2026-12-29): tried by the
      user, who finds it works well (2026-12-29). For its release: CHANGELOG, WHAT'S NEW. A smoother page on phones and tablets
      (the user's OK, 2026-12-29): files kept by the browser, readings worked out once a message, only the newest message shown, and 10 a second
      without halos only on a device that does not keep up (`web/src/pace.ts`).
      Presses in the COCKPIT (asked by the user after trying it, 2026-12-29): no more dimming of the whole panel, quick presses all sent, no long
      layout in FULL SCREEN, and the key sent under the finger after 60 ms, a swipe sending nothing (`web/src/touchPress.ts`). COCKPIT ↔ DASHBOARD and
      FULL SCREEN quicker on an old tablet (asked the same day): one page prepared at a time. The 60 ms may still be tuned.
      For its release: say it in WHAT'S NEW, with the arrows on phones.
- [ ] STARFIGHTER late on the others (seen by the user, 2026-12-30): its compass followed 0.8 s behind the heading, on purpose; now 0.05 s, as ORIGINAL and BRIDGE
      (measured with a made-up game), and the ship in 3D is no longer drawn 40 times a second in a turn. In the quick build of 2026-12-30.
      Still late on the user's tablet, fine on their PC: its shields made the whole ship be drawn again 19 times a second. The ship is now kept as a picture (the graphics card
      spends 5 times less on the 3D, 30 % less on the whole page, measured on the PC, not on the tablet). In the quick build of 2026-12-30, 00:34. Tried by the user on their tablet: better.
- [ ] The same things at the same place on every tab (asked by the user, 2026-12-29): FULL SCREEN in the header of the phone's page and in the PC's bar, COCKPIT
      included; the pages of LOGBOOK, BLUEPRINTS and TRADE at the right of the title; a bigger panel on the phone's COCKPIT; ON FOOT, not NO SIGNAL, out of a
      ship. Then, the same day: the low cards of the DASHBOARD tighten before they are cut, two by two on a phone lying down; the words of the PC's bar go one
      after the other, with drawn icons. Seen in a browser with made-up values only, at the three text sizes. Every test passes; in the quick build of 2026-12-29. To see: the app's own
      window, a real phone. For its release: CHANGELOG, WHAT'S NEW, the pictures of the COCKPIT and of BLUEPRINTS.
- [ ] ↑ ↓ turn the COCKPIT's pages on the phone's page opened on another PC (asked by the user, 2026-12-29). For its release: CHANGELOG, WHAT'S NEW.
- Later, if the user wants it: a layout for one ship.

The new look (ship in the centre) and 3D come after that.

## Measurements

Python app from the sources (`a8fa6da`, Python 3.15.2, WebView2 159.0.4402.55, 16 logical cores), 2026-12-18.
DASHBOARD, fake game, no game data. RAM is the private working set; CPU is % of ONE core.

| | Python RAM | Python CPU | WebView2 RAM | WebView2 CPU |
|---|---|---|---|---|
| Not connected | ~63 MB | < 1 % | ~105 MB | 0-4 % |
| Live, 10 frames/s | ~67 MB | 2-3 % (once 9 %) | 140-172 MB | 13-19 % |
| Live, 20 frames/s | ~68 MB | 3-5 % | 173-195 MB | 10-24 % |

Start: window after about 1.1 s, page running after about 1.4 s. The live rows rest on three runs only: in three
others the page was not drawn (cause unknown) and they were left out. `tools/perf/measure_app.py` measures again;
its window-state record was never run to the end.
