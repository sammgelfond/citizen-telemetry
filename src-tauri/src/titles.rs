//! TITLES (the HUDS tab): the name of the place reached, of the ship entered, or what a mission gave, a few seconds over
//! the game. The main window decides when (`web/src/titles.ts`); here are the choices, the player's own sound and the window's routes.

use std::path::Path;

use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde_json::{Value, json};

use crate::{
    server::{Body, Failure, Shared},
    settings,
};

pub const CHOICES: &str = "titles.json";
/// `{name, data}`: a file of the player's, as a data URL.
const SOUND: &str = "title-sound.json";

/// Keep in step with web/src/titles.ts (a test checks it).
const STYLES: [&str; 4] = ["cinema", "report", "dateline", "picture"];
const ACROSS: [&str; 3] = ["left", "center", "right"];
const DOWN: [&str; 3] = ["top", "middle", "low"];
const SIZES: [&str; 3] = ["s", "m", "l"];
const STAYS: [u64; 3] = [3, 5, 8];
const INKS: [&str; 2] = ["white", "theme"];
const UNDER: [&str; 3] = ["planet", "system", "nothing"];
const SOUNDS: [&str; 8] = ["off", "touch", "cabin", "piano", "horizon", "impact", "airlock", "mine"];
const SWITCHES: [&str; 8] = ["enabled", "cities", "stations", "worlds", "outposts", "law", "ships", "low"];
/// Since after 2.10.0: choices saved before do not have them, and keep the rest.
const REWARD_SWITCHES: [&str; 3] = ["missions", "items", "blueprints"];

/// The same limit as in titles.ts, for the file; as text it takes a third more.
const MAX_SOUND_BYTES: usize = 1_500_000;
const MAX_NAME: usize = 120;

type Answer = Result<Json<Value>, Failure>;

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/titles", post(save))
        .route("/api/titles/show", post(show))
        .route("/api/titles/now", get(now))
        .route("/api/titles/done", post(done))
        .route("/api/titles/sound", get(get_sound).post(set_sound))
}

pub fn defaults() -> Value {
    json!({
        "enabled": false, "style": "cinema", "x": "center", "y": "top", "size": "m", "stay": 5, "ink": "white", "under": "planet",
        "cities": true, "stations": true, "worlds": true, "outposts": false, "law": false, "ships": true, "low": true,
        "missions": true, "items": true, "blueprints": true,
        "sound": "touch", "volume": 70,
    })
}

/// The choices when all of them are known.
pub fn checked(data: &Value) -> Option<Value> {
    let known = |key: &str, all: &[&'static str]| all.iter().copied().find(|one| data[key] == *one);
    let mut choices = json!({
        "style": known("style", &STYLES)?, "x": known("x", &ACROSS)?, "y": known("y", &DOWN)?, "size": known("size", &SIZES)?,
        "stay": data["stay"].as_u64().filter(|stay| STAYS.contains(stay))?,
        "ink": known("ink", &INKS)?, "under": known("under", &UNDER)?, "sound": known("sound", &SOUNDS)?,
        "volume": data["volume"].as_u64().filter(|volume| *volume <= 100)?,
    });
    for key in SWITCHES {
        choices[key] = data[key].as_bool()?.into();
    }
    for key in REWARD_SWITCHES {
        choices[key] = data.get(key).map_or(Some(true), Value::as_bool)?.into();
    }
    Some(choices)
}

/// What a title says, as titles.ts writes it.
fn title(data: &Value) -> Option<Value> {
    let short = |text: &Value| text.as_str().filter(|text| (1..=MAX_NAME).contains(&text.chars().count())).map(str::to_owned);
    let maybe = |key: &str| if data[key].is_null() { Some(None) } else { short(&data[key]).map(Some) };
    let list = |key: &str| data[key].as_array().filter(|list| list.len() <= 4)?.iter().map(short).collect::<Option<Vec<_>>>();
    let kind = data["kind"].as_str().filter(|kind| matches!(*kind, "place" | "ship" | "mission" | "blueprint"))?;
    Some(json!({"kind": kind, "name": short(&data["name"])?, "around": list("around")?, "low": list("low")?, "law": maybe("law")?, "picture": maybe("picture")?}))
}

async fn save(State(app): State<Shared>, Body(body): Body) -> Answer {
    let choices = checked(&body).ok_or("Unknown title settings.")?;
    settings::write(&app.folder.join(CHOICES), &choices).map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    app.update(|live| live.preferences.titles = choices.clone());
    Ok(Json(choices))
}

/// A title over the game now. `shown` is false when HUDS OFF hides it, or outside the desktop app.
async fn show(State(app): State<Shared>, Body(body): Body) -> Answer {
    let title = title(&body["title"]).ok_or("This title is invalid.")?;
    let shown = tokio::task::spawn_blocking(move || {
        let low = app.title_view()["titles"]["y"].take();
        let Some(windows) = app.hud_windows() else { return Ok(false) };
        windows.show_title(title, low.as_str().unwrap_or_default(), app.keys.find_game())
    });
    let shown = shown.await.map_err(|_| Failure::broken("Could not show the title", "Windows did not answer"))?;
    Ok(Json(json!({"shown": shown.map_err(|problem| Failure::broken("Could not show the title", problem))?})))
}

/// For the title's own window.
async fn now(State(app): State<Shared>) -> Json<Value> {
    let mut view = app.title_view();
    let (number, title) = app.hud_windows().and_then(|windows| windows.title()).unzip();
    view["number"] = number.into();
    view["title"] = title.unwrap_or_default();
    Json(view)
}

/// Its window has nothing more to show or to play.
async fn done(State(app): State<Shared>, Body(body): Body) -> Json<Value> {
    if let (Some(windows), Some(number)) = (app.hud_windows(), body["number"].as_u64()) {
        windows.end_title(number);
    }
    Json(json!({"ok": true}))
}

fn sound(folder: &Path) -> Value {
    settings::read(&folder.join(SOUND)).ok().flatten().filter(|saved| own_sound(saved).is_some()).unwrap_or_default()
}

fn own_sound(data: &Value) -> Option<Value> {
    let name = data["name"].as_str()?.trim();
    let audio = data["data"].as_str().filter(|audio| audio.len() <= MAX_SOUND_BYTES * 4 / 3 + 100)?;
    let (kind, rest) = audio.strip_prefix("data:audio/")?.split_once(";base64,")?;
    let plain = |byte: u8| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'=');
    let good = kind.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'+')) && !rest.is_empty() && rest.bytes().all(plain);
    good.then(|| json!({"name": name.chars().take(MAX_NAME).collect::<String>(), "data": audio}))
}

