//! MY THEMES: the app themes players make (THEME MAKER in SETTINGS) or take from the GALLERY. Colours and choices from the
//! lists of `web/src/themeShapes.ts`, nothing else. The one worn goes to every page, the phone's and the stream's too, as
//! the text of its colours, without its name.

use std::{
    path::Path,
    sync::{Mutex, PoisonError},
};

use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde_json::{Map, Value, json};

use crate::{
    controls::valid_id,
    packs,
    server::{Body, Failure, Shared},
    settings,
};

pub const FILE: &str = "my-themes.json";

/// Keep in step with web/src/themeShapes.ts (a test checks it).
const TOKENS: [&str; 13] =
    ["background", "panel", "panel-raised", "panel-deep", "edge", "edge-soft", "accent", "accent-bright", "signal", "warning", "error", "text", "muted"];
const CHOICES: [(&str, &[&str]); 5] = [
    ("letters", &["bahnschrift", "saira", "rajdhani", "exo", "nunito", "jost", "stencil"]),
    ("corners", &["square", "soft", "round"]),
    ("ground", &["plain", "grid", "lines", "glow", "stars"]),
    ("band", &["none", "line", "fade", "hazard", "dashes"]),
    ("bars", &["subtle", "filled"]),
];
const MAX_NAME: usize = 24;
const MAX_THEMES: usize = 24;

/// Never one of the app's own.
fn id(data: &Value) -> Option<&str> {
    data["id"].as_str().filter(|id| id.starts_with("theme-") && valid_id(id))
}

/// One change at a time.
static CHANGE: Mutex<()> = Mutex::new(());

type Answer = Result<Json<Value>, Failure>;

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/themes", get(list).post(save)).route("/api/themes/delete", post(delete))
}

/// Its colours and choices, when all of them are known.
pub fn look(data: &Value) -> Option<Map<String, Value>> {
    let color = |token: &str| {
        let text = data["colors"][token].as_str()?;
        let digits = text.strip_prefix('#')?;
        (digits.len() == 6 && digits.bytes().all(|digit| matches!(digit, b'0'..=b'9' | b'a'..=b'f'))).then(|| Value::from(text))
    };
    let mut look = Map::new();
    for (name, known) in CHOICES {
        look.insert(name.into(), known.iter().find(|one| data[name] == **one).copied()?.into());
    }
    let colors = TOKENS.iter().map(|token| Some((token.to_string(), color(token)?))).collect::<Option<Map<_, _>>>()?;
    look.insert("colors".into(), colors.into());
    Some(look)
}

pub fn name(data: &Value) -> Option<&str> {
    let name = data["name"].as_str()?.trim();
    ((1..=MAX_NAME).contains(&name.chars().count()) && !name.contains(char::is_control)).then_some(name)
}

fn checked(data: &Value) -> Option<Value> {
    let mut theme = look(data)?;
    theme.insert("id".into(), id(data)?.into());
    theme.insert("name".into(), name(data)?.into());
    Some(theme.into())
}

/// Those that can still be read: one that cannot does not take the others away.
fn load(folder: &Path) -> Vec<Value> {
    let saved = settings::read(&folder.join(FILE)).ok().flatten().unwrap_or_default();
    saved["themes"].as_array().into_iter().flatten().filter_map(checked).collect()
}

fn write(folder: &Path, themes: &[Value]) -> Result<(), Failure> {
    settings::write(&folder.join(FILE), &json!({"themes": themes})).map_err(|problem| Failure::broken("Could not save the theme", problem))
}

/// What every page is told while it is worn.
fn text(theme: &Value) -> String {
    let mut worn = theme.clone();
    if let Some(fields) = worn.as_object_mut() {
        fields.remove("name");
    }
    worn.to_string()
}

/// The text of the player's own theme with this identifier.
pub fn worn(folder: &Path, id: &str) -> Option<String> {
    load(folder).iter().find(|theme| theme["id"] == id).map(text)
}

pub async fn list(State(app): State<Shared>) -> Json<Value> {
    Json(json!({"themes": load(&app.folder)}))
}

