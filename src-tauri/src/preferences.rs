//! SETTINGS: the small choices (theme, animations, AUTO views, WELCOME, WHAT'S NEW), the game folder, the passphrase.
//! Each has its own file, as in the Python app.

use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::atomic::Ordering,
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde_json::{Value, json};

use crate::{
    crafting::{self, CraftList},
    game, rewards,
    server::{Body, Shared, error, read_error},
    settings, themes, titles,
    updates::parse_version,
};

/// Keep in step with APP_THEMES in web/src/appThemes.ts (a test checks it).
pub const THEMES: [&str; 12] = ["brass", "salvage", "frontline", "strike", "explorer", "hauler", "prestige", "crimson", "christmas", "hologram", "radar", "amber"];

/// Keep in step with TEXT_SIZES in web/src/textSize.ts (a test checks it).
const TEXT_SIZES: [&str; 3] = ["normal", "large", "larger"];
/// Keep in step with MAP_STYLES in web/src/mapStyle.ts (a test checks it).
const MAP_STYLES: [&str; 2] = ["night", "starmap"];
/// The DASHBOARD's STYLE. Keep in step with DASHBOARD_STYLES in web/src/dashboardStyle.ts (a test checks it).
const DASHBOARD_STYLES: [&str; 2] = ["original", "bridge"];

const DASHBOARD_AUTO: &str = "dashboard-views.json";
const COCKPIT_AUTO: &str = "cockpit-auto.json";
const ANIMATIONS: &str = "animations.json";
const THEME: &str = "app-theme.json";
const TEXT_SIZE: &str = "text-size.json";
const MAP_STYLE: &str = "map-style.json";
const DASHBOARD_STYLE: &str = "dashboard-style.json";
const WELCOME: &str = "welcome.json";
const NEWS: &str = "whats-new.json";
const SESSION_END: &str = "session-end.json";
const WANTED_SOUND: &str = "wanted-sound.json";
const ALERT_SOUNDS: &str = "alert-sounds.json";
const LANDING_CALLS: &str = "landing-calls.json";
const TIPS_LEFT: &str = "tips.json";
const KEY_CHECK: &str = "key-check.json";

/// The tabs with a tip for their first opening. Keep in step with TIPS in web/src/tips.ts (a test checks it).
const TIPS: [&str; 3] = ["cockpit", "huds", "logbook"];

/// LANDING CALLS: the voices, their styles and the heights that have a line. Keep in step with web/src/landingCalls.ts and
/// soundAlerts.ts (a test checks it).
const SPEAKERS: [&str; 3] = ["heart", "bella", "emma"];
const VOICE_STYLES: [&str; 3] = ["plain", "chime", "radio"];
const LANDING_HEIGHTS: [u64; 7] = [200, 100, 50, 30, 20, 10, 5];

const MAX_LEFT: usize = 200;
const MAX_LEFT_LENGTH: usize = 160;

pub struct Preferences {
    pub dashboard_auto: bool,
    pub cockpit_auto: bool,
    pub animations: bool,
    /// Its id, or the text of one of the player's own (themes.rs).
    pub theme: String,
    pub text_size: &'static str,
    pub map_style: &'static str,
    pub dashboard_style: &'static str,
    pub welcome: bool,
    /// The version of the last WHAT'S NEW seen; None: the player comes from a version without it.
    pub news_seen: Option<String>,
    /// The summary when the game quits.
    pub session_end: bool,
    /// The tips not closed yet.
    pub tips: Vec<&'static str>,
    /// LOGBOOK → BLUEPRINTS: the names of those the player wants.
    pub wanted: Vec<String>,
    /// What they want to craft, and the materials they have (crafting.rs).
    pub craft_list: CraftList,
    /// The blueprints they have, by a file of scmdb.net.
    pub imported: Vec<String>,
    /// A chime when an accepted mission can give one of them.
    pub wanted_sound: bool,
    /// ALERTS & SOUNDS: SOUNDS ON; off, the app makes no sound by itself.
    pub alert_sounds: bool,
    /// ALERTS & SOUNDS: the heights read aloud at landing, off until the player turns it on.
    pub landing_calls: Value,
    /// HUDS: TITLES, off until the player turns it on.
    pub titles: Value,
}

