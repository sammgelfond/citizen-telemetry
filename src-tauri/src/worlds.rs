//! What the planets, moons and stations look like, for the SOCIAL tab's map: the pictures and the small shapes of the
//! game's own star map, and the rocks Delamar is made of. Read in `Data.p4k` the first time the map asks, then kept in the settings folder until
//! the archive changes. Handed out as they are: `web/src/worlds.ts` draws them. Nothing from the game is ever in this
//! repository.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use axum::{
    Router,
    extract::{Path as Segment, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use serde_json::Value;

use crate::{game, p4k, server::Shared, settings};

/// Bump when the list changes: what is kept is then read again.
const READER_VERSION: u64 = 2;
/// The largest one is 256 KB.
const MAX_FILE: u64 = 4 * 1024 * 1024;
/// Planets at 1024 x 512, moons at 512 x 256.
const WORLDS: [(&str, &str); 41] = [
    ("nyx_1", r"Data\UI\starmap\textures\Nyx\ui_sm_nyx_1.dds.5"),
    ("pyro_1", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_1.dds.5"),
    ("pyro_2", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_2.dds.5"),
    ("pyro_3", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_3.dds.5"),
    ("pyro_4", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_4.dds.5"),
    ("pyro_5", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5.dds.5"),
    ("pyro_5a", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5a.dds.4"),
    ("pyro_5b", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5b.dds.4"),
    ("pyro_5c", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5c.dds.4"),
    ("pyro_5d", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5d.dds.4"),
    ("pyro_5e", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5e.dds.4"),
    ("pyro_5f", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_5f.dds.4"),
    ("pyro_6", r"Data\UI\starmap\textures\Pyro\ui_sm_pyro_6.dds.5"),
    ("stanton_1_hurston", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_1_hurston.dds.5"),
    ("stanton_1a_hurston_arial", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_1a_hurston_arial.dds.4"),
    ("stanton_1b_hurston_aberdeen", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_1b_hurston_aberdeen.dds.4"),
    ("stanton_1c_hurston_magda", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_1c_hurston_magda.dds.4"),
    ("stanton_1d_hurston_ita", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_1d_hurston_ita.dds.4"),
    ("stanton_2_crusader", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_2_crusader.dds.5"),
    ("stanton_2a_crusader_cellin", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_2a_crusader_cellin.dds.4"),
    ("stanton_2b_crusader_daymar", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_2b_crusader_daymar.dds.4"),
    ("stanton_2c_crusader_yela", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_2c_crusader_yela.dds.4"),
    ("stanton_3_arccorp", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_3_arccorp.dds.5"),
    ("stanton_3a_arccorp_lyria", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_3a_arccorp_lyria.dds.4"),
    ("stanton_3b_arccorp_wala", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_3b_arccorp_wala.dds.4"),
    ("stanton_4_microtech", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_4_microtech.dds.5"),
    ("stanton_4a_microtech_calliope", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_4a_microtech_calliope.dds.4"),
    ("stanton_4b_microtech_clio", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_4b_microtech_clio.dds.4"),
    ("stanton_4c_microtech_euterpe", r"Data\UI\starmap\textures\Stanton\ui_sm_stanton_4c_microtech_euterpe.dds.4"),
    ("delamar_1", r"Data\Objects\space\3d\asteroid\angular_smooth_01\angular_smooth_01_03400_01_lp_lod4.cgfm"),
    ("delamar_2", r"Data\Objects\space\3d\asteroid\angular_smooth_01\angular_smooth_01_03500_cluster_01_lod4.cgfm"),
    ("delamar_3", r"Data\Objects\space\3d\asteroid\angular_smooth_01\angular_smooth_01_03900_column_01_lod4.cgfm"),
    ("station_cluster", r"Data\Objects\UI\Starmap\stations\smap_asteroid_cluster_a.cgfm"),
    ("station_small", r"Data\Objects\UI\Starmap\stations\smap_station_reststop_sm_a.cgfm"),
    ("station_ring_spike", r"Data\Objects\UI\Starmap\stations\smap_station_reststop_util_ring_spike_a.cgfm"),
    ("station_hub_spike", r"Data\Objects\UI\Starmap\stations\smap_station_reststop_util_hub_spike_a.cgfm"),
    ("station_ring", r"Data\Objects\UI\Starmap\stations\smap_station_reststop_util_ring_a.cgfm"),
    ("station_lateral", r"Data\Objects\UI\Starmap\stations\smap_station_reststop_util_lateral_a.cgfm"),
    ("station_grimhex", r"Data\Objects\UI\Starmap\stations\smap_station_grimhex_a.cgfm"),
    ("station_covalex", r"Data\Objects\UI\Starmap\stations\smap_covalex_shipping_a.cgfm"),
    ("station_kareah", r"Data\Objects\UI\Starmap\stations\smap_security_outpost_kareah_a.cgfm"),
];

/// The archive read since the app started, found good or not: it is not read again and again.
#[derive(Default)]
pub struct Worlds(Mutex<Option<Value>>);

fn kept_folder(settings_folder: &Path, branch: &Path) -> PathBuf {
    settings_folder.join("game-data").join(format!("worlds-{}", branch.file_name().unwrap_or_default().to_string_lossy()))
}

impl Worlds {
    /// None for an unknown name, or when the game does not have it.
    fn get(&self, name: &str, branch: &Path, settings_folder: &Path) -> Option<Vec<u8>> {
        let (name, _) = WORLDS.iter().find(|(known, _)| *known == name)?;
        let source = p4k::source(branch, READER_VERSION)?;
        let folder = kept_folder(settings_folder, branch);
        {
            // Asked for all at once: the archive is read only once.
            let mut last = self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            if last.as_ref() != Some(&source) {
                if !matches!(settings::read(&folder.join("source.json")), Ok(Some(kept)) if kept == source)
                    && let Err(problem) = keep(branch, &folder, &source)
                {
                    crate::app_log::say!("The planets' pictures could not be read: {problem}");
                }
                *last = Some(source);
            }
        }
        fs::read(folder.join(name)).ok()
    }
}

fn keep(branch: &Path, folder: &Path, source: &Value) -> p4k::Checked<()> {
    let files = p4k::read_files(branch, WORLDS.map(|(_, entry)| entry), MAX_FILE)?;
    let problem = |problem: std::io::Error| problem.to_string();
    for ((name, _), data) in WORLDS.iter().zip(files) {
        match data {
            Some(data) => settings::write_bytes(&folder.join(name), &data).map_err(problem)?,
            // Gone from the game: not the old one either.
            None => drop(fs::remove_file(folder.join(name))),
        }
    }
    settings::write(&folder.join("source.json"), source).map_err(problem)
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/social/world/{name}", get(get_world))
}

async fn get_world(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    let read = move || {
        let branch = app.followed_branch().or_else(|| {
            let branches = game::branches(&game::folders(&app.folder));
            branches.into_iter().find(|branch| branch.join("Data.p4k").is_file())
        })?;
        app.worlds.get(&name, &branch, &app.folder)
    };
    match tokio::task::spawn_blocking(read).await.ok().flatten() {
        Some(data) => ([(header::CONTENT_TYPE, "application/octet-stream")], data).into_response(),
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn worlds_are_kept_until_the_archive_changes() {
        let folder = settings::test_folder();
        let (branch, kept) = (folder.join("LIVE"), folder.join("settings"));
        fs::create_dir_all(&branch).unwrap();
        assert_eq!(Worlds::default().get("nyx_1", &branch, &kept), None, "no archive");
        fs::write(branch.join("Data.p4k"), b"not an archive").unwrap();
        let place = kept_folder(&kept, &branch);
        settings::write_bytes(&place.join("nyx_1"), b"a planet").unwrap();
        settings::write(&place.join("source.json"), &p4k::source(&branch, READER_VERSION).unwrap()).unwrap();
        let worlds = Worlds::default();
        assert_eq!(worlds.get("nyx_1", &branch, &kept).unwrap(), b"a planet");
        for unknown in ["pyro_1", "source.json", "../LIVE/Data.p4k", ""] {
            assert_eq!(worlds.get(unknown, &branch, &kept), None, "{unknown}");
        }
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn every_world_has_its_own_file_name() {
        let mut names: Vec<&str> = WORLDS.iter().map(|(name, _)| *name).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), WORLDS.len());
        assert!(names.iter().all(|name| name.bytes().all(|letter| letter.is_ascii_alphanumeric() || letter == b'_')));
    }

    /// `CT_REAL_GAME=<…/LIVE> cargo test the_real_worlds -- --ignored`
    #[test]
    #[ignore = "reads the installed game"]
    fn the_real_worlds_are_all_there() {
        let Some(branch) = std::env::var_os("CT_REAL_GAME").map(PathBuf::from) else { return };
        let folder = settings::test_folder();
        let worlds = Worlds::default();
        for (name, entry) in WORLDS {
            let size = worlds.get(name, &branch, &folder).unwrap_or_default().len();
            let right = if entry.ends_with(".5") { size == 262_144 } else if entry.ends_with(".4") { size == 65_536 } else { size > 1000 };
            assert!(right, "{name}: {size}");
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
