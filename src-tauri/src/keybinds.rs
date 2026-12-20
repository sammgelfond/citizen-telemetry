//! The player's Star Citizen keys, so a cockpit button can use the one an action has in the game (FROM
//! GAME). Read only: the game saves the keys the player changed in `actionmaps.xml`; its own defaults come
//! from its archive (`p4k`), or from the table below when that cannot be read.

use std::{collections::BTreeMap, collections::HashMap, fs, path::{Path, PathBuf}};

use axum::{
    Json, Router,
    extract::{Query, State},
    routing::get,
};
use serde_json::{Value, json};

use crate::{
    game, p4k,
    server::{Failure, Shared},
};

/// The version of the game the table was checked against.
const TABLE_VERSION: &str = "4.10";
const MAX_FILE: u64 = 2 * 1024 * 1024;
const PROFILE: &str = "user\\client\\0\\Profiles\\default\\actionmaps.xml";
/// How long a long press of the table is held.
const TABLE_HOLD_MS: i64 = 500;

/// (action, label, key, press): the common ship actions.
const DEFAULT_BINDS: &[(&str, &str, &str, &str)] = &[
    ("v_flightready", "Flight ready", "ralt+r", "tap"),
    ("v_toggle_landing_system", "Landing mode / gear", "n", "tap"),
    ("v_vtol_toggle", "VTOL", "k", "tap"),
    ("v_lights", "Lights", "l", "tap"),
    ("v_power_toggle", "Power · all", "u", "tap"),
    ("v_power_toggle_thrusters", "Power · thrusters", "i", "tap"),
    ("v_power_toggle_shields", "Power · shields", "o", "tap"),
    ("v_power_toggle_weapons", "Power · weapons", "p", "tap"),
    ("v_weapon_countermeasure_decoy_launch", "Launch decoy", "h", "tap"),
    ("v_weapon_countermeasure_noise_launch", "Launch noise", "j", "tap"),
    ("v_ifcs_vector_decoupling_toggle", "Decoupled mode", "c", "tap"),
    ("v_toggle_scan_mode", "Scanning mode", "v", "tap"),
    ("v_cycle_industrial_mode", "Industrial modes", "m", "tap"),
    ("v_master_mode_cycle_long", "NAV / SCM mode (long press)", "b", "hold"),
    ("v_atc_request", "Request landing / takeoff", "lalt+n", "tap"),
    ("v_atc_loading_area_request", "Request cargo loading", "ralt+n", "tap"),
    ("v_ifcs_throttle_swap_mode", "Cruise mode", "lalt+c", "tap"),
    ("v_space_brake", "Spacebrake", "x", "tap"),
    ("v_starmap", "Star map", "f2", "tap"),
    ("v_toggle_all_portlocks", "Port locks", "ralt+k", "tap"),
    ("v_light_amplification_toggle", "Night vision", "ralt+l", "tap"),
    ("visor_wipe", "Wipe visor", "lalt+x", "tap"),
    ("v_eject", "Eject", "ralt+y", "tap"),
    ("v_emergency_exit", "Emergency exit", "lshift+u", "tap"),
    ("v_self_destruct", "Self-destruct (long press)", "backspace", "hold"),
    ("v_invoke_ping", "Scan ping", "tab", "tap"),
    ("v_target_hail", "Hail target", "9", "tap"),
    ("v_target_cycle_hostile_fwd", "Cycle hostiles", "5", "tap"),
    ("v_target_cycle_attacker_fwd", "Cycle attackers", "4", "tap"),
    ("v_target_cycle_friendly_fwd", "Cycle friendlies", "6", "tap"),
    ("v_target_cycle_all_fwd", "Cycle all targets", "7", "tap"),
    ("v_target_cycle_in_view_fwd", "Cycle targets in view", "t", "tap"),
    ("v_target_cycle_subitem_fwd", "Cycle sub-targets", "r", "tap"),
    ("v_target_toggle_lock_index_1", "Lock pinned target 1", "1", "tap"),
    ("v_target_toggle_lock_index_2", "Lock pinned target 2", "2", "tap"),
    ("v_target_toggle_lock_index_3", "Lock pinned target 3", "3", "tap"),
    ("v_target_toggle_pin_index_1", "Pin target 1", "lalt+1", "tap"),
    ("v_target_unlock", "Unlock target", "lalt+t", "tap"),
    ("v_target_remove_all_pins", "Remove all pins", "0", "tap"),
    ("v_weapon_gimbals_state_toggle", "Gimbal lock", "g", "tap"),
    ("v_weapon_aim_type_cycle", "Aim mode", "ralt+g", "tap"),
    ("v_weapon_increase_max_missiles", "Arm one more missile", "g", "tap"),
    ("v_weapon_reset_max_missiles", "Reset armed missiles", "lalt+g", "tap"),
    ("v_weapon_countermeasure_decoy_burst_increase", "Decoy burst bigger", "ralt+h", "tap"),
    ("v_weapon_countermeasure_decoy_burst_decrease", "Decoy burst smaller", "lalt+h", "tap"),
    ("v_jettison_volatile_cargo", "Jettison cargo", "lalt+j", "tap"),
    ("v_engineering_assignment_weapons_increase", "Weapons power up", "f5", "tap"),
    ("v_engineering_assignment_weapons_decrease", "Weapons power down", "lalt+f5", "tap"),
    ("v_engineering_assignment_engine_increase", "Engines power up", "f6", "tap"),
    ("v_engineering_assignment_engine_decrease", "Engines power down", "lalt+f6", "tap"),
    ("v_engineering_assignment_shields_increase", "Shields power up", "f7", "tap"),
    ("v_engineering_assignment_shields_decrease", "Shields power down", "lalt+f7", "tap"),
    ("v_engineering_assignment_reset", "Reset power", "f8", "tap"),
    ("v_mining_use_consumable1", "Mining module 1", "lalt+1", "tap"),
    ("v_mining_use_consumable2", "Mining module 2", "lalt+2", "tap"),
    ("v_mining_use_consumable3", "Mining module 3", "lalt+3", "tap"),
    ("v_mining_use_permanent_modifier", "Mining beam high / low", "lalt+4", "tap"),
    ("v_salvage_toggle_fire_left", "Salvage left head", "ralt+a", "tap"),
    ("v_salvage_toggle_fire_right", "Salvage right head", "ralt+d", "tap"),
    ("v_salvage_toggle_fire_fracture", "Fracture tool", "ralt+w", "tap"),
    ("v_salvage_toggle_fire_disintegrate", "Disintegrate tool", "ralt+s", "tap"),
    ("v_salvage_toggle_gimbal_mode", "Salvage gimbal", "g", "tap"),
    ("v_salvage_reset_gimbal", "Reset salvage gimbal", "lalt+g", "tap"),
    ("v_salvage_focus_all_heads", "Focus all salvage heads", "lalt+s", "tap"),
    ("v_salvage_focus_left", "Focus left salvage head", "lalt+a", "tap"),
    ("v_salvage_focus_right", "Focus right salvage head", "lalt+d", "tap"),
    ("v_salvage_focus_fracture", "Focus fracture tool", "lalt+w", "tap"),
];

