# Changelog

What changed in each version of Citizen Telemetry. The full notes, with install steps and known
limits, are on the [releases page](https://github.com/sammgelfond/citizen-telemetry/releases).

## Unreleased

- **The game's state and performance (when the game sends them).** With game versions whose
  telemetry reports them (PTU), the header shows MAIN MENU, LOADING or MENU OPEN while you are not
  playing, and the bar at the bottom shows your frame rate, ping, packet loss, the server's frame
  rate and video memory (in amber when one looks bad). Today's LIVE game does not send them.
- **ENVIRONMENT: where you are (when the game sends it).** With game versions whose telemetry
  reports the player's location (PTU), the ENVIRONMENT card starts with a line naming the place
  (system › planet › place), its jurisdiction, ARMISTICE ZONE when you are in one, and your
  CrimeStat (red above 0). Today's LIVE game does not send it: the card looks as before.
- **FLIGHT: quantum travel (when the game sends it).** With game versions whose telemetry reports
  quantum travel (PTU), the FLIGHT card shows a QUANTUM line during a jump: the destination, the
  spool and calibration while spooling, the time and distance left in quantum, then the cooldown.
  Today's LIVE game does not send it: the card looks as before.
- **MISSIONS: the mission the game tracks (when the game sends it).** With game versions whose
  telemetry names the tracked contract (PTU), the MISSIONS card follows the mission you track in
  game instead of guessing it from Game.log, with its giver, its current objective, how many
  objectives are done and the time left. Today's LIVE game does not send it: the card works as before.
- **NEW TELEMETRY notice.** When a game patch adds telemetry values the app does not show yet, a
  strip under the header names them and says where to find them; **OK** hides it until a patch
  adds more. **⚙ SETTINGS → TELEMETRY** lists them all.
- **License.** You may now change the app and share your changed version for free, with credit
  and the same license; commercial use is still not allowed. If you publish changes, the author
  may reuse them in the official app. See `LICENSE`.
- **New telemetry from a game patch shows up by itself.** The app now reads the telemetry layout
  built into `StarCitizen.exe` each time it connects (read only, under a second). A value CIG adds
  in a patch appears in the ALERTS & SOUNDS and COCKPIT value lists (under "Other") and in the
  logs without waiting for an app update. If it cannot be read, the app works as before.
- **Mission briefs show the real scrip reward.** "[Scrip Amount] MG Scrip" now reads "4 MG Scrip":
  the app takes the amount the contract sets in the game's data. Amounts the game picks only when
  the mission starts stay in brackets.
- **Dashboard on a tablet held upright.** The cards now sit two by two (half or whole rows) instead
  of being squeezed into the landscape layout; turn the tablet and the layout follows. Your saved
  layout does not change, and EDIT LAYOUT still shows it as saved.
- **Game folder.** If Star Citizen is installed somewhere the app does not look (it searches
  `Program Files`, `Games` and the root of every drive), pick its folder in **⚙ SETTINGS → GAME
  FOLDER**: type it or use **BROWSE…**. Your keybinds, missions, and the names and specs read from
  the game then work again. **AUTO** goes back to searching.

## 1.0.0-rc.2 (2026-12-07)

- **Shared panels.** Players share their COCKPIT panels in the new Panels discussions on GitHub.
  **+ PANEL → BROWSE SHARED PANELS** opens them in your browser, and after an **EXPORT**,
  **SHOW FILE** opens the folder with the file selected, ready to attach.
- **Fix: the app would not start after unzipping it with Windows Explorer** ("Failed to resolve
  Python.Runtime.Loader.Initialize"). Windows marks downloaded files as coming from the internet
  and then refused to load one of the app's own libraries; the app now clears that mark on its
  own libraries when it starts. If it still cannot start, the error message says how to unblock
  the zip.

## 1.0.0-rc.1 (2026-12-06)

- **Lighter page.** Bars, dials and needles no longer animate toward each new value: values
  arrive up to 20 times a second, so the easing never ended and kept the page busy. The page
  now does about a seventh of the work on the DASHBOARD and a fifth on the COCKPIT, which
  matters most on a phone. The hidden COCKPIT tab no longer follows the stream until you open it.
- **Fix: gear lever and VTOL.** While the gear or the nacelles move, the lever and the nacelles
  now go once toward where they are heading and wait there, instead of swinging back and forth.
- **Fix: version order.** Updates compare versions such as `1.0.0-rc.10` and `1.0.0-rc.9`
  correctly.
- Bug report and idea forms on GitHub; checks run on every change.

## 0.1.12-alpha (2026-12-06)

- **A real Windows app:** `CitizenTelemetry.exe`, no Python needed, with its own icon and a
  message when it cannot start (details in `logs\app.log`).
- **Updates:** the app finds a new version on GitHub, downloads and checks it, and installs it
  only when you click INSTALL & RESTART. SETTINGS → UPDATES turns the check off.
- **Real full screen:** F11 or ⛶ F11 for any window; FULL SCREEN fills the monitor. Windows
  reopen where you left them, full screen if they were.

## 0.1.11-alpha (2026-12-05)

- **MISSIONS card:** the tracked mission, its objectives and the game's brief, read from
  `Game.log` (read only).
- **The game's own data** from `Data.p4k` (read only): default keys, mission briefs, real ship
  and weapon names, ship specs (role, crew, size, speeds, fuel tanks).
- **Right Alt, Ctrl and Shift** are sent as such.
- **App themes:** BRASS and seven ship-inspired looks, two of them light.

## 0.1.10-alpha (2026-12-05)

- **One grid for the cockpit:** the PC shows the panels as the phone does; the BUTTON LIST is
  gone.
- **New editor:** INSERT on the left, WIDGET SETTINGS on the right; drag widgets onto the grid,
  or onto INSERT to delete them.
- **Every DASHBOARD card in the cockpit**, down to 2×2 cells; 55 more templates.
- **Ready-made panels** (FLIGHT, COMBAT, SYSTEMS) and **panel files** to share a panel.

## 0.1.9-alpha (2026-12-04)

- **ON FOOT dashboard** with its own layout, and AUTO switching when you stand up or sit down.
- **Dashboard FULL SCREEN** with a night mode.
- **Search** in the value lists of ALERTS & SOUNDS and the COCKPIT editor.
- **SETTINGS:** ship images switch and CLEAR CACHE.
- Fix: missing ship pictures (Idris-M, replaced FleetYards pictures).

## 0.1.8-alpha (2026-12-04)

- **INSERT gallery** of ready-made widgets, and your own templates (SAVE AS TEMPLATE, export,
  import).
- **New controls:** hold ring, rocker, rotary, 3-position selector, keypad; one key per press.
- **Screens:** colour thresholds, SHOW AS STATUS, SEGMENTS.
- **Dashboard cards, decorations and pictures** on cockpit panels.
- **LOOK editor**, a finer 48×27 grid with snapping, and LAYERS (hide, lock, reorder).
- Fix: "no value" in space showed as 340,282,350,…

## 0.1.7-alpha (2026-12-03)

- **Cockpit panel editor:** SWITCH, GUARDED and DISPLAY widgets; drag and resize; up to 6
  pages per panel.
- **Phone FULL SCREEN** with swipes between pages, night mode and vibration.
- **Five panel themes** and per-widget colours, text size and shape.
- UNDO / REDO, DUPLICATE, COPY LOOK / PASTE LOOK.

## 0.1.6-alpha (2026-12-03)

- Redesigned **WEAPONS**, **FLIGHT & INSTRUMENTS**, **PILOT STATUS** and **ENVIRONMENT** cards.

## 0.1.5-alpha (2026-12-02)

- **Sequences:** a cockpit button can press up to 10 keys in a row, started by your press.
- **FROM GAME keybinds**, **per-ship profiles**, **fuel estimates**, **GEAR & VTOL** card.
- **Removed:** automations that pressed keys from game state (Star Citizen's Terms of Service
  forbid automated inputs). Sound alerts stay.

## 0.1.4-alpha (2026-12-02)

- **Any tab in its own window**, reopened where you left it; windows stay in sync.

## 0.1.3-alpha (2026-12-02)

- **COCKPIT tab:** buttons that press your keybinds, with lights that follow the game.
- AUTOMATIONS tab (removed in 0.1.5).
- Redrawn dashboard visuals: gear and VTOL, shield ring, ship silhouettes, system icons.

## 0.1.2-alpha (2026-12-02)

- **Free dashboard layout**, sound alerts kept between launches, a clearer alert builder.
- The local server refuses requests from other websites.

## 0.1.1-alpha (2026-12-02)

- Windows installer script and the README in English and French.

## 0.1.0-alpha (2026-12-01)

- First release: resizable telemetry dashboard, custom sound alerts, named profiles.