impl Preferences {
    /// What is saved; whatever is missing or unreadable keeps its default.
    pub fn load(folder: &Path) -> Self {
        let saved = |file: &str| settings::read(&folder.join(file)).ok().flatten().unwrap_or_default();
        let on = |file: &str, key: &str| saved(file)[key] != false;
        // First: what follows writes files for a new player.
        let new_player = is_new_player(folder);
        Self {
            dashboard_auto: on(DASHBOARD_AUTO, "autoSwitch"),
            cockpit_auto: on(COCKPIT_AUTO, "autoSwitch"),
            animations: on(ANIMATIONS, "enabled"),
            theme: saved(THEME)["theme"].as_str().and_then(|name| theme(folder, if name == "starliner" { "crimson" } else { name })).unwrap_or_else(|| THEMES[0].into()),
            text_size: saved(TEXT_SIZE)["size"].as_str().and_then(text_size).unwrap_or(TEXT_SIZES[0]),
            map_style: saved(MAP_STYLE)["style"].as_str().and_then(map_style).unwrap_or(MAP_STYLES[0]),
            dashboard_style: saved(DASHBOARD_STYLE)["style"].as_str().and_then(dashboard_style).unwrap_or(DASHBOARD_STYLES[0]),
            welcome: load_welcome(folder, new_player),
            news_seen: load_news(folder, new_player),
            session_end: on(SESSION_END, "enabled"),
            tips: load_tips(folder, new_player),
            wanted: rewards::load_wanted(folder),
            craft_list: crafting::load_list(folder),
            imported: crafting::load_imported(folder),
            wanted_sound: on(WANTED_SOUND, "enabled"),
            alert_sounds: on(ALERT_SOUNDS, "enabled"),
            landing_calls: landing_calls(&saved(LANDING_CALLS)).unwrap_or_else(no_landing_calls),
            titles: titles::checked(&saved(titles::CHOICES)).unwrap_or_else(titles::defaults),
        }
    }
}

/// What every page is told for this theme, of the app or the player's own.
fn theme(folder: &Path, id: &str) -> Option<String> {
    if THEMES.contains(&id) { Some(id.into()) } else { themes::worn(folder, id) }
}

fn text_size(name: &str) -> Option<&'static str> {
    TEXT_SIZES.into_iter().find(|known| *known == name)
}

fn map_style(name: &str) -> Option<&'static str> {
    MAP_STYLES.into_iter().find(|known| *known == name)
}

fn dashboard_style(name: &str) -> Option<&'static str> {
    DASHBOARD_STYLES.into_iter().find(|known| *known == name)
}

fn no_landing_calls() -> Value {
    json!({"enabled": false, "speaker": SPEAKERS[0], "style": VOICE_STYLES[0], "volume": 80, "heights": LANDING_HEIGHTS[1..]})
}

/// The choices of LANDING CALLS when all of them are known, the heights from the highest.
fn landing_calls(data: &Value) -> Option<Value> {
    let known = |key: &str, all: [&'static str; 3]| all.into_iter().find(|one| data[key] == *one);
    let volume = data["volume"].as_u64().filter(|volume| *volume <= 100)?;
    let asked: Vec<u64> = data["heights"].as_array()?.iter().map(Value::as_u64).collect::<Option<_>>()?;
    if asked.iter().any(|height| !LANDING_HEIGHTS.contains(height)) {
        return None;
    }
    let heights: Vec<_> = LANDING_HEIGHTS.into_iter().filter(|height| asked.contains(height)).collect();
    Some(json!({
        "enabled": data["enabled"].as_bool()?, "speaker": known("speaker", SPEAKERS)?, "style": known("style", VOICE_STYLES)?,
        "volume": volume, "heights": heights,
    }))
}

/// No settings here yet.
fn is_new_player(folder: &Path) -> bool {
    let is_settings = |entry: fs::DirEntry| entry.path().extension().is_some_and(|extension| extension == "json");
    !fs::read_dir(folder).into_iter().flatten().flatten().any(is_settings)
}

/// WHAT'S NEW is for an update: a new player has seen this version's, and that is written at once.
fn load_news(folder: &Path, new_player: bool) -> Option<String> {
    let path = folder.join(NEWS);
    if new_player {
        let version = crate::app_log::version();
        if let Err(problem) = settings::write(&path, &json!({"seen": version})) {
            crate::app_log::say!("Could not save the WHAT'S NEW setting: {problem}");
        }
        return Some(version.into());
    }
    let saved = settings::read(&path).ok().flatten()?;
    saved["seen"].as_str().filter(|seen| parse_version(seen).is_some()).map(str::to_owned)
}

/// Tips are for a new player: whoever has settings already knows the tabs.
fn load_tips(folder: &Path, new_player: bool) -> Vec<&'static str> {
    let path = folder.join(TIPS_LEFT);
    if new_player {
        if let Err(problem) = settings::write(&path, &json!({"tips": TIPS})) {
            crate::app_log::say!("Could not save the tips: {problem}");
        }
        return TIPS.into();
    }
    known_tips(&settings::read(&path).ok().flatten().unwrap_or_default()["tips"])
}

