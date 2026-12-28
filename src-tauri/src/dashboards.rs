//! The player's own dashboards: their file (`dashboards.json`), their checks and their routes.
//!
//! A dashboard is laid out like a HUD: one page of the 48×27 grid that only shows (displays, cards, decorations, never a
//! key), with the instruments made for it, something behind them, and the theme worn while it is shown. None is shown
//! until the player picks one: the DASHBOARD tab then keeps the layouts of `settings.rs`.

use std::path::{Path, PathBuf};

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use serde_json::{Map, Value, json};

use crate::{
    app_log::say,
    cockpit::buttons,
    controls::{valid_id, validate_with},
    packs, preferences,
    server::{Body, Failure, Shared},
    settings,
};

const FILE: &str = "dashboards.json";
/// Same as DASHBOARD_PACK_FORMAT in dashboards.ts.
const PACK_FORMAT: &str = "citizen-telemetry-free-dashboard";
/// Same as MAX_DASHBOARDS in dashboards.ts.
const MAX_DASHBOARDS: usize = 16;
const VIEWS: [&str; 2] = ["ship", "foot"];

/// The instruments of a dashboard, beside the cards of the cockpit (INSTRUMENTS in dashboards.ts; a test compares them).
pub const INSTRUMENTS: [&str; 34] = [
    "dash-jet-screen", "dash-jet-lamps", "dash-jet-ufc", "dash-jet-advisory", "dash-jet-ifei",
    "dash-sc-screen", "dash-sc-disc", "dash-sc-core", "dash-sc-gauge", "dash-sc-tape", "dash-sc-lamps", "dash-sc-keys",
    "dash-place", "dash-heading", "dash-speed", "dash-ground", "dash-tactical", "dash-ring", "dash-sides", "dash-guns", "dash-g",
    "dash-warnings", "dash-energy", "dash-route", "dash-mission", "dash-vitals", "dash-air", "dash-body", "dash-title", "dash-vsi",
    "dash-money", "dash-clock", "dash-numbers", "dash-strip",
];
/// The pages of a screen, and the numbers of the row of numbers.
const PAGES: [&str; 9] = ["FLT", "WPN", "DEF", "FUEL", "SYS", "NAV", "LDG", "MSN", "PLT"];
const NUMBERS: [&str; 9] = ["SPEED", "GROUND", "G-FORCE", "BOOST", "HYDROGEN", "QUANTUM", "SHIELDS", "HULL", "HEART"];
/// What may turn a screen to another page by itself (RULES in mfd/follow.svelte.ts).
const MOMENTS: [&str; 4] = ["fire", "fault", "jump", "land"];

const BACKS: [&str; 6] = ["planet", "photo", "map", "stars", "plain", "metal"];
const SHADES: [&str; 3] = ["none", "left", "bottom"];
const MAX_WORLD: usize = 30;

type Checked<T = Value> = Result<T, String>;
type Answer = Result<Json<Value>, Failure>;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/dashboards", get(get_dashboards).post(save_dashboards))
        .route("/api/dashboards/shown", post(show_dashboard))
        .route("/api/dashboards/export", post(export_dashboard))
        .route("/api/dashboards/import", post(import_dashboard))
        .route("/api/dashboards/show", post(show_file))
}

// --- checks -----------------------------------------------------------------------------------------------

fn one_of(value: &Value, choices: &[&str], problem: &str) -> Checked<String> {
    value.as_str().filter(|text| choices.contains(text)).map(str::to_owned).ok_or_else(|| problem.into())
}

/// The names of a list, each once, in the order given.
fn some_of(value: &Value, choices: &[&str], problem: &str) -> Checked<Vec<String>> {
    let mut found: Vec<String> = Vec::new();
    for one in value.as_array().ok_or(problem)? {
        let name = one_of(one, choices, problem)?;
        if !found.contains(&name) {
            found.push(name);
        }
    }
    Ok(found)
}

fn number(value: &Value, low: f64, high: f64, what: &str) -> Checked<f64> {
    let found = value.as_f64().filter(|value| (low..=high).contains(value));
    found.ok_or_else(|| format!("The background's {what} must be between {low} and {high}."))
}

