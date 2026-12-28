//! SETTINGS → HELP → BACKUP: everything the player set up, in one file, and its return, on this PC or another.
//!
//! The file is a zip in `saves/backups`. RESTORE checks it, says what is in it, and puts it aside once the player agrees;
//! the app then starts again and `apply()` puts it in place before anything reads the settings, after a backup of those
//! it replaces.

use std::{
    collections::BTreeMap,
    fs, io,
    io::{Cursor, ErrorKind, Read, Write},
    path::Path,
    sync::atomic::Ordering,
    time::Duration,
};

use axum::{Json, Router, body::Bytes, extract::{DefaultBodyLimit, State}, http::StatusCode, routing::post};
use chrono::{DateTime, Local, SecondsFormat};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use zip::{ZipArchive, ZipWriter, write::SimpleFileOptions};

use crate::{
    app_log::{self, say},
    controls::valid_image,
    gallery, logbook, packs,
    server::{Failure, Shared},
    settings, sounds,
    updates::parse_version,
};

const FORMAT: &str = "citizen-telemetry-backup";
const VERSION: u64 = 1;
const ABOUT: &str = "backup.json";
const LOGBOOK: &str = "logbook.json";
/// With the keys of the panels the player shared: on another PC they are still theirs to change.
const GALLERY: &str = "gallery.json";
/// A file of the player's, too large for the cloud.
const TITLE_SOUND: &str = "title-sound.json";

/// What a backup holds, by name: a new settings file is left out until it is added here (a test asks for the choice).
/// Never a secret, nor what belongs to this PC alone: see `LEFT_OUT`.
const SETTINGS: &[&str] = &[
    "controls.json",
    "templates.json",
    "huds.json",
    "dashboards.json",
    "hud-hotkey.json",
    "sound-alerts.json",
    LOGBOOK,
    "wanted-blueprints.json",
    "craft-list.json",
    "imported-blueprints.json",
    "dashboard-layout.json",
    "dashboard-grid.json",
    "dashboard-grid-foot.json",
    "dashboard-mine.json",
    "dashboard-mine-foot.json",
    "dashboard-bridge.json",
    "dashboard-bridge-foot.json",
    "dashboard-bridge-mine.json",
    "dashboard-bridge-mine-foot.json",
    "dashboard-style.json",
    "dashboard-views.json",
    "cockpit-auto.json",
    GALLERY,
    "gallery-marks.json",
    "app-theme.json",
    "text-size.json",
    "map-style.json",
    "animations.json",
    "alert-sounds.json",
    "landing-calls.json",
    "titles.json",
    crate::themes::FILE,
    TITLE_SOUND,
    "wanted-sound.json",
    "session-end.json",
    "tips.json",
    "key-check.json",
    "welcome.json",
    "whats-new.json",
    "quantum-use.json",
    "hydrogen-use.json",
    "uex.json",
    "scmdb.json",
    "stream-card.json",
    "updates.json",
    "ship-images/settings.json",
];

/// Pictures of the cockpit, MY LINES, and what the player exported.
const FOLDERS: [&str; 3] = ["images", "voices", "saves"];
/// In `saves`: a backup never holds the others.
const BACKUPS: &str = "backups";

/// The restore in progress: the file chosen, then the same once the player agreed.
const RESTORE: &str = "restore";
const CHOSEN: &str = "chosen.zip";
const READY: &str = "ready.zip";

/// Of the settings a restore replaced.
const BEFORE: &str = "before-restore-";
const BEFORE_KEPT: usize = 5;

/// Pictures and voices are small: a larger file is not a backup.
const MAX_BYTES: usize = 512 * 1024 * 1024;
const MAX_FILES: usize = 20_000;

/// The files of a backup, by their name in the zip: `settings/huds.json`, `images/….png`.
type Content = BTreeMap<String, Vec<u8>>;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/backup", post(save))
        .route("/api/backup/show", post(show))
        .route("/api/backup/open", post(open).layer(DefaultBodyLimit::max(MAX_BYTES)))
        .route("/api/backup/cancel", post(cancel))
        .route("/api/backup/restore", post(restore))
}

// --- what goes in ---------------------------------------------------------------------------------------------