/// The game's name of a key, its KeyboardEvent.code and what the button shows.
const NAMED_KEYS: &[(&str, &str, &str)] = &[
    ("space", "Space", "SPACE"),
    ("enter", "Enter", "ENTER"),
    ("backspace", "Backspace", "BKSP"),
    ("tab", "Tab", "TAB"),
    ("escape", "Escape", "ESC"),
    ("insert", "Insert", "INS"),
    ("home", "Home", "HOME"),
    ("pgup", "PageUp", "PG UP"),
    ("pgdn", "PageDown", "PG DN"),
    ("delete", "Delete", "DEL"),
    ("end", "End", "END"),
    ("up", "ArrowUp", "↑"),
    ("down", "ArrowDown", "↓"),
    ("left", "ArrowLeft", "←"),
    ("right", "ArrowRight", "→"),
    ("minus", "Minus", "-"),
    ("equals", "Equal", "="),
    ("lbracket", "BracketLeft", "["),
    ("rbracket", "BracketRight", "]"),
    ("semicolon", "Semicolon", ";"),
    ("apostrophe", "Quote", "'"),
    ("grave", "Backquote", "`"),
    ("backslash", "Backslash", "\\"),
    ("comma", "Comma", ","),
    ("period", "Period", "."),
    ("slash", "Slash", "/"),
    ("capslock", "CapsLock", "CAPS"),
    ("scrolllock", "ScrollLock", "SCRL"),
    ("np_add", "NumpadAdd", "NUM +"),
    ("np_subtract", "NumpadSubtract", "NUM −"),
    ("np_multiply", "NumpadMultiply", "NUM *"),
    ("np_divide", "NumpadDivide", "NUM /"),
    ("np_period", "NumpadDecimal", "NUM ."),
    ("np_enter", "NumpadEnter", "NUM ENTER"),
];

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/keybinds", get(get_keybinds))
}