/// What is behind the instruments. The planet keeps its place while another background is chosen.
fn validate_back(back: &Value) -> Checked {
    let kind = one_of(&back["kind"], &BACKS, "This background is not supported.")?;
    let or = |name: &str, default: Value| if back[name].is_null() { default } else { back[name].clone() };
    let world = back["world"].as_str().map(str::trim).filter(|name| !name.is_empty());
    if world.is_some_and(|name| name.chars().count() > MAX_WORLD || !name.chars().all(|c| c.is_ascii_alphanumeric() || " -".contains(c))) {
        return Err("This planet is not supported.".into());
    }
    let light = or("light", json!([-0.55, -0.62, 0.5]));
    let light = light.as_array().filter(|light| light.len() == 3).ok_or("The background's light is invalid.")?;
    let light = light.iter().map(|part| number(part, -1.0, 1.0, "light")).collect::<Checked<Vec<_>>>()?;
    Ok(json!({
        "kind": kind,
        "world": world,
        "size": number(&or("size", 1150.into()), 300.0, 2400.0, "size")?,
        "x": number(&or("x", 70.into()), -20.0, 120.0, "place")?,
        "y": number(&or("y", 70.into()), -20.0, 190.0, "place")?,
        "light": light,
        "shade": one_of(&or("shade", "none".into()), &SHADES, "This background is not supported.")?,
    }))
}

/// The choices of one instrument, those it has: nothing is written for the others.
fn validate_piece(piece: &Value) -> Checked<Option<Value>> {
    let Some(given) = piece.as_object() else {
        return if piece.is_null() { Ok(None) } else { Err("An instrument's choices are invalid.".into()) };
    };
    let problem = "An instrument's choice is not supported.";
    let mut kept = Map::new();
    for (name, value) in given.iter().filter(|(_, value)| !value.is_null()) {
        let value: Value = match name.as_str() {
            "page" => one_of(value, &PAGES, problem)?.into(),
            "side" => one_of(value, &["left", "right"], problem)?.into(),
            "glass" => value.as_bool().ok_or(problem)?.into(),
            "numbers" => some_of(value, &NUMBERS, problem)?.into(),
            _ => continue,
        };
        kept.insert(name.clone(), value);
    }
    Ok(if kept.is_empty() { None } else { Some(kept.into()) })
}

fn validate_auto(auto: &Value) -> Checked {
    if auto.is_null() {
        return Ok(json!({"on": false, "not": []}));
    }
    let on = auto["on"].as_bool().ok_or("The screens' option must be on or off.")?;
    let not = if auto["not"].is_null() { Vec::new() } else { some_of(&auto["not"], &MOMENTS, "This moment is not supported.")? };
    Ok(json!({"on": on, "not": not}))
}

/// One of the app's themes or of the player's; null keeps the app's own.
fn validate_theme(theme: &Value) -> Checked {
    let known = |name: &&str| preferences::THEMES.contains(name) || (name.starts_with("theme-") && valid_id(name));
    match theme {
        Value::Null => Ok(Value::Null),
        theme => theme.as_str().filter(known).map(Value::from).ok_or_else(|| "This theme is not supported.".into()),
    }
}

pub fn validate_dashboard(dashboard: &Value) -> Checked {
    let given = dashboard["buttons"].as_array().ok_or("A dashboard is invalid.")?;
    // The widgets go through the cockpit's own checks, as one panel on the fine grid.
    let panel = json!({"id": dashboard["id"], "title": dashboard["name"], "grid": "48x27", "theme": "clear", "buttons": given});
    let mut panel = validate_with(&json!({"panels": [panel]}), &INSTRUMENTS)?["panels"][0].take();
    for (button, given) in buttons(&mut panel).zip(given) {
        if !matches!(button["type"].as_str(), Some("display" | "card" | "decor")) {
            return Err("A dashboard only shows values: displays, cards and decorations.".into());
        }
        if button["pos"]["page"] != 0 {
            return Err("Every widget needs a place on the dashboard.".into());
        }
        button["actions"] = json!([]); // it never presses: cards keep no zones
        if button["card"].as_str().is_some_and(|card| INSTRUMENTS.contains(&card))
            && let Some(piece) = validate_piece(&given["piece"])?
        {
            button["piece"] = piece;
        }
    }
    Ok(json!({
        "id": panel["id"],
        "name": panel["title"],
        "view": one_of(&dashboard["view"], &VIEWS, "Say whether it is for a ship or on foot.")?,
        "theme": validate_theme(&dashboard["theme"])?,
        "back": validate_back(&dashboard["back"])?,
        "auto": validate_auto(&dashboard["auto"])?,
        "buttons": panel["buttons"],
    }))
}