/// A name Windows takes as it is, for a file and nothing else.
fn plain(name: &str) -> bool {
    let device = name.split('.').next().unwrap_or_default().trim_end().to_ascii_uppercase();
    let port = |start: &str| device.strip_prefix(start).is_some_and(|number| number.chars().count() == 1);
    (1..=160).contains(&name.len())
        && !name.starts_with('.')
        && !name.ends_with(['.', ' '])
        && !name.contains(|letter: char| letter.is_control() || r#"<>:"/\|?*"#.contains(letter))
        && !matches!(device.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        && !port("COM")
        && !port("LPT")
}

/// Where a file of a zip goes in the settings folder; None for what a backup does not hold. The only door: a file made
/// by someone else never writes anywhere else.
fn place(name: &str) -> Option<&str> {
    if let Some(file) = name.strip_prefix("settings/") {
        return SETTINGS.contains(&file).then_some(file);
    }
    let known = match name.split('/').collect::<Vec<_>>()[..] {
        ["images", file] => valid_image(file),
        ["voices", file] => file.rsplit_once('.').is_some_and(|(line, kind)| sounds::valid_line(line) && matches!(kind, "ogg" | "json")),
        ["saves", file] => plain(file) && file.ends_with(".json"),
        ["saves", folder, file] => folder != BACKUPS && plain(folder) && plain(file) && file.ends_with(".json"),
        _ => false,
    };
    known.then_some(name)
}

/// What the file must be, by its name.
fn sound(name: &str, data: &[u8]) -> bool {
    match name.rsplit_once('.').map(|(_, kind)| kind) {
        Some("json") => serde_json::from_slice::<serde::de::IgnoredAny>(data).is_ok(),
        Some("ogg") => data.starts_with(b"OggS"),
        _ => packs::kind(data).is_some(),
    }
}

fn add_folder(content: &mut Content, folder: &Path, name: &str) -> Result<(), String> {
    let path = folder.join(name);
    let entries = match fs::read_dir(&path) {
        Err(problem) if problem.kind() == ErrorKind::NotFound => return Ok(()),
        entries => entries.map_err(|problem| format!("{name}: {problem}"))?,
    };
    for entry in entries {
        let entry = entry.map_err(|problem| format!("{name}: {problem}"))?;
        let Ok(file) = entry.file_name().into_string() else { continue };
        let inside = format!("{name}/{file}");
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            if name == "saves" && file != BACKUPS {
                add_folder(content, folder, &inside)?;
            }
        } else if place(&inside).is_some() {
            add(content, folder, inside.clone(), &inside)?;
        }
    }
    Ok(())
}

/// A file that is not there, or that nothing can read any more, is not in the backup.
fn add(content: &mut Content, folder: &Path, name: String, file: &str) -> Result<(), String> {
    match settings::read_bytes(&folder.join(file)) {
        Ok(data) if sound(&name, &data) => _ = content.insert(name, data),
        Ok(_) => say!("{file} is damaged: not in the backup."),
        Err(problem) if problem.kind() == ErrorKind::NotFound => {}
        Err(problem) => return Err(format!("{file}: {problem}")),
    }
    Ok(())
}

fn gather(folder: &Path) -> Result<Content, String> {
    let mut content = Content::new();
    for &file in SETTINGS {
        add(&mut content, folder, format!("settings/{file}"), file)?;
    }
    for name in FOLDERS {
        add_folder(&mut content, folder, name)?;
    }
    Ok(content)
}

// --- the file ---------------------------------------------------------------------------------------------------

fn pack(content: &Content, now: DateTime<Local>) -> io::Result<Vec<u8>> {
    pack_as(content, &now.to_rfc3339_opts(SecondsFormat::Secs, false).into(), SETTINGS)
}

/// `listed`: those this version knows. One of them that is not in the file was at its default.
fn pack_as(content: &Content, created: &Value, listed: &[&str]) -> io::Result<Vec<u8>> {
    let about = json!({"format": FORMAT, "version": VERSION, "app": app_log::version(), "created": created, "settings": listed});
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let about = format!("{about:#}\n").into_bytes();
    for (name, data) in [(ABOUT, &about)].into_iter().chain(content.iter().map(|(name, data)| (name.as_str(), data))) {
        zip.start_file(name, SimpleFileOptions::default())?;
        zip.write_all(data)?;
    }
    Ok(zip.finish()?.into_inner())
}

/// What the file says of itself, and its files. All of them can be read, or it is an error.
fn unpack(data: &[u8]) -> Result<(Value, Content), String> {
    const NOT_ONE: &str = "This file is not a backup of Citizen Telemetry.";
    const DAMAGED: &str = "This backup is damaged: nothing was changed.";
    let mut zip = ZipArchive::new(Cursor::new(data)).map_err(|_| NOT_ONE)?;
    let mut left = MAX_BYTES as u64;
    let mut read = |zip: &mut ZipArchive<Cursor<&[u8]>>, index: usize| -> Result<Vec<u8>, String> {
        let mut data = Vec::new();
        zip.by_index(index).map_err(|_| DAMAGED)?.take(left + 1).read_to_end(&mut data).map_err(|_| DAMAGED)?;
        left = left.checked_sub(data.len() as u64).ok_or("This backup is too large.")?;
        Ok(data)
    };
    let index = zip.index_for_name(ABOUT).ok_or(NOT_ONE)?;
    let about: Value = serde_json::from_slice(&read(&mut zip, index)?).map_err(|_| NOT_ONE)?;
    if about["format"] != FORMAT {
        return Err(NOT_ONE.into());
    }
    let app = about["app"].as_str().unwrap_or_default();
    let version = parse_version(app).ok_or(DAMAGED)?;
    if about["version"].as_u64().is_none_or(|version| version > VERSION) || Some(version) > parse_version(app_log::version()) {
        return Err(format!("This backup comes from Citizen Telemetry {app}, newer than this one: update the app first."));
    }
    if zip.len() > MAX_FILES {
        return Err("This backup holds too many files.".into());
    }
    let mut content = Content::new();
    for index in 0..zip.len() {
        let name = zip.by_index(index).map_err(|_| DAMAGED)?.name().map_err(|_| DAMAGED)?.into_owned();
        if place(&name).is_none() {
            continue;
        }
        let data = read(&mut zip, index)?;
        if !sound(&name, &data) {
            return Err(DAMAGED.into());
        }
        content.insert(name, data);
    }
    Ok((about, content))
}

/// How many of each thing, for the page.
fn counts(content: &Content) -> Value {
    let file = |name: &str| -> Value {
        content.get(&format!("settings/{name}")).and_then(|data| serde_json::from_slice(data).ok()).unwrap_or_default()
    };
    let list = |value: &Value| value.as_array().map_or(0, Vec::len);
    let files = |start: &str, end: &str| content.keys().filter(|name| name.starts_with(start) && name.ends_with(end)).count();
    let controls = file("controls.json");
    let ships = controls["ships"].as_object().into_iter().flatten().map(|(_, ship)| ship);
    let panels: usize = [&controls, &controls["default"]].into_iter().chain(ships).map(|one| list(&one["panels"])).sum();
    let boards = SETTINGS.iter().filter(|name| {
        name.starts_with("dashboard-") && !matches!(**name, "dashboard-style.json" | "dashboard-views.json" | "dashboard-layout.json")
    });
    json!({
        "panels": panels,
        "templates": list(&file("templates.json")["templates"]),
        "dashboards": boards.filter(|name| content.contains_key(&format!("settings/{name}"))).count() + list(&file("dashboards.json")["dashboards"]),
        "huds": list(&file("huds.json")["huds"]),
        "alerts": list(&file("sound-alerts.json")["alerts"]),
        "sessions": list(&file(LOGBOOK)["sessions"]),
        "shared": list(&file(GALLERY)["sent"]),
        "wanted": list(&file("wanted-blueprints.json")["wanted"]),
        "crafted": list(&file("craft-list.json")["craft"]),
        "imported": list(&file("imported-blueprints.json")["blueprints"]),
        "pictures": files("images/", ""),
        "lines": files("voices/", ".ogg"),
        "exports": files("saves/", ""),
    })
}

fn write(folder: &Path, start: &str, content: &Content) -> Result<std::path::PathBuf, String> {
    let now = Local::now();
    let path = folder.join("saves").join(BACKUPS).join(format!("{start}{}.zip", now.format("%Y-%m-%d-%H%M%S")));
    let data = pack(content, now).map_err(|problem| problem.to_string())?;
    settings::write_bytes(&path, &data).map_err(|problem| problem.to_string())?;
    Ok(path)
}

// --- the cloud's (account.rs) -------------------------------------------------------------------------------------

/// Two backups: the settings, and the LOGBOOK apart, which the player may take out of the cloud. `print`: what they hold.
pub struct ForCloud {
    pub settings: Vec<u8>,
    pub logbook: Option<Vec<u8>>,
    pub print: String,
}

/// Neither pictures nor voices, and none of the gallery's keys: the account has what was shared.
fn cloud_settings() -> Vec<&'static str> {
    SETTINGS.iter().copied().filter(|file| ![LOGBOOK, GALLERY, TITLE_SOUND].contains(file)).collect()
}