async fn get_keybinds(State(app): State<Shared>, Query(query): Query<HashMap<String, String>>) -> Result<Json<Value>, Failure> {
    let branch = query.get("branch").cloned();
    let read = move || load(branch.as_deref(), &game::folders(&app.folder), &app.folder);
    let keybinds = tokio::task::spawn_blocking(read).await;
    keybinds.map(Json).map_err(|problem| Failure::broken("Could not read the game keybinds", problem))
}

fn key_code(name: &str) -> Option<(String, String)> {
    let upper = name.to_uppercase();
    match name.as_bytes() {
        [b'a'..=b'z'] => Some((format!("Key{upper}"), upper)),
        [b'0'..=b'9'] => Some((format!("Digit{name}"), upper)),
        [b'f', b'1'..=b'9'] | [b'f', b'1', b'0'..=b'2'] => Some((upper.clone(), upper)),
        [b'n', b'p', b'_', b'0'..=b'9'] => Some((format!("Numpad{}", &name[3..]), format!("NUM {}", &name[3..]))),
        _ => NAMED_KEYS.iter().find(|key| key.0 == name).map(|key| (key.1.into(), key.2.into())),
    }
}

fn modifier(name: &str) -> Option<(&'static str, Option<&'static str>)> {
    Some(match name {
        "lalt" => ("alt", None),
        "lctrl" => ("ctrl", None),
        "lshift" => ("shift", None),
        "ralt" => ("alt", Some("rightAlt")),
        "rctrl" => ("ctrl", Some("rightCtrl")),
        "rshift" => ("shift", Some("rightShift")),
        _ => return None,
    })
}

/// "kb1_lalt+n" as a cockpit key, or why the app cannot send it.
fn parse_input(text: &str) -> Result<Value, String> {
    let body = text.strip_prefix("kb1_").ok_or("Not a keyboard bind.")?.trim().to_lowercase();
    if body.is_empty() {
        return Err("Unbound in the game.".into());
    }
    let mut names: Vec<&str> = body.split('+').collect();
    if names.iter().any(|name| name.starts_with("mouse")) {
        return Err("Mouse button: cannot be sent.".into());
    }
    // The game writes the modifier on either side: "lalt+f4", but also "f5+lalt".
    let place = names.iter().rposition(|name| modifier(name).is_none()).unwrap_or(names.len() - 1);
    let main = names.remove(place);
    let mut key = json!({"ctrl": false, "shift": false, "alt": false});
    for name in names {
        let (both, right) = modifier(name).ok_or_else(|| format!("Unknown key '{name}'."))?;
        key[both] = true.into();
        if let Some(right) = right {
            key[right] = true.into();
        }
    }
    if modifier(main).is_some() {
        return Err("A modifier alone cannot be sent.".into());
    }
    let (code, label) = key_code(main).ok_or_else(|| format!("Unknown key '{main}'."))?;
    key["code"] = code.into();
    key["label"] = label.into();
    Ok(key)
}

