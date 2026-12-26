//! New versions: found and downloaded by themselves, installed only when the player says so.
//!
//! The packaged app looks at the project's GitHub releases at start and every few hours. A newer one's
//! `CitizenTelemetry-<version>-windows.zip` is downloaded, checked (size, SHA-256, every path) and unpacked in
//! `_update` beside the .exe. INSTALL & RESTART starts the new .exe with `--apply-update PID FOLDER`: it waits
//! for the old app to close, swaps the files (the old ones stay as `*.old`, put back if it fails) and starts the
//! app, which removes the leftovers once it runs.
//!
//! Every copy already installed, the Python app's since 0.1.12 too, relies on the tag `vX.Y.Z[-suffix]`, the
//! name of the zip, its `CitizenTelemetry/` folder and these arguments: never change them.

use std::{
    env, fs,
    fs::File,
    io::{self, Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    ptr,
    sync::{Arc, Mutex, MutexGuard},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{Json, Router, extract::State, http::StatusCode, routing::post};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::Notify;
use windows_sys::Win32::{
    Foundation::{CloseHandle, WAIT_OBJECT_0},
    System::{
        Registry::{HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegGetValueW, RegSetKeyValueW},
        Threading::{OpenProcess, PROCESS_SYNCHRONIZE, WaitForSingleObject},
    },
};

use crate::{
    app_log::{self, say},
    game, http_get,
    server::{Body, Failure, Shared},
    settings,
};

pub const APPLY: &str = "--apply-update";
const API_URL: &str = "https://api.github.com/repos/sammgelfond/citizen-telemetry/releases?per_page=30";
const DOWNLOADS: &str = "https://github.com/sammgelfond/citizen-telemetry/releases/download/";
const PAGE: &str = "https://github.com/sammgelfond/citizen-telemetry/releases";
/// Tests and tools only: a fake GitHub on this PC, never anything else.
const TEST_API: &str = "CT_UPDATE_API";
const APP_FOLDER: &str = "CitizenTelemetry";
const EXE: &str = "CitizenTelemetry.exe";
const STAGING: &str = "_update";
/// The player's, beside the .exe: never replaced.
const KEPT: [&str; 3] = ["config", "logs", STAGING];
/// What the Python app had and this one has not: gone with its .exe.
const RETIRED: [&str; 3] = ["_internal", "README.md", "README.fr.md"];
const FIRST_CHECK: Duration = Duration::from_secs(20);
const CHECK_EVERY: Duration = Duration::from_secs(6 * 3600);
const RETRY_AFTER_ERROR: Duration = Duration::from_secs(3600);
const LIST_TIMEOUT: Duration = Duration::from_secs(20);
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(15 * 60);
const MAX_LIST_BYTES: u64 = 2 * 1024 * 1024;
const MAX_ZIP_BYTES: u64 = 300 * 1024 * 1024;
/// Antivirus scans and closing processes hold files for a moment.
const ATTEMPTS: u32 = 40;
const ATTEMPT_DELAY: Duration = Duration::from_millis(250);
const EXIT_TIMEOUT_MS: u32 = 60_000;
/// DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
const DETACHED: u32 = 0x8 | 0x200;

// --- versions and releases ------------------------------------------------------------------------------------

/// Numbers, then a release above its pre-releases, then each part of the suffix: numbers (rc.9 < rc.10) below words.
pub type Version = ([u64; 3], bool, Vec<(bool, u64, String)>);

/// "0.1.12-alpha" or "v0.1.12-alpha", in a form that sorts.
pub fn parse_version(text: &str) -> Option<Version> {
    let text = text.trim();
    let text = text.strip_prefix('v').unwrap_or(text);
    let (numbers, suffix) = text.split_once('-').map_or((text, None), |(numbers, suffix)| (numbers, Some(suffix)));
    let digits = |text: &str| !text.is_empty() && text.bytes().all(|byte| byte.is_ascii_digit());
    let numbers: Vec<u64> =
        numbers.split('.').map(|part| part.parse().ok().filter(|_| digits(part))).collect::<Option<_>>()?;
    let fits = |suffix: &str| !suffix.is_empty() && suffix.bytes().all(|byte| byte.is_ascii_alphanumeric() || b".-".contains(&byte));
    if suffix.is_some_and(|suffix| !fits(suffix)) {
        return None;
    }
    let part = |part: &str| match part.parse() {
        Ok(number) => (false, number, String::new()),
        Err(_) => (true, 0, part.to_owned()),
    };
    let parts = suffix.map(|suffix| suffix.split('.').map(part).collect()).unwrap_or_default();
    Some((numbers.try_into().ok()?, suffix.is_none(), parts))
}

#[derive(Clone, Debug, PartialEq)]
struct Asset {
    url: String,
    size: u64,
    sha256: String,
}

#[derive(Clone, Debug, PartialEq)]
struct Release {
    version: String,
    page: String,
    /// None: only a link to the page.
    asset: Option<Asset>,
}

/// The newest published release above `current`.
fn newest_release(releases: &Value, current: &str, downloads: &str) -> Option<Release> {
    let mine = parse_version(current);
    let published = releases.as_array()?.iter().filter(|release| release["draft"] != true);
    let versions = published.filter_map(|release| Some((parse_version(release["tag_name"].as_str()?)?, release)));
    let newer = versions.filter(|(version, _)| mine.as_ref().is_none_or(|mine| version > mine));
    let (_, release) = newer.max_by(|a, b| a.0.cmp(&b.0))?;
    let tag = release["tag_name"].as_str()?.trim();
    let version = tag.strip_prefix('v').unwrap_or(tag).to_owned();
    let page = release["html_url"].as_str().filter(|page| page.starts_with("https://github.com/")).unwrap_or(PAGE);
    Some(Release { page: page.into(), asset: windows_asset(release, &version, downloads), version })
}

/// The Windows build of a release, only with a GitHub download address, a size and a SHA-256.
fn windows_asset(release: &Value, version: &str, downloads: &str) -> Option<Asset> {
    let name = format!("CitizenTelemetry-{version}-windows.zip");
    release["assets"].as_array()?.iter().filter(|asset| asset["name"] == name.as_str()).find_map(|asset| {
        let url = asset["browser_download_url"].as_str().filter(|url| url.starts_with(downloads))?;
        let size = asset["size"].as_u64().filter(|size| (1..=MAX_ZIP_BYTES).contains(size))?;
        let digest = asset["digest"].as_str()?.strip_prefix("sha256:")?;
        let hex = digest.len() == 64 && digest.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
        hex.then(|| Asset { url: url.into(), size, sha256: digest.into() })
    })
}

// --- the zip ----------------------------------------------------------------------------------------------------

fn sha256(path: &Path) -> io::Result<String> {
    let mut hash = Sha256::new();
    let mut file = File::open(path)?;
    let mut block = vec![0; 1024 * 1024];
    loop {
        match file.read(&mut block)? {
            0 => break,
            read => hash.update(&block[..read]),
        }
    }
    Ok(hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

/// Inside `CitizenTelemetry/`, and nowhere else.
fn safe(name: &str) -> bool {
    let mut parts = name.strip_suffix('/').unwrap_or(name).split('/');
    parts.next() == Some(APP_FOLDER) && parts.all(|part| !matches!(part, "" | "." | "..")) && !name.contains(['\\', ':', '\0'])
}

/// Unpacks a downloaded zip into `staging`: all of it, or an error.
fn unpack(zip: &Path, staging: &Path) -> Result<(), String> {
    let broken = |problem: &dyn std::fmt::Display| format!("the update could not be unpacked: {problem}");
    let file = File::open(zip).map_err(|problem| broken(&problem))?;
    let mut archive = zip::ZipArchive::new(file).map_err(|problem| broken(&problem))?;
    let names: Vec<_> = archive.file_names().collect::<Result<_, _>>().map_err(|problem| broken(&problem))?;
    if let Some(name) = names.iter().find(|name| !safe(name)) {
        return Err(format!("unexpected path in the update: {name:?}"));
    }
    if archive.index_for_name(&format!("{APP_FOLDER}/{EXE}")).is_none() {
        return Err(format!("the update has no {EXE}"));
    }
    for index in 0..archive.len() {
        let mut entry = archive.by_index(index).map_err(|problem| broken(&problem))?;
        let path = staging.join(&*entry.name().map_err(|problem| broken(&problem))?);
        let written = if entry.is_dir() {
            fs::create_dir_all(path)
        } else {
            let folder = path.parent().map_or(Ok(()), fs::create_dir_all);
            folder.and_then(|()| File::create(path)).and_then(|mut file| io::copy(&mut entry, &mut file)).map(drop)
        };
        written.map_err(|problem| broken(&problem))?;
    }
    Ok(())
}

// --- swapping the files (run by the new .exe) ---------------------------------------------------------------------

fn retry(attempts: u32, action: impl Fn() -> io::Result<()>) -> io::Result<()> {
    for _ in 1..attempts {
        match action() {
            // Held by someone: ERROR_ACCESS_DENIED, ERROR_SHARING_VIOLATION.
            Err(problem) if matches!(problem.raw_os_error(), Some(5 | 32)) => thread::sleep(ATTEMPT_DELAY),
            done => return done,
        }
    }
    action()
}

/// Done when nothing is there any more. A link is removed, never what it points to.
fn remove(path: &Path) -> io::Result<()> {
    match fs::symlink_metadata(path) {
        Err(problem) if problem.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(problem) => Err(problem),
        Ok(details) if details.is_dir() => fs::remove_dir_all(path),
        Ok(_) => fs::remove_file(path),
    }
}

fn copy(from: &Path, to: &Path) -> io::Result<()> {
    if !from.is_dir() {
        return fs::copy(from, to).map(drop);
    }
    fs::create_dir(to)?;
    fs::read_dir(from)?.try_for_each(|entry| {
        let entry = entry?;
        copy(&entry.path(), &to.join(entry.file_name()))
    })
}

fn names(folder: &Path) -> io::Result<Vec<String>> {
    fs::read_dir(folder)?.map(|entry| Ok(entry?.file_name().to_string_lossy().into_owned())).collect()
}

fn old(target: &Path, name: &str) -> PathBuf {
    target.join(format!("{name}.old"))
}

/// Swaps the files of `source` (the unpacked update) into `target` (the app's folder). The old ones become
/// `*.old` first; when anything fails they are put back, so the app still starts.
fn swap(source: &Path, target: &Path, attempts: u32) -> io::Result<()> {
    let mut new = names(source)?;
    new.retain(|name| !KEPT.contains(&name.as_str()));
    let retired = RETIRED.into_iter().map(str::to_owned).filter(|name| !new.contains(name));
    let replaced: Vec<_> = new.iter().cloned().chain(retired).collect();
    let (mut moved, mut copied) = (Vec::new(), Vec::new());
    let mut swap_all = || -> io::Result<()> {
        for name in &replaced {
            let (current, old) = (target.join(name), old(target, name));
            if current.exists() {
                retry(attempts, || remove(&old))?;
                retry(attempts, || fs::rename(&current, &old))?;
                moved.push(name);
            }
        }
        for name in &new {
            copied.push(name); // even half copied, it goes away
            copy(&source.join(name), &target.join(name))?;
        }
        Ok(())
    };
    let result = swap_all();
    if result.is_err() {
        for name in copied {
            let _ = retry(attempts, || remove(&target.join(name)));
        }
        for name in moved {
            let _ = retry(attempts, || fs::rename(old(target, name), target.join(name)));
        }
    }
    result
}

/// Whether the old app closed in time.
fn wait_for_exit(pid: u32) -> bool {
    // SAFETY: the handle, when there is one, is closed once.
    unsafe {
        let process = OpenProcess(PROCESS_SYNCHRONIZE, 0, pid);
        if process.is_null() {
            return true; // already gone
        }
        let closed = WaitForSingleObject(process, EXIT_TIMEOUT_MS) == WAIT_OBJECT_0;
        CloseHandle(process);
        closed
    }
}

/// Starts the app on its own, with none of this process's handles: it opens its own log.
pub fn launch(exe: &Path, arguments: &[String]) -> io::Result<()> {
    let mut command = Command::new(exe);
    command.args(arguments).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    command.current_dir(exe.parent().unwrap_or(Path::new("."))).creation_flags(DETACHED).spawn().map(drop)
}

/// `CitizenTelemetry.exe --apply-update PID FOLDER`, started from `_update`. The old app may still be writing its
/// log: this has one of its own.
pub fn apply(pid: Option<u32>, target: Option<PathBuf>, settings: &Path) -> Result<(), String> {
    let logs = app_log::folder(settings);
    let log = |text: &str| {
        let line = format!("{} {text}\n", chrono::Local::now().format("%Y-%m-%d %H:%M:%S"));
        let file = fs::create_dir_all(&logs).and_then(|()| File::options().create(true).append(true).open(logs.join(app_log::UPDATE)));
        let _ = file.and_then(|mut file| file.write_all(line.as_bytes()));
    };
    let (Some(pid), Some(target)) = (pid, target) else { return Err(format!("{APPLY} needs a process and a folder.")) };
    let exe = target.join(EXE);
    if !exe.is_file() {
        return Err(format!("There is no {EXE} in {}.", target.display()));
    }
    log(&format!("Installing {}.", app_log::version()));
    if !wait_for_exit(pid) {
        log("The old app did not close.");
        return Err("The app did not close. Close it, then install the update again.".into());
    }
    let source = env::current_exe().map_err(|problem| problem.to_string())?;
    let swapped = swap(source.parent().unwrap_or(Path::new(".")), &target, ATTEMPTS);
    match &swapped {
        Ok(()) => log("Installed."),
        Err(problem) => log(&format!("Failed, the old files were put back: {problem}")),
    }
    let started = launch(&exe, &[]).map_err(|problem| format!("{} could not be started: {problem}", exe.display()));
    swapped.map_err(|problem| format!("The update could not be installed; the version you had is back.\n\n{problem}"))?;
    started
}

// --- Windows Settings → Apps ---------------------------------------------------------------------------------------

/// The installer's entry (tools/installer.iss: same AppId, for this user).
const UNINSTALL_KEY: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{D330B506-BEE6-4E2E-A0C4-6A331EB1B499}_is1";

fn same_folder(a: &str, b: &Path) -> bool {
    let plain = |text: &str| text.replace('/', "\\").trim_end_matches('\\').to_lowercase();
    plain(a) == plain(&b.to_string_lossy())
}

/// Shows the running version there after an update, when the entry is this very folder's.
fn sync_uninstall_entry(app_dir: &Path, version: &str) {
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let key = wide(UNINSTALL_KEY);
    let read = |name: &str| {
        let name = wide(name);
        let mut text = [0u16; 1024];
        let mut size = size_of_val(&text) as u32;
        // SAFETY: the names end with a zero, and `size` is the room in `text`.
        let result = unsafe {
            let text = text.as_mut_ptr().cast();
            RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, ptr::null_mut(), text, &mut size)
        };
        let length = text.iter().position(|letter| *letter == 0).unwrap_or(text.len());
        (result == 0).then(|| String::from_utf16_lossy(&text[..length]))
    };
    let ours = read("InstallLocation").is_some_and(|location| same_folder(&location, app_dir));
    if ours && read("DisplayVersion").as_deref() != Some(version) {
        let (name, value) = (wide("DisplayVersion"), wide(version));
        // SAFETY: as above; the size counts the zero at the end.
        unsafe {
            let size = size_of_val(value.as_slice()) as u32;
            RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), REG_SZ, value.as_ptr().cast(), size);
        }
    }
}

// --- the app's side -----------------------------------------------------------------------------------------------

type Fetch = Box<dyn Fn(&str, Duration, u64, &mut dyn Write) -> Result<(), String> + Send + Sync>;

struct Known {
    enabled: bool,
    /// idle, checking, up-to-date, downloading, ready (INSTALL), available (a link only), error.
    status: &'static str,
    latest: Option<String>,
    page: String,
    error: String,
    checked: u64,
    installing: bool,
}

/// What the app knows about new versions: the state's `update`.
pub struct Updates {
    settings_path: PathBuf,
    app_dir: PathBuf,
    /// Built for players: only then does it install updates. Else it shows a link.
    packaged: bool,
    version: String,
    fetch: Fetch,
    api: String,
    downloads: String,
    known: Mutex<Known>,
    /// Held during a check: one at a time.
    checking: Mutex<()>,
    changed: Arc<Notify>,
}

impl Updates {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        Self::with(folder, settings::app_dir(), settings::FOR_PLAYERS, app_log::version(), Box::new(http_get::get), changed)
    }

    fn with(folder: &Path, app_dir: PathBuf, packaged: bool, version: &str, fetch: Fetch, changed: Arc<Notify>) -> Self {
        let settings_path = folder.join("updates.json");
        let saved = settings::read(&settings_path).ok().flatten().unwrap_or_default();
        let (api, downloads) = match test_api() {
            Some(api) => {
                let start = api.rsplit_once('/').map_or("", |(start, _)| start);
                (api.clone(), format!("{start}/"))
            }
            None => (API_URL.into(), DOWNLOADS.into()),
        };
        let known = Known {
            enabled: saved["enabled"] != false,
            status: "idle",
            latest: None,
            page: PAGE.into(),
            error: String::new(),
            checked: 0,
            installing: false,
        };
        Self {
            settings_path,
            app_dir,
            packaged,
            version: version.into(),
            fetch,
            api,
            downloads,
            known: Mutex::new(known),
            checking: Mutex::new(()),
            changed,
        }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn state(&self) -> Value {
        let known = self.known();
        json!({
            "current": self.version,
            "latest": known.latest,
            "status": known.status,
            "page": known.page,
            "error": known.error,
            "enabled": known.enabled,
            "packaged": self.packaged,
            "checked": known.checked,
        })
    }

    fn set(&self, status: &'static str, error: String) {
        let mut known = self.known();
        (known.status, known.error) = (status, error);
        drop(known);
        self.changed.notify_one();
    }

    fn set_enabled(&self, enabled: bool) -> io::Result<()> {
        settings::write(&self.settings_path, &json!({"enabled": enabled}))?;
        let mut known = self.known();
        known.enabled = enabled;
        if !enabled && matches!(known.status, "checking" | "error" | "up-to-date") {
            known.status = "idle";
        }
        drop(known);
        self.changed.notify_one();
        Ok(())
    }

    fn staging(&self) -> PathBuf {
        self.app_dir.join(STAGING)
    }

    fn unpacked(&self) -> PathBuf {
        self.staging().join(APP_FOLDER)
    }

    /// The version unpacked and ready, if any: its mark is written last.
    fn staged_version(&self) -> Option<String> {
        let version = fs::read_to_string(self.staging().join("version.txt")).ok()?;
        self.unpacked().join(EXE).is_file().then(|| version.trim().to_owned())
    }

    /// Looks for a newer release, and gets its Windows build. Waits for the network: not on the server's threads.
    fn check(&self, by_hand: bool) {
        if !(self.known().enabled || by_hand) {
            return;
        }
        let Ok(_checking) = self.checking.try_lock() else { return };
        if self.known().installing {
            return;
        }
        self.set("checking", String::new());
        let mut list = Vec::new();
        let listed = (self.fetch)(&self.api, LIST_TIMEOUT, MAX_LIST_BYTES, &mut list)
            .and_then(|()| serde_json::from_slice(&list).map_err(|problem| problem.to_string()));
        self.known().checked = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        let listed = match listed {
            Ok(listed) => listed,
            Err(problem) => return self.set("error", format!("Could not check for updates: {problem}")),
        };
        let Some(release) = newest_release(&listed, &self.version, &self.downloads) else {
            self.known().latest = None;
            return self.set("up-to-date", String::new());
        };
        {
            let mut known = self.known();
            (known.latest, known.page) = (Some(release.version.clone()), release.page);
        }
        let Some(asset) = release.asset.filter(|_| self.packaged) else { return self.set("available", String::new()) };
        if self.staged_version().as_ref() != Some(&release.version) {
            self.set("downloading", String::new());
            if let Err(problem) = self.download(&asset, &release.version) {
                let _ = remove(&self.staging());
                return self.set("available", format!("Could not download the update: {problem}"));
            }
        }
        self.set("ready", String::new());
    }

    fn download(&self, asset: &Asset, version: &str) -> Result<(), String> {
        let text = |problem: io::Error| problem.to_string();
        let (staging, zip) = (self.staging(), self.staging().join("download.zip"));
        remove(&staging).and_then(|()| fs::create_dir_all(&staging)).map_err(text)?;
        let mut file = File::create(&zip).map_err(text)?;
        // One byte more than announced is let through, and seen below.
        (self.fetch)(&asset.url, DOWNLOAD_TIMEOUT, asset.size + 1, &mut file)?;
        let size = file.metadata().map_err(text)?.len();
        drop(file);
        if size != asset.size {
            return Err(format!("size {size} instead of {}", asset.size));
        }
        if sha256(&zip).map_err(text)? != asset.sha256 {
            return Err("the file does not match its SHA-256".into());
        }
        unpack(&zip, &staging)?;
        fs::remove_file(&zip).map_err(text)?;
        fs::write(staging.join("version.txt"), version).map_err(text)
    }

    /// Starts the new .exe, which waits for this app to close before it swaps the files.
    fn install(&self, start: impl FnOnce(&Path, &[String]) -> io::Result<()>) -> Result<String, String> {
        if !self.packaged {
            return Err("Updates install only in the packaged app; download the new version by hand.".into());
        }
        let mut known = self.known();
        let ready = known.latest.clone().filter(|_| known.status == "ready" && !known.installing);
        let version = ready.filter(|version| self.staged_version().as_ref() == Some(version)).ok_or("No downloaded update is ready.")?;
        let arguments = [APPLY.into(), std::process::id().to_string(), self.app_dir.to_string_lossy().into_owned()];
        start(&self.unpacked().join(EXE), &arguments).map_err(|problem| format!("Could not start the update: {problem}"))?;
        known.installing = true;
        Ok(version)
    }

    /// After an update: the old files, then the unpacked update once it is the running version.
    fn clean(&self) {
        let done = |version: String| parse_version(&version) <= parse_version(&self.version);
        if !self.staging().exists() || !self.staged_version().is_none_or(done) {
            return;
        }
        let staged = names(&self.unpacked()).unwrap_or_default();
        let replaced = staged.iter().map(String::as_str).chain(RETIRED).filter(|name| !KEPT.contains(name));
        let kept = replaced.filter(|name| remove(&old(&self.app_dir, name)).is_err()).count();
        if kept == 0 {
            let _ = remove(&self.staging()); // else its names are needed next time
        }
    }

    /// At start, once the updater has let go of its files, then every few hours.
    pub fn start(self: &Arc<Self>) {
        if game::is_test() && test_api().is_none() {
            return;
        }
        let updates = self.clone();
        thread::spawn(move || {
            thread::sleep(FIRST_CHECK);
            if updates.packaged {
                updates.clean();
                sync_uninstall_entry(&updates.app_dir, &updates.version);
            }
            loop {
                updates.check(false);
                let failed = updates.known().status == "error";
                thread::sleep(if failed { RETRY_AFTER_ERROR } else { CHECK_EVERY });
            }
        });
    }
}

fn test_api() -> Option<String> {
    env::var(TEST_API).ok().filter(|api| api.starts_with("http://127.0.0.1:"))
}

// --- SETTINGS → UPDATES, and the strip under the header --------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/updates", post(set_enabled))
        .route("/api/updates/check", post(check))
        .route("/api/updates/install", post(install))
}