pub fn for_cloud(folder: &Path, with_logbook: bool) -> Result<ForCloud, String> {
    let now = Local::now().to_rfc3339_opts(SecondsFormat::Secs, false).into();
    let mut print = Sha256::new();
    let mut made = |files: &[&str]| {
        let mut content = Content::new();
        for file in files {
            add(&mut content, folder, format!("settings/{file}"), file)?;
        }
        for (name, data) in &content {
            print.update(format!("{name} {}\n", data.len()));
            print.update(data);
        }
        pack_as(&content, &now, files).map_err(|problem| problem.to_string())
    };
    let settings = made(&cloud_settings())?;
    let logbook = with_logbook.then(|| made(&[LOGBOOK])).transpose()?;
    Ok(ForCloud { settings, logbook, print: print.finalize().iter().map(|byte| format!("{byte:02x}")).collect() })
}

/// Checked like any backup, then ready for the next start. Of what came, only what `for_cloud` sends is kept.
pub fn from_cloud(folder: &Path, settings: &[u8], logbook: Option<&[u8]>) -> Result<(), String> {
    let (about, mut content) = unpack(settings)?;
    let known = cloud_settings();
    content.retain(|name, _| name.strip_prefix("settings/").is_some_and(|file| known.contains(&file)));
    if let Some(logbook) = logbook {
        let name = format!("settings/{LOGBOOK}");
        content.extend(unpack(logbook)?.1.remove_entry(&name));
    }
    let listed: Vec<_> = known.into_iter().filter(|file| about["settings"].as_array().is_some_and(|listed| listed.iter().any(|name| name == file))).collect();
    let data = pack_as(&content, &about["created"], &listed).map_err(|problem| problem.to_string())?;
    settings::write_bytes(&folder.join(RESTORE).join(READY), &data).map_err(|problem| format!("Could not keep the save: {problem}"))
}