/// "v_enter_remote_turret_1" → "Enter remote turret 1".
fn readable(action: &str) -> String {
    const PREFIXES: [&str; 6] = ["v_", "pc_", "ui_", "foip_", "mining_", "salvage_"];
    const CAPITALS: [&str; 10] = ["ifcs", "esp", "atc", "vtol", "qt", "mfd", "hud", "emp", "qed", "ui"];
    let rest = PREFIXES.iter().find_map(|prefix| action.strip_prefix(prefix)).unwrap_or(action);
    let words = rest.split('_').map(|word| if CAPITALS.contains(&word) { word.to_uppercase() } else { word.into() });
    let text = words.collect::<Vec<_>>().join(" ").trim().to_owned();
    match text.chars().next() {
        Some(first) => first.to_uppercase().chain(text.chars().skip(1)).collect(),
        None => action.into(),
    }
}

// --- the player's own keys -------------------------------------------------------------------------------------

struct Rebind {
    input: String,
    taps: Option<String>,
}

fn valid_action(name: &str) -> bool {
    (1..=100).contains(&name.len()) && name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
}

/// Every keyboard key the player changed, by action.
fn read_rebinds(path: &Path) -> Result<BTreeMap<String, Rebind>, String> {
    let mut found = BTreeMap::new();
    match fs::metadata(path) {
        Err(problem) if problem.kind() == std::io::ErrorKind::NotFound => return Ok(found), // nothing changed yet
        Err(problem) => return Err(problem.to_string()),
        Ok(details) if details.len() > MAX_FILE => return Err("The keybinds file is too large.".into()),
        Ok(_) => {}
    }
    let text = fs::read_to_string(path).map_err(|problem| problem.to_string())?;
    let document = roxmltree::Document::parse(text.trim_start_matches('\u{feff}')).map_err(|problem| problem.to_string())?;
    let maps = document.descendants().filter(|node| node.has_tag_name("actionmap"));
    for action in maps.flat_map(|map| map.descendants()).filter(|node| node.has_tag_name("action")) {
        let name = action.attribute("name").unwrap_or_default();
        for rebind in action.descendants().filter(|node| node.has_tag_name("rebind")) {
            let input = rebind.attribute("input").unwrap_or_default();
            if valid_action(name) && input.starts_with("kb1_") {
                let taps = rebind.attribute("multiTap").map(str::to_owned);
                found.insert(name.to_owned(), Rebind { input: input.into(), taps });
            }
        }
    }
    Ok(found)
}

// --- the list -----------------------------------------------------------------------------------------------------

struct Default {
    action: String,
    label: String,
    /// Empty when the game gives it no key.
    key: String,
    group: Option<String>,
    /// A long press, held that long.
    hold_ms: Option<i64>,
    double_tap: bool,
}

/// One default per action, in the game's order: an action in several maps keeps its first entry with a key.
fn game_defaults(actions: &[Value]) -> Vec<Default> {
    let mut chosen: Vec<Default> = Vec::new();
    let mut places: HashMap<&str, usize> = HashMap::new();
    for item in actions {
        let (Some(action), Some(key)) = (item["action"].as_str().filter(|name| valid_action(name)), item["keyboard"].as_str()) else {
            continue;
        };
        let default = Default {
            action: action.into(),
            label: item["label"].as_str().map_or_else(|| readable(action), str::to_owned),
            key: key.trim().into(),
            group: Some(item["group"].as_str().map_or_else(|| readable(item["map"].as_str().unwrap_or_default()), str::to_owned))
                .filter(|group| !group.is_empty()),
            hold_ms: item["holdMs"].as_i64().filter(|_| item["press"] == "hold"),
            double_tap: item["doubleTap"] == true,
        };
        match places.get(action) {
            Some(&place) if chosen[place].key.is_empty() && !default.key.is_empty() => chosen[place] = default,
            Some(_) => {}
            None => {
                places.insert(action, chosen.len());
                chosen.push(default);
            }
        }
    }
    chosen
}

