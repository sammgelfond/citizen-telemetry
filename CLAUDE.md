# Citizen Telemetry (Rust): notes for Claude

A Windows desktop app for Star Citizen: a Rust server in a Tauri window reads the game's telemetry over gRPC; the
Svelte 5 dashboard runs in that window, and a paired phone can open it too. It replaced the Python app with
version 2.0.0 (2026-12-19).

The work is on `main`. The Python app (1.0.0 and older) stays on the branch `python`.

- `PLAN.md`: the steps of the port, where things stand, what is still to check. Read it first.
- `docs/feature-notes.md`: how every feature behaves and why, written for the Python app. **Read a feature's note
  before changing it.** What it says of the interface (`web/`), the file formats and the rules holds here; its `.py`
  names do not (see "Where things are").

## Commands

From `web/`: `npm.cmd run check`, `npm.cmd test`, `npm.cmd run build` (`npm.cmd`, not `npm`).
From `feedback/`, `party/` and `gallery/`: `node --test` (the servers of the FEEDBACK window, of the SOCIAL tab and of the PANEL GALLERY,
Cloudflare Workers without packages).
Before the gallery's server goes online: `npm.cmd run build:owner` from `web/` (the panels' look on the owner's page, in `gallery/public`).
From `stream-deck/`: `node --test`, then `node build.mjs` (the plugin of the Stream Deck software, in `stream-deck/dist`; needs
`npm.cmd ci` in `web/`, whose code it shares).
From `src-tauri/`: `cargo test`, `cargo build --release` (after the web build and the plugin's: `web/dist` and
`stream-deck/dist` go into the .exe, and are not committed here; without the plugin, nothing compiles). Cargo may be missing from Git Bash's PATH: `~/.cargo/bin`.

`site/`: the app's page on GitHub Pages, plain HTML, put online by `.github/workflows/pages.yml` (see `site/README.md`).

To try the app while working on it, `cargo build --profile quick` is much faster (`target/quick`).

Run all of them after a change. For players: `tools/build_app.sh OUT_DIR` (the .exe, the zip, the installer), then
`tools/try_update.py OLD_ZIP NEW_ZIP WORK_DIR`, which makes a published version install it.

To see it without the game and without any key sent: `tools/screenshots/shoot.py EXE WORK_DIR [NAME...]` (its header says
how) runs a quick build on a hidden desktop, with a made-up game and made-up settings, and takes pictures of its pages. For
moving values only, `../citizen_telemetry/.venv/Scripts/python.exe -B ../citizen_telemetry/tools/perf/fake_game.py --ptu`
serves made-up telemetry on port 2960; start the .exe with `--address 127.0.0.1:2960`, `LOCALAPPDATA` set to a scratch
folder and `CT_GAME_FOLDER` to a made-up game folder.

## Rules

- **Never send real keys or game actions in tests or tools**: use fakes. A work build (not `players`) may run on the
  real game folder, so the user can try it in game (the user's choice, 2026-12-20): its COCKPIT presses then reach the
  game. With `CT_GAME_FOLDER` (a made-up game folder) keys are only printed, but the app finds no passphrase and LIVE
  refuses it: use it only when nothing needs the game.
- **The game's files are read only** (`actionmaps.xml`, `attributes.xml`, `Game.log`, `logbackups`, `Data.p4k`,
  `StarCitizen.exe`). Tests use made-up files, never the player's.