// --- its return, as the app starts --------------------------------------------------------------------------------

/// The settings of the backup take the place of those here; `known`: those that go back to their default when it has none.
/// Pictures, lines and exports join those here: nothing of them is removed.
fn install(folder: &Path, content: &Content, known: &[&str]) -> io::Result<()> {
    for (name, data) in content {
        let Some(file) = place(name) else { continue };
        let path = folder.join(file);
        if fs::read(&path).ok().as_ref() != Some(data) {
            settings::write_bytes(&path, data)?;
        }
    }
    for file in known.iter().filter(|file| !content.contains_key(&format!("settings/{file}"))) {
        match fs::remove_file(folder.join(file)) {
            Err(problem) if problem.kind() != ErrorKind::NotFound => return Err(problem),
            _ => {}
        }
    }
    Ok(())
}

/// The sessions and notes since the backup stay: nobody wants the LOGBOOK back as it was. Nor to lose the keys of the
/// panels shared since.
fn keep(file: &str, merged: fn(&Value, &Value) -> Value, content: &mut Content, current: &Content) {
    let name = format!("settings/{file}");
    let Some(here) = current.get(&name).and_then(|data| serde_json::from_slice::<Value>(data).ok()) else { return };
    let merged = match content.get(&name).and_then(|data| serde_json::from_slice::<Value>(data).ok()) {
        Some(there) => merged(&here, &there).to_string().into_bytes(),
        None => current[&name].clone(),
    };
    content.insert(name, merged);
}

fn put_back(folder: &Path, chosen: &Path) -> Result<Value, String> {
    let (about, mut content) = unpack(&settings::read_bytes(chosen).map_err(|problem| problem.to_string())?)?;
    let current = gather(folder)?;
    let copy = write(folder, BEFORE, &current)?;
    keep(LOGBOOK, logbook::merged, &mut content, &current);
    keep(GALLERY, gallery::merged, &mut content, &current);
    let listed = about["settings"].as_array();
    let known: Vec<_> = SETTINGS.iter().copied().filter(|file| listed.is_some_and(|listed| listed.iter().any(|name| name == file))).collect();
    if let Err(problem) = install(folder, &content, &known) {
        let undone = install(folder, &current, SETTINGS);
        let end = if undone.is_ok() { "your settings are as they were" } else { "your settings before it are in saves\\backups" };
        return Err(format!("{problem}; {end}"));
    }
    prune(folder);
    let copy = copy.file_name().unwrap_or_default().to_string_lossy();
    Ok(json!({"how": "done", "created": about["created"], "copy": format!("saves\\{BACKUPS}\\{copy}")}))
}

