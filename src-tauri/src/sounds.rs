//! ALERTS & SOUNDS: the alerts in use, the named profiles (one file each, same format as the Python
//! app's) and the player's own spoken lines (written by Citizen Telemetry Voices, only read here).

use std::{
    fs, io,
    path::{Path, PathBuf},
};

use axum::{
    Json, Router,
    extract::{Path as Segment, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use serde_json::{Value, json};

use crate::{
    app_log::say,
    server::{Body, Shared, error, read_error},
    settings,
};

const MAX_LINES: usize = 500;
const MAX_LINE_BYTES: u64 = 2 * 1024 * 1024;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/sound-alerts", get(get_alerts).post(save_alerts))
        .route("/api/sound-profiles", get(list_profiles).post(save_profile))
        .route("/api/sound-profiles/{id}", get(get_profile))
        .route("/api/my-voices", get(get_lines))
        .route("/api/my-voices/{name}", get(get_line))
}

/// A checked profile, its name trimmed; what the interface adds to it is kept.
fn validate(profile: &Value) -> Result<Value, String> {
    let name = profile["name"].as_str().map(str::trim).filter(|name| (1..=60).contains(&name.chars().count()));
    let alerts = profile["alerts"].as_array().filter(|alerts| alerts.iter().all(Value::is_object));
    let known = profile["format"] == "citizen-telemetry-sound-profile" && profile["version"] == 1;
    let (Some(name), Some(_), true) = (name, alerts, known) else {
        return Err("Sound profile format is invalid or unsupported.".into());
    };
    let mut checked = profile.clone();
    checked["name"] = name.into();
    Ok(checked)
}

fn read_profile(path: &Path) -> Result<Option<Value>, String> {
    let file = path.file_name().unwrap_or_default().to_string_lossy();
    let invalid = |_: String| format!("Saved sound profile is invalid: {file}");
    settings::read(path).map_err(invalid)?.map(|profile| validate(&profile).map_err(invalid)).transpose()
}

// --- the alerts in use ------------------------------------------------------------------------------

fn alerts_path(folder: &Path) -> PathBuf {
    folder.join("sound-alerts.json")
}

async fn get_alerts(State(app): State<Shared>) -> Response {
    match read_profile(&alerts_path(&app.folder)) {
        Ok(profile) => Json(json!({"profile": profile})).into_response(),
        Err(text) => read_error(format!("Could not load sound alerts: {text}")),
    }
}

async fn save_alerts(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Response {
    let profile = match validate(&body["profile"]) {
        Ok(profile) => profile,
        Err(text) => return error(StatusCode::BAD_REQUEST, text),
    };
    if let Err(problem) = settings::write(&alerts_path(&app.folder), &profile) {
        return read_error(format!("Could not save sound alerts: {problem}"));
    }
    app.bump("sounds", &headers);
    Json(json!({"saved": true})).into_response()
}

// --- named profiles ---------------------------------------------------------------------------------

fn profiles_folder(folder: &Path) -> PathBuf {
    folder.join("saves")
}

fn plain(byte: u8) -> bool {
    byte.is_ascii_lowercase() || byte.is_ascii_digit()
}

/// The identifier is the file's name: lower-case words joined by "-", "--" or ".", never a path or a
/// name Windows keeps for itself.
fn valid_id(id: &str) -> bool {
    let device = id.split('.').next().unwrap_or_default();
    let numbered = |prefix: &str| device.strip_prefix(prefix).is_some_and(|rest| matches!(rest.as_bytes(), [b'1'..=b'9']));
    id.len() <= 120
        && id.bytes().next().is_some_and(plain)
        && id.bytes().last().is_some_and(plain)
        && id.bytes().all(|byte| plain(byte) || matches!(byte, b'-' | b'.'))
        && !["---", "..", "-.", ".-"].iter().any(|bad| id.contains(bad))
        && !matches!(device, "con" | "prn" | "aux" | "nul")
        && !numbered("com")
        && !numbered("lpt")
}

fn new_id(name: &str) -> String {
    format!("{}--{}", slug(name, "sound-profile"), uuid::Uuid::new_v4().simple())
}

/// A file name made from what the player typed: lower-case words joined by dashes.
pub fn slug(name: &str, fallback: &str) -> String {
    let mut slug = String::new();
    for letter in name.to_lowercase().chars() {
        if letter.is_ascii_alphanumeric() {
            slug.push(letter);
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
    }
    slug.truncate(48);
    let slug = slug.trim_end_matches('-');
    if slug.is_empty() { fallback.into() } else { slug.into() }
}

fn profiles(folder: &Path) -> Result<Vec<Value>, String> {
    let entries = match fs::read_dir(profiles_folder(folder)) {
        Ok(entries) => entries,
        Err(problem) if problem.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(problem) => return Err(problem.to_string()),
    };
    let mut found = Vec::new();
    for path in entries.flatten().map(|entry| entry.path()) {
        if path.is_file() && path.extension().is_some_and(|extension| extension == "json") {
            match read_profile(&path) {
                Ok(profile) => {
                    let id = path.file_stem().unwrap_or_default().to_string_lossy();
                    found.push(json!({"id": id, "name": profile.unwrap_or_default()["name"]}));
                }
                // One damaged file never takes the others with it.
                Err(problem) => say!("{problem}"),
            }
        }
    }
    found.sort_by_key(|profile| profile["name"].as_str().unwrap_or_default().to_lowercase());
    Ok(found)
}

async fn list_profiles(State(app): State<Shared>) -> Response {
    match profiles(&app.folder) {
        Ok(found) => Json(json!({"profiles": found})).into_response(),
        Err(text) => read_error(format!("Could not list sound profiles: {text}")),
    }
}

async fn save_profile(State(app): State<Shared>, Body(body): Body) -> Response {
    let profile = match validate(&body["profile"]) {
        Ok(profile) => profile,
        Err(text) => return error(StatusCode::BAD_REQUEST, text),
    };
    let id = match &body["id"] {
        Value::Null => new_id(profile["name"].as_str().unwrap_or_default()),
        Value::String(id) if valid_id(id) => id.clone(),
        _ => return error(StatusCode::BAD_REQUEST, "Invalid sound profile identifier."),
    };
    match settings::write(&profiles_folder(&app.folder).join(format!("{id}.json")), &profile) {
        Ok(()) => Json(json!({"profile": {"id": id, "name": profile["name"]}})).into_response(),
        Err(problem) => read_error(format!("Could not save sound profile: {problem}")),
    }
}

async fn get_profile(State(app): State<Shared>, Segment(id): Segment<String>) -> Response {
    if !valid_id(&id) {
        return error(StatusCode::BAD_REQUEST, "Invalid sound profile identifier.");
    }
    match read_profile(&profiles_folder(&app.folder).join(format!("{id}.json"))) {
        Ok(Some(profile)) => Json(json!({"profile": profile})).into_response(),
        Ok(None) => error(StatusCode::NOT_FOUND, "Sound profile was not found."),
        Err(text) => error(StatusCode::BAD_REQUEST, text),
    }
}

// --- MY LINES -----------------------------------------------------------------------------------------

fn voices_folder(folder: &Path) -> PathBuf {
    folder.join("voices")
}

/// Lower-case letters, digits and dashes: it can never point outside the folder.
pub fn valid_line(name: &str) -> bool {
    (1..=64).contains(&name.len()) && !name.starts_with('-') && name.bytes().all(|byte| plain(byte) || byte == b'-')
}

fn short(value: &Value, limit: usize) -> String {
    let words: Vec<_> = value.as_str().unwrap_or_default().split_whitespace().collect();
    words.join(" ").chars().take(limit).collect()
}

/// Every line by its text: {id, text, voice}. One without text shows its name.
fn lines(folder: &Path) -> Vec<Value> {
    let mut found: Vec<(String, String, String)> = Vec::new();
    for path in fs::read_dir(voices_folder(folder)).into_iter().flatten().flatten().map(|entry| entry.path()) {
        let Some(id) = path.file_stem().and_then(|stem| stem.to_str()).filter(|id| valid_line(id)) else { continue };
        if path.extension().is_none_or(|extension| extension != "ogg") || !path.is_file() {
            continue;
        }
        let details = settings::read(&path.with_extension("json")).ok().flatten().unwrap_or_default();
        let mut text = short(&details["text"], 200);
        if text.is_empty() {
            text = id.replace('-', " ");
        }
        found.push((id.to_owned(), text, short(&details["voice"], 40)));
    }
    found.sort_by_key(|(id, text, _)| (text.to_lowercase(), id.clone()));
    found.truncate(MAX_LINES);
    found.into_iter().map(|(id, text, voice)| json!({"id": id, "text": text, "voice": voice})).collect()
}

fn line(folder: &Path, name: &str) -> Option<Vec<u8>> {
    let path = voices_folder(folder).join(format!("{name}.ogg"));
    if !valid_line(name) || fs::metadata(&path).ok()?.len() > MAX_LINE_BYTES {
        return None;
    }
    fs::read(path).ok().filter(|data| data.starts_with(b"OggS"))
}

async fn get_lines(State(app): State<Shared>) -> Response {
    ([(header::CACHE_CONTROL, "no-store")], Json(json!({"lines": lines(&app.folder)}))).into_response()
}

async fn get_line(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    match line(&app.folder, &name) {
        // The tool may write a line again under the same name: never keep an old copy.
        Some(data) => ([(header::CONTENT_TYPE, "audio/ogg"), (header::CACHE_CONTROL, "no-cache")], data).into_response(),
        None => error(StatusCode::NOT_FOUND, "No such line."),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(name: &str) -> Value {
        json!({"format": "citizen-telemetry-sound-profile", "version": 1, "name": name, "alerts": [{"id": "x"}], "extra": 1})
    }

    #[test]
    fn profiles_are_checked() {
        let checked = validate(&profile("  Combat ")).unwrap();
        assert_eq!((&checked["name"], &checked["extra"]), (&json!("Combat"), &json!(1)));
        let long = json!("x".repeat(61));
        for (key, value) in [("name", json!(" ")), ("name", long), ("version", json!(2)), ("alerts", json!([1]))] {
            let mut bad = profile("a");
            bad[key] = value;
            assert!(validate(&bad).is_err(), "{key}");
        }
        assert!(validate(&Value::Null).is_err());
    }

    #[test]
    fn identifiers_never_leave_the_folder() {
        assert!(new_id("Combat / Alpha").starts_with("combat-alpha--"));
        for name in ["Combat / Été !", "!!!", &"long name ".repeat(6)] {
            assert!(valid_id(&new_id(name)), "{name}");
        }
        assert!(valid_id("a.b-c--d") && valid_id("com10") && valid_id("console"));
        for bad in ["", "../x", "a/b", "a\\b", "A", "-a", "a-", "a..b", "a---b", "con", "nul.txt", "com1", &"a".repeat(121)] {
            assert!(!valid_id(bad), "{bad}");
        }
    }

    #[test]
    fn saved_profiles_are_listed_by_name() {
        let folder = settings::test_folder();
        assert_eq!(profiles(&folder), Ok(vec![]));
        for (id, name) in [("one", "beta"), ("two", "Alpha")] {
            settings::write(&profiles_folder(&folder).join(format!("{id}.json")), &profile(name)).unwrap();
        }
        fs::write(profiles_folder(&folder).join("three.json"), "{broken").unwrap();
        assert_eq!(profiles(&folder), Ok(vec![json!({"id": "two", "name": "Alpha"}), json!({"id": "one", "name": "beta"})]));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn only_the_player_ogg_lines_are_read() {
        let folder = settings::test_folder();
        let voices = voices_folder(&folder);
        fs::create_dir_all(&voices).unwrap();
        for (name, data) in [("low-fuel.ogg", "OggS1"), ("b.ogg", "OggS2"), ("not-ogg.ogg", "RIFF"), ("Bad.ogg", "OggS"), ("x.txt", "x")] {
            fs::write(voices.join(name), data).unwrap();
        }
        fs::write(voices.join("b.json"), r#"{"text": " Zulu   time ", "voice": "Ann"}"#).unwrap();
        let found = lines(&folder);
        assert_eq!(found[0], json!({"id": "low-fuel", "text": "low fuel", "voice": ""}));
        assert_eq!(found[2], json!({"id": "b", "text": "Zulu time", "voice": "Ann"}));
        assert_eq!(found.len(), 3);
        assert_eq!(line(&folder, "b").as_deref(), Some(b"OggS2".as_slice()));
        for bad in ["not-ogg", "nope", "../voices/b", "Bad"] {
            assert!(line(&folder, bad).is_none(), "{bad}");
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