fn table_defaults() -> Vec<Default> {
    let default = |&(action, label, key, press): &(&str, &str, &str, &str)| Default {
        action: action.into(),
        label: label.into(),
        key: key.into(),
        group: None,
        hold_ms: (press == "hold").then_some(TABLE_HOLD_MS),
        double_tap: false,
    };
    DEFAULT_BINDS.iter().map(default).collect()
}

/// The defaults with the player's keys in their place, then the player's other ones. A change replaces the
/// default, even one that takes the key away.
fn list(mut rebinds: BTreeMap<String, Rebind>, defaults: Vec<Default>) -> Vec<Value> {
    let entry = |default: &Default, input: &str, taps: Option<&str>, source: &str| {
        let key = parse_input(input).and_then(|mut key| match taps {
            None | Some("" | "1") => Ok(key),
            Some("2") if default.hold_ms.is_none() => {
                key["doubleTap"] = true.into();
                Ok(key)
            }
            Some(_) => Err("More than a double tap: cannot be sent.".into()),
        });
        json!({
            "action": default.action,
            "label": default.label,
            "key": key.as_ref().ok(),
            "press": if default.hold_ms.is_some() { "hold" } else { "tap" },
            "holdMs": default.hold_ms,
            "group": default.group,
            "source": source,
            "problem": key.as_ref().err(),
        })
    };
    let mut entries = Vec::new();
    for default in &defaults {
        // The press (tap, long press, double tap) belongs to the action, whatever its key.
        let twice = default.double_tap.then_some("2");
        match rebinds.remove(&default.action) {
            Some(rebind) => {
                let taps = rebind.taps.as_deref().filter(|taps| !taps.is_empty()).or(twice);
                entries.push(entry(default, &rebind.input, taps, "yours"));
            }
            None if default.key.is_empty() => {} // no key in the game and none of the player's
            None => entries.push(entry(default, &format!("kb1_{}", default.key), twice, "default")),
        }
    }
    for (action, rebind) in rebinds {
        let label = readable(&action);
        let default = Default { action, label, key: String::new(), group: None, hold_ms: None, double_tap: false };
        entries.push(entry(&default, &rebind.input, rebind.taps.as_deref(), "yours"));
    }
    entries
}

/// What FROM GAME shows for a branch (LIVE, PTU…), or for the first one installed.
fn load(branch: Option<&str>, folders: &[PathBuf], settings_folder: &Path) -> Value {
    let mut branches: Vec<(&str, PathBuf)> = Vec::new();
    for folder in folders {
        for name in game::installed(folder) {
            if !branches.iter().any(|(known, _)| *known == name) {
                branches.push((name, folder.join(name)));
            }
        }
    }
    let chosen = branches.iter().find(|(name, _)| Some(*name) == branch).or(branches.first());
    let mut result = json!({
        "branches": branches.iter().map(|(name, _)| name).collect::<Vec<_>>(),
        "branch": chosen.map(|(name, _)| name),
        "file": chosen.map(|(_, folder)| folder.join(PROFILE)),
        "defaultsVersion": TABLE_VERSION,
        "defaultsSource": "table",
        "error": null,
    });
    let mut defaults = None;
    let mut rebinds = BTreeMap::new();
    match chosen {
        None => result["error"] = "Star Citizen was not found: showing the default keys only.".into(),
        Some((name, folder)) => {
            match p4k::load_default_keys(folder, settings_folder, false) {
                Ok(Some(data)) => {
                    defaults = data["actions"].as_array().map(|actions| game_defaults(actions));
                    result["defaultsSource"] = "game".into();
                    result["defaultsVersion"] = data["version"].as_str().unwrap_or(name).into();
                }
                Ok(None) => {}
                Err(problem) => {
                    let text = format!("Could not read the game's default keys ({problem}): showing the app's own list.");
                    result["error"] = text.into();
                }
            }
            match read_rebinds(&folder.join(PROFILE)) {
                Ok(found) => rebinds = found,
                Err(problem) => result["error"] = format!("Could not read your keybinds: {problem}").into(),
            }
        }
    }
    result["actions"] = list(rebinds, defaults.unwrap_or_else(table_defaults)).into();
    result
}

