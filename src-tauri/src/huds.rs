//! The HUDs: their file (`huds.json`), their checks and their routes. `hud_windows` opens them.
//!
//! A HUD is a one-page cockpit panel that only shows (displays, cards, decorations, never a key), with
//! its window: size in CSS pixels, place in physical ones (null until the player moves it).

use std::path::{Path, PathBuf};

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use serde_json::{Value, json};

use crate::{
    app_log::say,
    cockpit::buttons,
    controls::{DEFAULT_THEME, validate_controls},
    packs,
    server::{Body, Failure, Shared},
    settings,
};

/// Same as MAX_HUDS in huds.ts.
const MAX_HUDS: usize = 8;
/// Same as HUD_PACK_FORMAT in huds.ts.
const PACK_FORMAT: &str = "citizen-telemetry-hud";
const MIN_SIZE: (i64, i64) = (80, 40);
const MAX_SIZE: (i64, i64) = (3840, 2160);
const MIN_OPACITY: i64 = 30;
const MAX_COORDINATE: i64 = 100_000;
const MAX_FIELD: usize = 200;

type Answer = Result<Json<Value>, Failure>;

/// What the window of one shown HUD needs.
#[derive(Clone, Debug, PartialEq)]
pub struct HudWindow {
    pub id: String,
    pub size: (i32, i32),
    pub place: Option<(i32, i32)>,
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/huds", get(get_huds).post(save_huds))
        .route("/api/huds/screens", get(get_screens))
        .route("/api/huds/export", post(export_hud))
        .route("/api/huds/import", post(import_hud))
        .route("/api/huds/show", post(show_hud_file))
        .route("/api/huds/shown", post(show_hud))
        .route("/api/huds/move", post(move_huds))
        .route("/api/huds/drag", post(drag_hud))
        .route("/api/huds/size", post(size_hud))
        .route("/api/huds/off", post(set_huds_off))
        .route("/api/huds/toggle-key", post(set_toggle_key))
}

// --- checks -----------------------------------------------------------------------------------------------

fn between(value: &Value, what: &str, low: i64, high: i64) -> Result<i32, String> {
    let found = value.as_i64().filter(|value| (low..=high).contains(value));
    found.map(|value| value as i32).ok_or_else(|| format!("HUD {what} must be between {low} and {high}."))
}

fn size(width: &Value, height: &Value) -> Result<(i32, i32), String> {
    Ok((between(width, "width", MIN_SIZE.0, MAX_SIZE.0)?, between(height, "height", MIN_SIZE.1, MAX_SIZE.1)?))
}

fn coordinate(value: &Value) -> Result<&Value, String> {
    let near = value.as_i64().is_some_and(|value| (-MAX_COORDINATE..=MAX_COORDINATE).contains(&value));
    if value.is_null() || near { Ok(value) } else { Err("HUD position is invalid.".into()) }
}

/// When the HUD shows over the game. Same as HUD_SHOW in huds.ts.
fn show_rule(rule: &Value) -> Result<Value, String> {
    let when = if rule.is_null() { Some("always") } else { rule["when"].as_str() };
    match when {
        Some("always" | "ship" | "foot") => Ok(json!({"when": when, "field": null, "equals": null})),
        Some("value") => {
            let short = |text: &&str| text.chars().count() <= MAX_FIELD;
            let field = rule["field"].as_str().filter(short).map(str::trim).filter(|field| !field.is_empty());
            let field = field.ok_or("Pick the value that shows the HUD.")?;
            let equals = match &rule["equals"] {
                Value::Null => "",
                other => other.as_str().filter(short).ok_or("HUD show value is invalid.")?.trim(),
            };
            Ok(json!({"when": when, "field": field, "equals": Some(equals).filter(|equals| !equals.is_empty())}))
        }
        _ => Err("HUD show condition is not supported.".into()),
    }
}

