#!/bin/bash
# README screenshots with demo data (Git Bash on Windows, Microsoft Edge headless).
#
#   tools/screenshots/shoot.sh WORK_DIR [NAME...]
#
# NAME: new-telemetry / new-telemetry-settings (the NEW TELEMETRY notice, SETTINGS → TELEMETRY), dashboard (dashboard-tall: also the cards below the fold) dashboard-edit dashboard-full dashboard-full-night dashboard-foot dashboard-foot-full (on foot: AUTO shows ON FOOT; dashboard-foot-injured / cockpit-cards-injured: ON FOOT STATUS with made-up injuries; dashboard-foot-ptu: with the PTU's made-up values, MISSIONS from the tracked contract; dashboard-ptu: the same in SHIP, FLIGHT shows QUANTUM; both: ENVIRONMENT shows the location and the footer the game's performance; dashboard-ptu-menu: the MENU OPEN chip) cockpit cockpit-sequence sound-alerts (sound-alerts-picker: the source list open) settings (settings-game, settings-telemetry, settings-ship-images, settings-updates, settings-help: one category; settings-narrow: a 700 px window) settings-cleared huds (the HUDS tab) huds-from-panel (+ NEW HUD → FROM A PANEL open) huds-edit (the HUD editor, SPEED picked) huds-edit-show (SHOW → ON A VALUE) phone-panel (the PHONE window) welcome (the first-start screen) (default: all),
# or cockpit-widgets / cockpit-widgets-edit to check the switch, guarded and display widgets (cockpit-picker: its value list open;
# cockpit-binds: the FROM GAME KEYBINDS list open; REALGAME=1 reads the installed game's binds, for a local check only),
# cockpit-insert for the INSERT gallery, cockpit-card / cockpit-card-list / cockpit-card-zones / cockpit-card-gear for dashboard cards (cockpit-cards-a…f: the DASHBOARD tab's own cards, e has MISSIONS, f ON FOOT STATUS; cockpit-cards-list: three of them saved; cockpit-edit / cockpit-edit-folded: the editor, with its side columns open or folded;
# huds-preset-combat|landing|on-foot|mission: a ready-made HUD added (it opens in the HUD editor);
# cockpit-show-when / cockpit-show-when-foot: SHOW WHEN rules, AUTO opens SYSTEMS (SCM) or LANDING (on foot); cockpit-show-when-edit: the rule picker;
# cockpit-presets: the + PANEL menu; cockpit-preset-flight|combat|systems|salvage|mining (add -2 for page 2): a ready-made panel added;
# cockpit-panel-export / cockpit-panel-import: a panel written to a file, a panel file imported;
# cockpit-trash / cockpit-trash-done: the HORN widget dragged over INSERT to delete it, then let go;
# phone-cockpit / phone-cockpit-wide: the cockpit as a paired phone sees it, upright and sideways;
# cockpit-drop / cockpit-drop-done: a rotary knob dragged from INSERT over the grid, then dropped; DROP_AT=name@x@y moves it),
# cockpit-decor / cockpit-decor-gallery for decorations (cockpit-decor-save also presses DONE, to check the save),
# cockpit-fine / cockpit-fine-full for the 48×27 grid (the second saves it and opens FULL SCREEN),
# cockpit-layers / cockpit-layers-full for the layer list (locks and hides the top widget; the second saves),
# cockpit-insert-page to check that INSERT adds to the page shown,
# cockpit-controls / cockpit-controls2 (and their -full) for the hold ring, rocker, rotary, selector and keypad,
# cockpit-thresholds / -edit / -full for screens with colour thresholds, a status name and blocks,
# cockpit-template saves a widget as a template and opens INSERT → MINE,
# or cockpit-looks / cockpit-looks-edit / cockpit-looks-active for widgets with their own look (THEME=industrial etc. picks the panel theme).
# APPTHEME=salvage etc. shows any picture in that app theme (appThemes.ts).
# BUDGET=ms takes the picture sooner (default 12000), e.g. to catch an animation midway.
# Pictures land in WORK_DIR/shots; check them, then copy the good ones into screenshots/.
# Each picture gets a fresh demo server, so one shot never changes the next.
#
# Known issue: sound-alerts sometimes stays on "LOADING SAVED ALERTS…" because headless
# Edge hangs on IndexedDB. Retrying rarely helps; keep the previous picture, or cover just
# the changed parts of it.
set -u
TOOLS="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$TOOLS/../.." && pwd)"
WORK="${1:?usage: shoot.sh WORK_DIR [NAME...]}"; shift
NAMES=("$@"); [ ${#NAMES[@]} -eq 0 ] && NAMES=(dashboard dashboard-edit cockpit cockpit-sequence sound-alerts)
EDGE="${EDGE:-/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe}"
PYTHON="$REPO/.venv/Scripts/python.exe"
OUT="$WORK/shots"; mkdir -p "$OUT"
SHIP=DRAK_Marauder_200000304238
BASE_ENV=(SHIPCLASS=$SHIP GEARSTATE=DEPLOYED,DEPLOYED,1 MACRO=1 SHIPPROFILE=1)

start() {
  rm -rf "$WORK/demo-data" "$WORK/demo-url.txt"
  env "${DEMO_ENV[@]}" "$PYTHON" "$TOOLS/demo_server.py" "$REPO" "$WORK" 120 > "$WORK/demo-url.txt" 2>&1 &
  SERVER=$!
  for _ in $(seq 1 40); do grep -q http "$WORK/demo-url.txt" 2>/dev/null && break; sleep 0.25; done
  URL=$(grep -o 'http[^ ]*' "$WORK/demo-url.txt")
}

# shot NAME HEIGHT TAB CLICK [CLICK2]: CLICK is a button text to press first, or NOCLICK; CLICK2 is a
# comma-separated list of widget names or button texts pressed after it, in order.
shot() {
  local WIDTH="${SHOT_WIDTH:-1440}" click2; click2=$(printf %s "${5:-}" | sed 's/ /%20/g')
  rm -f "$OUT/$1.png"
  start
  "$EDGE" --headless=old --disable-gpu --hide-scrollbars --mute-audio --user-data-dir="$WORK/profiles/$1-$RANDOM" \
    --window-size="$WIDTH","$2" --virtual-time-budget="${BUDGET:-12000}" --screenshot="$OUT/$1.png" \
    "${URL}__shot?h=$3&c=$4&c2=$click2&w=$WIDTH&ht=$2" >/dev/null 2>&1
  for _ in $(seq 1 30); do [ -f "$OUT/$1.png" ] && break; sleep 1; done
  sleep 1
  kill "$SERVER" 2>/dev/null
  echo "$OUT/$1.png"
}

for name in "${NAMES[@]}"; do
  DEMO_ENV=("${BASE_ENV[@]}")  # what one picture adds never leaks into the next
  case "$name" in
    dashboard) shot dashboard 1180 "" NOCLICK ;;
    logbook) shot logbook 900 logbook NOCLICK ;;
    logbook-open) shot logbook-open 1100 logbook "Gladiator" ;;
    logbook-ptu) shot logbook-ptu 700 logbook "PTU" ;;
    new-telemetry) DEMO_ENV+=(NEWTELEMETRY=1); shot new-telemetry 700 "" NOCLICK ;;
    new-telemetry-settings) DEMO_ENV+=(NEWTELEMETRY=1); shot new-telemetry-settings 900 "" "SETTINGS" "Schema and passphrase" ;;
    dashboard-tall) shot dashboard-tall 1900 "" NOCLICK ;;
    dashboard-edit) shot dashboard-edit 900 "" "EDIT%20LAYOUT" ;;
    dashboard-full) shot dashboard-full 900 "" "FULL%20SCREEN" ;;
    dashboard-full-night) shot dashboard-full-night 900 "" "FULL%20SCREEN" "☾" ;;
    dashboard-foot) DEMO_ENV+=(LOCOMOTION=ON_FOOT); shot dashboard-foot 900 "" NOCLICK ;;
    dashboard-foot-full) DEMO_ENV+=(LOCOMOTION=ON_FOOT); shot dashboard-foot-full 900 "" "FULL%20SCREEN" ;;
    dashboard-foot-injured) DEMO_ENV+=(LOCOMOTION=ON_FOOT PTUDATA=1 INJURIES=1); shot dashboard-foot-injured 900 "" NOCLICK ;;
    cockpit-cards-injured) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72 PTUDATA=1 LOCOMOTION=ON_FOOT INJURIES=1); shot cockpit-cards-injured 1000 cockpit "EDIT%20PANELS" "DASHBOARD widgets,On foot status" ;;
    dashboard-foot-ptu) DEMO_ENV+=(LOCOMOTION=ON_FOOT PTUDATA=1); shot dashboard-foot-ptu 900 "" NOCLICK ;;
    dashboard-ptu) DEMO_ENV+=(PTUDATA=1); shot dashboard-ptu 1180 "" NOCLICK ;;
    dashboard-ptu-menu) DEMO_ENV+=(PTUDATA=1 GAMESTATE=MENU LOCOMOTION=ON_FOOT); shot dashboard-ptu-menu 900 "" NOCLICK ;;
    cockpit) shot cockpit 760 cockpit NOCLICK ;;
    cockpit-show-when) DEMO_ENV+=(SHOWWHEN=1); shot cockpit-show-when 760 cockpit NOCLICK ;;
    cockpit-show-when-edit) DEMO_ENV+=(SHOWWHEN=1); shot cockpit-show-when-edit 1000 cockpit "EDIT%20PANELS" ;;
    cockpit-show-when-foot) DEMO_ENV+=(SHOWWHEN=1 LOCOMOTION=ON_FOOT); shot cockpit-show-when-foot 760 cockpit NOCLICK ;;
    cockpit-sequence) shot cockpit-sequence 1000 cockpit "EDIT%20PANELS" "TAKEOFF" ;;
    cockpit-widgets) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-widgets 900 cockpit NOCLICK ;;
    cockpit-widgets-edit) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-widgets-edit 1000 cockpit "EDIT%20PANELS" "SHIELDS" ;;
    cockpit-picker) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-picker 1000 cockpit "EDIT%20PANELS" "SHIELDS,Value shown" ;;
    cockpit-binds) DEMO_ENV+=(WIDGETS=1); shot cockpit-binds 1000 cockpit "EDIT%20PANELS" "LIGHTS,FROM GAME KEYBINDS…" ;;
    cockpit-looks) DEMO_ENV+=(WIDGETS=1 LOOKS=1 SHIELD=0.72); shot cockpit-looks 900 cockpit NOCLICK ;;
    cockpit-looks-edit) DEMO_ENV+=(WIDGETS=1 LOOKS=1 SHIELD=0.72); shot cockpit-looks-edit 1700 cockpit "EDIT%20PANELS" "LIGHTS" ;;
    cockpit-looks-active) DEMO_ENV+=(WIDGETS=1 LOOKS=1 SHIELD=0.72); shot cockpit-looks-active 1700 cockpit "EDIT%20PANELS" "LIGHTS,ACTIVE" ;;
    cockpit-insert) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-insert 1900 cockpit "EDIT%20PANELS" "SWITCHES,Landing gear" ;;
    cockpit-card) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-card 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Ship systems" ;;
    cockpit-card-list) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-card-list 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Ship systems" ;;
    cockpit-card-zones) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-card-zones 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Ship systems,SET KEY" ;;
    cockpit-decor) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-decor 1300 cockpit "EDIT%20PANELS" "DECOR,Frame with title" ;;
    cockpit-decor-save) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-decor-save 760 cockpit "EDIT%20PANELS" "DECOR,Frame with title,DONE" ;;
    cockpit-decor-gallery) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-decor-gallery 1300 cockpit "EDIT%20PANELS" "DECOR,Hazard stripe" ;;
    cockpit-fine) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-fine 1000 cockpit "EDIT%20PANELS" "48×27" ;;
    cockpit-fine-full) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-fine-full 760 cockpit "EDIT%20PANELS" "48×27,DONE,FULL SCREEN" ;;
    cockpit-layers) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-layers 1300 cockpit "EDIT%20PANELS" "DECOR,Frame with title,LOCK,HIDE" ;;
    cockpit-layers-full) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-layers-full 760 cockpit "EDIT%20PANELS" "DECOR,Frame with title,LOCK,HIDE,DONE,FULL SCREEN" ;;
    cockpit-insert-page) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-insert-page 1000 cockpit "EDIT%20PANELS" "PAGE 2,Push button" ;;
    cockpit-wide) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); SHOT_WIDTH=1920 shot cockpit-wide 1080 cockpit "EDIT%20PANELS" "HORN" ;;
    cockpit-controls) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-controls 2300 cockpit "EDIT%20PANELS" "SWITCHES widgets,Main power (hold),Rocker" ;;
    cockpit-controls-full) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-controls-full 760 cockpit "EDIT%20PANELS" "SWITCHES widgets,Main power (hold),Rocker,DONE,FULL SCREEN" ;;
    cockpit-controls2) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-controls2 2300 cockpit "EDIT%20PANELS" "SWITCHES widgets,Rotary knob,3-position selector,BUTTONS widgets,Keypad" ;;
    cockpit-controls2-full) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-controls2-full 760 cockpit "EDIT%20PANELS" "SWITCHES widgets,Rotary knob,3-position selector,BUTTONS widgets,Keypad,DONE,FULL SCREEN" ;;
    cockpit-thresholds) DEMO_ENV+=(THRESHOLDS=1 SHIELD=0.72); shot cockpit-thresholds 900 cockpit NOCLICK ;;
    cockpit-thresholds-edit) DEMO_ENV+=(THRESHOLDS=1 SHIELD=0.72); shot cockpit-thresholds-edit 1700 cockpit "EDIT%20PANELS" "FUEL" ;;
    cockpit-thresholds-full) DEMO_ENV+=(THRESHOLDS=1 SHIELD=0.72); shot cockpit-thresholds-full 760 cockpit "EDIT%20PANELS" "DONE,FULL SCREEN" ;;
    cockpit-template) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-template 1300 cockpit "EDIT%20PANELS" "SHIELDS,SAVE AS TEMPLATE,MINE widgets" ;;
    cockpit-card-gear) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-card-gear 1000 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Gear %26 VTOL" ;;
    cockpit-cards-a) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-a 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Flight %26 instruments,Weapons %26 countermeasures,Shield quadrants,Fuel,PAGE 3" ;;
    cockpit-cards-b) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-b 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,PLATFORM,Pilot status,PAGE 3" ;;
    cockpit-cards-c) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-c 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Shield quadrants,Power,Environment,Fuel,PAGE 3" ;;
    cockpit-cards-d) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-d 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Flight settings,Events" ;;
    cockpit-cards-e) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-e 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Missions,Events" ;;
    cockpit-cards-f) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72 PTUDATA=1 LOCOMOTION=ON_FOOT); shot cockpit-cards-f 1300 cockpit "EDIT%20PANELS" "DASHBOARD widgets,On foot status" ;;
    cockpit-cards-list) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-cards-list 1900 cockpit "EDIT%20PANELS" "DASHBOARD widgets,Flight %26 instruments,Weapons %26 countermeasures,Shield quadrants,DONE" ;;
    cockpit-edit) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-edit 1000 cockpit "EDIT%20PANELS" ;;
    cockpit-drop) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-drop 1000 cockpit "EDIT%20PANELS" "SWITCHES widgets,DRAG ${DROP_AT:-rotary@0.5@0.8}" ;;
    cockpit-drop-done) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-drop-done 1000 cockpit "EDIT%20PANELS" "SWITCHES widgets,DROP ${DROP_AT:-rotary@0.5@0.8}" ;;
    phone-cockpit) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72 PHONEVIEW=1); SHOT_WIDTH=390 shot phone-cockpit 844 cockpit NOCLICK ;;
    phone-cockpit-wide) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72 PHONEVIEW=1); SHOT_WIDTH=844 shot phone-cockpit-wide 390 cockpit NOCLICK ;;
    cockpit-trash) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-trash 1000 cockpit "EDIT%20PANELS" "TRASH HORN" ;;
    cockpit-trash-done) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-trash-done 1000 cockpit "EDIT%20PANELS" "TRASHDROP HORN" ;;
    cockpit-presets) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-presets 1000 cockpit "EDIT%20PANELS" "%2B PANEL" ;;
    cockpit-preset-*) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); PICK="${name#cockpit-preset-}"; PAGE="PAGE ${PICK##*-}"; [ "$PAGE" = "PAGE $PICK" ] && PAGE=""
      case "${PICK%-*}" in flight) TEXT="depart and land" ;; combat) TEXT="fight: weapons" ;; systems) TEXT="the ship: power" ;; salvage) TEXT="Salvage: the heads" ;; *) TEXT="Mining: industrial" ;; esac
      shot "$name" 1000 cockpit "EDIT%20PANELS" "%2B PANEL,$TEXT${PAGE:+,$PAGE}" ;;
    cockpit-panel-export) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-panel-export 1000 cockpit "EDIT%20PANELS" "EXPORT" ;;
    cockpit-panel-import) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-panel-import 1000 cockpit "EDIT%20PANELS" "%2B PANEL,IMPORTPANEL" ;;
    cockpit-edit-folded) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot cockpit-edit-folded 1000 cockpit "EDIT%20PANELS" "Fold the INSERT gallery,Fold the widget settings" ;;
    sound-alerts) shot sound-alerts 900 alerts NOCLICK ;;
    settings) shot settings 900 "" "SETTINGS" ;;
    settings-game) shot settings-game 900 "" "SETTINGS" "Game folder and game data" ;;
    settings-telemetry) shot settings-telemetry 900 "" "SETTINGS" "Schema and passphrase" ;;
    settings-ship-images) shot settings-ship-images 900 "" "SETTINGS" "FleetYards pictures and cache" ;;
    settings-updates) shot settings-updates 900 "" "SETTINGS" "Version and new releases" ;;
    settings-help) shot settings-help 900 "" "SETTINGS" "Welcome, bug report, support" ;;
    settings-narrow) SHOT_WIDTH=700 shot settings-narrow 900 "" "SETTINGS" ;;
    welcome) DEMO_ENV+=(WELCOME=1); shot welcome 900 "" NOCLICK ;;
    phone-panel) shot phone-panel 900 "" "PHONE" ;;
    settings-cleared) shot settings-cleared 900 "" "SETTINGS" "FleetYards pictures and cache,CLEAR CACHE" ;;
    huds) shot huds 900 huds NOCLICK ;;
    huds-from-panel) DEMO_ENV+=(WIDGETS=1 SHIELD=0.72); shot huds-from-panel 1600 huds "FROM A PANEL…" ;;
    huds-edit) shot huds-edit 1100 huds EDIT "SPEED" ;;
    huds-edit-empty) shot huds-edit-empty 900 huds EMPTY ;;
    huds-preset-*) PRESET=${name#huds-preset-}; shot "$name" 900 huds "$(printf %s "${PRESET//-/ }" | tr a-z A-Z)" ;;
    huds-edit-show) shot huds-edit-show 700 huds EDIT "ON A VALUE" ;;
    sound-alerts-picker) shot sound-alerts-picker 900 alerts NOCLICK "What to listen for" ;;
    *) echo "Unknown picture: $name" >&2 ;;
  esac
done