#[cfg(test)]
mod tests {
    use base64::{Engine, prelude::BASE64_STANDARD};

    use super::*;
    use crate::{controls::scan_code, settings};

    /// A made-up archive and keybinds file, with what the Python app's load_keybinds() answered.
    #[test]
    fn same_answers_as_the_python_app() {
        let data: Value = serde_json::from_str(include_str!("../tests/data/keybinds.json")).unwrap();
        for case in data["cases"].as_array().unwrap() {
            let root = settings::test_folder();
            let game = root.join("StarCitizen");
            let live = game.join("LIVE");
            fs::create_dir_all(live.join(PROFILE).parent().unwrap()).unwrap();
            if let Some(archive) = case["archive"].as_str() {
                fs::write(live.join("Data.p4k"), BASE64_STANDARD.decode(archive).unwrap()).unwrap();
                fs::write(live.join("build_manifest.id"), r#"{"Data": {"Version": "9.9.1.123"}}"#).unwrap();
            }
            if let Some(text) = case["keybinds"].as_str() {
                fs::write(live.join(PROFILE), text).unwrap();
            }
            for time in ["read", "kept"] {
                let mut answer = load(case["branch"].as_str(), std::slice::from_ref(&game), &root.join("settings"));
                assert_eq!(answer["file"], json!(live.join(PROFILE)));
                answer["file"] = Value::Null;
                assert_eq!(answer, case["answer"], "{} ({time})", case["name"]);
            }
            fs::remove_dir_all(root).unwrap();
        }
    }

    #[test]
    fn the_modifier_comes_first_or_last() {
        for (before, after) in [("kb1_lalt+f5", "kb1_f5+lalt"), ("kb1_lshift+u", "kb1_u+lshift"), ("kb1_ralt+k", "kb1_ralt+K")] {
            assert_eq!(parse_input(before).unwrap(), parse_input(after).unwrap());
        }
        for bad in ["kb1_lalt", "kb1_lalt+lshift", "kb1_a+b", "kb1_mouse1+lalt", "kb1_ "] {
            assert!(parse_input(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_double_tap_comes_with_its_key() {
        let pick = |taps: &str| {
            let rebind = Rebind { input: "kb1_c".into(), taps: Some(taps.into()) };
            list(BTreeMap::from([("v_made_up".to_owned(), rebind)]), Vec::new())[0]["key"].clone()
        };
        assert_eq!((&pick("2")["code"], &pick("2")["doubleTap"]), (&json!("KeyC"), &json!(true)));
        assert!(pick("1").get("doubleTap").is_none());
        assert!(pick("3").is_null());
    }

    #[test]
    fn without_the_game_the_table_is_shown() {
        let answer = load(None, &[], Path::new("nowhere"));
        assert!(answer["branch"].is_null() && answer["error"].is_string());
        let actions = answer["actions"].as_array().unwrap();
        assert_eq!(actions.len(), DEFAULT_BINDS.len());
        for action in actions {
            assert!(scan_code(action["key"]["code"].as_str().unwrap()).is_some(), "{action}");
        }
        assert!(NAMED_KEYS.iter().all(|key| scan_code(key.1).is_some()));
    }

    #[test]
    fn a_broken_keybinds_file_is_reported() {
        let game = settings::test_folder();
        let file = game.join("PTU").join(PROFILE);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, "<broken").unwrap();
        let answer = load(Some("LIVE"), std::slice::from_ref(&game), &game);
        assert_eq!(answer["branch"], "PTU");
        assert!(answer["error"].as_str().unwrap().starts_with("Could not read your keybinds"));
        fs::remove_dir_all(game).unwrap();
    }
}
