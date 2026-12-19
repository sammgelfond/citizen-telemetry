//! The pictures the player adds to widgets, and what the shared files (panels, templates, HUDs) have in
//! common: the pictures their looks use travel with them.
//!
//! Each picture is stored once, named after a hash of its content, so a name in a look can never point
//! outside the folder. Names in a file that comes from elsewhere are never trusted: each picture is
//! stored again and the looks point to the name it gets here.

use std::{
    collections::HashMap,
    fs, io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};

use axum::{
    Json, Router,
    extract::{Path as Segment, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine, prelude::BASE64_STANDARD};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

use crate::{
    controls::{LOOK_STATES, valid_image},
    server::{Body, Failure, Shared, error},
    settings, sounds,
};

const MAX_PICTURE_MB: usize = 2;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/cockpit-images", post(add_picture))
        .route("/api/cockpit-images/{name}", get(get_picture))
}

// --- pictures -------------------------------------------------------------------------------------------

/// PNG, JPEG or WebP: no SVG, which could carry scripts.
pub fn kind(data: &[u8]) -> Option<(&'static str, &'static str)> {
    if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some(("png", "image/png"))
    } else if data.starts_with(b"\xff\xd8\xff") {
        Some(("jpg", "image/jpeg"))
    } else if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") {
        Some(("webp", "image/webp"))
    } else {
        None
    }
}

fn pictures(folder: &Path) -> PathBuf {
    folder.join("images")
}

/// Stores a picture and returns its name.
fn save(folder: &Path, data: &[u8]) -> Result<String, Failure> {
    if data.is_empty() {
        return Err("The picture is empty.".into());
    }
    if data.len() > MAX_PICTURE_MB * 1024 * 1024 {
        return Err(format!("Pictures can be at most {MAX_PICTURE_MB} MB.").into());
    }
    let (extension, _) = kind(data).ok_or("Only PNG, JPEG and WebP pictures are supported.")?;
    let hash: String = Sha256::digest(data)[..16].iter().map(|byte| format!("{byte:02x}")).collect();
    let name = format!("{hash}.{extension}");
    let path = pictures(folder).join(&name);
    if !path.is_file() {
        settings::write_bytes(&path, data).map_err(|problem| Failure::broken("Could not save the picture", problem))?;
    }
    Ok(name)
}

/// The picture and its content type; None for an unknown or invalid name.
fn read(folder: &Path, name: &str) -> Option<(Vec<u8>, &'static str)> {
    let data = valid_image(name).then(|| fs::read(pictures(folder).join(name)).ok())??;
    let (_, content_type) = kind(&data)?;
    Some((data, content_type))
}

pub async fn get_picture(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    match read(&app.folder, &name) {
        // A name always means the same picture.
        Some((data, kind)) => {
            let cache = "private, max-age=31536000, immutable";
            ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, cache)], data).into_response()
        }
        None => error(StatusCode::NOT_FOUND, "No such picture."),
    }
}

async fn add_picture(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let data = body["data"].as_str().and_then(|text| BASE64_STANDARD.decode(text).ok());
    let name = save(&app.folder, &data.ok_or("'data' must be the picture in base64.")?)?;
    Ok(Json(json!({"name": name})))
}

// --- the pictures of a shared file -------------------------------------------------------------------------

/// Every picture the widgets' looks name.
fn named<'a>(widgets: impl Iterator<Item = &'a mut Value>) -> impl Iterator<Item = &'a mut Value> {
    let looks = widgets.filter_map(|widget| widget.get_mut("look")?.as_object_mut());
    let states = looks.flat_map(|look| look.iter_mut().filter(|(state, _)| LOOK_STATES.contains(&state.as_str())));
    states.filter_map(|(_, state)| state.get_mut("background")?.get_mut("image").filter(|image| image.is_string()))
}

/// The pictures the widgets use, as base64 by name. One no longer on this PC is dropped from the look,
/// which falls back to its colours.
pub fn pack_pictures<'a>(folder: &Path, widgets: impl Iterator<Item = &'a mut Value>) -> Value {
    let mut found = Map::new();
    for image in named(widgets) {
        let name = image.as_str().unwrap_or_default().to_owned();
        if found.contains_key(&name) {
            continue;
        }
        match read(folder, &name) {
            Some((data, _)) => _ = found.insert(name, BASE64_STANDARD.encode(data).into()),
            None => *image = Value::Null,
        }
    }
    found.into()
}

/// Stores a file's pictures and points the looks at their names here; a missing one is dropped.
pub fn store_pictures<'a>(
    folder: &Path,
    pictures: &Value,
    widgets: impl Iterator<Item = &'a mut Value>,
) -> Result<(), Failure> {
    let mut names: HashMap<String, Option<String>> = HashMap::new();
    for image in named(widgets) {
        let name = image.as_str().unwrap_or_default().to_owned();
        if !names.contains_key(&name) {
            let stored = match pictures[&name].as_str() {
                None => None,
                Some(text) => {
                    let invalid = |problem: String| format!("A picture in this file is invalid: {problem}");
                    let data = BASE64_STANDARD.decode(text).map_err(|problem| invalid(problem.to_string()))?;
                    Some(save(folder, &data).map_err(|Failure(status, problem)| Failure(status, invalid(problem)))?)
                }
            };
            names.insert(name.clone(), stored);
        }
        *image = json!(names[&name]);
    }
    Ok(())
}