fn known_tips(tips: &Value) -> Vec<&'static str> {
    TIPS.into_iter().filter(|tip| tips.as_array().is_some_and(|tips| tips.iter().any(|known| known == tip))).collect()
}

/// WELCOME shows to a new player until closed: not to one who already has settings here. Its file is
/// written at once, before this run adds settings that would make it look like an older install.
fn load_welcome(folder: &Path, new_player: bool) -> bool {
    let path = folder.join(WELCOME);
    match settings::read(&path) {
        Ok(Some(data)) => data["done"] == false,
        Err(_) => false,
        Ok(None) => {
            if new_player && let Err(problem) = settings::write(&path, &json!({"done": false})) {
                crate::app_log::say!("Could not save the welcome screen setting: {problem}");
            }
            new_player
        }
    }
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/dashboard-views", post(set_dashboard_auto))
        .route("/api/cockpit-auto", post(set_cockpit_auto))
        .route("/api/animations", post(set_animations))
        .route("/api/app-theme", post(set_theme))
        .route("/api/text-size", post(set_text_size))
        .route("/api/map-style", post(set_map_style))
        .route("/api/dashboard-style", post(set_dashboard_style))
        .route("/api/welcome", post(set_welcome))
        .route("/api/whats-new", post(set_news_seen))
        .route("/api/session-end", post(set_session_end))
        .route("/api/wanted-sound", post(set_wanted_sound))
        .route("/api/alert-sounds", post(set_alert_sounds))
        .route("/api/landing-calls", post(set_landing_calls))
        .route("/api/tips", post(set_tips))
        .route("/api/key-check", get(get_key_check).post(set_key_check))
        .route("/api/game-folder", get(get_game_folder).post(set_game_folder))
        .route("/api/game-folder/browse", post(browse_game_folder))
        .route("/api/telemetry-passphrase", get(get_passphrase).post(set_passphrase))
}

/// Save one on/off choice, then show it in every window.
fn set_flag(app: &Shared, body: &Value, file: &str, key: &str, apply: impl FnOnce(&mut Preferences, bool)) -> Response {
    let Some(on) = body[key].as_bool() else {
        return error(StatusCode::BAD_REQUEST, format!("'{key}' must be true or false."));
    };
    let data = json!({key: on});
    if let Err(problem) = settings::write(&app.folder.join(file), &data) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| apply(&mut live.preferences, on));
    Json(data).into_response()
}

async fn set_dashboard_auto(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, DASHBOARD_AUTO, "autoSwitch", |preferences, on| preferences.dashboard_auto = on)
}

async fn set_cockpit_auto(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, COCKPIT_AUTO, "autoSwitch", |preferences, on| preferences.cockpit_auto = on)
}

async fn set_animations(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, ANIMATIONS, "enabled", |preferences, on| preferences.animations = on)
}

async fn set_welcome(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, WELCOME, "done", |preferences, done| preferences.welcome = !done)
}

async fn set_news_seen(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(seen) = body["seen"].as_str().filter(|seen| seen.len() <= 40 && parse_version(seen).is_some()) else {
        return error(StatusCode::BAD_REQUEST, "'seen' must be a version.");
    };
    if let Err(problem) = settings::write(&app.folder.join(NEWS), &json!({"seen": seen})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.news_seen = Some(seen.into()));
    Json(json!({"seen": seen})).into_response()
}

async fn set_session_end(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, SESSION_END, "enabled", |preferences, on| preferences.session_end = on)
}

async fn set_wanted_sound(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, WANTED_SOUND, "enabled", |preferences, on| preferences.wanted_sound = on)
}

async fn set_alert_sounds(State(app): State<Shared>, Body(body): Body) -> Response {
    set_flag(&app, &body, ALERT_SOUNDS, "enabled", |preferences, on| preferences.alert_sounds = on)
}

async fn set_landing_calls(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(calls) = landing_calls(&body) else {
        return error(StatusCode::BAD_REQUEST, "Unknown landing calls.");
    };
    if let Err(problem) = settings::write(&app.folder.join(LANDING_CALLS), &calls) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.landing_calls = calls.clone());
    Json(calls).into_response()
}

