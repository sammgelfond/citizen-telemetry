//! The first start in the place of the Python app: its settings are used as they are, after a copy of them, and
//! what the player exported beside the old .exe joins them.

use std::{fs, io, path::Path};

use crate::app_log::say;

const BACKUP: &str = "backup-before-2.0";
/// Left beside the exports already copied, so that they are copied once. They stay: the player may know them by
/// that place.
const COPIED: &str = "COPIED.txt";
/// Not kept twice: a secret, and the keys of the paired phones.
const NOT_COPIED: [&str; 2] = ["telemetry-passphrase.json", "phone-access.json"];
/// What the Python app kept of the game's files, which this one keeps otherwise (game_tables.rs).
const OLD_CACHES: [&str; 3] = ["item-names-", "mission-texts-", "ship-specs-"];

fn is_json(path: &Path) -> bool {
    path.is_file() && path.extension().is_some_and(|extension| extension == "json")
}

/// The settings as the Python app left them: all of them or an error. Not for a new player.
fn back_up(folder: &Path) -> io::Result<()> {
    // Only this app makes `webview`: with it, it has run here already.
    if !folder.exists() || folder.join(BACKUP).exists() || folder.join("webview").exists() {
        return Ok(());
    }
    let files = fs::read_dir(folder)?.flatten().map(|entry| entry.path()).filter(|path| is_json(path));
    let files: Vec<_> = files.filter(|path| !NOT_COPIED.iter().any(|name| path.ends_with(name))).collect();
    if files.is_empty() {
        return Ok(());
    }
    let unfinished = folder.join(format!("{BACKUP}.tmp"));
    if unfinished.exists() {
        fs::remove_dir_all(&unfinished)?;
    }
    fs::create_dir(&unfinished)?;
    for file in files {
        fs::copy(&file, unfinished.join(file.file_name().unwrap_or_default()))?;
    }
    fs::rename(unfinished, folder.join(BACKUP))
}

/// Never over a file already there.
fn copy_new(from: &Path, to: &Path) -> io::Result<()> {
    for path in fs::read_dir(from)?.flatten().map(|entry| entry.path()) {
        let target = to.join(path.file_name().unwrap_or_default());
        if path.is_dir() {
            copy_new(&path, &target)?;
        } else if is_json(&path) && !target.exists() {
            fs::create_dir_all(to)?;
            fs::copy(&path, &target)?;
        }
    }
    Ok(())
}

/// `config/saves` beside the .exe: the sound profiles, templates, panels and HUDs exported by the Python app.
fn bring_exports(folder: &Path, app_dir: &Path) -> io::Result<()> {
    let old = app_dir.join("config").join("saves");
    if !old.is_dir() || old.join(COPIED).exists() {
        return Ok(());
    }
    copy_new(&old, &folder.join("saves"))?;
    let text = "Citizen Telemetry now keeps these files with your settings: SETTINGS > HELP > YOUR FILES, folder \"saves\".\r\n\
        They were copied there. This folder is no longer used.\r\n";
    fs::write(old.join(COPIED), text)
}

fn drop_old_caches(folder: &Path) {
    for entry in fs::read_dir(folder.join("game-data")).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.ends_with(".json") && OLD_CACHES.iter().any(|start| name.starts_with(start)) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// Before anything reads the settings. Whatever fails, the app starts: its settings are still there.
pub fn run(folder: &Path, app_dir: &Path) {
    if let Err(problem) = back_up(folder) {
        say!("The settings could not be backed up: {problem}");
    }
    if let Err(problem) = bring_exports(folder, app_dir) {
        say!("The exported files could not be copied: {problem}");
    }
    drop_old_caches(folder);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::test_folder;

    fn write(path: &Path, text: &str) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    #[test]
    fn the_python_settings_are_copied_once() {
        let root = test_folder();
        let (folder, app) = (root.join("settings"), root.join("app"));
        let caches = ["game-data/item-names-LIVE.json", "game-data/default-keybinds-LIVE.json"];
        for name in ["controls.json", "huds.json", "telemetry-passphrase.json", "notes.txt"].iter().chain(&caches) {
            write(&folder.join(name), "before");
        }
        for name in ["mine.json", "both.json", "panels/flight.json", ".gitkeep"] {
            write(&app.join("config/saves").join(name), "old");
        }
        write(&folder.join("saves/both.json"), "new");
        run(&folder, &app);

        let backup = folder.join(BACKUP);
        let mut names: Vec<_> = fs::read_dir(&backup).unwrap().map(|entry| entry.unwrap().file_name()).collect();
        names.sort();
        assert_eq!(names, ["controls.json", "huds.json"]);
        let read = |name: &str| fs::read_to_string(folder.join(name)).unwrap_or_default();
        let saves = ["saves/mine.json", "saves/panels/flight.json", "saves/both.json", "saves/.gitkeep"].map(read);
        assert_eq!(saves, ["old", "old", "new", ""]);
        assert!(app.join("config/saves/mine.json").exists());
        assert_eq!(caches.map(|name| folder.join(name).exists()), [false, true]);

        // What is changed or deleted afterwards stays so.
        write(&folder.join("controls.json"), "after");
        fs::remove_file(folder.join("saves/mine.json")).unwrap();
        run(&folder, &app);
        assert_eq!(fs::read_to_string(backup.join("controls.json")).unwrap(), "before");
        assert!(!folder.join("saves/mine.json").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn a_new_player_has_nothing_to_back_up() {
        let root = test_folder();
        run(&root, &root.join("app"));
        assert!(!root.exists());
        write(&root.join("webview/file"), "");
        write(&root.join("welcome.json"), "{}");
        run(&root, &root.join("app"));
        assert!(!root.join(BACKUP).exists(), "already this app's settings");
        fs::remove_dir_all(root).unwrap();
    }
}
