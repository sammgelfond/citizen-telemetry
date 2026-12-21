//! SETTINGS → GAME → START WITH WINDOWS: Windows opens the app when the player signs in, for this user only. Off until
//! asked for. Windows' own list says whether it is on, so nothing is saved here: no file, nothing in the background.

use std::{env, io, path::Path, ptr};

use axum::{
    Json, Router,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use serde_json::json;
use windows_sys::Win32::{
    Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS},
    System::Registry::{HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW},
};

use crate::server::{Body, Shared, error, read_error};

/// What Windows opens at sign-in: a name, and a command line. tools/installer.iss removes ours (a test checks it).
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Where Windows notes what was turned off in Task Manager → Startup apps: an odd first byte.
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
/// A work build has its own, like its settings folder.
const NAME: &str = if cfg!(feature = "players") { "CitizenTelemetry" } else { "CitizenTelemetryRust" };

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/start-with-windows", get(get_enabled).post(set_enabled))
}

async fn get_enabled() -> Response {
    match env::current_exe() {
        Ok(exe) => Json(json!({"enabled": is_on(RUN, APPROVED, &exe)})).into_response(),
        Err(problem) => read_error(format!("Could not read the setting: {problem}")),
    }
}

async fn set_enabled(Body(body): Body) -> Response {
    let Some(on) = body["enabled"].as_bool() else {
        return error(StatusCode::BAD_REQUEST, "'enabled' must be true or false.");
    };
    match env::current_exe().and_then(|exe| set(RUN, APPROVED, &exe, on)) {
        Ok(()) => Json(json!({"enabled": on})).into_response(),
        Err(problem) => read_error(format!("Could not save the setting: {problem}")),
    }
}

fn command(exe: &Path) -> String {
    format!("\"{}\"", exe.display())
}

/// On for this very .exe: the entry of another copy, or of a folder since moved, does not count.
fn is_on(run: &str, approved: &str, exe: &Path) -> bool {
    let ours = read(run, RRF_RT_REG_SZ).is_some_and(|bytes| {
        let letters: Vec<u16> = bytes.chunks_exact(2).map(|pair| u16::from_le_bytes([pair[0], pair[1]])).collect();
        String::from_utf16_lossy(&letters).trim_end_matches('\0').eq_ignore_ascii_case(&command(exe))
    });
    let turned_off = read(approved, RRF_RT_REG_BINARY).and_then(|bytes| bytes.first().copied()).is_some_and(|first| first % 2 == 1);
    ours && !turned_off
}

fn set(run: &str, approved: &str, exe: &Path, on: bool) -> io::Result<()> {
    // Both ways: a "turned off" left there would win over the player's new choice.
    delete(approved)?;
    if on { write(run, REG_SZ, &wide(&command(exe)).iter().flat_map(|letter| letter.to_le_bytes()).collect::<Vec<u8>>()) } else { delete(run) }
}

// --- the registry, always under NAME -------------------------------------------------------------------------------

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn read(key: &str, kind: u32) -> Option<Vec<u8>> {
    let (key, name) = (wide(key), wide(NAME));
    let mut data = vec![0u8; 4096];
    let mut size = data.len() as u32;
    // SAFETY: the names end with a zero, and `size` is the room in `data`.
    let result = unsafe {
        let data = data.as_mut_ptr().cast();
        RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), kind, ptr::null_mut(), data, &mut size)
    };
    data.truncate(size as usize);
    (result == ERROR_SUCCESS).then_some(data)
}

fn write(key: &str, kind: u32, data: &[u8]) -> io::Result<()> {
    let (key, name) = (wide(key), wide(NAME));
    // SAFETY: the names end with a zero, and the size is that of `data`.
    let result = unsafe {
        RegSetKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), kind, data.as_ptr().cast(), data.len() as u32)
    };
    if result == ERROR_SUCCESS { Ok(()) } else { Err(io::Error::from_raw_os_error(result as i32)) }
}

/// Nothing there is fine.
fn delete(key: &str) -> io::Result<()> {
    let (key, name) = (wide(key), wide(NAME));
    // SAFETY: the names end with a zero.
    let result = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr()) };
    if matches!(result, ERROR_SUCCESS | ERROR_FILE_NOT_FOUND) { Ok(()) } else { Err(io::Error::from_raw_os_error(result as i32)) }
}

#[cfg(test)]
mod tests {
    use windows_sys::Win32::System::Registry::{REG_BINARY, RegDeleteTreeW};

    use super::*;

    /// On keys of its own: never Windows' real list.
    #[test]
    fn windows_list_is_the_setting() {
        let root = format!(r"Software\CitizenTelemetryTest-{}", uuid::Uuid::new_v4());
        let (run, approved) = (format!(r"{root}\Run"), format!(r"{root}\Approved"));
        let exe = Path::new(r"C:\Jeux d'été\Citizen Telemetry\CitizenTelemetry.exe");
        let on = || is_on(&run, &approved, exe);

        assert!(!on(), "off until asked for");
        set(&run, &approved, exe, false).unwrap();
        set(&run, &approved, exe, true).unwrap();
        assert!(on());
        assert!(!is_on(&run, &approved, Path::new(r"C:\Other\CitizenTelemetry.exe")), "another copy's");

        write(&approved, REG_BINARY, &[3, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]).unwrap();
        assert!(!on(), "turned off in Task Manager");
        write(&approved, REG_BINARY, &[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).unwrap();
        assert!(on());
        write(&approved, REG_BINARY, &[3]).unwrap();
        set(&run, &approved, exe, true).unwrap();
        assert!(on(), "turned on again here");
        set(&run, &approved, exe, false).unwrap();
        assert!(!on() && read(&run, RRF_RT_REG_SZ).is_none());

        // SAFETY: the name ends with a zero; only this test's key.
        unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, wide(&root).as_ptr()) };
    }

    #[test]
    fn uninstalling_removes_it() {
        let line = format!("Root: HKCU; Subkey: \"{RUN}\"; ValueType: none; ValueName: \"CitizenTelemetry\"; Flags: uninsdeletevalue dontcreatekey");
        assert!(include_str!("../../tools/installer.iss").contains(&line));
    }
}