/// A new one without `id`, else the one it replaces.
async fn save(State(app): State<Shared>, Body(body): Body) -> Answer {
    let given = &body["theme"];
    let mut theme = look(given).ok_or("This is not a theme the app knows.")?;
    let name = name(given).ok_or("Give it a name of 24 letters at most.")?;
    let _one = CHANGE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut themes = load(&app.folder);
    let at = match &given["id"] {
        Value::Null => None,
        id => Some(themes.iter().position(|one| one["id"] == *id).ok_or("This theme is not there any more.")?),
    };
    if at.is_none() && themes.len() >= MAX_THEMES {
        return Err(format!("You have {MAX_THEMES} themes, the most there can be. Delete one first.").into());
    }
    let id = match at {
        Some(at) => themes[at]["id"].clone(),
        // Never one that was used before: the gallery remembers which of them came from it.
        None => packs::new_id("theme").into(),
    };
    theme.insert("id".into(), id.clone());
    theme.insert("name".into(), name.into());
    let theme = Value::from(theme);
    match at {
        Some(at) => themes[at] = theme.clone(),
        None => themes.push(theme.clone()),
    }
    write(&app.folder, &themes)?;
    let worn = text(&theme);
    app.update(|live| {
        if wears(&live.preferences.theme, &id) {
            live.preferences.theme = worn.clone();
        }
    });
    Ok(Json(json!({"themes": themes, "id": id})))
}

fn wears(theme: &str, id: &Value) -> bool {
    theme.starts_with('{') && serde_json::from_str::<Value>(theme).is_ok_and(|worn| worn["id"] == *id)
}

/// The one worn, once deleted, gives its place to BRASS.
async fn delete(State(app): State<Shared>, Body(body): Body) -> Answer {
    let _one = CHANGE.lock().unwrap_or_else(PoisonError::into_inner);
    let mut themes = load(&app.folder);
    themes.retain(|one| one["id"] != body["id"]);
    write(&app.folder, &themes)?;
    app.update(|live| {
        if wears(&live.preferences.theme, &body["id"]) {
            live.preferences.theme = "brass".into();
        }
    });
    Ok(Json(json!({"themes": themes})))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn theme(id: &str, name: &str) -> Value {
        let colors: Map<String, Value> = TOKENS.iter().map(|token| (token.to_string(), "#0a1b2c".into())).collect();
        json!({"id": id, "name": name, "letters": "exo", "corners": "round", "ground": "glow", "band": "fade", "bars": "filled", "colors": colors})
    }

    #[test]
    fn a_theme_is_only_colours_and_known_choices() {
        let good = theme("theme-1", "NEON");
        assert_eq!(checked(&good), Some(good.clone()));
        let with = |key: &str, value: Value| {
            let mut theme = good.clone();
            theme[key] = value;
            checked(&theme)
        };
        assert_eq!(with("pattern", "url(https://example.com)".into()), Some(good.clone()), "anything else is left out");
        for (key, value) in [("letters", json!("comic")), ("ground", json!("url(x)")), ("bars", Value::Null), ("id", json!("brass")), ("id", json!("mine-1"))] {
            assert_eq!(with(key, value), None, "{key}");
        }
        for name in [json!(""), json!("  "), json!("x".repeat(25)), json!("a\nb"), json!(3)] {
            assert_eq!(with("name", name), None);
        }
        for color in [json!("red"), json!("#0A1B2C"), json!("#0a1b2"), json!("#0a1b2c;"), Value::Null] {
            let mut theme = good.clone();
            theme["colors"]["text"] = color;
            assert_eq!(checked(&theme), None);
        }
    }

    #[test]
    fn the_worn_one_is_told_without_its_name() {
        let folder = settings::test_folder();
        assert_eq!(worn(&folder, "theme-1"), None);
        write(&folder, &[theme("theme-1", "SECRET"), json!({"id": "theme-2"}), theme("theme-3", "OTHER")]).unwrap_or_else(|_| panic!("not saved"));
        assert_eq!(load(&folder).len(), 2, "a damaged one does not take the others away");
        let text = worn(&folder, "theme-1").unwrap();
        assert!(text.starts_with('{') && !text.contains("SECRET"), "{text}");
        assert!(wears(&text, &json!("theme-1")) && !wears(&text, &json!("theme-3")) && !wears("brass", &Value::Null));
    }

    #[test]
    fn the_lists_are_the_interface_ones() {
        let source = include_str!("../../web/src/themeShapes.ts").replace("\r\n", "\n");
        let part = |start: &str, end: &str| source.split_once(start).and_then(|(_, rest)| rest.split_once(end)).unwrap().0.to_owned();
        let tokens = part("export const COLOR_TOKENS = [", "]");
        assert_eq!(tokens.split(',').map(|one| one.trim().trim_matches('"')).collect::<Vec<_>>(), TOKENS);
        for (name, known) in CHOICES {
            let list = part(&format!("export const {} = [", if name == "ground" || name == "band" { format!("{}S", name.to_uppercase()) } else { name.to_uppercase() }), "] as const;");
            let ids: Vec<_> = list.split("id: \"").skip(1).map(|rest| rest.split('"').next().unwrap()).collect();
            assert_eq!(ids, known, "{name}");
        }
        assert!(source.contains(&format!("MAX_THEME_NAME = {MAX_NAME};")) && source.contains(&format!("MAX_THEMES = {MAX_THEMES};")));
    }
}