/// `{name, data}`, or null without one.
async fn get_sound(State(app): State<Shared>) -> Json<Value> {
    Json(sound(&app.folder))
}

async fn set_sound(State(app): State<Shared>, Body(body): Body) -> Answer {
    let sound = own_sound(&body).ok_or("This is not a sound the app can use: an audio file under 1.5 MB.")?;
    settings::write(&app.folder.join(SOUND), &sound).map_err(|problem| Failure::broken("Could not save the sound", problem))?;
    Ok(Json(json!({"name": sound["name"]})))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_choices_are_kept() {
        assert_eq!(checked(&defaults()), Some(defaults()));
        let with = |key: &str, value: Value| {
            let mut choices = defaults();
            choices[key] = value;
            checked(&choices)
        };
        assert_eq!(with("style", json!("picture")).unwrap()["style"], "picture");
        assert_eq!(with("more", json!(1)), Some(defaults()), "nothing else is written");
        let mut before = defaults();
        for key in REWARD_SWITCHES {
            before.as_object_mut().unwrap().remove(key);
        }
        before["enabled"] = json!(true);
        let kept = checked(&before).expect("saved by 2.10.0");
        assert_eq!((&kept["enabled"], &kept["missions"], &kept["items"], &kept["blueprints"]), (&json!(true), &json!(true), &json!(true), &json!(true)));
        assert_eq!(with("items", json!(false)).unwrap()["items"], false);
        for (key, bad) in [
            ("items", json!("no")), ("style", json!("neon")), ("x", json!(null)), ("y", json!("low ")), ("size", json!("xl")), ("stay", json!(60)), ("ink", json!(1)),
            ("under", json!("")), ("sound", json!("soft")), ("volume", json!(101)), ("volume", json!(-1)), ("enabled", json!("yes")), ("law", json!(null)),
        ] {
            assert_eq!(with(key, bad.clone()), None, "{key}: {bad}");
        }
    }

    #[test]
    fn a_title_is_short_and_has_a_name() {
        let good = json!({"kind": "ship", "name": "Made-up Ship", "around": ["Maker", "Role"], "low": ["Hull 40 %"], "law": null, "picture": "TEST_Ship"});
        assert_eq!(title(&good), Some(good.clone()));
        for kind in ["place", "mission", "blueprint"] {
            let mut other = good.clone();
            other["kind"] = json!(kind);
            assert_eq!(title(&other), Some(other.clone()));
        }
        for (key, bad) in [("kind", json!("x")), ("name", json!("")), ("name", json!("x".repeat(121))), ("around", json!(null)), ("low", json!([1])), ("law", json!(3)), ("around", json!(["a", "b", "c", "d", "e"]))] {
            let mut wrong = good.clone();
            wrong[key] = bad;
            assert_eq!(title(&wrong), None, "{key}");
        }
    }

    #[test]
    fn the_players_sound_is_audio_and_small() {
        let sound = |data: String| own_sound(&json!({"name": " Ding.ogg ", "data": data}));
        assert_eq!(sound("data:audio/ogg;base64,T2dnUw==".into()).unwrap()["name"], "Ding.ogg");
        for bad in ["", "data:text/html;base64,T2dn", "data:audio/ogg,T2dn", "data:audio/ogg;base64,", "data:audio/ogg;base64,<b>", "https://example.com/a.ogg"] {
            assert_eq!(sound(bad.into()), None, "{bad}");
        }
        assert_eq!(sound(format!("data:audio/ogg;base64,{}", "A".repeat(MAX_SOUND_BYTES * 4 / 3 + 100))), None);
    }
}