fn validate_all(data: &Value) -> Checked {
    let given = data["dashboards"].as_array().ok_or("The dashboards are invalid.")?;
    if given.len() > MAX_DASHBOARDS {
        return Err(format!("At most {MAX_DASHBOARDS} dashboards are allowed: delete one first."));
    }
    let dashboards: Vec<Value> = given.iter().map(validate_dashboard).collect::<Result<_, _>>()?;
    let ids: Vec<&Value> = dashboards.iter().map(|one| &one["id"]).collect();
    if ids.iter().enumerate().any(|(index, id)| ids[..index].contains(id)) {
        return Err("Two dashboards share the same identifier.".into());
    }
    let shown = VIEWS.map(|view| {
        let id = &data["shown"][view];
        (view.to_owned(), if dashboards.iter().any(|one| one["id"] == *id && one["view"] == view) { id.clone() } else { Value::Null })
    });
    Ok(json!({"version": 1, "shown": Map::from_iter(shown), "dashboards": dashboards}))
}

// --- the file -----------------------------------------------------------------------------------------------

fn path(folder: &Path) -> PathBuf {
    folder.join(FILE)
}

fn list(data: &Value) -> &[Value] {
    data["dashboards"].as_array().map_or(&[], Vec::as_slice)
}

fn none() -> Value {
    json!({"version": 1, "shown": {"ship": null, "foot": null}, "dashboards": []})
}

/// The saved ones. One that can no longer be read does not take the others away: the file as it was is kept beside.
fn load(folder: &Path) -> Value {
    let saved = match settings::read(&path(folder)) {
        Ok(None) => return none(),
        Ok(Some(saved)) => saved,
        Err(problem) => {
            say!("Could not read the dashboards: {problem}");
            return none();
        }
    };
    let problem = match validate_all(&saved) {
        Ok(all) => return all,
        Err(problem) => problem,
    };
    say!("Some dashboards could not be read: {problem}");
    settings::set_aside(&path(folder));
    let mut kept = none();
    let mut dashboards: Vec<Value> = Vec::new();
    for one in list(&saved) {
        dashboards.push(one.clone());
        match validate_all(&json!({"shown": saved["shown"], "dashboards": dashboards})) {
            Ok(checked) => kept = checked,
            Err(_) => drop(dashboards.pop()),
        }
    }
    if let Err(Failure(_, problem)) = write(folder, &kept) {
        say!("{problem}");
    }
    kept
}

fn write(folder: &Path, all: &Value) -> Result<(), Failure> {
    settings::write(&path(folder), all).map_err(|problem| Failure::broken("Could not save the dashboards", problem))
}

// --- files to share -------------------------------------------------------------------------------------------

/// A theme of the player's own stays with them: another PC does not have it.
fn keep_own_theme(dashboard: &mut Value) {
    if dashboard["theme"].as_str().is_some_and(|theme| !preferences::THEMES.contains(&theme)) {
        dashboard["theme"] = Value::Null;
    }
}

/// A clean copy of one in the gallery's shape (`gallery.rs`): a page of the fine grid, and what makes it a dashboard in
/// `dash`. That its screens change by themselves is the player's choice: it is not shared.
pub fn shared(shape: &Value) -> Checked {
    let dash = &shape["dash"];
    let mut one = validate_dashboard(&json!({
        "id": shape["id"], "name": shape["title"], "buttons": shape["buttons"], "view": dash["view"], "theme": dash["theme"], "back": dash["back"]
    }))?;
    keep_own_theme(&mut one);
    Ok(json!({
        "id": one["id"], "title": one["name"], "grid": "48x27", "theme": "clear", "pageShow": [], "buttons": one["buttons"],
        "dash": {"view": one["view"], "theme": one["theme"], "back": one["back"]}
    }))
}

fn pack(folder: &Path, dashboard: &Value) -> Result<Value, Failure> {
    let mut dashboard = validate_dashboard(dashboard)?;
    if dashboard["buttons"] == json!([]) {
        return Err("This dashboard is empty: add instruments before exporting it.".into());
    }
    keep_own_theme(&mut dashboard);
    let pictures = packs::pack_pictures(folder, buttons(&mut dashboard));
    Ok(json!({"format": PACK_FORMAT, "version": 1, "name": dashboard["name"], "dashboard": dashboard, "pictures": pictures}))
}