fn check_aside(app: &Shared, by_hand: bool) {
    let updates = app.updates.clone();
    thread::spawn(move || updates.check(by_hand));
}

async fn set_enabled(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    app.updates.set_enabled(enabled).map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    if enabled {
        check_aside(&app, false);
    }
    Ok(Json(app.updates.state()))
}

/// CHECK NOW, even with the automatic check off; the state follows it.
async fn check(State(app): State<Shared>) -> Json<Value> {
    check_aside(&app, true);
    Json(app.updates.state())
}

/// INSTALL & RESTART: starts the new .exe, then closes the app as the player would.
async fn install(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    let version = app.updates.install(launch).map_err(|problem| Failure(StatusCode::CONFLICT, problem))?;
    say!("Closing to install {version}.");
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_millis(500)).await; // the page gets its answer first
        if let Some(window) = app.main_window() {
            let _ = window.close();
        }
    });
    Ok(Json(json!({"installing": version})))
}

#[cfg(test)]
mod tests {
    use std::{collections::HashMap, io::Cursor};

    use zip::{ZipWriter, write::SimpleFileOptions};

    use super::*;

    fn zip_of(files: &[(&str, &str)]) -> Vec<u8> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, text) in files {
            if name.ends_with('/') {
                zip.add_directory(*name, SimpleFileOptions::default()).unwrap();
            } else {
                zip.start_file(*name, SimpleFileOptions::default()).unwrap();
                zip.write_all(text.as_bytes()).unwrap();
            }
        }
        zip.finish().unwrap().into_inner()
    }

    fn good_zip() -> Vec<u8> {
        zip_of(&[
            ("CitizenTelemetry/", ""),
            ("CitizenTelemetry/CitizenTelemetry.exe", "new exe"),
            ("CitizenTelemetry/LICENSE", "new licence"),
            ("CitizenTelemetry/licenses/rust/MIT.txt", "new text"),
        ])
    }

    fn release(tag: &str, data: &[u8]) -> Value {
        let version = tag.trim_start_matches('v');
        let digest: String = Sha256::digest(data).iter().map(|byte| format!("{byte:02x}")).collect();
        let setup = format!("CitizenTelemetry-{version}-setup.exe");
        let zip = format!("CitizenTelemetry-{version}-windows.zip");
        json!({
            "tag_name": tag, "draft": false, "html_url": format!("https://github.com/x/y/releases/tag/{tag}"),
            "assets": [
                {"name": setup, "browser_download_url": format!("{DOWNLOADS}{tag}/{setup}"), "size": 5},
                {
                    "name": zip, "browser_download_url": format!("{DOWNLOADS}{tag}/{zip}"),
                    "size": data.len(), "digest": format!("sha256:{digest}"),
                },
            ],
        })
    }

    /// The Python app as its installer leaves it, after some use.
    fn python_app(root: &Path) -> PathBuf {
        let app = root.join("app");
        for (name, text) in [
            ("CitizenTelemetry.exe", "old exe"),
            ("_internal/python315.dll", "old library"),
            ("LICENSE", "old licence"),
            ("README.md", "old readme"),
            ("README.fr.md", "old readme"),
            ("licenses/python/LICENSE.txt", "old text"),
            ("unins000.exe", "uninstaller"),
            ("unins000.dat", "its list"),
            ("config/saves/mine.json", "{}"),
            ("logs/telemetry.jsonl", "x"),
            ("notes.txt", "the player's"),
            ("notes.txt.old", "the player's too"),
        ] {
            fs::create_dir_all(app.join(name).parent().unwrap()).unwrap();
            fs::write(app.join(name), text).unwrap();
        }
        app
    }

    /// Every file and what it holds.
    fn tree(folder: &Path) -> HashMap<String, String> {
        let mut files = HashMap::new();
        let mut todo = vec![folder.to_owned()];
        while let Some(next) = todo.pop() {
            for entry in fs::read_dir(next).unwrap().flatten().map(|entry| entry.path()) {
                if entry.is_dir() {
                    todo.push(entry);
                } else {
                    let name = entry.strip_prefix(folder).unwrap().to_string_lossy().replace('\\', "/");
                    files.insert(name, fs::read_to_string(&entry).unwrap_or_default());
                }
            }
        }
        files
    }

    type Answers = Vec<(&'static str, Vec<u8>)>;

    fn updates(root: &Path, packaged: bool, version: &str, answers: Answers) -> Updates {
        let fetch = move |url: &str, _: Duration, _: u64, output: &mut dyn Write| {
            let (_, answer) = answers.iter().find(|(known, _)| *known == url).ok_or("no network")?;
            output.write_all(answer).map_err(|problem| problem.to_string())
        };
        let app = root.join("app");
        fs::create_dir_all(&app).unwrap();
        Updates::with(root, app, packaged, version, Box::new(fetch), Arc::default())
    }

    const NEW: &str =
        "https://github.com/sammgelfond/citizen-telemetry/releases/download/v2.0.0/CitizenTelemetry-2.0.0-windows.zip";

    /// 2.0.0 is out; its download answers `data`.
    fn github(data: Vec<u8>) -> Answers {
        vec![(API_URL, json!([release("v2.0.0", &good_zip())]).to_string().into_bytes()), (NEW, data)]
    }

    #[test]
    fn versions_sort() {
        let sorted = [
            "0.1.9", "0.1.10-alpha", "v0.1.12-alpha", "0.1.12-beta", "0.1.12", "1.0.0-beta", "1.0.0-rc.1", "1.0.0-rc.9",
            "1.0.0-rc.10", "1.0.0", "2.0.0-alpha", "2.0.0",
        ];
        assert!(sorted.windows(2).all(|pair| parse_version(pair[0]).unwrap() < parse_version(pair[1]).unwrap()));
        for bad in ["", "1.2", "v1.2.3.4", "latest", "1.2.3-", "1.2.x", "1.+2.3", "vv1.2.3", "1.2.3-é"] {
            assert_eq!(parse_version(bad), None, "{bad}");
        }
    }

    #[test]
    fn the_newest_release_with_a_safe_build() {
        let data = good_zip();
        let mut draft = release("v9.0.0", &data);
        draft["draft"] = true.into();
        let list = json!([release("v1.0.0", &data), draft, release("v2.0.0", &data), release("v2.0.0-rc.1", &data), {"tag_name": null}]);
        let found = newest_release(&list, "1.0.0", DOWNLOADS).unwrap();
        assert_eq!((found.version.as_str(), found.asset.unwrap().url.as_str()), ("2.0.0", NEW));
        assert_eq!(newest_release(&list, "2.0.0", DOWNLOADS), None);
        assert_eq!(newest_release(&json!("nope"), "1.0.0", DOWNLOADS), None);
        for (key, value) in [
            ("browser_download_url", json!("https://example.com/x.zip")),
            ("digest", json!("md5:abc")),
            ("digest", Value::Null),
            ("size", json!(0)),
            ("size", json!(MAX_ZIP_BYTES + 1)),
            ("name", json!("CitizenTelemetry-2.0.0.zip")),
        ] {
            let mut bad = release("v2.0.0", &data);
            bad["assets"][1][key] = value.clone();
            assert_eq!(newest_release(&json!([bad]), "1.0.0", DOWNLOADS).unwrap().asset, None, "{key}: {value}");
        }
    }

    #[test]
    fn a_zip_stays_in_its_folder() {
        let root = settings::test_folder();
        fs::create_dir_all(&root).unwrap();
        let (zip, staging) = (root.join("u.zip"), root.join("staging"));
        for name in ["../evil.exe", "CitizenTelemetry/../../evil", "/abs/file", "C:/x", "Other/CitizenTelemetry.exe", "CitizenTelemetry/a:b"] {
            fs::write(&zip, zip_of(&[("CitizenTelemetry/CitizenTelemetry.exe", "x"), (name, "y")])).unwrap();
            assert!(unpack(&zip, &staging).is_err(), "{name}");
            assert!(!staging.exists(), "{name}");
        }
        assert!(!safe("CitizenTelemetry\\x") && !safe("CitizenTelemetry//x"));
        fs::write(&zip, zip_of(&[("CitizenTelemetry/LICENSE", "x")])).unwrap();
        assert!(unpack(&zip, &staging).is_err(), "no .exe");
        fs::write(&zip, good_zip()).unwrap();
        unpack(&zip, &staging).unwrap();
        assert_eq!(tree(&staging)["CitizenTelemetry/licenses/rust/MIT.txt"], "new text");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_python_app_is_replaced_and_the_players_files_stay() {
        let root = settings::test_folder();
        let app = python_app(&root);
        let running = updates(&root, true, "1.0.0", github(good_zip()));
        running.check(false);
        let state = running.state();
        assert_eq!((&state["status"], &state["latest"]), (&json!("ready"), &json!("2.0.0")), "{state}");
        assert!(!running.staging().join("download.zip").exists());
        swap(&running.unpacked(), &app, 1).unwrap();

        let files = tree(&app);
        for (name, text) in [
            ("CitizenTelemetry.exe", "new exe"),
            ("LICENSE", "new licence"),
            ("licenses/rust/MIT.txt", "new text"),
            ("_internal.old/python315.dll", "old library"),
            ("CitizenTelemetry.exe.old", "old exe"),
        ] {
            assert_eq!(files.get(name).map(String::as_str), Some(text), "{name}");
        }
        running.clean();
        assert!(app.join("CitizenTelemetry.exe.old").exists(), "not while the old version runs");

        updates(&root, true, "2.0.0", vec![]).clean();
        let mut left: Vec<_> = tree(&app).into_keys().collect();
        left.sort();
        let expected = [
            "CitizenTelemetry.exe",
            "LICENSE",
            "config/saves/mine.json",
            "licenses/rust/MIT.txt",
            "logs/telemetry.jsonl",
            "notes.txt",
            "notes.txt.old",
            "unins000.dat",
            "unins000.exe",
        ];
        assert_eq!(left, expected);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_failed_swap_puts_the_old_app_back() {
        use std::os::windows::fs::OpenOptionsExt;
        let root = settings::test_folder();
        let app = python_app(&root);
        let before = tree(&app);
        let source = root.join("new");
        fs::create_dir_all(source.join("licenses")).unwrap();
        for name in ["CitizenTelemetry.exe", "LICENSE", "licenses/a.txt"] {
            fs::write(source.join(name), "new").unwrap();
        }
        // An old file that cannot be moved, then new ones that cannot be read.
        for path in [app.join("_internal/python315.dll"), source.join("licenses/a.txt"), source.join("CitizenTelemetry.exe")] {
            let held = File::options().read(true).share_mode(0).open(&path).unwrap();
            assert!(swap(&source, &app, 1).is_err(), "{}", path.display());
            drop(held);
            assert_eq!(tree(&app), before, "{}", path.display());
        }
        swap(&source, &app, 1).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_build_is_downloaded_once_and_started_once() {
        let root = settings::test_folder();
        let updates = updates(&root, true, "1.0.0", github(good_zip()));
        assert!(updates.install(|_, _| Ok(())).is_err(), "nothing downloaded yet");
        updates.check(false);
        fs::write(updates.unpacked().join("mark"), "").unwrap();
        updates.check(true);
        assert!(updates.unpacked().join("mark").exists(), "not downloaded again");
        assert!(updates.install(|_, _| Err(io::Error::other("refused"))).is_err());
        let mut started = Vec::new();
        let version = updates.install(|exe, arguments| {
            started.push((exe.to_owned(), arguments.to_vec()));
            Ok(())
        });
        assert_eq!(version.as_deref(), Ok("2.0.0"));
        let arguments = vec![APPLY.into(), std::process::id().to_string(), root.join("app").to_string_lossy().into_owned()];
        assert_eq!(started, [(root.join("app/_update/CitizenTelemetry/CitizenTelemetry.exe"), arguments)]);
        assert!(updates.install(|_, _| Ok(())).is_err(), "only once");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_bad_download_leaves_the_link() {
        let root = settings::test_folder();
        let good = good_zip();
        let mut changed = good.clone();
        *changed.last_mut().unwrap() ^= 1;
        for (data, why) in [(changed, "SHA-256"), (good[1..].to_vec(), "size"), ([good.as_slice(), b"x"].concat(), "size")] {
            let updates = updates(&root, true, "1.0.0", github(data));
            updates.check(false);
            let state = updates.state();
            assert_eq!(state["status"], "available");
            assert!(state["error"].as_str().unwrap().contains(why), "{state}");
            assert!(!updates.staging().exists());
        }
        let updates = updates(&root, false, "1.0.0", github(good));
        updates.check(false);
        assert_eq!(updates.state()["status"], "available", "not built for players: a link");
        assert!(updates.install(|_, _| Ok(())).is_err());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn up_to_date_offline_and_switched_off() {
        let root = settings::test_folder();
        let current = updates(&root, true, "2.0.0", github(good_zip()));
        current.check(false);
        assert_eq!(current.state()["status"], "up-to-date");
        let offline = updates(&root, true, "2.0.0", vec![]);
        offline.check(false);
        assert_eq!(offline.state()["status"], "error");
        offline.set_enabled(false).unwrap();
        offline.check(false);
        assert_eq!(offline.state()["status"], "idle");
        offline.check(true);
        assert_eq!(offline.state()["status"], "error", "CHECK NOW still looks");
        assert_eq!(updates(&root, true, "2.0.0", vec![]).state()["enabled"], false);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    #[ignore = "uses the network"]
    fn the_real_github_answers() {
        let root = settings::test_folder();
        let updates = Updates::with(&root, root.join("app"), true, "0.0.1", Box::new(http_get::get), Arc::default());
        updates.check(false);
        assert_eq!(updates.state()["status"], "ready", "{}", updates.state());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn the_entry_in_windows_settings_is_this_folders() {
        let here = Path::new(r"C:\Apps\CitizenTelemetry");
        assert!(same_folder(r"c:\apps\citizentelemetry\", here) && same_folder("C:/Apps/CitizenTelemetry", here));
        assert!(!same_folder(r"C:\Apps\CitizenTelemetry2", here) && !same_folder("", here));
        let id = UNINSTALL_KEY.rsplit('\\').next().unwrap().trim_end_matches("_is1");
        assert!(include_str!("../../tools/installer.iss").contains(id));
    }
}