/// The tips still to show.
async fn set_tips(State(app): State<Shared>, Body(body): Body) -> Response {
    if !body["tips"].is_array() {
        return error(StatusCode::BAD_REQUEST, "'tips' must be a list.");
    }
    let tips = known_tips(&body["tips"]);
    let data = json!({"tips": tips});
    if let Err(problem) = settings::write(&app.folder.join(TIPS_LEFT), &data) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.tips = tips);
    Json(data).into_response()
}

/// The cockpit keys that differ from the game's and that the player left as they are (web/src/keyCheck.ts).
async fn get_key_check(State(app): State<Shared>) -> Response {
    let saved = settings::read(&app.folder.join(KEY_CHECK)).ok().flatten().unwrap_or_default();
    Json(json!({"left": left_keys(&saved["left"]).unwrap_or_default()})).into_response()
}

async fn set_key_check(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(left) = left_keys(&body["left"]) else {
        return error(StatusCode::BAD_REQUEST, "'left' must be a list of keys.");
    };
    let data = json!({"left": left});
    match settings::write(&app.folder.join(KEY_CHECK), &data) {
        Ok(()) => Json(data).into_response(),
        Err(problem) => read_error(format!("Could not save the setting: {problem}")),
    }
}

fn left_keys(left: &Value) -> Option<Vec<&str>> {
    let left = left.as_array().filter(|left| left.len() <= MAX_LEFT)?;
    left.iter().map(|key| key.as_str().filter(|key| key.len() <= MAX_LEFT_LENGTH)).collect()
}

async fn set_text_size(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(size) = body["size"].as_str().and_then(text_size) else {
        return error(StatusCode::BAD_REQUEST, "Unknown text size.");
    };
    if let Err(problem) = settings::write(&app.folder.join(TEXT_SIZE), &json!({"size": size})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.text_size = size);
    Json(json!({"size": size})).into_response()
}

async fn set_map_style(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(style) = body["style"].as_str().and_then(map_style) else {
        return error(StatusCode::BAD_REQUEST, "Unknown map style.");
    };
    if let Err(problem) = settings::write(&app.folder.join(MAP_STYLE), &json!({"style": style})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.map_style = style);
    Json(json!({"style": style})).into_response()
}

async fn set_dashboard_style(State(app): State<Shared>, Body(body): Body) -> Response {
    let Some(style) = body["style"].as_str().and_then(dashboard_style) else {
        return error(StatusCode::BAD_REQUEST, "Unknown dashboard style.");
    };
    if let Err(problem) = settings::write(&app.folder.join(DASHBOARD_STYLE), &json!({"style": style})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.dashboard_style = style);
    Json(json!({"style": style})).into_response()
}

async fn set_theme(State(app): State<Shared>, Body(body): Body) -> Response {
    let id = body["theme"].as_str().unwrap_or_default();
    let Some(theme) = theme(&app.folder, id) else {
        return error(StatusCode::BAD_REQUEST, "Unknown app theme.");
    };
    if let Err(problem) = settings::write(&app.folder.join(THEME), &json!({"theme": id})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.preferences.theme = theme.clone());
    Json(json!({"theme": theme})).into_response()
}

// --- GAME FOLDER ----------------------------------------------------------------------------------

/// The folder picked, and every install found.
pub fn game_folder_view(folder: &Path) -> Value {
    let found: Vec<_> = game::folders(folder)
        .iter()
        .map(|found| json!({"folder": found, "branches": game::installed(found)}))
        .filter(|found| found["branches"] != json!([]))
        .collect();
    json!({"chosen": game::chosen_folder(folder), "found": found})
}

async fn get_game_folder(State(app): State<Shared>) -> Response {
    Json(game_folder_view(&app.folder)).into_response()
}

/// Pick the StarCitizen folder by hand (null: search every drive again).
async fn set_game_folder(State(app): State<Shared>, Body(body): Body) -> Response {
    let text = match body.get("folder") {
        None => return error(StatusCode::BAD_REQUEST, "'folder' is missing."),
        Some(Value::Null) => "",
        Some(Value::String(text)) => text.trim().trim_matches('"').trim(),
        Some(_) => return error(StatusCode::BAD_REQUEST, "'folder' must be text or null."),
    };
    let chosen = if text.is_empty() { None } else { game::root(Path::new(text)) };
    if !text.is_empty() && chosen.is_none() {
        let text = "No Star Citizen install in this folder: pick the StarCitizen folder, the one that holds LIVE.";
        return error(StatusCode::BAD_REQUEST, text);
    }
    match settings::write(&game::folder_path(&app.folder), &json!({"folder": chosen})) {
        Ok(()) => {
            app.game_moved.store(true, Ordering::Relaxed);
            Json(game_folder_view(&app.folder)).into_response()
        }
        Err(problem) => read_error(format!("Could not save the setting: {problem}")),
    }
}