pub fn validate_hud(hud: &Value) -> Result<Value, String> {
    if !hud["buttons"].is_array() {
        return Err("A HUD is invalid.".into());
    }
    // The widgets go through the cockpit's own checks, as one panel on the fine grid.
    let theme = hud.get("theme").cloned().unwrap_or_else(|| DEFAULT_THEME.into());
    let panel = json!({"id": hud["id"], "title": hud["name"], "grid": "48x27", "theme": theme, "buttons": hud["buttons"]});
    let mut panel = validate_controls(&json!({"panels": [panel]}))?["panels"][0].take();
    for button in buttons(&mut panel) {
        if !matches!(button["type"].as_str(), Some("display" | "card" | "decor")) {
            return Err("A HUD only shows values: displays, cards and decorations.".into());
        }
        if button["pos"]["page"] != 0 {
            return Err("Every HUD widget needs a place on its one page.".into());
        }
        button["actions"] = json!([]); // a HUD never presses: cards keep no zones
    }
    let shown = hud.get("shown").map_or(Some(false), Value::as_bool).ok_or("HUD shown must be true or false.")?;
    let background = hud.get("background").map_or(Some("glass"), Value::as_str);
    let background = background.filter(|name| matches!(*name, "none" | "glass" | "solid"));
    let background = background.ok_or("HUD background is not supported.")?;
    let (width, height) = size(&hud["width"], &hud["height"])?;
    Ok(json!({
        "id": panel["id"],
        "name": panel["title"],
        "shown": shown,
        "width": width,
        "height": height,
        "background": background,
        "opacity": between(hud.get("opacity").unwrap_or(&100.into()), "opacity", MIN_OPACITY, 100)?,
        "x": coordinate(&hud["x"])?,
        "y": coordinate(&hud["y"])?,
        "theme": panel["theme"],
        "show": show_rule(&hud["show"])?,
        "buttons": panel["buttons"],
    }))
}

fn validate_huds(data: &Value) -> Result<Value, String> {
    let huds = data["huds"].as_array().ok_or("HUD settings are invalid.")?;
    if huds.len() > MAX_HUDS {
        return Err(format!("At most {MAX_HUDS} HUDs are allowed."));
    }
    let huds: Vec<Value> = huds.iter().map(validate_hud).collect::<Result<_, _>>()?;
    let twice = |ids: Vec<&Value>| ids.iter().enumerate().any(|(index, id)| ids[..index].contains(id));
    if twice(huds.iter().map(|hud| &hud["id"]).collect()) {
        return Err("Two HUDs share the same identifier.".into());
    }
    if twice(huds.iter().flat_map(|hud| hud["buttons"].as_array()).flatten().map(|button| &button["id"]).collect()) {
        return Err("Two HUD widgets share the same identifier.".into());
    }
    Ok(json!({"version": 1, "huds": huds}))
}

// --- the file -----------------------------------------------------------------------------------------------

fn path(folder: &Path) -> PathBuf {
    folder.join("huds.json")
}

/// The saved HUDs; the default one (hidden) when there is no file. False when some could not be read: the others stay,
/// and the file as it was is kept beside, since the next change is written over it.
pub fn load(folder: &Path) -> (Value, bool) {
    let default = || {
        let default = serde_json::from_str(include_str!("default_huds.json")).expect("the default HUD is valid JSON");
        validate_huds(&default).expect("the default HUD is valid")
    };
    let saved = match settings::read(&path(folder)) {
        Ok(None) => return (default(), true),
        Ok(Some(saved)) => saved,
        Err(problem) => {
            say!("Could not read the HUDs: {problem}");
            return (default(), false);
        }
    };
    let problem = match validate_huds(&saved) {
        Ok(huds) => return (huds, true),
        Err(problem) => problem,
    };
    say!("Some HUDs could not be read: {problem}");
    settings::set_aside(&path(folder));
    let huds = usable(&saved).unwrap_or_else(default);
    if let Err(Failure(_, problem)) = save(folder, &huds) {
        say!("{problem}");
    }
    (huds, false)
}

