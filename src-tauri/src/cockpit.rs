//! The cockpit's files and routes: its panels (one profile for every ship, and one per ship that has its
//! own), the player's widget templates, and the files to share panels and templates.

use std::{collections::HashMap, path::Path};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
};
use serde_json::{Map, Value, json};

use crate::{
    controls::{default_controls, valid_id, validate_button, validate_controls},
    packs,
    phone::FromPhone,
    server::{Body, Failure, Shared},
    settings,
};

const PROFILES_VERSION: i64 = 2;
pub const DEFAULT_PROFILE: &str = "default";
const MAX_SHIPS: usize = 64;
const MAX_TEMPLATES: usize = 100;
const MAX_TEMPLATE_NAME: usize = 40;
/// A template's size is in cells of the 8×5 grid.
const TEMPLATE_CELLS: (f64, f64) = (8.0, 5.0);
const TEMPLATES_FORMAT: &str = "citizen-telemetry-cockpit-templates";
/// Same as PANEL_PACK_FORMAT in cockpit.ts.
const PANEL_FORMAT: &str = "citizen-telemetry-cockpit-panel";

type Answer = Result<Json<Value>, Failure>;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/controls", get(get_controls).post(save_controls))
        .route("/api/templates", get(get_templates).post(save_templates))
        .route("/api/templates/export", post(export_templates))
        .route("/api/templates/import", post(import_templates))
        .route("/api/panels/export", post(export_panel))
        .route("/api/panels/import", post(import_panel))
        .route("/api/panels/show", post(show_panel_file))
}

// --- one profile per ship ---------------------------------------------------------------------------------

/// A ship's profile name: "DRAK_Marauder_200000304238" → "drak_marauder".
pub fn ship_key(class_name: &str) -> Option<String> {
    let mut key = class_name.trim().to_lowercase();
    while let Some((start, number)) = key.rsplit_once('_')
        && !number.is_empty()
        && number.bytes().all(|byte| byte.is_ascii_digit())
    {
        key.truncate(start.len());
    }
    let plain = |byte: u8| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_';
    ((1..=80).contains(&key.len()) && key.bytes().all(plain)).then_some(key)
}

fn is_ship(name: &str) -> bool {
    name != DEFAULT_PROFILE && ship_key(name).as_deref() == Some(name)
}

/// {version, default, ships}; a version 1 file is one profile, which becomes the default.
fn validate_profiles(data: &Value) -> Result<Value, String> {
    if data["version"].as_i64() != Some(PROFILES_VERSION) {
        return Ok(json!({"version": PROFILES_VERSION, "default": validate_controls(data)?, "ships": {}}));
    }
    let none = Value::Object(Map::new());
    let ships = data.get("ships").unwrap_or(&none).as_object().ok_or("Ship profiles are invalid.")?;
    if ships.len() > MAX_SHIPS {
        return Err(format!("At most {MAX_SHIPS} ship profiles are allowed."));
    }
    let mut cleaned = Map::new();
    for (ship, profile) in ships {
        if !is_ship(ship) {
            return Err("A ship profile has an invalid name.".into());
        }
        cleaned.insert(ship.clone(), validate_controls(profile)?);
    }
    Ok(json!({"version": PROFILES_VERSION, "default": validate_controls(&data["default"])?, "ships": cleaned}))
}

fn load_profiles(folder: &Path) -> Result<Value, Failure> {
    let saved = settings::read(&folder.join("controls.json"));
    let profiles = saved.and_then(|saved| validate_profiles(&saved.unwrap_or_else(default_controls)));
    profiles.map_err(|problem| Failure::broken("Could not load controls", problem))
}

fn profile<'a>(profiles: &'a Value, name: &str) -> Option<&'a Value> {
    if name == DEFAULT_PROFILE { Some(&profiles["default"]) } else { profiles["ships"].get(name) }
}

fn active<'a>(profiles: &Value, ship: Option<&'a str>) -> &'a str {
    ship.filter(|ship| profiles["ships"].get(ship).is_some()).unwrap_or(DEFAULT_PROFILE)
}

/// The profile this ship uses.
pub fn active_profile(folder: &Path, ship: &str) -> String {
    load_profiles(folder).map_or(DEFAULT_PROFILE, |profiles| active(&profiles, Some(ship))).to_owned()
}

/// The profile in use now, and its panels.
pub fn in_use(app: &Shared) -> Result<(String, Value), Failure> {
    let mut profiles = load_profiles(&app.folder)?;
    let ship = app.ship();
    let name = active(&profiles, ship.as_deref()).to_owned();
    let controls = if name == DEFAULT_PROFILE { profiles["default"].take() } else { profiles["ships"][&name].take() };
    Ok((name, controls))
}

