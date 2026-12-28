//! The player's settings files: same names and formats as the Python app, in this app's own folder.

use std::{
    env,
    fs::{self, File},
    io::{self, ErrorKind, Write},
    path::{Path, PathBuf},
    thread,
    time::Duration,
};

use serde::de::IgnoredAny;
use serde_json::{Value, json};
use windows_sys::Win32::Foundation::{ERROR_LOCK_VIOLATION, ERROR_SHARING_VIOLATION};

use crate::app_log::say;

const GRID_COLUMNS: i64 = 12;
const GRID_MAX_ROWS: i64 = 400;
const GRID_MAX_HEIGHT: i64 = 60;
const GRID_VERSION: i64 = 1;
/// Same as LAYOUT_FORMAT in dashboardCards.ts.
const LAYOUT_FORMAT: &str = "citizen-telemetry-dashboard-layout";

/// Every dashboard card.
pub const CARDS: [&str; 30] = [
    "flight", "ship", "shields", "landing_gear", "fuel", "power", "weapons", "vitals", "environment", "flight_settings",
    "events", "missions", "foot_status", "force_feedback", "turret", "other", "ship_shields", "systems", "session",
    "speed", "ground", "g_force", "heading", "map", "flight_band", "now", "systems_power", "pilot_air", "body",
    "trade",
];
/// Keep in step with FOOT_CARDS in web/src/dashboardViews.ts.
const FOOT_CARDS: [&str; 9] = ["vitals", "environment", "events", "missions", "foot_status", "session", "map", "body", "trade"];
/// The second look of a card ("card:look"); the first one is not written. Keep in step with web/src/dashboardCards.ts.
const LOOKS: [&str; 7] = ["flight:number", "ship_shields:ship", "ship_shields:strip", "weapons:compact", "fuel:bars", "vitals:bars", "map:near"];

/// Built by tools/build_app.sh. A build made while working on the app never touches the player's settings, nor
/// installs updates.
pub const FOR_PLAYERS: bool = cfg!(feature = "players");

/// The same folder as the Python app before 2.0, with the same files.
pub fn folder() -> PathBuf {
    let base = env::var_os("LOCALAPPDATA").map_or_else(env::temp_dir, PathBuf::from);
    base.join(if FOR_PLAYERS { "CitizenTelemetry" } else { "CitizenTelemetryRust" })
}

/// Where the .exe is.
pub fn app_dir() -> PathBuf {
    env::current_exe().ok().and_then(|exe| exe.parent().map(Path::to_owned)).unwrap_or_default()
}

/// A whole file or the old one, never half of it.
pub fn write(path: &Path, value: &Value) -> io::Result<()> {
    write_bytes(path, format!("{value:#}\n").as_bytes())
}

pub fn write_bytes(path: &Path, data: &[u8]) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4().simple()));
    // On the disk before it takes the old one's place: a power cut could else leave the new name full of zeros.
    let written = File::create(&temporary).and_then(|mut file| file.write_all(data).and_then(|()| file.sync_all()));
    written.and_then(|()| fs::rename(&temporary, path)).inspect_err(|_| {
        let _ = fs::remove_file(&temporary);
    })
}

/// The file's JSON, or None when there is no file.
pub fn read(path: &Path) -> Result<Option<Value>, String> {
    match read_bytes(path) {
        Ok(data) => serde_json::from_slice(&data).map(Some).map_err(|error| format!("Invalid settings file: {error}")),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
    }
}

/// Another program may hold the file for a moment, an antivirus or a backup as Windows starts: it is asked for again.
pub fn read_bytes(path: &Path) -> io::Result<Vec<u8>> {
    let held = |error: &io::Error| {
        matches!(error.raw_os_error().map(|code| code as u32), Some(ERROR_SHARING_VIOLATION | ERROR_LOCK_VIOLATION))
    };
    let mut found = fs::read(path);
    for _ in 0..10 {
        if !found.as_ref().is_err_and(held) {
            break;
        }
        thread::sleep(Duration::from_millis(100));
        found = fs::read(path);
    }
    found
}

// --- a file damaged all the same ------------------------------------------------------------------