/// What is left of a list without the HUDs that make it invalid.
fn usable(data: &Value) -> Option<Value> {
    let mut kept = None;
    let mut huds: Vec<Value> = Vec::new();
    for hud in list(data) {
        huds.push(hud.clone());
        match validate_huds(&json!({"huds": huds})) {
            Ok(checked) => kept = Some(checked),
            Err(_) => drop(huds.pop()),
        }
    }
    kept
}

pub fn save(folder: &Path, huds: &Value) -> Result<(), Failure> {
    settings::write(&path(folder), huds).map_err(|problem| Failure::broken("Could not save the HUDs", problem))
}

fn list(data: &Value) -> &[Value] {
    data["huds"].as_array().map_or(&[], Vec::as_slice)
}

/// The windows to open.
pub fn shown(data: &Value) -> Vec<HudWindow> {
    let number = |value: &Value| value.as_i64().map(|value| value as i32);
    let window = |hud: &Value| {
        Some(HudWindow {
            id: hud["id"].as_str()?.into(),
            size: (number(&hud["width"])?, number(&hud["height"])?),
            place: number(&hud["x"]).zip(number(&hud["y"])),
        })
    };
    list(data).iter().filter(|hud| hud["shown"] == true).filter_map(window).collect()
}

/// A copy with one HUD changed.
fn with(data: &Value, id: &str, change: impl FnOnce(&mut Value)) -> Result<Value, Failure> {
    let mut copy = data.clone();
    let hud = copy["huds"].as_array_mut().and_then(|huds| huds.iter_mut().find(|hud| hud["id"] == id));
    change(hud.ok_or_else(no_such_hud)?);
    Ok(copy)
}

fn no_such_hud() -> Failure {
    Failure(StatusCode::NOT_FOUND, "There is no such HUD.".into())
}

pub fn with_place(data: &Value, id: &str, (x, y): (i32, i32)) -> Result<Value, Failure> {
    with(data, id, |hud| {
        hud["x"] = x.into();
        hud["y"] = y.into();
    })
}

/// A HUD shown or hidden. `place` is for one that never had any: it then opens clear of the others.
fn with_shown(data: &Value, id: &str, shown: bool, place: (&Value, &Value)) -> Result<Value, Failure> {
    let (x, y) = (coordinate(place.0)?, coordinate(place.1)?);
    with(data, id, |hud| {
        hud["shown"] = shown.into();
        if hud["x"].is_null() && hud["y"].is_null() && x.is_i64() && y.is_i64() {
            hud["x"] = x.clone();
            hud["y"] = y.clone();
        }
    })
}

/// The list a window sends, with the places the HUDs already have here: only MOVE HUDS moves them, and
/// the list on screen may be older than the last move.
fn keep_places(current: &Value, mut incoming: Value) -> Value {
    for hud in incoming.get_mut("huds").and_then(Value::as_array_mut).into_iter().flatten() {
        if let Some(known) = list(current).iter().find(|known| known["id"] == hud["id"]) {
            hud["x"] = known["x"].clone();
            hud["y"] = known["y"].clone();
        }
    }
    incoming
}

// --- files to share -------------------------------------------------------------------------------------------

fn pack(folder: &Path, hud: &Value) -> Result<Value, Failure> {
    let mut hud = validate_hud(hud)?;
    if hud["buttons"] == json!([]) {
        return Err("This HUD is empty: add widgets before exporting it.".into());
    }
    let pictures = packs::pack_pictures(folder, buttons(&mut hud));
    hide(&mut hud);
    Ok(json!({"format": PACK_FORMAT, "version": 1, "name": hud["name"], "hud": hud, "pictures": pictures}))
}

/// Where it sits and whether it is shown belong to one PC, not to a file.
fn hide(hud: &mut Value) {
    hud["shown"] = false.into();
    hud["x"] = Value::Null;
    hud["y"] = Value::Null;
}