/// The copies made before a restore, the newest only. Never the player's own backups.
fn prune(folder: &Path) {
    let entries = fs::read_dir(folder.join("saves").join(BACKUPS)).into_iter().flatten().flatten();
    let mut copies: Vec<_> = entries.map(|entry| entry.path()).filter(|path| {
        path.file_name().and_then(|name| name.to_str()).is_some_and(|name| name.starts_with(BEFORE) && name.ends_with(".zip"))
    }).collect();
    copies.sort(); // by date, as they are named
    for old in copies.iter().rev().skip(BEFORE_KEPT) {
        let _ = fs::remove_file(old);
    }
}

/// Before anything reads the settings. What became of a restore, for the page; null when there was none.
pub fn apply(folder: &Path) -> Value {
    let waiting = folder.join(RESTORE);
    if !waiting.exists() {
        return Value::Null;
    }
    let ready = waiting.join(READY);
    let end = if ready.is_file() {
        put_back(folder, &ready).unwrap_or_else(|problem| json!({"how": "failed", "problem": problem}))
    } else {
        Value::Null // chosen, and never confirmed
    };
    match end["how"].as_str() {
        Some("done") => say!("A backup was restored."),
        Some(_) => say!("A backup could not be restored: {}", end["problem"].as_str().unwrap_or_default()),
        None => {}
    }
    if let Err(problem) = fs::remove_dir_all(&waiting) {
        say!("The restored backup could not be put away: {problem}");
        let _ = fs::remove_file(ready); // or it would be restored again at each start
    }
    end
}

// --- the page -------------------------------------------------------------------------------------------------------

type Answer = Result<Json<Value>, Failure>;

/// On its own thread: there may be many files.
async fn aside<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, Failure> {
    tokio::task::spawn_blocking(work).await.map_err(|problem| Failure::broken("Could not finish", problem))
}

async fn save(State(app): State<Shared>) -> Answer {
    let folder = app.folder.clone();
    let written = aside(move || {
        let content = gather(&folder)?;
        write(&folder, "CitizenTelemetry-backup-", &content).map(|path| (path, counts(&content)))
    });
    let (path, holds) = written.await?.map_err(|problem| Failure::broken("Could not write the backup", problem))?;
    let file = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    app.exports.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).insert(BACKUPS, path);
    Ok(Json(json!({"file": format!("saves\\{BACKUPS}\\{file}"), "holds": holds})))
}

async fn show(State(app): State<Shared>) -> Answer {
    packs::show(&app, BACKUPS, "Make a backup first.")
}

/// The file the player chose: checked and put aside. Nothing changes yet.
async fn open(State(app): State<Shared>, data: Bytes) -> Answer {
    let path = app.folder.join(RESTORE).join(CHOSEN);
    let (about, content) = aside(move || {
        let found = unpack(&data)?;
        settings::write_bytes(&path, &data).map_err(|problem| format!("Could not keep the file: {problem}"))?;
        Ok::<_, String>(found)
    })
    .await??;
    Ok(Json(json!({"created": about["created"], "app": about["app"], "holds": counts(&content)})))
}

async fn cancel(State(app): State<Shared>) -> Answer {
    match fs::remove_dir_all(app.folder.join(RESTORE)) {
        Err(problem) if problem.kind() != ErrorKind::NotFound => Err(Failure::broken("Could not remove the file", problem)),
        _ => Ok(Json(json!({"ok": true}))),
    }
}

/// RESTORE & RESTART: the app closes as the player would close it, and starts again.
async fn restore(State(app): State<Shared>) -> Answer {
    let folder = app.folder.join(RESTORE);
    if !folder.join(CHOSEN).is_file() {
        return Err(Failure(StatusCode::CONFLICT, "Choose a backup first.".into()));
    }
    fs::rename(folder.join(CHOSEN), folder.join(READY)).map_err(|problem| Failure::broken("Could not start", problem))?;
    app.start_again.store(true, Ordering::Relaxed);
    close_window(app);
    Ok(Json(json!({"restarting": true})))
}