/// What the player made and could not make again in a minute, with its name in the app. No secret: a copy of a
/// passphrase or of a paired phone would outlive it.
const WORK: [(&str, &str); 16] = [
    ("controls.json", "COCKPIT"),
    ("templates.json", "TEMPLATES"),
    ("huds.json", "HUDS"),
    ("dashboards.json", "DASHBOARDS"),
    ("sound-alerts.json", "ALERTS & SOUNDS"),
    ("logbook.json", "LOGBOOK"),
    ("wanted-blueprints.json", "WANTED BLUEPRINTS"),
    (crate::themes::FILE, "YOUR THEMES"),
    ("dashboard-grid.json", "DASHBOARD"),
    ("dashboard-grid-foot.json", "DASHBOARD"),
    ("dashboard-mine.json", "DASHBOARD"),
    ("dashboard-mine-foot.json", "DASHBOARD"),
    ("dashboard-bridge.json", "DASHBOARD"),
    ("dashboard-bridge-foot.json", "DASHBOARD"),
    ("dashboard-bridge-mine.json", "DASHBOARD"),
    ("dashboard-bridge-mine-foot.json", "DASHBOARD"),
];
/// The copy of each, as it was at the last start.
const SPARES: &str = "spare";

/// At the app's start, before anything reads them: each file that can be read is copied; one that no longer holds JSON
/// is set aside, and its copy takes its place. Returns what was damaged, for the page: `{"what", "how"}`, "back" with its
/// copy or "lost" without one.
pub fn check(folder: &Path) -> Vec<Value> {
    let is_json = |data: &Vec<u8>| serde_json::from_slice::<IgnoredAny>(data).is_ok();
    let mut damaged = Vec::new();
    for (name, what) in WORK {
        let (path, spare) = (folder.join(name), folder.join(SPARES).join(name));
        let Ok(data) = read_bytes(&path) else { continue };
        let copy = read_bytes(&spare).ok().filter(is_json);
        if is_json(&data) {
            if copy.as_ref() != Some(&data)
                && let Err(problem) = write_bytes(&spare, &data)
            {
                say!("Could not copy {name}: {problem}");
            }
            continue;
        }
        set_aside(&path);
        let back = copy.is_some_and(|copy| write_bytes(&path, &copy).is_ok());
        say!("{name} was damaged; {}.", if back { "its copy is back" } else { "there was no copy of it" });
        damaged.push(json!({"what": what, "how": if back { "back" } else { "lost" }}));
    }
    damaged
}

/// Not lost: whatever can still be read in it by hand stays, beside the others.
pub fn set_aside(path: &Path) {
    if let Err(problem) = fs::rename(path, path.with_extension("damaged.json")) {
        say!("Could not set a damaged file aside: {problem}");
    }
}

/// The telemetry passphrase typed in SETTINGS, if any (it wins over the game's). A secret.
pub fn typed_passphrase(folder: &Path) -> Option<String> {
    let data = read(&passphrase_path(folder)).ok()??;
    data["passphrase"].as_str().filter(|text| crate::game::sendable(text)).map(str::to_owned)
}

pub fn passphrase_path(folder: &Path) -> PathBuf {
    folder.join("telemetry-passphrase.json")
}

/// The new telemetry values the player has already seen the notice for.
pub fn seen_fields(folder: &Path) -> Vec<String> {
    let data = read(&seen_fields_path(folder)).ok().flatten().unwrap_or_default();
    data["seen"].as_array().into_iter().flatten().filter_map(|field| field.as_str().map(str::to_owned)).collect()
}

pub fn seen_fields_path(folder: &Path) -> PathBuf {
    folder.join("telemetry-schema.json")
}

// --- the order of the cards ---------------------------------------------------------------------

pub fn layout_path(folder: &Path) -> PathBuf {
    folder.join("dashboard-layout.json")
}

pub fn validate_layout(layout: &Value) -> Result<Value, String> {
    let problem = || "Layout contains unknown or duplicate cards.".to_owned();
    let mut seen = Vec::new();
    for card in layout.as_array().ok_or_else(problem)? {
        let card = card.as_str().filter(|card| CARDS.contains(card) && !seen.contains(card)).ok_or_else(problem)?;
        seen.push(card);
    }
    Ok(json!(seen))
}

/// The card order an old version saved, or null: the interface then shows its default layout.
pub fn load_layout(folder: &Path) -> Result<Value, String> {
    read(&layout_path(folder))?.map_or(Ok(Value::Null), |layout| validate_layout(&layout))
}

// --- the cards' places and sizes, one file per view -----------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum View {
    Ship,
    Foot,
}

impl View {
    pub fn named(name: &str) -> Option<Self> {
        match name {
            "ship" => Some(Self::Ship),
            "foot" => Some(Self::Foot),
            _ => None,
        }
    }