/// The dashboard of a file, with identifiers of its own and its pictures stored here.
fn read_pack(folder: &Path, pack: &Value) -> Result<Value, Failure> {
    if pack["format"] != PACK_FORMAT {
        return Err("This file is not a Citizen Telemetry dashboard.".into());
    }
    if pack["version"].as_i64() != Some(1) {
        return Err("This dashboard was made by a newer version of Citizen Telemetry.".into());
    }
    if pack.get("pictures").is_some_and(|pictures| !pictures.is_object()) {
        return Err("This file is damaged.".into());
    }
    // The whole dashboard is checked before any picture is stored.
    let mut dashboard = validate_dashboard(&pack["dashboard"])?;
    if dashboard["buttons"] == json!([]) {
        return Err("This dashboard file is empty.".into());
    }
    packs::store_pictures(folder, &pack["pictures"], buttons(&mut dashboard))?;
    dashboard["id"] = packs::new_id("dash").into();
    buttons(&mut dashboard).for_each(|button| button["id"] = packs::new_id("button").into());
    Ok(dashboard)
}

// --- routes ------------------------------------------------------------------------------------------------------

pub async fn get_dashboards(State(app): State<Shared>) -> Json<Value> {
    let _one = app.writing();
    Json(load(&app.folder))
}

/// A change to the file; answers with all of them.
fn change(app: &Shared, headers: &HeaderMap, change: impl FnOnce(Value) -> Result<Value, Failure>) -> Answer {
    let all = {
        let _one = app.writing();
        let all = validate_all(&change(load(&app.folder))?)?;
        write(&app.folder, &all)?;
        all
    };
    app.bump("dashboards", headers);
    Ok(Json(all))
}

/// The whole list: new, edited, duplicated, deleted ones.
async fn save_dashboards(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    change(&app, &headers, move |_| Ok(body))
}

/// `{view, id}`: the one the DASHBOARD tab shows in a ship or on foot; null: the app's own.
async fn show_dashboard(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let view = one_of(&body["view"], &VIEWS, "Unknown dashboard view.")?;
    change(&app, &headers, move |mut all| {
        let id = &body["id"];
        if !id.is_null() && !list(&all).iter().any(|one| one["id"] == *id && one["view"] == view.as_str()) {
            return Err(no_such_dashboard());
        }
        all["shown"][&view] = id.clone();
        Ok(all)
    })
}

fn no_such_dashboard() -> Failure {
    Failure(StatusCode::NOT_FOUND, "There is no such dashboard.".into())
}

async fn export_dashboard(State(app): State<Shared>, Body(body): Body) -> Answer {
    let all = {
        let _one = app.writing();
        load(&app.folder)
    };
    let dashboard = list(&all).iter().find(|one| one["id"] == body["id"]).ok_or_else(no_such_dashboard)?;
    let pack = pack(&app.folder, dashboard)?;
    let file = packs::export(&app, "dashboards", pack["name"].as_str().unwrap_or_default(), &pack)?;
    Ok(Json(json!({"file": file})))
}

/// Answers with the list and the identifier of the new one.
async fn import_dashboard(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let dashboard = read_pack(&app.folder, &body["pack"])?;
    let id = dashboard["id"].clone();
    let Json(mut all) = change(&app, &headers, move |mut all| {
        if let Some(dashboards) = all["dashboards"].as_array_mut() {
            dashboards.push(dashboard);
        }
        Ok(all)
    })?;
    all["added"] = id;
    Ok(Json(all))
}