/// As the player would close it, so that the last saves are done.
pub fn close_window(app: Shared) {
    say!("Closing to restore a backup.");
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(500)).await; // the page gets its answer first
        if let Some(window) = app.main_window() {
            let _ = window.close();
        }
    });
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use crate::packs::tests::PNG;

    /// Secrets, what belongs to this PC, what the app finds again by itself, and files that are not settings.
    const LEFT_OUT: [&str; 19] = [
        "telemetry-passphrase.json", "phone-access.json", "stream-deck.json", "social.json", "account.json", "scmdb-sync.json", // secrets
        "game-folder.json", "windows.json", // this PC
        "telemetry-schema.json", "uex-prices.json", "index.json", "source.json", // found again
        "default-cockpit.json", "summary.json", "damaged.json", "backup.json", "settings.json", "package.json", "default_huds.json",
    ];

    fn put(folder: &Path, name: &str, data: impl AsRef<[u8]>) {
        settings::write_bytes(&folder.join(name), data.as_ref()).unwrap();
    }

    fn text(folder: &Path, name: &str) -> String {
        fs::read_to_string(folder.join(name)).unwrap_or_default()
    }

    fn wait(folder: &Path, data: &[u8]) {
        put(folder, "restore/ready.zip", data);
    }

    fn zip_of(files: &[(&str, &[u8])]) -> Vec<u8> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, data) in files {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    fn about(app: &str) -> Vec<u8> {
        json!({"format": FORMAT, "version": 1, "app": app, "created": "2030-01-01T10:00:00+01:00", "settings": SETTINGS}).to_string().into_bytes()
    }

    #[test]
    fn every_settings_file_is_in_or_left_out_on_purpose() {
        let names = regex_lite::Regex::new(r#""([a-z][a-z0-9_-]*\.json)""#).unwrap();
        let mut found = BTreeSet::new();
        for path in fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src")).unwrap().map(|entry| entry.unwrap().path()) {
            let source = fs::read_to_string(path).unwrap();
            let code = source.split("#[cfg(test)]\nmod tests").next().unwrap().split("#[cfg(test)]\r\nmod tests").next().unwrap();
            found.extend(names.captures_iter(code).map(|name| name[1].to_owned()));
        }
        assert!(found.len() > 40, "{found:?}");
        for name in &found {
            assert!(SETTINGS.contains(&name.as_str()) != LEFT_OUT.contains(&name.as_str()), "{name}: in a backup, or left out?");
        }
        for name in SETTINGS.iter().filter(|name| !name.contains('/')) {
            assert!(found.contains(*name), "{name} is no settings file");
        }
    }

    #[test]
    fn a_backup_brings_everything_to_another_pc() {
        let (here, there) = (settings::test_folder(), settings::test_folder());
        let picture = "0123456789abcdef0123456789abcdef.png";
        let files = [
            ("controls.json", r#"{"default": {"panels": [1, 2]}, "ships": {"a": {"panels": [3]}}}"#.as_bytes()),
            ("huds.json", br#"{"huds": [1]}"#),
            ("ship-images/settings.json", b"{}"),
            ("voices/my-line.ogg", b"OggS..."),
            ("voices/my-line.json", b"{}"),
            ("saves/Mon été.json", b"{}"),
            ("saves/panels/deck--1.json", b"{}"),
        ];
        files.iter().for_each(|(name, data)| put(&here, name, data));
        put(&here, &format!("images/{picture}"), PNG);
        for secret in ["telemetry-passphrase.json", "phone-access.json", "stream-deck.json", "social.json", "account.json", "scmdb-sync.json", "windows.json", "logs/app.json", "saves/backups/a.json"] {
            put(&here, secret, r#""made-up secret""#);
        }
        put(&here, "app-theme.json", "{damaged");

        let content = gather(&here).unwrap();
        assert_eq!(content.len(), files.len() + 1, "{:?}", content.keys());
        let holds = counts(&content);
        assert_eq!([&holds["panels"], &holds["huds"], &holds["pictures"], &holds["lines"], &holds["exports"]], [3, 1, 1, 1, 2]);
        let path = write(&here, "CitizenTelemetry-backup-", &content).unwrap();
        wait(&there, &fs::read(path).unwrap());
        assert_eq!(apply(&there)["how"], "done");
        for (name, data) in files {
            assert_eq!(fs::read(there.join(name)).unwrap(), data, "{name}");
        }
        assert_eq!(fs::read(there.join("images").join(picture)).unwrap(), PNG);
        assert!(!there.join("social.json").exists() && !there.join(RESTORE).exists());
        assert_eq!(apply(&there), Value::Null, "once");
        [here, there].iter().for_each(|folder| fs::remove_dir_all(folder).unwrap());
    }

    #[test]
    fn the_settings_go_back_and_a_copy_of_the_others_stays() {
        let folder = settings::test_folder();
        put(&folder, "huds.json", "1");
        put(&folder, "saves/old.json", "1");
        let data = pack(&gather(&folder).unwrap(), Local::now()).unwrap();
        put(&folder, "huds.json", "2");
        put(&folder, "app-theme.json", "2"); // at its default in the backup
        put(&folder, "windows.json", "2");
        put(&folder, "saves/new.json", "2");
        wait(&folder, &data);
        let end = apply(&folder);
        assert_eq!((text(&folder, "huds.json"), folder.join("app-theme.json").exists()), ("1".into(), false));
        assert_eq!(["windows.json", "saves/new.json", "saves/old.json"].map(|name| text(&folder, name)), ["2", "2", "1"]);

        wait(&folder, &fs::read(folder.join(end["copy"].as_str().unwrap())).unwrap());
        assert_eq!(apply(&folder)["how"], "done");
        assert_eq!(["huds.json", "app-theme.json"].map(|name| text(&folder, name)), ["2", "2"], "the copy brings them back");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_setting_the_backup_never_heard_of_stays() {
        let folder = settings::test_folder();
        put(&folder, "landing-calls.json", "1");
        put(&folder, "app-theme.json", "1");
        let older = json!({"format": FORMAT, "version": 1, "app": "2.6.0", "settings": ["app-theme.json"]}).to_string();
        wait(&folder, &zip_of(&[(ABOUT, older.as_bytes())]));
        assert_eq!(apply(&folder)["how"], "done");
        assert!(folder.join("landing-calls.json").exists() && !folder.join("app-theme.json").exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn the_logbook_keeps_what_came_since() {
        let folder = settings::test_folder();
        let book = |ids: &[&str], notes: Value| {
            let sessions: Vec<_> = ids.iter().map(|id| json!({"id": id, "started": id, "reader": 5, "live": false})).collect();
            json!({"format": "citizen-telemetry-logbook", "version": 1, "sessions": sessions, "notes": notes}).to_string()
        };
        put(&folder, "logbook.json", book(&["LIVE/1", "LIVE/2"], json!({"LIVE/1": "old", "LIVE/2": "only there"})));
        let data = pack(&gather(&folder).unwrap(), Local::now()).unwrap();
        put(&folder, "logbook.json", book(&["LIVE/2", "LIVE/3"], json!({"LIVE/3": "new"})));
        wait(&folder, &data);
        assert_eq!(apply(&folder)["how"], "done");
        let after: Value = serde_json::from_str(&text(&folder, "logbook.json")).unwrap();
        let ids: Vec<_> = after["sessions"].as_array().unwrap().iter().map(|entry| entry["id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["LIVE/1", "LIVE/2", "LIVE/3"]);
        assert_eq!(after["notes"], json!({"LIVE/1": "old", "LIVE/2": "only there", "LIVE/3": "new"}));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_shared_panel_stays_the_players_on_any_pc() {
        let folder = settings::test_folder();
        let sent = |id: &str, letter: &str| json!({"id": id, "key": letter.repeat(48), "title": id});
        put(&folder, "gallery.json", json!({"sent": [sent("old-1", "a"), sent("both-1", "b")], "added": {"ours-mining": "panel-1"}, "versions": {"ours-mining": 1}}).to_string());
        let data = pack(&gather(&folder).unwrap(), Local::now()).unwrap();
        assert_eq!(counts(&unpack(&data).unwrap().1)["shared"], 2);
        let restored = |here: Option<Value>| {
            _ = fs::remove_file(folder.join("gallery.json"));
            if let Some(here) = here {
                put(&folder, "gallery.json", here.to_string());
            }
            wait(&folder, &data);
            assert_eq!(apply(&folder)["how"], "done");
            serde_json::from_str::<Value>(&text(&folder, "gallery.json")).unwrap()
        };
        let there = restored(None);
        assert_eq!((&there["sent"], &there["added"]), (&json!([sent("old-1", "a"), sent("both-1", "b")]), &json!({"ours-mining": "panel-1"})), "another PC");
        let there = restored(Some(json!({"sent": [sent("both-1", "b"), sent("new-1", "c")], "added": {"abc": "panel-9"}})));
        assert_eq!((&there["sent"], &there["added"]), (&json!([sent("old-1", "a"), sent("both-1", "b"), sent("new-1", "c")]), &json!({"ours-mining": "panel-1"})));

        // A backup from before anything was shared.
        fs::remove_file(folder.join("gallery.json")).unwrap();
        let empty = pack(&gather(&folder).unwrap(), Local::now()).unwrap();
        put(&folder, "gallery.json", json!({"sent": [sent("new-1", "c")]}).to_string());
        wait(&folder, &empty);
        assert_eq!(apply(&folder)["how"], "done");
        assert!(text(&folder, "gallery.json").contains("new-1"));
        // One made by someone else: only what looks like a key.
        let odd = zip_of(&[(ABOUT, &about(app_log::version())), ("settings/gallery.json", br#"{"sent": [{"id": "../x", "key": "aa", "title": "X"}, 5], "added": 3}"#)]);
        wait(&folder, &odd);
        apply(&folder);
        let after: Value = serde_json::from_str(&text(&folder, "gallery.json")).unwrap();
        assert_eq!((&after["sent"], &after["added"]), (&json!([sent("new-1", "c")]), &json!({})));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_file_that_is_no_good_backup_changes_nothing() {
        let folder = settings::test_folder();
        put(&folder, "huds.json", "1");
        let mine = about(app_log::version());
        let mut cut = zip_of(&[(ABOUT, &mine), ("settings/huds.json", b"2")]);
        let at = cut.windows(18).position(|part| part == b"settings/huds.json").unwrap() + 18;
        cut[at] ^= 0xff;
        let cases = [
            (b"not a zip".to_vec(), "not a backup"),
            (zip_of(&[("settings/huds.json", b"2")]), "not a backup"),
            (zip_of(&[(ABOUT, br#"{"format": "other"}"#)]), "not a backup"),
            (zip_of(&[(ABOUT, &about("99.0.0"))]), "newer"),
            (zip_of(&[(ABOUT, &mine), ("settings/huds.json", b"{half")]), "damaged"),
            (cut, "damaged"),
        ];
        for (data, says) in cases {
            wait(&folder, &data);
            let end = apply(&folder);
            assert!(end["how"] == "failed" && end["problem"].as_str().unwrap().contains(says), "{end}, not {says}");
            assert_eq!((text(&folder, "huds.json"), folder.join(RESTORE).exists()), ("1".into(), false));
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_backup_made_by_someone_else_writes_nowhere_else() {
        for bad in [
            "settings/social.json", "settings/telemetry-passphrase.json", "settings/../a.json", "../huds.json", "huds.json", "C:/a.json",
            "images/../huds.json", "images/a.svg", "voices/../../a.ogg", "voices/a.exe", "voices/a/b.ogg", "saves/../huds.json", "saves/a.exe",
            "saves/..\\a.json", "saves/a/b/c.json", "saves/backups/a.json", "saves/con.json", "saves/COM1.x.json", "saves/a:b.json",
            "saves//a.json", "/saves/a.json", "saves/ /a.json", "restore/ready.zip", "logs/a.json",
        ] {
            assert_eq!(place(bad), None, "{bad}");
        }
        assert_eq!(place("settings/huds.json"), Some("huds.json"));
        let folder = settings::test_folder();
        let mine = about(app_log::version());
        wait(&folder, &zip_of(&[(ABOUT, &mine), ("../outside.json", b"1"), ("settings/social.json", b"1"), ("settings/huds.json", b"1")]));
        assert_eq!(apply(&folder)["how"], "done");
        assert!(folder.join("huds.json").exists() && !folder.join("social.json").exists());
        assert!(!folder.parent().unwrap().join("outside.json").exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_choice_never_confirmed_is_forgotten() {
        let folder = settings::test_folder();
        put(&folder, "restore/chosen.zip", zip_of(&[(ABOUT, &about("2.0.0"))]));
        assert_eq!(apply(&folder), Value::Null);
        assert!(!folder.join(RESTORE).exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn only_the_last_copies_stay() {
        let folder = settings::test_folder();
        (0..8).for_each(|second| put(&folder, &format!("saves/backups/{BEFORE}2030-01-01-10000{second}.zip"), "x"));
        put(&folder, "saves/backups/CitizenTelemetry-backup-2020-01-01-100000.zip", "x");
        prune(&folder);
        assert_eq!(fs::read_dir(folder.join("saves/backups")).unwrap().count(), BEFORE_KEPT + 1);
        assert!(!folder.join(format!("saves/backups/{BEFORE}2030-01-01-100002.zip")).exists());
        fs::remove_dir_all(folder).unwrap();
    }
}