/// Every profile with one changed; null deletes a ship's.
fn with_profile(mut profiles: Value, name: &str, controls: &Value) -> Result<Value, String> {
    if name == DEFAULT_PROFILE {
        if controls.is_null() {
            return Err("The profile for all ships cannot be deleted.".into());
        }
        profiles["default"] = validate_controls(controls)?;
        return Ok(profiles);
    }
    if !is_ship(name) {
        return Err("Profile name is invalid.".into());
    }
    let ships = profiles["ships"].as_object_mut().ok_or("Ship profiles are invalid.")?;
    if controls.is_null() {
        ships.remove(name);
    } else if !ships.contains_key(name) && ships.len() >= MAX_SHIPS {
        return Err(format!("At most {MAX_SHIPS} ship profiles are allowed."));
    } else {
        ships.insert(name.into(), validate_controls(controls)?);
    }
    Ok(profiles)
}

fn view(profiles: &Value, name: &str, ship: Option<&str>) -> Json<Value> {
    let ships: Vec<_> = profiles["ships"].as_object().into_iter().flat_map(Map::keys).collect();
    Json(json!({
        "controls": profile(profiles, name),
        "profile": name,
        "active": active(profiles, ship),
        "ship": ship,
        "ships": ships,
    }))
}

/// A phone always gets the profile in use; only the PC's editor picks another one.
pub async fn get_controls(
    State(app): State<Shared>,
    phone: FromPhone,
    Query(query): Query<HashMap<String, String>>,
) -> Answer {
    let profiles = load_profiles(&app.folder)?;
    let ship = app.ship();
    let wanted = query.get("profile").filter(|name| phone.is_none() && !name.is_empty());
    let name = wanted.map_or_else(|| active(&profiles, ship.as_deref()), String::as_str);
    if profile(&profiles, name).is_none() {
        return Err(Failure(StatusCode::NOT_FOUND, "This ship has no profile.".into()));
    }
    Ok(view(&profiles, name, ship.as_deref()))
}

