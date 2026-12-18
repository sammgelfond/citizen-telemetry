//! Where the game is and what its profile says. Read only, always.

use std::{
    env, fs,
    path::{Path, PathBuf},
    time::SystemTime,
};

use crate::settings;

pub const BRANCHES: [&str; 4] = ["LIVE", "PTU", "EPTU", "TECH-PREVIEW"];
const MAX_PROFILE_BYTES: u64 = 4 * 1024 * 1024;
/// Tests and tools only: the folder to use as the game's, instead of the player's (empty: none). No key is
/// sent then, only printed.
const TEST_FOLDER: &str = "CT_GAME_FOLDER";

pub fn is_test() -> bool {
    env::var_os(TEST_FOLDER).is_some()
}

/// StarCitizen folders: the one the player picked first, then the usual places on every drive.
pub fn folders(settings_folder: &Path) -> Vec<PathBuf> {
    if let Some(folder) = env::var_os(TEST_FOLDER) {
        return Some(PathBuf::from(folder)).filter(|folder| folder.is_dir()).into_iter().collect();
    }
    let usual = ('A'..='Z').flat_map(|drive| {
        ["Program Files\\", "", "Games\\"]
            .map(|place| PathBuf::from(format!("{drive}:\\{place}Roberts Space Industries\\StarCitizen")))
    });
    let mut found: Vec<PathBuf> = Vec::new();
    for folder in chosen_folder(settings_folder).into_iter().chain(usual) {
        if folder.is_dir() && !found.contains(&folder) {
            found.push(folder);
        }
    }
    found
}

pub fn folder_path(settings_folder: &Path) -> PathBuf {
    settings_folder.join("game-folder.json")
}

/// SETTINGS → GAME FOLDER: the folder the player picked, if any.
pub fn chosen_folder(settings_folder: &Path) -> Option<PathBuf> {
    let data = settings::read(&folder_path(settings_folder)).ok()??;
    data["folder"].as_str().filter(|folder| !folder.is_empty()).map(PathBuf::from)
}

/// The branches a StarCitizen folder holds.
pub fn installed(folder: &Path) -> Vec<&'static str> {
    BRANCHES.into_iter().filter(|branch| folder.join(branch).is_dir()).collect()
}

/// The StarCitizen folder for the one the player picked: itself, the one inside it (from Roberts Space
/// Industries), or the one above it (from a branch).
pub fn root(folder: &Path) -> Option<PathBuf> {
    let in_branch = folder.file_name().is_some_and(|name| BRANCHES.iter().any(|branch| name.eq_ignore_ascii_case(branch)));
    let above = folder.parent().filter(|_| in_branch).map(Path::to_owned);
    [Some(folder.to_owned()), Some(folder.join("StarCitizen")), above]
        .into_iter()
        .flatten()
        .find(|folder| !installed(folder).is_empty())
}

/// When this branch was played: its Game.log's last change.
fn played(branch: &Path) -> Option<SystemTime> {
    if !BRANCHES.iter().any(|name| branch.ends_with(name)) {
        return None;
    }
    fs::metadata(branch.join("Game.log")).ok()?.modified().ok()
}

/// Branch folders, best first: the one played last, then LIVE first.
pub fn branches(folders: &[PathBuf]) -> Vec<PathBuf> {
    let mut found = Vec::new();
    for folder in folders {
        let entries = fs::read_dir(folder).into_iter().flatten().flatten().map(|entry| entry.path());
        let mut listed: Vec<PathBuf> = entries.filter(|path| path.is_dir()).collect();
        listed.sort_by_key(|path| (!path.ends_with("LIVE"), path.clone()));
        found.extend(listed);
    }
    let last = found.iter().enumerate().filter_map(|(index, branch)| Some((played(branch)?, index))).max();
    if let Some((_, index)) = last {
        let branch = found.remove(index);
        found.insert(0, branch);
    }
    found
}

/// The game's own rule: up to 128 printable ASCII characters, no space at either end.
pub fn sendable(text: &str) -> bool {
    (1..=128).contains(&text.len()) && text == text.trim() && text.bytes().all(|byte| (b' '..=b'~').contains(&byte))
}

fn profile_passphrase(branch: &Path) -> Option<String> {
    let path = branch.join("user/client/0/Profiles/default/attributes.xml");
    if fs::metadata(&path).ok()?.len() > MAX_PROFILE_BYTES {
        return None;
    }
    let text = fs::read_to_string(path).ok()?;
    let document = roxmltree::Document::parse(text.trim_start_matches('\u{feff}')).ok()?;
    let attribute = document
        .descendants()
        .find(|node| node.has_tag_name("Attr") && node.attribute("name") == Some("GameTelemetryPassphrase"))?;
    attribute.attribute("value").filter(|value| sendable(value)).map(str::to_owned)
}

/// The telemetry passphrase and its branch. A secret: never log, show or send it anywhere but to the game.
pub fn passphrase(branches: &[PathBuf]) -> Option<(String, String)> {
    branches.iter().find_map(|branch| {
        let name = branch.file_name()?.to_string_lossy().into_owned();
        Some((profile_passphrase(branch)?, name))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn profile(root: &Path, branch: &str, passphrase: &str) {
        let folder = root.join(branch).join("user/client/0/Profiles/default");
        fs::create_dir_all(&folder).unwrap();
        let text = format!(
            "<Attributes Version=\"1\"><Attr name=\"Other\" value=\"1\"/>\
             <Attr name=\"GameTelemetryPassphrase\" value=\"{passphrase}\"/></Attributes>"
        );
        fs::write(folder.join("attributes.xml"), text).unwrap();
    }

    #[test]
    fn the_branch_played_last_comes_first_then_live() {
        let root = settings::test_folder();
        profile(&root, "PTU", "ptu-phrase");
        profile(&root, "LIVE", "live-phrase");
        fs::create_dir_all(root.join("EPTU")).unwrap();
        let found = || passphrase(&branches(std::slice::from_ref(&root)));
        assert_eq!(found(), Some(("live-phrase".into(), "LIVE".into())));
        fs::write(root.join("PTU/Game.log"), "x").unwrap();
        assert_eq!(found(), Some(("ptu-phrase".into(), "PTU".into())));
        profile(&root, "PTU", " not sendable");
        assert_eq!(found(), Some(("live-phrase".into(), "LIVE".into())));
        fs::remove_dir_all(root).unwrap();
        assert_eq!(passphrase(&branches(&["nowhere".into()])), None);
    }

    #[test]
    fn the_folder_its_branch_or_the_one_above_lead_to_the_game() {
        let above = settings::test_folder();
        let game = above.join("StarCitizen");
        fs::create_dir_all(game.join("LIVE")).unwrap();
        for picked in [&game, &above, &game.join("LIVE"), &game.join("live")] {
            assert_eq!(super::root(picked), Some(game.clone()), "{}", picked.display());
        }
        assert_eq!(super::root(&above.join("nowhere")), None);
        assert_eq!(installed(&game), ["LIVE"]);
        settings::write(&folder_path(&above), &serde_json::json!({"folder": game})).unwrap();
        assert_eq!(chosen_folder(&above), Some(game));
        fs::remove_dir_all(above).unwrap();
    }

    #[test]
    fn the_game_rules_for_a_passphrase() {
        assert!(sendable("three-made-up-words") && sendable(&"x".repeat(128)));
        for bad in ["", " padded", "accentué", "two\nlines", &"x".repeat(129)] {
            assert!(!sendable(bad), "{bad:?}");
        }
    }
}