/// The HUD of a file: hidden, not placed yet, with identifiers of its own and its pictures stored here.
fn read_pack(folder: &Path, pack: &Value) -> Result<Value, Failure> {
    if pack["format"] != PACK_FORMAT {
        return Err("This file is not a Citizen Telemetry HUD.".into());
    }
    if pack["version"].as_i64() != Some(1) {
        return Err("This HUD was made by a newer version of Citizen Telemetry.".into());
    }
    if pack.get("pictures").is_some_and(|pictures| !pictures.is_object()) {
        return Err("This file is damaged.".into());
    }
    // The whole HUD is checked before any picture is stored.
    let mut hud = validate_hud(&pack["hud"])?;
    if hud["buttons"] == json!([]) {
        return Err("This HUD file is empty.".into());
    }
    packs::store_pictures(folder, &pack["pictures"], buttons(&mut hud))?;
    hide(&mut hud);
    hud["id"] = packs::new_id("hud").into();
    buttons(&mut hud).for_each(|button| button["id"] = packs::new_id("button").into());
    Ok(hud)
}

fn add(data: &Value, hud: Value) -> Result<Value, Failure> {
    if list(data).len() >= MAX_HUDS {
        return Err(format!("At most {MAX_HUDS} HUDs are allowed: delete one first.").into());
    }
    let mut huds = list(data).to_vec();
    huds.push(hud);
    Ok(validate_huds(&json!({"huds": huds}))?)
}

// --- routes ------------------------------------------------------------------------------------------------------

async fn get_huds(State(app): State<Shared>) -> Json<Value> {
    Json(app.huds().clone())
}

/// The PC's screens, for the picture of where the HUDs are. None outside the desktop app.
async fn get_screens(State(app): State<Shared>) -> Answer {
    let screens = tokio::task::spawn_blocking(move || app.hud_windows().map(|windows| windows.screens()).unwrap_or_default());
    let screens = screens.await.map_err(|_| Failure::broken("Could not read the screens", "Windows did not answer"))?;
    Ok(Json(json!({"screens": screens})))
}

/// A change to the HUDs' file, then to their windows; answers with the HUDs.
async fn change(
    app: Shared,
    headers: HeaderMap,
    change: impl FnOnce(&Value) -> Result<Value, Failure> + Send + 'static,
) -> Answer {
    let worker = app.clone();
    let done = tokio::task::spawn_blocking(move || {
        worker.change_huds(change)?;
        Ok::<_, Failure>(worker.sync_huds())
    });
    let synced = done.await.map_err(|_| Failure::broken("Could not change the HUDs", "the windows did not answer"))??;
    // Saved, even when a window could not open.
    app.bump("huds", &headers);
    synced.map_err(|problem| Failure(StatusCode::INTERNAL_SERVER_ERROR, problem))?;
    Ok(Json(app.huds().clone()))
}

/// The whole list: new, edited, duplicated, deleted ones.
async fn save_huds(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    change(app, headers, move |huds| Ok(validate_huds(&keep_places(huds, body))?)).await
}

async fn export_hud(State(app): State<Shared>, Body(body): Body) -> Answer {
    let hud = list(&app.huds()).iter().find(|hud| hud["id"] == body["id"]).cloned().ok_or_else(no_such_hud)?;
    let pack = pack(&app.folder, &hud)?;
    let file = packs::export(&app, "huds", pack["name"].as_str().unwrap_or_default(), &pack)?;
    Ok(Json(json!({"file": file})))
}

async fn import_hud(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let hud = read_pack(&app.folder, &body["pack"])?;
    change(app, headers, move |huds| add(huds, hud)).await
}

async fn show_hud_file(State(app): State<Shared>) -> Answer {
    packs::show(&app, "huds", "Export a HUD first.")
}

