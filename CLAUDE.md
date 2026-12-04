# Citizen Telemetry: notes for Claude

A Windows desktop app for Star Citizen: a Python aiohttp server with a pywebview window reads the game's telemetry over gRPC; the Svelte 5 dashboard runs in that window, and a paired phone can open it too.

## Commands

From `web/`:
- `npm.cmd run check`: types and Svelte checks.
- `npm.cmd test`: Node tests in `web/test`.
- `npm.cmd run build`: builds `web/dist`.

From the repo root: `.venv/Scripts/python.exe -m unittest`.

Run all four after a change. **`web/dist` is committed and is what ships**: rebuild and commit it with any change under `web/src`.

## Rules

- **Never send real keys to the game in tests or tools.** Tests use `FakeBackend` / `fake_sender` from `test_controls.py`; the demo server uses a sender that does nothing.
- **The game's `actionmaps.xml` is read only.** Tests use the made-up fixture in `test_sc_keybinds.py`, never the user's file.
- **The UI text stays in English.** The user writes in French; reply in French.
- **No key-press automations.** They were removed on purpose: RSI's Terms of Service ban automated inputs. Cockpit SEQUENCE buttons, each started by a player press, and sound alerts stay. Don't add features that press keys without a player action.
- **Personal data:** keep the user's name, email and device details out of committed files and out of requests to outside services. FleetYards requests use the generic User-Agent "CitizenTelemetry".
- **Settings live in `%LOCALAPPDATA%\CitizenTelemetry`** (layout, the ON FOOT layout in `dashboard-grid-foot.json` and its AUTO switch in `dashboard-views.json`, cockpit panels, sound alerts, windows, phone, the player's widget templates in `templates.json`). `config/saves` only holds exported sound profiles; exported template packs go in `config/saves/templates`, never in `config/saves` itself (the sound profile list reads every `*.json` there).

## Code notes

- In `web/src`, a `.ts` module must not import *values* from another `.ts` module: the Node tests load files with `--experimental-strip-types` and cannot resolve the imports. `import type` is fine. Put shared helpers in the module the tests load.
- `App.svelte` uses legacy Svelte syntax (`$:`); newer components use runes.
- Cockpit panels use file format v2 (`ship_profiles.py`): a `default` profile plus one per ship, keyed by the class name without numbers (`drak_marauder`). Version 0.1.4 cannot read v2.
- Cockpit widgets: each button has optional `type` (button, toggle, guarded, display), `display`, `style` (accent, backlight, textSize, shape) and `pos` (`{page, x, y, w, h}`); each panel has `grid` ("8x5", "16x10" or "48x27") and `theme` (standard, industrial, luxury, military, holo; the variables are in `web/src/themes.css`). These fields were added to format 1 without a version change, and 0.1.6 drops them when it saves. `newButton()` / `newPanel()` in `cockpit.ts` must keep the same defaults as `controls.py`. A display never has a key, and the server refuses to press one.
- Widget zones: `actions` is a list of at most 12 `{id, label, key, press: tap|hold, holdMs}`. The id `"main"` is reserved for the widget's own key. A press with `action` sends only that zone's key (`pressTarget()` in `cockpit.ts`, `_press_zone` in `web_app.py`). A display has no zones.
- Dashboard cards in the cockpit: widget type `card`, with `card` set to one of `CARDS` ("ship-systems", "gear-vtol"); `CARD_ZONES` in `cards.ts` lists the zone ids each card can draw. A card has no key of its own; only its zones press. Card data shared with the DASHBOARD tab lives in `web/src/cards.ts` (data only). The drawing lives in `web/src/cards/` (`ShipSystems.svelte`; `GearVtol.svelte` lays two clear buttons over the unchanged `GearDiagram`); clickable zones are opt-in through the `zones` prop, so the DASHBOARD tab renders exactly as before. 0.1.7 and older refuse the `card` type, so one card anywhere stops the whole cockpit loading there.
- Grids: sizes given in 8×5 cells (templates, card minimums, automatic shapes) go through `cellsOn()`, which scales each axis on its own (48×27 is ×6 across, ×5.4 down). `regrid()` rounds edges toward a finer grid and needs exact edges toward a coarser one. On 48×27, tappable widgets keep at least `touchSize()` (half an 8×5 cell) when resized by hand (`smallestSize()`), and pointer drags snap (`snapPos()`; Alt turns it off; arrow keys never snap). 0.1.7 and older refuse the 48×27 grid.
- Controls: a `button` may have `control` (`CONTROL_KINDS`: hold-ring, rocker, rotary, selector, keypad; null is a plain button). It is a field, not a type, so 0.1.7 still loads the cockpit and shows a plain button. A hold ring must be kept pressed `HOLD_RING_MS` (UI only), then presses its key once. Zone-only controls (`ZONE_ONLY_CONTROLS`: all but hold-ring; zones from `CONTROL_ZONE_LIST`: rocker `up`/`down`, rotary `left`/`push`/`right`, selector `pos-1..3`, keypad `key-1..12`) have no key of their own: `hasOwnKey()` / `zonesOnly()` in `cockpit.ts`; `withControl()` drops zones the control does not draw. A control's parts can be renamed: the zone's `label` replaces the default name on the face (`controlParts()`); a name alone makes a zone with no key. The selector never shows a current position (the game does not report it), and the rotary knob only nods: no fake state. One press, one key: never add a control that fires several keys or repeats while held.
- Display thresholds: `display.thresholds` (at most 6 `{from, color, label, blink}`) colour the reading from each `from` up, compared with the number as shown (20 for 20 %); below the first one the screen keeps its own colour. SHOW AS STATUS is `style: "number"` + `status: true` (shows the threshold's name), SEGMENTS is `style: "bar"` + `segments: 3..20` (blocks coloured by threshold): fields, not styles, so 0.1.7 still loads the cockpit (a plain number or bar) and drops the three when it saves. `displayKind()` / `withDisplayKind()` in `cockpit.ts` map between them, with the same clean-up as `_validate_display`. Threshold colours reach CSS only through `safeColor()`.
- Decorations: widget type `decor`, with `decor` set to one of `DECOR_KINDS` (frame, divider, text, stripe, plate, image; drawn by `widgets/DecorFace.svelte`). A decoration has no key, zones or state light, may have an empty label, and the server refuses to press it. On the phone pages it sits on its own layer: placed decorations take no cells, widgets never block them and they never block widgets (`canPlace`, `pageLayout`), and they are drawn first. The panel list shows them only while editing. 0.1.7 and older refuse the `decor` type.
- Layers: each widget has `hidden` and `locked` (booleans, default false). A hidden widget keeps its place but is drawn only while editing (not in the panel list, not in FULL SCREEN). A locked one cannot be dragged, resized, nudged, moved to another page or replaced by AUTO LAYOUT. The LAYERS list under PHONE LAYOUT shows the page top first (`layerRows()`), widgets above decorations; ↑/↓ swap neighbours in the panel's list (`moveLayer()`). 0.1.7 drops both fields when it saves.
- Widget `look` (`{idle, active}`, each with `background`, `border`, `text`): every value may be null, meaning "inherit" (active → idle → `style` → panel theme). A look with nothing set is stored as null, and old widgets load as null. `lookCss()` in `cockpit.ts` is the only place a look becomes CSS; `CockpitWidget` applies it for the current state (ACTIVE when the light is on; number, bar and gauge displays stay IDLE). Fonts and patterns are enum names that the client maps to CSS, never free text. Pictures live in `%LOCALAPPDATA%\CitizenTelemetry\images` (`cockpit_images.py`), named after a hash of their content. They are uploaded as base64 JSON to `POST /api/cockpit-images` (PC only) and served by `GET /api/cockpit-images/{name}` (PC and phone).
- INSERT gallery: `InsertGallery.svelte` shows the templates in `templates.ts`, which holds data only. `fromTemplate()` and `insertPlace()` in `cockpit.ts` build the widget and find its place. A panel without placed widgets keeps its automatic flow. Templates never change after an insert. The MINE tab holds the player's own templates (SAVE AS TEMPLATE, `/api/templates`, PC only); its EXPORT writes a pack to `config/saves/templates`, and IMPORT checks a file with `readPack()` (same `PACK_FORMAT` as `user_templates.py`) before the server checks it again.
- Widgets are drawn only by `CockpitWidget.svelte` (frame, style, size container) and one face per type in `web/src/widgets/`. Faces size things in `cqmin`, so a widget's parent must give it a definite height. Faces call `press(action)`; "main" is the widget's own key. Undo/redo lives in `history.ts`.
- FULL SCREEN (the cockpit's `CockpitPager` and the DASHBOARD's `full-view`) goes through `openFullView()` in `fullView.ts`: browser full screen when allowed, screen kept on, Esc or the back gesture leaves. In the PC app it only fills the window (pywebview does not handle the browser's full screen). The full-screen dashboard never edits; its rows stretch to fill the screen but never shrink.
- The ALERTS & SOUNDS source pickers and the cockpit STATE LIGHT / VALUE SHOWN picker are `SearchSelect.svelte` (a list with a search box, in a fixed layer inside the page, never a native popup), fed with `groupFields()` categories plus GAME EVENTS; the search matches the name and the field path.
- SETTINGS (`SettingsPanel.svelte`, PC only, beside PHONE): the SHIP IMAGES switch and CLEAR CACHE. CLEAR CACHE empties only the FleetYards cache (`ship-images/images`, `ship-images/index.json`), never the player's data; it records the time in `ship-images/settings.json` (`cleared`), sent as `shipImagesCleared` and added to the picture URL (`shipImageUrl(…, cleared)`) so browsers do not reuse an old picture.
- DASHBOARD views: SHIP (every card, `dashboard-grid.json`) and ON FOOT (only `FOOT_CARDS`: vitals, environment, events; `dashboard-grid-foot.json`, same format, so old versions never read it). `/api/grid?view=ship|foot` (POST on the PC only); `FOOT_CARDS` in `dashboardViews.ts` and `grid_layout.py` must match. In App.svelte `grid` is the shown view's layout and `grids` keeps both; the view never changes while EDIT LAYOUT is on. AUTO (`dashboardAutoSwitch`, saved on the PC because pywebview keeps no localStorage) follows `actor.state.locomotion` only when it changes (`viewForLocomotion()`): ON FOOT / EVA → ON FOOT, SEATED → SHIP. A sideways touch swipe (`swipeStep()`) or the SHIP | ON FOOT switch changes the view by hand.
- Weapon names come from the game as `MAKER_ModelName_S3_<instance>`; `web/src/weapons.ts` makes them readable.

## Screenshots and releases

- **README screenshots:** `tools/screenshots/shoot.sh WORK_DIR [NAME...]`. Use the session scratchpad as WORK_DIR; check each picture before copying it into `screenshots/`. Refresh them in one go before a release, not after every change. The sound-alerts picture often hangs on "LOADING SAVED ALERTS…" (headless Edge and IndexedDB).
- **Overlap check:** `tools/screenshots/overlap.js` flags overlapping text. Open `/?check=1#TAB` on the demo server; results go to `WORK_DIR/overlap-result.txt`. Like the sound-alerts picture, it has hung on "CONNECTING…" lately.
- **Releases are always GitHub pre-releases** (`gh release create … --prerelease`), and only when the user asks.
  - Bump the version in `web/package.json` with `npm.cmd version X --no-git-tag-version`.
  - Build the testers' zip with `tools/make_release_zip.sh VERSION OUT_DIR` and attach it.
  - Notes are in English, for testers: install, what's new, known limits, how to report a bug.
  - If main moves after a release, the tag can be moved with `git tag -f` and `git push -f origin refs/tags/TAG`, but only with the user's OK.
- Commit and push only when the user asks; they work on `main`. Keep `.claude/` out of commits.

## Shell pitfalls (Windows, Git Bash)

- In bash heredocs, `\b` in Python regexes can turn into a backspace character. Write such files with the Write tool, or build the string with `chr(92)`.
- Use `npm.cmd`, not `npm`.