/// BROWSE…: Windows' own folder picker, over the main window; null when cancelled.
async fn browse_game_folder(State(app): State<Shared>) -> Response {
    let mut dialog = rfd::AsyncFileDialog::new();
    if let Some(window) = app.main_window() {
        dialog = dialog.set_parent(&window);
    }
    if let Some(folder) = game::chosen_folder(&app.folder) {
        dialog = dialog.set_directory(folder);
    }
    let picked: Option<PathBuf> = dialog.pick_folder().await.map(|folder| folder.path().to_owned());
    Json(json!({"folder": picked})).into_response()
}

// --- the telemetry passphrase -----------------------------------------------------------------------

async fn passphrase_source(app: Shared) -> Response {
    let found = tokio::task::spawn_blocking(move || app.passphrase(&game::branches(&game::folders(&app.folder)))).await;
    let source = found.ok().flatten().map_or_else(|| json!({"source": null, "branch": null}), |(_, source)| source);
    Json(source).into_response()
}

/// Where the passphrase comes from, never the passphrase.
async fn get_passphrase(State(app): State<Shared>) -> Response {
    passphrase_source(app).await
}

async fn set_passphrase(State(app): State<Shared>, Body(body): Body) -> Response {
    let path = settings::passphrase_path(&app.folder);
    let result = match body.get("passphrase") {
        None => return error(StatusCode::BAD_REQUEST, "'passphrase' is missing."),
        Some(Value::String(text)) if !text.trim().is_empty() => {
            if !game::sendable(text.trim()) {
                return error(StatusCode::BAD_REQUEST, "A passphrase is up to 128 letters, digits or signs (no accents).");
            }
            settings::write(&path, &json!({"passphrase": text.trim()}))
        }
        Some(Value::Null | Value::String(_)) => fs::remove_file(&path).or_else(|problem| match problem.kind() {
            io::ErrorKind::NotFound => Ok(()),
            _ => Err(problem),
        }),
        Some(_) => return error(StatusCode::BAD_REQUEST, "'passphrase' must be text or null."),
    };
    match result {
        Ok(()) => passphrase_source(app).await,
        Err(problem) => read_error(format!("Could not save the passphrase: {problem}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_themes_are_the_interface_ones() {
        let source = include_str!("../../web/src/appThemes.ts");
        for theme in THEMES {
            assert!(source.contains(&format!("id: \"{theme}\"")), "{theme}");
        }
        assert_eq!(source.matches("id: \"").count(), THEMES.len());
    }

    #[test]
    fn a_new_player_sees_welcome_until_it_is_closed() {
        let folder = settings::test_folder();
        assert!(Preferences::load(&folder).welcome);
        settings::write(&folder.join(THEME), &json!({"theme": "strike"})).unwrap();
        assert!(Preferences::load(&folder).welcome, "still pending after other settings");
        settings::write(&folder.join(WELCOME), &json!({"done": true})).unwrap();
        assert!(!Preferences::load(&folder).welcome);
        fs::remove_file(folder.join(WELCOME)).unwrap();
        assert!(!Preferences::load(&folder).welcome, "an older install");
        assert!(!folder.join(WELCOME).exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn whats_new_is_for_an_update_not_for_a_new_player() {
        let folder = settings::test_folder();
        let seen = || Preferences::load(&folder).news_seen;
        assert_eq!(seen().as_deref(), Some(crate::app_log::version()));
        assert_eq!(seen().as_deref(), Some(crate::app_log::version()), "still, at the next start");
        // Settings from a version without WHAT'S NEW, WELCOME closed.
        fs::remove_file(folder.join(NEWS)).unwrap();
        assert_eq!(seen(), None);
        for (saved, expected) in [(json!({"seen": "2.1.0"}), Some("2.1.0")), (json!({"seen": "soon"}), None), (json!([]), None)] {
            settings::write(&folder.join(NEWS), &saved).unwrap();
            assert_eq!(seen().as_deref(), expected);
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn the_tips_are_for_a_new_player() {
        let source = include_str!("../../web/src/tips.ts");
        assert!(TIPS.iter().all(|tip| source.contains(&format!("  {tip}: \""))));
        let folder = settings::test_folder();
        assert_eq!(Preferences::load(&folder).tips, TIPS);
        assert_eq!(Preferences::load(&folder).tips, TIPS, "until they are closed");
        settings::write(&folder.join(TIPS_LEFT), &json!({"tips": ["logbook", "nope", 3]})).unwrap();
        assert_eq!(Preferences::load(&folder).tips, ["logbook"]);
        fs::remove_file(folder.join(TIPS_LEFT)).unwrap();
        assert!(Preferences::load(&folder).tips.is_empty(), "an older install");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn landing_calls_are_off_until_asked_for() {
        let folder = settings::test_folder();
        let saved = |calls: &Value| {
            settings::write(&folder.join(LANDING_CALLS), calls).unwrap();
            Preferences::load(&folder).landing_calls
        };
        assert_eq!(Preferences::load(&folder).landing_calls, no_landing_calls());
        assert_eq!(landing_calls(&no_landing_calls()), Some(no_landing_calls()));
        let mine = json!({"enabled": true, "speaker": "emma", "style": "radio", "volume": 40, "heights": [50, 10]});
        assert_eq!(saved(&mine), mine);
        let with = |key: &str, value: Value| {
            let mut calls = mine.clone();
            calls[key] = value;
            calls
        };
        assert_eq!(landing_calls(&with("heights", json!([10, 50, 10]))), Some(mine.clone()));
        for (key, bad) in [("speaker", json!("hal")), ("style", json!(1)), ("volume", json!(101)), ("heights", json!([7])), ("enabled", json!("yes"))] {
            assert_eq!(landing_calls(&with(key, bad.clone())), None, "{key}");
            assert_eq!(saved(&with(key, bad)), no_landing_calls());
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn the_keys_left_as_they_are() {
        assert_eq!(left_keys(&json!(["v_lights=G"])), Some(vec!["v_lights=G"]));
        for bad in [json!(null), json!([3]), json!(["x".repeat(MAX_LEFT_LENGTH + 1)]), json!(vec!["x"; MAX_LEFT + 1])] {
            assert_eq!(left_keys(&bad), None);
        }
    }

    #[test]
    fn unknown_or_broken_files_keep_the_defaults() {
        let folder = settings::test_folder();
        let load = || Preferences::load(&folder);
        assert!(load().animations && load().dashboard_auto && load().cockpit_auto && load().theme == "brass");
        settings::write(&folder.join(THEME), &json!({"theme": "nope"})).unwrap();
        fs::write(folder.join(ANIMATIONS), "{broken").unwrap();
        settings::write(&folder.join(COCKPIT_AUTO), &json!({"autoSwitch": false})).unwrap();
        assert!(load().animations && load().dashboard_auto && !load().cockpit_auto && load().theme == "brass");
        settings::write(&folder.join(THEME), &json!({"theme": "hauler"})).unwrap();
        assert_eq!(load().theme, "hauler");
        // Its place was taken in 2.3.0.
        settings::write(&folder.join(THEME), &json!({"theme": "starliner"})).unwrap();
        assert_eq!(load().theme, "crimson");
        assert_eq!(load().text_size, "normal");
        settings::write(&folder.join(TEXT_SIZE), &json!({"size": "huge"})).unwrap();
        assert_eq!(load().text_size, "normal");
        settings::write(&folder.join(TEXT_SIZE), &json!({"size": "large"})).unwrap();
        assert_eq!(load().text_size, "large");
        assert_eq!(load().map_style, "night");
        settings::write(&folder.join(MAP_STYLE), &json!({"style": "nope"})).unwrap();
        assert_eq!(load().map_style, "night");
        settings::write(&folder.join(MAP_STYLE), &json!({"style": "starmap"})).unwrap();
        assert_eq!(load().map_style, "starmap");
        assert_eq!(load().dashboard_style, "original");
        settings::write(&folder.join(DASHBOARD_STYLE), &json!({"style": "nope"})).unwrap();
        assert_eq!(load().dashboard_style, "original");
        settings::write(&folder.join(DASHBOARD_STYLE), &json!({"style": "bridge"})).unwrap();
        assert_eq!(load().dashboard_style, "bridge");
        assert!(DASHBOARD_STYLES.iter().all(|name| settings::Style::named(name).is_some()));
        fs::remove_dir_all(folder).unwrap();
    }
}