async fn show_hud(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let (Some(id), Some(shown)) = (body["id"].as_str().map(str::to_owned), body["shown"].as_bool()) else {
        return Err("Give a HUD 'id' and 'shown' true or false.".into());
    };
    change(app, headers, move |huds| with_shown(huds, &id, shown, (&body["x"], &body["y"]))).await
}

async fn move_huds(State(app): State<Shared>, Body(body): Body) -> Answer {
    let on = body["on"].as_bool().ok_or("'on' must be true or false.")?;
    let moved = tokio::task::spawn_blocking(move || app.move_huds(on)).await;
    moved.map_err(|_| Failure::broken("Could not move the HUDs", "the windows did not answer"))??;
    Ok(Json(json!({"moving": on})))
}

/// The mouse went down on a HUD during MOVE HUDS (pywebview did this by itself).
async fn drag_hud(State(app): State<Shared>, Body(body): Body) -> Json<Value> {
    if let (Some(windows), Some(id)) = (app.hud_windows(), body["id"].as_str()) {
        windows.drag(id);
    }
    Json(json!({"ok": true}))
}

/// A HUD's corner dragged during MOVE HUDS: the window follows at once, `save` keeps the size.
async fn size_hud(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let (Some(id), Some(save)) = (body["id"].as_str().map(str::to_owned), body["save"].as_bool()) else {
        return Err("Give a HUD 'id', its 'width' and 'height', and 'save'.".into());
    };
    let (width, height) = size(&body["width"], &body["height"])?;
    if let Some(windows) = app.hud_windows() {
        windows.resize(&id, (width, height));
    }
    if !save {
        return Ok(Json(json!({"width": width, "height": height})));
    }
    let resized = move |huds: &Value| {
        with(huds, &id, |hud| {
            hud["width"] = width.into();
            hud["height"] = height.into();
        })
    };
    change(app, headers, resized).await
}

async fn set_huds_off(State(app): State<Shared>, Body(body): Body) -> Answer {
    let off = body["off"].as_bool().ok_or("'off' must be true or false.")?;
    if let Some(windows) = app.hud_windows() {
        windows.set_off(off);
    }
    app.update(|_| ());
    Ok(Json(json!({"off": off})))
}