async fn show_file(State(app): State<Shared>) -> Answer {
    packs::show(&app, "dashboards", "Export a dashboard first.")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn widget(id: &str, card: &str, x: i64) -> Value {
        json!({"id": id, "label": "ONE", "type": "card", "card": card, "pos": {"page": 0, "x": x, "y": 0, "w": 8, "h": 8}})
    }

    fn dashboard(id: &str, buttons: Vec<Value>) -> Value {
        json!({"id": id, "name": "MY DASHBOARD", "view": "ship", "theme": "explorer", "back": {"kind": "metal"}, "buttons": buttons})
    }

    #[test]
    fn an_instrument_keeps_its_known_choices_only() {
        let mut screen = widget("a", "dash-sc-screen", 0);
        screen["piece"] = json!({"page": "NAV", "tone": "red", "glass": null, "key": "KeyG"});
        screen["actions"] = json!([{"id": "gear", "key": {"code": "KeyN"}}]);
        let mut fuel = widget("b", "fuel", 8);
        fuel["piece"] = json!({"page": "NAV"});
        let checked = validate_dashboard(&dashboard("one", vec![screen.clone(), fuel])).unwrap();
        assert_eq!(checked["buttons"][0]["piece"], json!({"page": "NAV"}), "a screen has no colour of its own");
        assert_eq!(checked["buttons"][0]["actions"], json!([]), "a dashboard never presses");
        assert!(checked["buttons"][1].get("piece").is_none(), "a card of the cockpit has none");
        assert_eq!((&checked["auto"], &checked["back"]["kind"]), (&json!({"on": false, "not": []}), &json!("metal")));
        assert_eq!(validate_dashboard(&checked), Ok(checked.clone()), "read back as it was written");
        for (name, value) in [("page", json!("XXX")), ("numbers", json!(["SPEED", "NAME"])), ("glass", json!("yes"))] {
            screen["piece"] = json!({name: value});
            assert!(validate_dashboard(&dashboard("one", vec![screen.clone()])).is_err(), "{name}");
        }
    }

    #[test]
    fn a_dashboard_only_shows() {
        let key = json!({"id": "a", "label": "GEAR", "type": "button", "key": {"code": "KeyN"}, "pos": {"page": 0, "x": 0, "y": 0, "w": 4, "h": 4}});
        assert!(validate_dashboard(&dashboard("one", vec![key])).is_err());
        let two = vec![widget("a", "dash-speed", 0), widget("b", "dash-ground", 4)];
        assert!(validate_dashboard(&dashboard("one", two)).is_err(), "they overlap");
        for (name, bad) in [("view", json!("bed")), ("theme", json!("pink")), ("theme", json!("theme-../x")), ("back", json!({"kind": "url(x)"}))] {
            let mut one = dashboard("one", vec![]);
            one[name] = bad;
            assert!(validate_dashboard(&one).is_err(), "{name}");
        }
        for bad in [json!({"kind": "planet", "size": 9000}), json!({"kind": "planet", "world": "<b>"}), json!({"kind": "planet", "light": [0, 0]})] {
            assert!(validate_back(&bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_cockpit_and_a_hud_have_no_instrument_of_a_dashboard() {
        let panel = json!({"id": "p", "title": "P", "grid": "48x27", "buttons": [widget("a", "dash-speed", 0)]});
        assert!(crate::controls::validate_controls(&json!({"panels": [panel]})).is_err());
    }

    #[test]
    fn the_one_shown_is_one_of_its_view() {
        let foot = |id: &str| {
            let mut one = dashboard(id, vec![]);
            one["view"] = "foot".into();
            one
        };
        let all = json!({"shown": {"ship": "one", "foot": "one"}, "dashboards": [dashboard("one", vec![]), foot("two")]});
        assert_eq!(validate_all(&all).unwrap()["shown"], json!({"ship": "one", "foot": null}));
        assert!(validate_all(&json!({"dashboards": [foot("one"), foot("one")]})).is_err());
        assert!(validate_all(&json!({"dashboards": vec![foot("one"); MAX_DASHBOARDS + 1]})).is_err());
    }

    #[test]
    fn one_bad_dashboard_leaves_the_others_alone() {
        let folder = settings::test_folder();
        assert_eq!(load(&folder), none());
        let mut bad = dashboard("bad", vec![]);
        bad["view"] = Value::Null;
        let file = json!({"version": 1, "shown": {"ship": "two"}, "dashboards": [dashboard("one", vec![]), bad, dashboard("two", vec![])]});
        settings::write(&path(&folder), &file).unwrap();
        let all = load(&folder);
        assert_eq!((list(&all).len(), &all["shown"]["ship"]), (2, &json!("two")));
        assert_eq!(settings::read(&folder.join("dashboards.damaged.json")), Ok(Some(file)), "nothing is lost");
        assert_eq!(load(&folder), all);
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_dashboard_file_comes_back_with_new_identifiers() {
        let folder = settings::test_folder();
        let mut mine = dashboard("one", vec![widget("a", "dash-speed", 0)]);
        mine["theme"] = "theme-1".into();
        let file = pack(&folder, &mine).unwrap();
        assert!(file["dashboard"]["theme"].is_null(), "a theme of the player's own is not in the file");
        let read = read_pack(&folder, &file).unwrap();
        assert!(read["id"] != "one" && read["buttons"][0]["id"] != "a" && read["buttons"][0]["card"] == "dash-speed");
        assert!(pack(&folder, &dashboard("one", vec![])).is_err());
        for bad in [json!(null), json!({"format": "x"}), json!({"format": PACK_FORMAT, "version": 2})] {
            assert!(read_pack(&folder, &bad).is_err(), "{bad}");
        }
    }
}