async fn save_controls(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Answer {
    let controls = body.get("controls").ok_or("Controls payload is invalid.")?;
    let default = DEFAULT_PROFILE.into();
    let name = body.get("profile").unwrap_or(&default).as_str().ok_or("Profile name is invalid.")?;
    let profiles = {
        let _writing = app.writing();
        let profiles = with_profile(load_profiles(&app.folder)?, name, controls)?;
        settings::write(&app.folder.join("controls.json"), &profiles)
            .map_err(|problem| Failure::broken("Could not save controls", problem))?;
        profiles
    };
    let ship = app.ship();
    let in_use = active(&profiles, ship.as_deref());
    app.use_profile(in_use);
    app.bump("controls", &headers);
    let shown = if profile(&profiles, name).is_some() { name } else { in_use };
    Ok(view(&profiles, shown, ship.as_deref()))
}

// --- panel files ----------------------------------------------------------------------------------------------

/// A clean copy of one panel.
pub fn one_panel(panel: &Value) -> Result<Value, String> {
    if !panel.is_object() {
        return Err("This panel is damaged.".into());
    }
    Ok(validate_controls(&json!({"panels": [panel]}))?["panels"][0].take())
}

/// The widgets of a panel or a HUD.
pub fn buttons(panel: &mut Value) -> impl Iterator<Item = &mut Value> {
    panel["buttons"].as_array_mut().into_iter().flatten()
}

fn panel_pack(folder: &Path, panel: &Value) -> Result<Value, Failure> {
    let mut panel = one_panel(panel)?;
    if panel["buttons"] == json!([]) {
        return Err("This panel is empty: add widgets before exporting it.".into());
    }
    let pictures = packs::pack_pictures(folder, buttons(&mut panel));
    Ok(json!({"format": PANEL_FORMAT, "version": 1, "name": panel["title"], "panel": panel, "pictures": pictures}))
}

/// The panel of a file, with identifiers of its own and its pictures stored here.
fn read_panel_pack(folder: &Path, pack: &Value) -> Result<Value, Failure> {
    if pack["format"] != PANEL_FORMAT {
        return Err("This file is not a Citizen Telemetry panel.".into());
    }
    if pack["version"].as_i64() != Some(1) {
        return Err("This panel was made by a newer version of Citizen Telemetry.".into());
    }
    if pack.get("pictures").is_some_and(|pictures| !pictures.is_object()) {
        return Err("This panel file is damaged.".into());
    }
    // The whole panel is checked before any picture is stored.
    let mut panel = one_panel(&pack["panel"])?;
    if panel["buttons"] == json!([]) {
        return Err("This panel file is empty.".into());
    }
    packs::store_pictures(folder, &pack["pictures"], buttons(&mut panel))?;
    panel["id"] = packs::new_id("panel").into();
    buttons(&mut panel).for_each(|button| button["id"] = packs::new_id("button").into());
    Ok(panel)
}

/// The panel as shown in the editor, saved or not.
async fn export_panel(State(app): State<Shared>, Body(body): Body) -> Answer {
    let pack = panel_pack(&app.folder, &body["panel"])?;
    let file = packs::export(&app, "panels", pack["name"].as_str().unwrap_or_default(), &pack)?;
    Ok(Json(json!({"file": file})))
}

/// The editor adds the panel; DONE saves it.
async fn import_panel(State(app): State<Shared>, Body(body): Body) -> Answer {
    Ok(Json(json!({"panel": read_panel_pack(&app.folder, &body["pack"])?})))
}

async fn show_panel_file(State(app): State<Shared>) -> Answer {
    packs::show(&app, "panels", "Export the panel first.")
}

// --- SAVE AS TEMPLATE -------------------------------------------------------------------------------------------

pub fn validate_template(template: &Value) -> Result<Value, String> {
    if !template.is_object() {
        return Err("A template is invalid.".into());
    }
    let id = template["id"].as_str().filter(|id| valid_id(id)).ok_or("Template identifier is invalid.")?;
    let name = template["name"].as_str().map(str::trim);
    let name = name.filter(|name| (1..=MAX_TEMPLATE_NAME).contains(&name.chars().count()));
    let name = name.ok_or_else(|| format!("A template name must be 1 to {MAX_TEMPLATE_NAME} characters."))?;
    if !template["size"].is_object() {
        return Err("Template size is invalid.".into());
    }
    // Checked like a widget on a panel; a template has no place, and is never hidden or locked.
    let mut widget = template["widget"].as_object().ok_or("Template widget is invalid.")?.clone();
    widget.insert("id".into(), "template".into());
    widget.insert("pos".into(), Value::Null);
    let mut widget = validate_button(&Value::Object(widget))?;
    widget["hidden"] = false.into();
    widget["locked"] = false.into();
    if let Some(widget) = widget.as_object_mut() {
        widget.remove("id");
        widget.remove("pos");
    }
    let size = |value: &Value, limit: f64, what: &str| {
        let found = value.as_f64().filter(|size| 0.0 < *size && *size <= limit);
        let problem = || format!("Template {what} must be a number above 0 and at most {limit}.");
        found.map(|size| (size * 1000.0).round() / 1000.0).ok_or_else(problem)
    };
    Ok(json!({
        "id": id,
        "name": name,
        "size": {
            "w": size(&template["size"]["w"], TEMPLATE_CELLS.0, "width")?,
            "h": size(&template["size"]["h"], TEMPLATE_CELLS.1, "height")?,
        },
        "widget": widget,
    }))
}

fn validate_templates(templates: &Value) -> Result<Vec<Value>, String> {
    let templates = templates.as_array().ok_or("Templates must be a list.")?;
    if templates.len() > MAX_TEMPLATES {
        return Err(format!("At most {MAX_TEMPLATES} templates can be saved."));
    }
    let cleaned: Vec<Value> = templates.iter().map(validate_template).collect::<Result<_, _>>()?;
    if cleaned.iter().enumerate().any(|(index, template)| cleaned[..index].iter().any(|other| other["id"] == template["id"])) {
        return Err("Two templates share the same identifier.".into());
    }
    Ok(cleaned)
}

fn load_templates(folder: &Path) -> Result<Vec<Value>, Failure> {
    let templates = settings::read(&folder.join("templates.json"))
        .and_then(|data| data.map_or_else(|| Ok(Vec::new()), |data| validate_templates(&data["templates"])));
    templates.map_err(|problem| Failure::broken("Could not load your templates", problem))
}

fn write_templates(folder: &Path, templates: &[Value]) -> Result<(), Failure> {
    settings::write(&folder.join("templates.json"), &json!({"version": 1, "templates": templates}))
        .map_err(|problem| Failure::broken("Could not save your templates", problem))
}

fn templates_pack(folder: &Path, mut templates: Vec<Value>, name: &Value) -> Result<Value, Failure> {
    let name = name.as_str().map(str::trim).filter(|name| (1..=60).contains(&name.chars().count()));
    let name = name.ok_or("A pack name must be 1 to 60 characters.")?;
    if templates.is_empty() {
        return Err("There is no template to export.".into());
    }
    let pictures = packs::pack_pictures(folder, templates.iter_mut().map(|template| &mut template["widget"]));
    Ok(json!({"format": TEMPLATES_FORMAT, "version": 1, "name": name, "templates": templates, "pictures": pictures}))
}

/// The templates of a file, with identifiers of their own.
fn read_templates_pack(folder: &Path, pack: &Value, existing: usize) -> Result<Vec<Value>, Failure> {
    if pack["format"] != TEMPLATES_FORMAT || pack["version"].as_i64() != Some(1) {
        return Err("This file is not a Citizen Telemetry template pack.".into());
    }
    let templates = pack["templates"].as_array().filter(|templates| !templates.is_empty());
    let pictures = pack.get("pictures").is_none_or(Value::is_object);
    let templates = templates.filter(|_| pictures).ok_or("This template pack is empty or damaged.")?;
    if existing + templates.len() > MAX_TEMPLATES {
        return Err(format!("At most {MAX_TEMPLATES} templates can be saved: delete some first.").into());
    }
    let fresh = |template: &Value| {
        let mut template = template.clone();
        if template.is_object() {
            template["id"] = packs::new_id("tpl").into();
        }
        validate_template(&template)
    };
    let mut checked: Vec<Value> = templates.iter().map(fresh).collect::<Result<_, _>>()?;
    packs::store_pictures(folder, &pack["pictures"], checked.iter_mut().map(|template| &mut template["widget"]))?;
    Ok(checked)
}

async fn get_templates(State(app): State<Shared>) -> Answer {
    Ok(Json(json!({"templates": load_templates(&app.folder)?})))
}

async fn save_templates(State(app): State<Shared>, Body(body): Body) -> Answer {
    let templates = validate_templates(&body["templates"])?;
    let _writing = app.writing();
    write_templates(&app.folder, &templates)?;
    Ok(Json(json!({"templates": templates})))
}

/// The templates named in "ids", or all of them.
async fn export_templates(State(app): State<Shared>, Body(body): Body) -> Answer {
    let mut templates = load_templates(&app.folder)?;
    if !body["ids"].is_null() {
        let ids = body["ids"].as_array().ok_or("'ids' must be a list of template identifiers.")?;
        templates.retain(|template| ids.contains(&template["id"]));
    }
    let count = templates.len();
    let pack = templates_pack(&app.folder, templates, body.get("name").unwrap_or(&"My templates".into()))?;
    let file = packs::export(&app, "templates", pack["name"].as_str().unwrap_or_default(), &pack)?;
    Ok(Json(json!({"file": file, "count": count})))
}

async fn import_templates(State(app): State<Shared>, Body(body): Body) -> Answer {
    let _writing = app.writing();
    let mut templates = load_templates(&app.folder)?;
    let added = read_templates_pack(&app.folder, &body["pack"], templates.len())?;
    let count = added.len();
    templates.extend(added);
    write_templates(&app.folder, &templates)?;
    Ok(Json(json!({"templates": templates, "added": count})))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use base64::{Engine, prelude::BASE64_STANDARD};

    use super::*;
    use crate::packs::tests::{PNG, look};

    const IMAGE: &str = "0123456789abcdef0123456789abcdef.png";

    fn cockpit(title: &str) -> Value {
        validate_controls(&json!({"panels": [{"id": "p", "title": title, "buttons": [{"id": "b", "label": "GEAR"}]}]})).unwrap()
    }

    #[test]
    fn ships_are_named_without_their_numbers() {
        for (class_name, key) in [
            ("DRAK_Marauder_200000304238", Some("drak_marauder")),
            (" ANVL_F7A_Mk2_12_34 ", Some("anvl_f7a_mk2")),
            ("aegs_gladius", Some("aegs_gladius")),
            ("_12", None),
            ("", None),
            ("../x", None),
            ("Été", None),
        ] {
            assert_eq!(ship_key(class_name).as_deref(), key, "{class_name}");
        }
        assert!(is_ship("drak_marauder") && !is_ship("default") && !is_ship("drak_marauder_12") && !is_ship("DRAK"));
    }

    #[test]
    fn a_ship_with_its_own_profile_uses_it() {
        let old = validate_profiles(&cockpit("OLD")).unwrap();
        assert_eq!(old["default"]["panels"][0]["title"], "OLD", "a version 1 file becomes the default profile");
        let both = with_profile(old.clone(), "drak_marauder", &cockpit("MINE")).unwrap();
        assert_eq!(validate_profiles(&both).unwrap(), both);
        assert_eq!(active(&both, Some("drak_marauder")), "drak_marauder");
        assert_eq!(active(&both, Some("aegs_gladius")), "default");
        assert_eq!(active(&both, None), "default");
        assert_eq!(with_profile(both, "drak_marauder", &Value::Null).unwrap(), old);
        assert!(with_profile(old.clone(), "default", &Value::Null).is_err());
        assert!(with_profile(old.clone(), "../x", &cockpit("X")).is_err());
        assert!(with_profile(old, "default", &json!({})).is_err());
    }

    #[test]
    fn a_damaged_file_is_reported_and_kept() {
        let folder = settings::test_folder();
        assert_eq!(load_profiles(&folder).unwrap()["default"], default_controls());
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("controls.json"), "{broken").unwrap();
        assert_eq!(load_profiles(&folder).unwrap_err().0, StatusCode::INTERNAL_SERVER_ERROR);
        assert_eq!(active_profile(&folder, "drak_marauder"), "default");
        assert_eq!(fs::read_to_string(folder.join("controls.json")).unwrap(), "{broken");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_panel_file_comes_back_with_new_identifiers() {
        let folder = settings::test_folder();
        let panel = &cockpit("DECK")["panels"][0];
        let mut pack = panel_pack(&folder, panel).unwrap();
        let read = read_panel_pack(&folder, &pack).unwrap();
        assert_eq!((&read["title"], &read["buttons"][0]["label"]), (&json!("DECK"), &json!("GEAR")));
        assert!(read["id"] != panel["id"] && read["buttons"][0]["id"] != panel["buttons"][0]["id"]);
        assert_eq!(one_panel(&read).unwrap(), read);
        // A bad widget: nothing is stored.
        pack["panel"]["buttons"][0]["look"] = look(IMAGE);
        pack["pictures"][IMAGE] = BASE64_STANDARD.encode(PNG).into();
        pack["panel"]["buttons"][0]["press"] = "repeat".into();
        assert!(read_panel_pack(&folder, &pack).is_err() && !folder.exists());
        for bad in [json!(null), json!({"format": "x"}), json!({"format": PANEL_FORMAT, "version": 2})] {
            assert!(read_panel_pack(&folder, &bad).is_err(), "{bad}");
        }
        assert!(panel_pack(&folder, &json!({"id": "p", "title": "EMPTY", "buttons": []})).is_err());
    }

    #[test]
    fn templates_are_kept_and_shared() {
        let folder = settings::test_folder();
        assert_eq!(load_templates(&folder).unwrap(), Vec::<Value>::new());
        let template = json!({
            "id": "t", "name": " Gear ", "size": {"w": 1.33333, "h": 5},
            "widget": {"label": "GEAR", "locked": true, "look": look(IMAGE)},
        });
        let templates = validate_templates(&json!([template])).unwrap();
        assert_eq!((&templates[0]["name"], &templates[0]["size"]), (&json!("Gear"), &json!({"w": 1.333, "h": 5.0})));
        assert!(templates[0]["widget"].get("id").is_none() && templates[0]["widget"]["locked"] == false);
        write_templates(&folder, &templates).unwrap();
        assert_eq!(load_templates(&folder).unwrap(), templates);

        let mut pack = templates_pack(&folder, templates.clone(), &json!("Mine")).unwrap();
        assert!(pack["templates"][0]["widget"]["look"]["idle"]["background"]["image"].is_null(), "no such picture here");
        pack["templates"][0]["widget"]["look"] = look(IMAGE);
        pack["pictures"][IMAGE] = BASE64_STANDARD.encode(PNG).into();
        let added = read_templates_pack(&folder, &pack, 1).unwrap();
        assert_ne!(added[0]["id"], templates[0]["id"]);
        let stored = added[0]["widget"]["look"]["idle"]["background"]["image"].as_str().unwrap();
        assert!(stored != IMAGE && folder.join("images").join(stored).is_file());
        assert!(read_templates_pack(&folder, &pack, MAX_TEMPLATES).is_err(), "too many");
        assert!(templates_pack(&folder, vec![], &json!("Mine")).is_err());
        for (key, value) in [("id", json!("a b")), ("name", json!(" ")), ("size", json!({"w": 9, "h": 1})), ("widget", json!(1))] {
            let mut bad = template.clone();
            bad[key] = value;
            assert!(validate_template(&bad).is_err(), "{key}");
        }
        assert!(validate_templates(&json!([template, template])).is_err(), "same identifier twice");
        fs::remove_dir_all(folder).unwrap();
    }
}