/// `{key}`: the key that hides and shows every HUD (null: none).
async fn set_toggle_key(State(app): State<Shared>, Body(body): Body) -> Answer {
    let key = body.get("key").cloned().ok_or("Give a 'key' (or null).")?;
    let worker = app.clone();
    let changed = tokio::task::spawn_blocking(move || worker.hud_key.change(&key)).await;
    changed.map_err(|_| Failure::broken("Could not change the HUD key", "Windows did not answer"))??;
    app.update(|_| ());
    let (key, problem) = app.hud_key.state();
    Ok(Json(json!({"key": key, "problem": problem})))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn default() -> Value {
        load(Path::new("nowhere")).0
    }

    #[test]
    fn one_bad_hud_leaves_the_others_alone() {
        let folder = settings::test_folder();
        let hud = |id: &str, width: i64| json!({"id": id, "name": id, "width": width, "height": 100, "buttons": []});
        let file = json!({"version": 1, "huds": [hud("one", 200), hud("bad", 1), hud("two", 300), hud("one", 400)]});
        settings::write(&path(&folder), &file).unwrap();
        let (huds, all) = load(&folder);
        let ids = |data: &Value| list(data).iter().map(|hud| hud["id"].as_str().unwrap().to_owned()).collect::<Vec<_>>();
        assert_eq!((ids(&huds), all), (vec!["one".into(), "two".into()], false));
        assert_eq!(settings::read(&folder.join("huds.damaged.json")), Ok(Some(file)), "nothing is lost");
        assert_eq!(load(&folder), (huds, true), "told once");

        settings::write(&path(&folder), &json!({"version": 1, "huds": [hud("bad", 1)]})).unwrap();
        assert_eq!(load(&folder), (default(), false));
        std::fs::remove_dir_all(folder).unwrap();
    }

    /// Made-up HUD files, good and bad, with what the Python app's validate_huds() answered.
    #[test]
    fn same_answers_as_the_python_app() {
        let data: Value = serde_json::from_str(include_str!("../tests/data/controls.json")).unwrap();
        let cases = data["hudCases"].as_array().unwrap();
        assert!(cases.len() > 40);
        for case in cases {
            let answer = match validate_huds(&case["input"]) {
                Ok(cleaned) => json!({"ok": cleaned}),
                Err(problem) => json!({"error": problem}),
            };
            assert_eq!(answer, case["answer"], "{}", case["name"]);
        }
        // The default HUD is no longer the Python app's (2.5.0): huds.test.mjs checks it.
    }

    #[test]
    fn the_default_hud_is_hidden_until_shown() {
        let data = default();
        assert!(shown(&data).is_empty());
        let data = with(&data, "hud-flight", |hud| hud["shown"] = true.into()).unwrap();
        let data = with_place(&data, "hud-flight", (-5, 30)).unwrap();
        assert_eq!(shown(&data), [HudWindow { id: "hud-flight".into(), size: (560, 84), place: Some((-5, 30)) }]);
        assert!(with(&data, "nope", |_| {}).is_err());
    }

    #[test]
    fn a_hud_never_placed_takes_the_place_given_when_shown() {
        let place = |data: &Value| (data["huds"][0]["x"].clone(), data["huds"][0]["y"].clone());
        let none = with_shown(&default(), "hud-flight", true, (&Value::Null, &Value::Null)).unwrap();
        assert_eq!((place(&none), &none["huds"][0]["shown"]), ((Value::Null, Value::Null), &json!(true)));
        let placed = with_shown(&default(), "hud-flight", true, (&json!(40), &json!(-60))).unwrap();
        assert_eq!(place(&placed), (json!(40), json!(-60)));
        let again = with_shown(&placed, "hud-flight", true, (&json!(1), &json!(2))).unwrap();
        assert_eq!(place(&again), (json!(40), json!(-60)), "only MOVE HUDS moves it then");
        assert!(with_shown(&default(), "hud-flight", true, (&json!("here"), &json!(2))).is_err());
    }

    #[test]
    fn only_move_huds_moves_them() {
        let here = with_place(&default(), "hud-flight", (10, 20)).unwrap();
        let mut sent = default();
        let mut other = sent["huds"][0].clone();
        other["id"] = "hud-new".into();
        other["x"] = 7.into();
        sent["huds"].as_array_mut().unwrap().push(other);
        let kept = keep_places(&here, sent);
        assert_eq!((&kept["huds"][0]["x"], &kept["huds"][0]["y"]), (&json!(10), &json!(20)));
        assert_eq!(kept["huds"][1]["x"], 7);
        assert_eq!(keep_places(&here, json!([1])), json!([1]));
    }

    #[test]
    fn a_hud_file_comes_back_hidden_with_new_identifiers() {
        let folder = settings::test_folder();
        let data = with_place(&default(), "hud-flight", (10, 20)).unwrap();
        let mut file = pack(&folder, &data["huds"][0]).unwrap();
        assert!(file["hud"]["x"].is_null());
        file["hud"]["shown"] = true.into();
        let hud = read_pack(&folder, &file).unwrap();
        assert!(hud["shown"] == false && hud["id"] != "hud-flight");
        let both = add(&data, hud.clone()).unwrap();
        assert_eq!(list(&both).len(), 2);
        let full = json!({"huds": vec![hud.clone(); MAX_HUDS]});
        assert!(add(&full, hud).is_err());
        for bad in [json!(null), json!({"format": "x"}), json!({"format": PACK_FORMAT, "version": 2})] {
            assert!(read_pack(&folder, &bad).is_err(), "{bad}");
        }
    }
}
