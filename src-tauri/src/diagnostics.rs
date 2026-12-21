//! SETTINGS → BUG REPORT: one zip the player attaches to a GitHub issue.
//!
//! It holds what helps to understand a bug and nothing about the player: every text goes through `scrub()`,
//! and the telemetry values, Game.log, the passphrase, the phones' names and the player's layouts are never
//! added. Nothing is sent: the file is written in `logs/diagnostics` and shown in Explorer.

use std::{
    env, fs,
    fs::File,
    io::{self, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
};

use axum::{Json, Router, extract::State, routing::post};
use chrono::{DateTime, Local, SecondsFormat};
use regex_lite::{Captures, Regex, RegexBuilder};
use serde_json::{Value, json};
use windows_sys::{Wdk::System::SystemServices::RtlGetVersion, Win32::System::SystemInformation::OSVERSIONINFOW};
use zip::{ZipWriter, write::SimpleFileOptions};

use crate::{
    app_log, packs, preferences,
    server::{Failure, Shared},
};

const PREFIX: &str = "CitizenTelemetry-diagnostic-";
/// Only the end of a long log.
const MAX_LOG_BYTES: u64 = 2 * 1024 * 1024;
const KEPT: usize = 5;

const README: &str = "Citizen Telemetry diagnostic file

Attach this zip to your bug report on GitHub:
https://github.com/sammgelfond/citizen-telemetry/issues/new/choose

What is inside:
- summary.json: the app's version, Windows' version, the connection to the game, which telemetry
  values the game sends (their names, not their values), the game folders and game data found,
  the phone setting (on or off, how many phones).
- app.log and app.previous.log: what the app wrote while running, this time and the time before.
- update.log: when an update was installed, and whether it worked.

What is not inside: your telemetry values, your Game.log, your layouts, panels and alerts, your
phones' names. Your Windows user name, your PC's name, e-mail addresses and network addresses are
replaced by <user>, <pc>, <email> and <ip>. Open the files to check before you send them.
";

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/diagnostics", post(save)).route("/api/settings-folder/open", post(open_folder))
}

// --- nothing about the player ----------------------------------------------------------------------------