- **No key-press automations**: one player press, one key or one action (RSI's Terms of Service). Cockpit sequences,
  each started by a press, and sound alerts stay. A bind that is a double tap in the game is one action: one press
  sends its two taps.
- **Two settings folders.** A build for players (the Cargo feature `players`, set only by `tools/build_app.sh`) uses
  `%LOCALAPPDATA%\CitizenTelemetry`, the Python app's, and installs updates. Any other build uses
  `%LOCALAPPDATA%\CitizenTelemetryRust` and only links to a new version. Never run a players' build, nor its setup, on
  the user's PC without asking: it takes over their real settings and their installed app.
- **The Python app** is in `../citizen_telemetry`: read it, never change it from here (no edits, commits or builds). Its
  tests (`tests/`) say how each part must behave.
- The telemetry passphrase is a secret: never in a log, a response, the state message, the bug report or a commit.
- The player's name goes to their party (`party.rs`) and nowhere else: never among the values, in the state message, a log,
  the bug report, the LOGBOOK, the phone or a stream. The same for the party's code and the other members' names.
- No personal data (name, e-mail, device details) in committed files or in requests to outside services, which use the
  User-Agent "CitizenTelemetry".
- UI text and code in English; reply to the user in French.
- Light on RAM, CPU and GPU. No CSS transition on what a telemetry value drives.
- **Every dashboard works at every TEXT SIZE** (NORMAL, LARGE, LARGER; the user's rule, 2026-12-29), ORIGINAL, BRIDGE, the player's
  own and any new one, on the PC and the phone: the texts grow, none is cut, none covers another. Look at the three sizes before
  calling one ready.
- Commit, push and release only when the user asks.

## Where things are

`src-tauri/src/`, and the Python module each comes from:

| Rust | Python | |
| --- | --- | --- |
| `main.rs`, `server.rs` | `telemetry_app.py`, `web_app.py` | start, state message, `/ws`, routes (each module adds its own) |
| `telemetry.rs`, `frame.rs`, `schema.rs` | `telemetry_app.py`, `game_schema.py` | the stream, its frames, the game's own schema |
| `game.rs` | `sc_keybinds.py`, `telemetry_passphrase.py` | game folders, the passphrase |
| `settings.rs`, `preferences.rs` | `dashboard.py`, `grid_layout.py`, `app_themes.py`, `app_motion.py`, `welcome.py` | settings files, small choices |
| `controls.rs`, `cockpit.rs`, `packs.rs` | `controls.py`, `ship_profiles.py`, `user_templates.py`, `panel_packs.py`, `cockpit_images.py` | the cockpit: checks, files, pictures |
| `press.rs`, `keys.rs`, `actions.rs` | `game_input.py`, `game_actions.py` | presses, keys, game actions |
| `keybinds.rs`, `p4k.rs` | `sc_keybinds.py`, `game_data.py` | FROM GAME, `Data.p4k` |
| `game_tables.rs`, `dataforge.rs` | `mission_texts.py`, `item_names.py`, `ship_specs.py` | the game database, read once for the three, kept in one file |
| `game_log.rs`, `missions.rs`, `injuries.rs`, `logbook.rs` | `mission_log.py`, `injuries.py`, `logbook.py` | Game.log |
| `huds.rs`, `hud_windows.rs`, `hud_key.rs`, `windows.rs` | `hud_layouts.py`, `hud_windows.py`, `hud_hotkey.py`, `detached_windows.py` | HUDs and windows |
| `titles.rs` | | TITLES (HUDS tab): the name of the place reached or of the ship entered, over the game |
| `themes.rs` | | the app themes the player makes (SETTINGS → APPEARANCE) |
| `sounds.rs`, `ship_images.rs`, `http_get.rs` | `sound_profiles.py`, `my_voices.py`, `ship_images.py` | alerts, voices, pictures and 3D models of ships, downloads |
| `phone.rs` | `remote_access.py` | another port, its own short list of routes |
| `diagnostics.rs`, `app_log.rs` | `diagnostics.py` | bug report, `logs/app.log` |
| `updates.rs`, `moving_in.rs` | `app_updates.py` | updates; the first start after the Python app |
| `feedback.rs` | | the FEEDBACK window: what is sent, to the Worker in `feedback/` |
| `gallery.rs` | | the GALLERY (its tab, COCKPIT, HUDS, DASHBOARDS, INSERT → MINE, SETTINGS → APPEARANCE): panels, HUDs, dashboards, widgets and themes players share, through the Worker in `gallery/`, whose robot checks each one |
| `account.rs` | | the optional account with Discord: one's shares on any PC, and CLOUD SAVE (SETTINGS); through the Worker in `gallery/` |
| `party.rs`, `party_news.rs` | | the SOCIAL tab: a party by code, through the Worker in `party/` |
| `worlds.rs` | | the map's planets (SOCIAL, MAP card), read in the player's `Data.p4k`; painted by `web/src/worlds.ts` |
| `dashboards.rs` | | the player's own DASHBOARDS (`web/src/dashboards/`, `web/src/mfd/`): their file, checks, export and import |
| `rewards.rs` | | the missions that give blueprints, and those the player wants |
| `crafting.rs` | | TO CRAFT (BLUEPRINTS): recipes and mining places from the game's files, the list to craft, the blueprints imported from SCMDB |
| `scmdb.rs` | | LINK WITH SCMDB (BLUEPRINTS): missions and blueprints for scmdb.net, on a port of its own, for that site only |
| `scmdb_sync.rs` | | LINK WITH SCMDB, the other way: the blueprints ticked on scmdb.net, told by the site to a port of its own, with a secret in the link; off by default |
| `uex.rs` | | the TRADE tab: UEX's public price lists, off by default, never the player's place or ship |
| `runs.rs` | | MY RUNS (TRADE): goods bought and sold, from Game.log, with their place and whether the money moved |
| `quantum.rs` | | what the flown ship's quantum drive burns for each Gm, measured on its jumps |
| `hydrogen.rs` | | what the player burns of the flown ship's hydrogen each minute, over their last hour in it |
| `stream_deck.rs` | | the Stream Deck plugin (`stream-deck/`): a port of its own, a token, presses and values |
| `stream_card.rs` | | the STREAM CARD for OBS: a fixed port of its own, off by default, only the values it shows |
| `backup.rs` | | BACKUP and RESTORE of every setting in one zip, put in place at the next start |
| `autostart.rs` | | START WITH WINDOWS: the entry in Windows' own list |
| `log_writer.rs` | | RECORD TELEMETRY: the frames written to `logs/telemetry-….jsonl`, only what changed |
| `clipboard.rs` | | the clipboard's text, read only when the player presses a button that says so |
| `one_copy.rs` | | one copy of the app at a time for each settings folder |

## What differs from the Python app

- Exports (`saves`) and `logs` are in the settings folder, not beside the .exe.
- `tools/*_cases.py` write the Python app's answers on made-up data into `src-tauri/tests/data`; the Rust tests expect
  the same. When a rule changes on purpose, change the cases too.
- Never Tauri's `set_focus()`, nor a window built full screen: both may press Alt, which the game binds.
- A new route is for the PC only, unless `phone.rs` lists it (a test tries them all).
- `say!` writes to the app's log: never a telemetry value, a token or the passphrase.

## Updates: what can never change

Every installed copy since 0.1.12 looks for the tag `vX.Y.Z[-suffix]`, the asset `CitizenTelemetry-<version>-windows.zip`
(GitHub's SHA-256, everything inside `CitizenTelemetry/`), then starts the new .exe with `--apply-update PID DIR`. The
swap is the new version's code. `AppId` in `tools/installer.iss` is the Python app's: `UNINSTALL_KEY` in `updates.rs`
repeats it. Any published release, pre-releases included, is offered to every player.

## Shell pitfalls (Windows, Git Bash)

- A command too long for the shell is refused: write long files with the Write tool, or a script file and run it.
- In bash heredocs, `\b` in Python regexes can turn into a backspace character: same remedy.
