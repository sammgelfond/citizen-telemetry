//! The app has no console: what it says goes to `logs/app.log`, for bug reports, and a start that fails is
//! shown in a message box.

use std::{
    fs::{self, File},
    os::windows::io::IntoRawHandle,
    path::{Path, PathBuf},
    ptr,
    sync::OnceLock,
};

use serde_json::Value;
use windows_sys::Win32::{
    Foundation::INVALID_HANDLE_VALUE,
    Storage::FileSystem::{FILE_TYPE_DISK, FILE_TYPE_PIPE, GetFileType},
    System::Console::{GetConsoleMode, GetStdHandle, STD_ERROR_HANDLE, STD_HANDLE, STD_OUTPUT_HANDLE, SetStdHandle},
    UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW},
};

pub const NAME: &str = "app.log";
/// The log of the run before: after a crash, the player starts the app again to report it.
pub const PREVIOUS: &str = "app.previous.log";
/// What installing an update says.
pub const UPDATE: &str = "update.log";

/// A line of the log, with the time. Never a telemetry value, a token or the passphrase.
macro_rules! say {
    ($($text:tt)*) => {
        eprintln!("{} {}", chrono::Local::now().format("%H:%M:%S%.3f"), format_args!($($text)*))
    };
}
pub(crate) use say;

pub fn folder(settings: &Path) -> PathBuf {
    settings.join("logs")
}

/// The app's version: the interface's, in web/package.json.
pub fn version() -> &'static str {
    static VERSION: OnceLock<String> = OnceLock::new();
    VERSION.get_or_init(|| {
        let package: Value = serde_json::from_str(include_str!("../../web/package.json")).unwrap_or_default();
        package["version"].as_str().unwrap_or("0.0.0").into()
    })
}

fn open(settings: &Path) -> std::io::Result<File> {
    let folder = folder(settings);
    fs::create_dir_all(&folder)?;
    let path = folder.join(NAME);
    let _ = fs::rename(&path, folder.join(PREVIOUS));
    File::create(path)
}

/// Writes the app's output to its log, unless something else reads it already (a console, a tool's pipe).
pub fn start(settings: &Path) {
    let missing = |handle: STD_HANDLE| {
        let mut mode = 0;
        // SAFETY: only asks about this process's own handle; `mode` outlives the call.
        unsafe {
            let found = GetStdHandle(handle);
            // Started by an update, it is Windows' NUL: nobody would read it either.
            let mut read = || matches!(GetFileType(found), FILE_TYPE_DISK | FILE_TYPE_PIPE) || GetConsoleMode(found, &mut mode) != 0;
            found.is_null() || ptr::eq(found, INVALID_HANDLE_VALUE) || !read()
        }
    };
    if missing(STD_ERROR_HANDLE) && let Ok(file) = open(settings) {
        let output = missing(STD_OUTPUT_HANDLE).then(|| file.try_clone().ok()).flatten();
        // SAFETY: the handles are open files, left open until the app ends.
        unsafe {
            SetStdHandle(STD_ERROR_HANDLE, file.into_raw_handle());
            if let Some(output) = output {
                SetStdHandle(STD_OUTPUT_HANDLE, output.into_raw_handle());
            }
        }
    }
    say!("Citizen Telemetry {}", version());
}

/// Without it, a start that fails would look like nothing at all.
pub fn show_failed_start(problem: &str, settings: &Path) {
    say!("Could not start: {problem}");
    let log = folder(settings).join(NAME);
    show_problem(&format!("Citizen Telemetry could not start.\n\n{problem}\n\nDetails: {}", log.display()));
}

pub fn show_problem(text: &str) {
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<_>>();
    // SAFETY: both texts end with a zero and outlive the call.
    unsafe { MessageBoxW(ptr::null_mut(), wide(text).as_ptr(), wide("Citizen Telemetry").as_ptr(), MB_ICONERROR) };
}