    fn path(self, folder: &Path, style: Style) -> PathBuf {
        folder.join(match (style, self) {
            (Style::Original, Self::Ship) => "dashboard-grid.json",
            (Style::Original, Self::Foot) => "dashboard-grid-foot.json",
            (Style::Bridge, Self::Ship) => "dashboard-bridge.json",
            (Style::Bridge, Self::Foot) => "dashboard-bridge-foot.json",
        })
    }

    /// SAVE AS MINE.
    fn mine(self, folder: &Path, style: Style) -> PathBuf {
        folder.join(match (style, self) {
            (Style::Original, Self::Ship) => "dashboard-mine.json",
            (Style::Original, Self::Foot) => "dashboard-mine-foot.json",
            (Style::Bridge, Self::Ship) => "dashboard-bridge-mine.json",
            (Style::Bridge, Self::Foot) => "dashboard-bridge-mine-foot.json",
        })
    }
}

/// STYLE: each one keeps its own layouts, so that trying one never touches the other's.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Style {
    Original,
    Bridge,
}

impl Style {
    /// The names are DASHBOARD_STYLES in preferences.rs.
    pub fn named(name: &str) -> Option<Self> {
        match name {
            "original" => Some(Self::Original),
            "bridge" => Some(Self::Bridge),
            _ => None,
        }
    }
}

pub fn validate_grid(items: &Value, view: View) -> Result<Value, String> {
    let mut seen: Vec<&str> = Vec::new();
    let mut cleaned = Vec::new();
    for item in items.as_array().ok_or("Grid layout must be a list of cards.")? {
        if !item.is_object() {
            return Err("Grid layout contains an invalid card.".into());
        }
        let id = item["id"].as_str().filter(|id| CARDS.contains(id)).ok_or("Grid layout contains an unknown card.")?;
        if view == View::Foot && !FOOT_CARDS.contains(&id) {
            return Err("This card cannot go on the ON FOOT dashboard.".into());
        }
        if seen.contains(&id) {
            return Err("Grid layout contains a duplicate card.".into());
        }
        let number = |key: &str| item[key].as_i64().ok_or("Grid positions and sizes must be whole numbers.");
        let (x, y, w, h) = (number("x")?, number("y")?, number("w")?, number("h")?);
        if !(0..GRID_COLUMNS).contains(&x) || !(1..=GRID_COLUMNS - x).contains(&w) {
            return Err("Grid card is outside the grid columns.".into());
        }
        if !(0..GRID_MAX_ROWS).contains(&y) || !(1..=GRID_MAX_HEIGHT.min(GRID_MAX_ROWS - y)).contains(&h) {
            return Err("Grid card is outside the grid rows.".into());
        }
        seen.push(id);
        let mut card = json!({"id": id, "x": x, "y": y, "w": w, "h": h});
        // Only a comfort: one this version does not know is left out, the card stays.
        if let Some(look) = item["look"].as_str().filter(|look| LOOKS.contains(&format!("{id}:{look}").as_str())) {
            card["look"] = look.into();
        }
        if item["title"] == false {
            card["title"] = false.into();
        }
        cleaned.push(card);
    }
    Ok(cleaned.into())
}

fn read_grid(path: &Path, view: View) -> Result<Value, String> {
    let Some(data) = read(path)? else { return Ok(Value::Null) };
    if data["version"].as_i64() != Some(GRID_VERSION) {
        return Err("Grid layout file format is not supported.".into());
    }
    Ok(json!({"grid": validate_grid(&data["cards"], view)?, "fit": data["fit"] == true}))
}

/// `{"grid", "fit", "mine"}`: the saved layout and the player's own preset. `grid` is null when the player never
/// saved one, `mine` too, or when its file cannot be read: it must not take the dashboard with it.
pub fn load_grid(folder: &Path, view: View, style: Style) -> Result<Value, String> {
    let mut layout = read_grid(&view.path(folder, style), view)?;
    if layout.is_null() {
        layout = json!({"grid": null, "fit": false});
    }
    layout["mine"] = read_grid(&view.mine(folder, style), view).unwrap_or_default();
    Ok(layout)
}

/// `grid` is validate_grid()'s. `fit` (FIT TO WINDOW): the rows share the height of the window.
pub fn save_grid(folder: &Path, view: View, style: Style, grid: &Value, fit: bool, mine: bool) -> io::Result<()> {
    let path = if mine { view.mine(folder, style) } else { view.path(folder, style) };
    write(&path, &json!({"version": GRID_VERSION, "cards": grid, "fit": fit}))
}