// --- files ----------------------------------------------------------------------------------------------------

/// Writes a shared file to `saves/<kind>` and returns its path, shown from the settings folder.
pub fn export(app: &Shared, kind: &'static str, name: &str, pack: &Value) -> Result<String, Failure> {
    let id = uuid::Uuid::new_v4().simple().to_string();
    let file = Path::new("saves").join(kind).join(format!("{}--{}.json", sounds::slug(name, kind), &id[..8]));
    let path = app.folder.join(&file);
    settings::write(&path, pack).map_err(|problem| Failure::broken("Could not write the file", problem))?;
    app.exports.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).insert(kind, path);
    Ok(file.to_string_lossy().into_owned())
}

/// SHOW FILE: the last file exported, in Explorer. Never a path from the request.
pub fn show(app: &Shared, kind: &str, none: &str) -> Result<Json<Value>, Failure> {
    let path = app.exports.lock().unwrap_or_else(|poisoned| poisoned.into_inner()).get(kind).cloned();
    let path = path.filter(|path| path.is_file()).ok_or_else(|| Failure(StatusCode::NOT_FOUND, none.into()))?;
    reveal(&path).map_err(|problem| Failure::broken("Could not open the folder", problem))?;
    Ok(Json(json!({"ok": true})))
}

/// Shows a file in Explorer, which reads "/select," and the quoted path as a whole, spaces included.
pub fn reveal(path: &Path) -> io::Result<()> {
    explorer(format!("/select,\"{}\"", path.display()))
}

pub fn open_folder(path: &Path) -> io::Result<()> {
    explorer(format!("\"{}\"", path.display()))
}

fn explorer(argument: String) -> io::Result<()> {
    if cfg!(test) {
        return Ok(());
    }
    Command::new("explorer").raw_arg(argument).spawn().map(drop)
}

/// The prefix and ten random characters: an imported widget never clashes with the player's own.
pub fn new_id(prefix: &str) -> String {
    format!("{prefix}-{}", &uuid::Uuid::new_v4().simple().to_string()[..10])
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub const PNG: &[u8] = b"\x89PNG\r\n\x1a\nnot really a picture";

    pub fn look(image: &str) -> Value {
        json!({"idle": {"background": {"image": image}}})
    }

    #[test]
    fn pictures_are_named_after_their_content() {
        let folder = settings::test_folder();
        let name = save(&folder, PNG).unwrap();
        assert!(valid_image(&name) && name.ends_with(".png"));
        assert_eq!(save(&folder, PNG).unwrap(), name);
        assert_eq!(fs::read_dir(pictures(&folder)).unwrap().count(), 1);
        assert_eq!(read(&folder, &name), Some((PNG.to_vec(), "image/png")));
        for bad in ["", "../controls.json", "0123456789abcdef0123456789abcdef.svg", "0123456789ABCDEF0123456789ABCDEF.png"] {
            assert!(read(&folder, bad).is_none(), "{bad}");
        }
        assert!(save(&folder, b"").is_err() && save(&folder, b"<svg/>").is_err());
        let huge = [PNG, &vec![0; MAX_PICTURE_MB * 1024 * 1024]].concat();
        assert!(save(&folder, &huge).is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn pictures_travel_with_the_widgets() {
        let (here, there) = (settings::test_folder(), settings::test_folder());
        let name = save(&here, PNG).unwrap();
        let gone = "0123456789abcdef0123456789abcdef.png";
        let mut widgets = [json!({"look": look(&name)}), json!({"look": look(gone)}), json!({"look": null}), json!({})];
        let packed = pack_pictures(&here, widgets.iter_mut());
        assert_eq!(packed.as_object().unwrap().keys().collect::<Vec<_>>(), [&name]);
        assert!(widgets[1]["look"]["idle"]["background"]["image"].is_null());

        // Under a false name, it is stored under its own; one the file lacks is dropped.
        let mut widgets = [json!({"look": look(gone)}), json!({"look": look(&name)})];
        store_pictures(&there, &json!({gone: packed[&name]}), widgets.iter_mut()).unwrap();
        assert_eq!(widgets[0]["look"]["idle"]["background"]["image"], json!(name));
        assert!(widgets[1]["look"]["idle"]["background"]["image"].is_null());
        assert!(read(&there, &name).is_some());
        let mut widgets = [json!({"look": look(gone)})];
        assert!(store_pictures(&there, &json!({gone: "PHN2Zy8+"}), widgets.iter_mut()).is_err(), "an SVG");
        fs::remove_dir_all(here).unwrap();
        fs::remove_dir_all(there).unwrap();
    }
}