type Names = Vec<(String, &'static str)>;

/// What Windows calls the player and the PC, longest first.
fn names() -> Names {
    let variable = |name: &str| env::var(name).unwrap_or_default();
    // With a Microsoft account, the folder is not named like the user.
    let profile = variable("USERPROFILE");
    let folder = Path::new(&profile).file_name().unwrap_or_default().to_string_lossy().into_owned();
    let mut names = vec![(variable("USERNAME"), "<user>"), (folder, "<user>"), (variable("COMPUTERNAME"), "<pc>")];
    names.retain(|(name, _)| name.trim().chars().count() >= 2);
    names.sort_by_key(|(name, _)| std::cmp::Reverse(name.len()));
    names
}

fn regex(pattern: &str) -> Regex {
    RegexBuilder::new(pattern).case_insensitive(true).build().expect("a valid pattern")
}

/// Whole words only, so that a short name never eats part of another word.
fn without_name(text: &str, name: &str, placeholder: &str) -> String {
    let in_word = |letter: Option<char>| letter.is_some_and(|letter| letter.is_ascii_alphanumeric());
    let mut clean = String::with_capacity(text.len());
    let mut done = 0;
    for found in regex(&regex_lite::escape(name.trim())).find_iter(text) {
        if !in_word(text[..found.start()].chars().next_back()) && !in_word(text[found.end()..].chars().next()) {
            clean.push_str(&text[done..found.start()]);
            clean.push_str(placeholder);
            done = found.end();
        }
    }
    clean + &text[done..]
}

/// The run of digits and dots is an address, maybe at the end of a sentence.
fn without_ipv4(run: &str) -> String {
    let address = run.trim_matches('.');
    let parts: Vec<_> = address.split('.').collect();
    let is_address = parts.len() == 4 && parts.iter().all(|part| part.parse::<u8>().is_ok());
    if is_address && !matches!(address, "127.0.0.1" | "0.0.0.0") { run.replace(address, "<ip>") } else { run.into() }
}

/// Written in full (7 colons) or with "::", so that times such as 12:34:56 stay.
fn without_ipv6(run: &str) -> String {
    let address = run.split('%').next().unwrap_or(run);
    let is_hex = address.bytes().all(|byte| byte.is_ascii_hexdigit() || byte == b':');
    let is_address = is_hex && (address.contains("::") || address.matches(':').count() == 7);
    if is_address && !matches!(address, "::" | "::1") { "<ip>".into() } else { run.into() }
}

fn scrub(text: &str, names: &Names) -> String {
    let text = regex(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}").replace_all(text, "<email>").into_owned();
    // Before the folders: a name of two words is then taken out whole.
    let text = names.iter().fold(text, |text, (name, placeholder)| without_name(&text, name, placeholder));
    let text = regex(r#"([a-z]:[\\/]+Users[\\/]+)[^\\/"'\s<>|]+"#).replace_all(&text, "${1}<user>").into_owned();
    let whole = |found: &Captures, clean: fn(&str) -> String| clean(&found[0]);
    let text = regex(r"[0-9.]+").replace_all(&text, |found: &Captures| whole(found, without_ipv4)).into_owned();
    regex(r"[0-9a-z:]*:[0-9a-z:]*(%\w+)?").replace_all(&text, |found: &Captures| whole(found, without_ipv6)).into_owned()
}

/// A text of the player's, without what names them or their PC.
pub fn clean(text: &str) -> String {
    scrub(text, &names())
}

// --- the file ------------------------------------------------------------------------------------------------

/// Windows' own version, not the one it tells old apps.
pub fn windows_version() -> String {
    let size = size_of::<OSVERSIONINFOW>() as u32;
    let mut info = OSVERSIONINFOW { dwOSVersionInfoSize: size, ..Default::default() };
    // SAFETY: the structure says its own size.
    unsafe { RtlGetVersion(&mut info) };
    format!("{}.{}.{}", info.dwMajorVersion, info.dwMinorVersion, info.dwBuildNumber)
}

fn system() -> Value {
    json!({
        "windows": windows_version(),
        "machine": env::consts::ARCH,
        "webview2": tauri::webview_version().ok(),
        "release": !cfg!(debug_assertions),
    })
}

fn tail(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let left_out = file.metadata()?.len().saturating_sub(MAX_LOG_BYTES);
    file.seek(SeekFrom::Start(left_out))?;
    let mut data = Vec::new();
    file.take(MAX_LOG_BYTES).read_to_end(&mut data)?;
    let text = String::from_utf8_lossy(&data);
    if left_out == 0 {
        return Ok(text.into_owned());
    }
    let whole_lines = text.split_once('\n').map_or("", |(_, rest)| rest);
    Ok(format!("[… the first {left_out} bytes are left out …]\n{whole_lines}"))
}

fn prune(folder: &Path) {
    let files = fs::read_dir(folder).into_iter().flatten().flatten().filter(|entry| {
        let name = entry.file_name().to_string_lossy().into_owned();
        name.starts_with(PREFIX) && name.ends_with(".zip")
    });
    let mut files: Vec<_> = files.filter_map(|entry| Some((entry.metadata().ok()?.modified().ok()?, entry.path()))).collect();
    files.sort();
    for (_, old) in files.iter().rev().skip(KEPT) {
        let _ = fs::remove_file(old);
    }
}

/// Every text in it goes through `scrub()`.
fn write(mut summary: Value, logs: &Path, now: DateTime<Local>, names: &Names) -> io::Result<PathBuf> {
    summary["created"] = now.to_rfc3339_opts(SecondsFormat::Secs, false).into();
    summary["system"] = system();
    let mut files = vec![("README.txt", README.to_owned()), ("summary.json", format!("{summary:#}\n"))];
    files.extend([app_log::NAME, app_log::PREVIOUS, app_log::UPDATE].into_iter().filter_map(|name| Some((name, tail(&logs.join(name)).ok()?))));
    let mut zip = ZipWriter::new(io::Cursor::new(Vec::new()));
    for (name, text) in files {
        zip.start_file(name, SimpleFileOptions::default())?;
        zip.write_all(scrub(&text, names).as_bytes())?;
    }
    let data = zip.finish()?.into_inner();
    let folder = logs.join("diagnostics");
    let path = folder.join(format!("{PREFIX}{}.zip", now.format("%Y%m%d-%H%M%S")));
    crate::settings::write_bytes(&path, &data)?;
    prune(&folder);
    Ok(path)
}

async fn save(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    let failed = |problem: &dyn std::fmt::Display| Failure::broken("Could not write the file", problem);
    let written = tokio::task::spawn_blocking(move || {
        let summary = app.diagnostic(preferences::game_folder_view(&app.folder));
        write(summary, &app_log::folder(&app.folder), Local::now(), &names())
    });
    let path = written.await.map_err(|problem| failed(&problem))?.map_err(|problem| failed(&problem))?;
    let _ = packs::reveal(&path); // the file is there; its name is shown in SETTINGS
    Ok(Json(json!({"file": path.file_name().unwrap_or_default().to_string_lossy()})))
}

/// The player's files: settings, exports (`saves`) and logs.
async fn open_folder(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    fs::create_dir_all(&app.folder)
        .and_then(|()| packs::open_folder(&app.folder))
        .map_err(|problem| Failure::broken("Could not open the folder", problem))?;
    Ok(Json(json!({"ok": true})))
}

#[cfg(test)]
mod tests {
    use std::{collections::HashMap, time::{Duration, SystemTime}};

    use chrono::TimeZone;

    use super::*;
    use crate::{keys::Sender, server, settings};

    /// Made-up names: never the player's.
    fn made_up() -> Names {
        vec![("PilotPC-77".into(), "<pc>"), ("jdoe".into(), "<user>")]
    }

    fn unzip(path: &Path) -> HashMap<String, String> {
        let mut zip = zip::ZipArchive::new(File::open(path).unwrap()).unwrap();
        (0..zip.len())
            .map(|index| {
                let mut file = zip.by_index(index).unwrap();
                let mut text = String::new();
                file.read_to_string(&mut text).unwrap();
                (file.name().unwrap().into_owned(), text)
            })
            .collect()
    }

    fn write_at(logs: &Path, second: u32) -> PathBuf {
        let now = Local.with_ymd_and_hms(2026, 12, 8, 12, 0, second).unwrap();
        write(json!({"app": {"folder": r"C:\Users\jdoe\Apps"}}), logs, now, &made_up()).unwrap()
    }

    #[test]
    fn names_and_addresses_are_replaced() {
        let text = concat!(
            r"Reading C:\Users\jdoe\AppData\Local\CitizenTelemetry\controls.json", "\n",
            "and D:/users/Someone Else/Desktop/a.txt\n",
            "jdoe on PilotPC-77 (mail jdoe.pilot@example.com)\n",
            "phone at http://192.168.1.24:2943 and fe80::1c2b:3ff:fe4d:5e6f%12, full 2001:db8:0:0:0:0:0:1\n",
            "The last one was 10.0.0.7.\n",
        );
        let clean = scrub(text, &made_up());
        for secret in ["jdoe", "PilotPC-77", "Someone", "example.com", "192.168", "fe80", "2001:db8", "10.0.0"] {
            assert!(!clean.contains(secret), "{secret}: {clean}");
        }
        for kept in [r"C:\Users\<user>\AppData\Local\CitizenTelemetry", "<user> on <pc>", "http://<ip>:2943", "was <ip>."] {
            assert!(clean.contains(kept), "{kept}: {clean}");
        }
        let two_words = vec![("Jane Doe".to_owned(), "<user>")];
        assert_eq!(scrub(r#""C:\\Users\\Jane Doe\\a""#, &two_words), r#""C:\\Users\\<user>\\a""#);
    }

    #[test]
    fn what_helps_is_kept() {
        let text = concat!(
            "12:34:56.789 connected to 127.0.0.1:2942 (bound to 0.0.0.0, ::1)\n",
            "version 1.0.0-rc.4, game 4.4.0-live.10123456, std::string, jdoes and xjdoe stay\n",
            r"C:\Program Files\Roberts Space Industries\StarCitizen\LIVE\Game.log", "\n",
        );
        assert_eq!(scrub(text, &made_up()), text);
    }

    #[test]
    fn the_zip_holds_the_summary_and_the_logs() {
        let logs = settings::test_folder();
        fs::create_dir_all(&logs).unwrap();
        assert_eq!(unzip(&write_at(&logs, 0)).len(), 2, "no log yet");
        fs::write(logs.join(app_log::NAME), "Error in C:\\Users\\jdoe\\x.json\n").unwrap();
        fs::write(logs.join(app_log::PREVIOUS), "early line\n".repeat(300_000) + "the last line\n").unwrap();
        fs::write(logs.join("telemetry-1.jsonl"), "the player's values").unwrap();
        let path = write_at(&logs, 1);
        assert_eq!(path.file_name().unwrap(), "CitizenTelemetry-diagnostic-20261208-120001.zip");
        let files = unzip(&path);
        assert_eq!(files.len(), 4);
        assert_eq!(files[app_log::NAME], "Error in C:\\Users\\<user>\\x.json\n");
        let previous = &files[app_log::PREVIOUS];
        assert!(previous.starts_with("[… the first ") && previous.ends_with("\nthe last line\n"));
        assert!(previous.len() < 2_100_000);
        let summary: Value = serde_json::from_str(&files["summary.json"]).unwrap();
        assert_eq!(summary["app"]["folder"], r"C:\Users\<user>\Apps");
        assert!(summary["system"]["windows"].as_str().unwrap().starts_with("10."));
        fs::remove_dir_all(logs).unwrap();
    }

    #[test]
    fn only_the_newest_files_stay() {
        let logs = settings::test_folder();
        for second in 0..KEPT as u32 + 2 {
            let time = SystemTime::UNIX_EPOCH + Duration::from_secs(1_000_000 + u64::from(second));
            File::options().write(true).open(write_at(&logs, second)).unwrap().set_modified(time).unwrap();
        }
        write_at(&logs, 30);
        let mut kept: Vec<_> = fs::read_dir(logs.join("diagnostics")).unwrap().map(|entry| entry.unwrap().file_name()).collect();
        kept.sort();
        assert_eq!(kept.len(), KEPT, "and nothing half written");
        assert!(kept[0].to_string_lossy().ends_with("120003.zip"), "{kept:?}");
        fs::remove_dir_all(logs).unwrap();
    }

    #[test]
    fn the_summary_names_the_values_without_them() {
        let folder = settings::test_folder();
        let app = server::app("127.0.0.1:1".into(), folder.clone(), Sender::new());
        settings::write(&settings::passphrase_path(&folder), &json!({"passphrase": "made-up-secret"})).unwrap();
        app.receive_values(json!({"vehicle.state.speed": 123.5, "vehicle.state.name": "SecretShip"}));
        let summary = app.diagnostic(Value::Null);
        assert_eq!(summary["telemetryFields"], json!(["vehicle.state.name", "vehicle.state.speed"]));
        assert_eq!(summary["connection"]["status"], "DISCONNECTED");
        assert_eq!(summary["phone"]["paired"], 0);
        let text = summary.to_string();
        assert!(!text.contains("SecretShip") && !text.contains("123.5") && !text.contains("made-up-secret"));
        fs::remove_dir_all(folder).unwrap();
    }
}