/// A file to share: one view's layout, and no setting of the player.
pub fn pack_grid(view: View, items: &Value, fit: bool) -> Result<Value, String> {
    let grid = validate_grid(items, view)?;
    if grid == json!([]) {
        return Err("This dashboard is empty: add cards before exporting it.".into());
    }
    let view = match view {
        View::Ship => "ship",
        View::Foot => "foot",
    };
    Ok(json!({"format": LAYOUT_FORMAT, "version": 1, "view": view, "fit": fit, "cards": grid}))
}

/// A folder of its own for one test.
#[cfg(test)]
pub fn test_folder() -> PathBuf {
    env::temp_dir().join(format!("ct-test-{}", uuid::Uuid::new_v4()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(id: &str, x: i64, y: i64, w: i64, h: i64) -> Value {
        json!({"id": id, "x": x, "y": y, "w": w, "h": h, "other": 1})
    }

    #[test]
    fn a_grid_is_kept_and_read_again() {
        let folder = test_folder();
        let nothing = json!({"grid": null, "fit": false, "mine": null});
        assert_eq!(load_grid(&folder, View::Ship, Style::Original), Ok(nothing.clone()));
        let grid = validate_grid(&json!([card("flight", 0, 0, 12, 5)]), View::Ship).unwrap();
        assert!(grid[0].get("other").is_none());
        save_grid(&folder, View::Ship, Style::Original, &grid, false, false).unwrap();
        assert_eq!(load_grid(&folder, View::Ship, Style::Original), Ok(json!({"grid": grid, "fit": false, "mine": null})));
        assert_eq!(load_grid(&folder, View::Foot, Style::Original), Ok(nothing));
        save_grid(&folder, View::Ship, Style::Original, &json!([]), true, true).unwrap();
        let all = json!({"grid": grid, "fit": false, "mine": {"grid": [], "fit": true}});
        assert_eq!(load_grid(&folder, View::Ship, Style::Original), Ok(all));
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 2, "no temporary file left");

        // A layout of 2.0.0 has no "fit"; a broken preset does not take the dashboard with it.
        write(&View::Ship.path(&folder, Style::Original), &json!({"version": 1, "cards": grid})).unwrap();
        fs::write(View::Ship.mine(&folder, Style::Original), "{").unwrap();
        assert_eq!(load_grid(&folder, View::Ship, Style::Original), Ok(json!({"grid": grid, "fit": false, "mine": null})));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_damaged_file_gives_way_to_its_copy() {
        let folder = test_folder();
        assert!(check(&folder).is_empty() && !folder.exists(), "a new player");
        let (cockpit, notes, theme) = (folder.join("controls.json"), folder.join("logbook.json"), folder.join("app-theme.json"));
        write(&cockpit, &json!({"panels": 1})).unwrap();
        write(&notes, &json!({"notes": 1})).unwrap();
        write(&theme, &json!({"theme": "strike"})).unwrap();
        write(&passphrase_path(&folder), &json!({"passphrase": "made-up-secret"})).unwrap();
        assert!(check(&folder).is_empty());
        let copies = || fs::read_dir(folder.join(SPARES)).unwrap().count();
        assert_eq!(copies(), 2, "what the player made, never the passphrase");
        write(&cockpit, &json!({"panels": 2})).unwrap();
        assert!(check(&folder).is_empty());

        // As a power cut leaves them: the right size, and only zeros.
        for path in [&cockpit, &notes, &theme] {
            fs::write(path, vec![0; fs::metadata(path).unwrap().len() as usize]).unwrap();
        }
        fs::write(folder.join(SPARES).join("logbook.json"), "").unwrap();
        let damaged = [json!({"what": "COCKPIT", "how": "back"}), json!({"what": "LOGBOOK", "how": "lost"})];
        assert_eq!(check(&folder), damaged);
        assert_eq!(read(&cockpit), Ok(Some(json!({"panels": 2}))));
        assert_eq!(read(&notes), Ok(None), "it starts again");
        assert!(folder.join("controls.damaged.json").exists() && folder.join("logbook.damaged.json").exists());
        assert!(check(&folder).is_empty(), "told once");

        // Removed on purpose: it does not come back.
        fs::remove_file(&cockpit).unwrap();
        assert!(check(&folder).is_empty() && !cockpit.exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_file_held_for_a_moment_is_read_all_the_same() {
        use std::os::windows::fs::OpenOptionsExt;
        let folder = test_folder();
        let path = folder.join("controls.json");
        write(&path, &json!({"panels": 1})).unwrap();
        let held = File::options().read(true).share_mode(0).open(&path).unwrap();
        assert!(fs::read(&path).is_err());
        let letting_go = thread::spawn(move || {
            thread::sleep(Duration::from_millis(250));
            drop(held);
        });
        assert_eq!(read(&path), Ok(Some(json!({"panels": 1}))));
        letting_go.join().unwrap();
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn every_dashboard_has_a_copy() {
        for style in [Style::Original, Style::Bridge] {
            for view in [View::Ship, View::Foot] {
                for path in [view.path(Path::new(""), style), view.mine(Path::new(""), style)] {
                    assert!(WORK.iter().any(|(name, _)| Path::new(name) == path), "{path:?}");
                }
            }
        }
    }

    #[test]
    fn each_style_keeps_its_own_layouts() {
        let folder = test_folder();
        let grid = |id: &str| json!([{"id": id, "x": 0, "y": 0, "w": 12, "h": 5}]);
        let all = [(View::Ship, Style::Original), (View::Ship, Style::Bridge), (View::Foot, Style::Original), (View::Foot, Style::Bridge)];
        let cards = ["vitals", "map", "events", "body"];
        for ((view, style), id) in all.into_iter().zip(cards) {
            save_grid(&folder, view, style, &grid(id), true, false).unwrap();
            save_grid(&folder, view, style, &grid(id), false, true).unwrap();
        }
        for ((view, style), id) in all.into_iter().zip(cards) {
            let expected = json!({"grid": grid(id), "fit": true, "mine": {"grid": grid(id), "fit": false}});
            assert_eq!(load_grid(&folder, view, style), Ok(expected));
        }
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 8);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_card_keeps_its_look_and_its_title() {
        let shaped = |id: &str, look: Value, title: Value| {
            let mut card = card(id, 0, 0, 4, 5);
            (card["look"], card["title"]) = (look, title);
            validate_grid(&json!([card]), View::Ship).unwrap()[0].clone()
        };
        let plain = json!({"id": "fuel", "x": 0, "y": 0, "w": 4, "h": 5});
        assert_eq!(shaped("fuel", "bars".into(), false.into())["look"], "bars");
        assert_eq!(shaped("fuel", "bars".into(), false.into())["title"], false);
        assert_eq!(shaped("fuel", "number".into(), true.into()), plain, "not a look of this card");
        assert_eq!(shaped("fuel", 1.into(), 0.into()), plain);
    }

    #[test]
    fn a_shared_layout_has_the_cards_and_nothing_else() {
        let mut flight = card("flight", 0, 0, 12, 7);
        flight["note"] = "mine".into();
        let pack = pack_grid(View::Ship, &json!([flight]), true).unwrap();
        let cards = json!([{"id": "flight", "x": 0, "y": 0, "w": 12, "h": 7}]);
        assert_eq!(pack, json!({"format": LAYOUT_FORMAT, "version": 1, "view": "ship", "fit": true, "cards": cards}));
        assert!(pack_grid(View::Ship, &json!([]), true).is_err(), "empty");
        assert!(pack_grid(View::Foot, &cards, true).is_err(), "not a card of this view");
    }

    #[test]
    fn bad_grids_are_refused() {
        for (items, view) in [
            (json!({}), View::Ship),
            (json!([1]), View::Ship),
            (json!([card("nope", 0, 0, 1, 1)]), View::Ship),
            (json!([card("flight", 0, 0, 1, 1), card("flight", 2, 0, 1, 1)]), View::Ship),
            (json!([card("flight", 0, 0, 1, 1)]), View::Foot),
            (json!([card("flight", 6, 0, 7, 1)]), View::Ship),
            (json!([card("flight", 0, 0, i64::MAX, 1)]), View::Ship),
            (json!([card("flight", 0, 399, 1, 2)]), View::Ship),
            (json!([card("flight", 0, 0, 1, 61)]), View::Ship),
            (json!([{"id": "flight", "x": 0.5, "y": 0, "w": 1, "h": 1}]), View::Ship),
        ] {
            assert!(validate_grid(&items, view).is_err(), "{items}");
        }
    }

    #[test]
    fn a_layout_has_each_known_card_once() {
        assert!(validate_layout(&json!(CARDS)).is_ok());
        assert!(validate_layout(&json!(["flight", "flight"])).is_err());
        assert!(validate_layout(&json!(["nope"])).is_err());
        assert!(validate_layout(&json!("flight")).is_err());
        let folder = test_folder();
        assert_eq!(load_layout(&folder), Ok(Value::Null), "a new player has none");
    }
}
