//! The player's settings files: same names and formats as the Python app, in this app's own folder.

use std::{
    env, fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
};

use serde_json::{Value, json};

const GRID_COLUMNS: i64 = 12;
const GRID_MAX_ROWS: i64 = 400;
const GRID_MAX_HEIGHT: i64 = 60;
const GRID_VERSION: i64 = 1;

/// Every dashboard card.
pub const CARDS: [&str; 17] = [
    "flight", "ship", "shields", "landing_gear", "fuel", "power", "weapons", "vitals", "environment", "flight_settings",
    "events", "missions", "foot_status", "force_feedback", "turret", "other", "ship_shields",
];
/// Keep in step with FOOT_CARDS in web/src/dashboardViews.ts.
const FOOT_CARDS: [&str; 5] = ["vitals", "environment", "events", "missions", "foot_status"];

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
    fs::write(&temporary, data).and_then(|()| fs::rename(&temporary, path)).inspect_err(|_| {
        let _ = fs::remove_file(&temporary);
    })
}

/// The file's JSON, or None when there is no file.
pub fn read(path: &Path) -> Result<Option<Value>, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).map(Some).map_err(|error| format!("Invalid settings file: {error}")),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.to_string()),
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

    fn path(self, folder: &Path) -> PathBuf {
        folder.join(match self {
            Self::Ship => "dashboard-grid.json",
            Self::Foot => "dashboard-grid-foot.json",
        })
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
        cleaned.push(json!({"id": id, "x": x, "y": y, "w": w, "h": h}));
    }
    Ok(cleaned.into())
}

/// The saved grid, or null when the player never saved one.
pub fn load_grid(folder: &Path, view: View) -> Result<Value, String> {
    let Some(data) = read(&view.path(folder))? else { return Ok(Value::Null) };
    if data["version"].as_i64() != Some(GRID_VERSION) {
        return Err("Grid layout file format is not supported.".into());
    }
    validate_grid(&data["cards"], view)
}

/// `grid` is validate_grid()'s.
pub fn save_grid(folder: &Path, view: View, grid: &Value) -> io::Result<()> {
    write(&view.path(folder), &json!({"version": GRID_VERSION, "cards": grid}))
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
        assert_eq!(load_grid(&folder, View::Ship), Ok(Value::Null));
        let grid = validate_grid(&json!([card("flight", 0, 0, 12, 5)]), View::Ship).unwrap();
        assert!(grid[0].get("other").is_none());
        save_grid(&folder, View::Ship, &grid).unwrap();
        assert_eq!(load_grid(&folder, View::Ship), Ok(grid));
        assert_eq!(load_grid(&folder, View::Foot), Ok(Value::Null));
        assert_eq!(fs::read_dir(&folder).unwrap().count(), 1, "no temporary file left");
        fs::remove_dir_all(folder).unwrap();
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
