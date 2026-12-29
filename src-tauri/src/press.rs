//! A press on a cockpit button: its in-game action, else its key, or its sequence of keys.
//!
//! Only what is saved in the cockpit can be sent, never what a request names. One press of a button or
//! of a zone sends one action or one key (two quick taps of it when the game's bind is a double tap); only a
//! sequence, made by the player, sends several.

use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde_json::{Value, json};
use tokio::sync::watch;

use crate::{
    actions::{self, Outcome},
    cockpit, game,
    keys::{Problem, Sender},
    phone::FromPhone,
    server::{App, Body, Failure, Shared},
};

/// The second click of a double-click does not stop the sequence the first one started.
const STOP_GRACE: Duration = Duration::from_millis(400);
/// Presses made quickly one after the other (two fingers, a phone and the PC) are all sent, each once the one before has let
/// its key go; one that would come too late is not.
const TURN_WAIT: Duration = Duration::from_millis(500);
/// A step of a sequence waits longer: without it, the sequence stops.
const STEP_WAIT: Duration = Duration::from_secs(1);

/// The sequence being played.
pub struct Running {
    button: String,
    step: usize,
    steps: usize,
    started: Instant,
    stop: watch::Sender<bool>,
}

impl Running {
    pub fn view(&self) -> Value {
        json!({"buttonId": self.button, "step": self.step, "steps": self.steps})
    }
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/controls/press", post(press))
        .route("/api/game-actions", get(get_actions))
}

fn conflict(text: impl Into<String>) -> Failure {
    Failure(StatusCode::CONFLICT, text.into())
}

fn find<'a>(controls: &'a Value, id: &str) -> Option<&'a Value> {
    let panels = controls["panels"].as_array()?;
    panels.iter().filter_map(|panel| panel["buttons"].as_array()).flatten().find(|button| button["id"] == id)
}

pub async fn press(State(app): State<Shared>, phone: FromPhone, Body(body): Body) -> Result<Response, Failure> {
    press_saved(app, &body, phone.is_some()).await
}

/// `only_in_front`, for a phone or a Stream Deck: it never brings the game forward, and never types into another app.
pub async fn press_saved(app: Shared, body: &Value, only_in_front: bool) -> Result<Response, Failure> {
    let id = body["buttonId"].as_str().ok_or("Button identifier is missing.")?;
    let zone = match body.get("action").map(Value::as_str) {
        None | Some(Some("main")) => None,
        Some(Some(zone)) => Some(zone),
        Some(None) => return Err("Zone identifier is invalid.".into()),
    };
    let (profile, controls) = cockpit::in_use(&app)?;
    if body.get("profile").is_some_and(|shown| *shown != profile) {
        return Err(conflict("You changed ship: these panels are not the ones in use. Reload the cockpit."));
    }
    let gone = |what: &str| Failure(StatusCode::NOT_FOUND, format!("This {what} no longer exists. Save the panel first."));
    let button = find(&controls, id).ok_or_else(|| gone("button"))?;
    match button["type"].as_str() {
        Some("display") => return Err("This is a display: it has no key to press.".into()),
        Some("decor") => return Err("This is a decoration: it has no key to press.".into()),
        _ => {}
    }
    let target = match zone {
        None if button["press"] == "sequence" => {
            // On a task of its own: it ends, and says so, even if the page that started it is gone.
            let steps = button["steps"].as_array().cloned().unwrap_or_default();
            let played = tokio::spawn(play(app, id.to_owned(), steps, only_in_front));
            return played.await.map_err(|problem| Failure::broken("The sequence stopped", problem))?;
        }
        None => button,
        Some(zone) => {
            let zones = button["actions"].as_array();
            zones.and_then(|zones| zones.iter().find(|action| action["id"] == zone)).ok_or_else(|| gone("zone"))?
        }
    };
    if app.sequence().is_some() {
        return Err(conflict("A sequence is running. Press it again to stop it."));
    }
    let via = send(&app, target, if zone.is_some() { "zone" } else { "button" }, only_in_front).await?;
    let mut answer = json!({"pressed": id, "via": via});
    if let Some(zone) = zone {
        answer["action"] = zone.into();
    }
    Ok(Json(answer).into_response())
}

/// The in-game action when there is one and the game takes it, else the key: exactly one of the two, once.
async fn send(app: &Shared, target: &Value, what: &str, only_in_front: bool) -> Result<&'static str, Failure> {
    let hold = target["holdMs"].as_i64().filter(|_| target["press"] == "hold");
    let action = target["gameAction"].as_str();
    let mut outcome = None;
    if let Some(action) = action
        && let Some(address) = app.streaming()
    {
        let passphrase = passphrase(app).await;
        let result = actions::trigger(&address, passphrase, action, hold.and_then(|ms| u32::try_from(ms).ok())).await;
        if result == Outcome::Done {
            return Ok("game");
        }
        if !result.key_may_do() {
            return Err(conflict(result.text()));
        }
        outcome = Some(result);
    }
    let key = &target["key"];
    if key.is_null() {
        return Err(match (action, outcome) {
            (None, _) => format!("No key is bound to this {what}.").into(),
            (Some(_), Some(outcome)) => conflict(outcome.text()),
            (Some(_), None) => conflict("The game is not connected: connect first."),
        });
    }
    press_key(&app.keys, key, hold, only_in_front, TURN_WAIT).await.map_err(|problem| conflict(problem.to_string()))?;
    Ok("key")
}

/// Once started, a press ends with its key up, whatever becomes of the request.
async fn press_key(keys: &Arc<Sender>, key: &Value, hold: Option<i64>, only_in_front: bool, wait: Duration) -> Result<(), Problem> {
    let turn = tokio::time::timeout(wait, keys.turn.clone().lock_owned()).await.map_err(|_| Problem::Busy)?;
    let (keys, key) = (keys.clone(), key.clone());
    let press = move || {
        let _turn = turn;
        keys.press(&key, hold, only_in_front)
    };
    let pressed = tokio::task::spawn_blocking(press).await;
    pressed.unwrap_or(Err(Problem::Busy))
}

async fn passphrase(app: &Shared) -> Option<String> {
    let app = app.clone();
    let read = move || app.passphrase(&game::branches(&game::folders(&app.folder))).map(|(passphrase, _)| passphrase);
    tokio::task::spawn_blocking(read).await.ok().flatten()
}

// --- sequences ------------------------------------------------------------------------------------------------

/// Starts a sequence, or stops it when it is the one running.
async fn play(app: Shared, id: String, steps: Vec<Value>, only_in_front: bool) -> Result<Response, Failure> {
    let started = app.update_sequence(|sequence| match sequence {
        Some(running) if running.button != id => Err(Err(conflict("Another sequence is running. Press it again to stop it."))),
        Some(running) if running.started.elapsed() < STOP_GRACE => Err(Ok(json!({"ignored": id}))),
        Some(running) => {
            running.stop.send_replace(true);
            Err(Ok(json!({"stopping": id})))
        }
        None => {
            let (stop, stopped) = watch::channel(false);
            *sequence = Some(Running { button: id.clone(), step: 0, steps: steps.len(), started: Instant::now(), stop });
            Ok(stopped)
        }
    });
    let stopped = match started {
        Ok(stopped) => stopped,
        Err(answer) => return answer.map(|answer| Json(answer).into_response()),
    };
    let answer = play_steps(&app, &id, &steps, only_in_front, stopped).await;
    app.update_sequence(|sequence| *sequence = None);
    Ok(answer)
}

/// Only the first step, from the PC, may bring the game forward: if the player switches away meanwhile, the sequence
/// stops instead of typing elsewhere.
async fn play_steps(
    app: &App,
    id: &str,
    steps: &[Value],
    only_in_front: bool,
    mut stopped: watch::Receiver<bool>,
) -> Response {
    for (index, step) in steps.iter().enumerate() {
        if *stopped.borrow() {
            return Json(json!({"stopped": id, "step": index})).into_response();
        }
        app.update_sequence(|sequence| {
            if let Some(running) = sequence {
                running.step = index + 1;
            }
        });
        let hold = step["holdMs"].as_i64().filter(|_| step["press"] == "hold");
        if let Err(problem) = press_key(&app.keys, &step["key"], hold, only_in_front || index > 0, STEP_WAIT).await {
            let text = format!("Stopped at step {} of {}: {problem}", index + 1, steps.len());
            return (StatusCode::CONFLICT, Json(json!({"error": text, "step": index + 1}))).into_response();
        }
        let wait = step["delayMs"].as_u64().unwrap_or(0);
        if wait > 0 && index + 1 < steps.len() {
            let _ = tokio::time::timeout(Duration::from_millis(wait), stopped.wait_for(|stopped| *stopped)).await;
        }
    }
    if *stopped.borrow() {
        return Json(json!({"stopped": id, "step": steps.len()})).into_response();
    }
    Json(json!({"pressed": id, "steps": steps.len()})).into_response()
}

// --- the actions the game allows ----------------------------------------------------------------------------------

/// Asked once per connection, then again by the editor while there is no list.
pub async fn list_actions(app: Shared) {
    let Some(address) = app.streaming() else { return };
    let passphrase = passphrase(&app).await;
    let listed = actions::list(&address, passphrase).await;
    app.update(|live| live.game_actions = listed);
}

async fn get_actions(State(app): State<Shared>) -> Json<Value> {
    if app.game_actions()["actions"].is_null() {
        list_actions(app.clone()).await;
    }
    Json(app.game_actions())
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::Ordering;

    use super::*;
    use crate::{keys::tests::Fake, server, settings};

    const U: u16 = 0x16;
    const N: u16 = 0x31;

    fn step(code: &str, wait: u64) -> Value {
        json!({"key": {"code": code}, "delayMs": wait})
    }

    /// An app with made-up buttons and a fake keyboard, never connected to a game.
    fn app(fake: &Arc<Fake>, steps: Value) -> Shared {
        let folder = settings::test_folder();
        let buttons = json!([
            {"id": "gear", "label": "GEAR", "key": {"code": "KeyN"}, "actions": [{"id": "up", "key": {"code": "KeyU"}}, {"id": "none"}]},
            {"id": "action", "label": "A", "gameAction": "v_x"},
            {"id": "both", "label": "B", "gameAction": "v_x", "key": {"code": "KeyN"}},
            {"id": "screen", "label": "S", "type": "display", "state": {"field": "a"}},
            {"id": "takeoff", "label": "T", "press": "sequence", "steps": steps},
        ]);
        let controls = json!({"panels": [{"id": "p", "title": "P", "buttons": buttons}]});
        settings::write(&folder.join("controls.json"), &controls).unwrap();
        server::app("127.0.0.1:1".into(), folder, Sender::with(Box::new(fake.clone())))
    }

    async fn ask(app: &Shared, body: Value) -> (u16, Value) {
        let response = press(State(app.clone()), None, Body(body)).await.unwrap_or_else(IntoResponse::into_response);
        let status = response.status().as_u16();
        let bytes = axum::body::to_bytes(response.into_body(), usize::MAX).await.unwrap();
        (status, serde_json::from_slice(&bytes).unwrap())
    }

    #[tokio::test]
    async fn one_press_sends_the_saved_key_once() {
        let fake = Arc::new(Fake::default());
        let app = app(&fake, json!([step("KeyU", 0)]));
        assert_eq!(ask(&app, json!({"buttonId": "gear"})).await, (200, json!({"pressed": "gear", "via": "key"})));
        assert_eq!(ask(&app, json!({"buttonId": "gear", "action": "up"})).await.1["action"], "up");
        assert_eq!(ask(&app, json!({"buttonId": "both"})).await.1["via"], "key", "no game connected: the key");
        assert_eq!(fake.downs(), [N, U, N]);
        for (body, status) in [
            (json!({}), 400),
            (json!({"buttonId": "gear", "action": 1}), 400),
            (json!({"buttonId": "gear", "action": "none"}), 400),
            (json!({"buttonId": "gear", "action": "nope"}), 404),
            (json!({"buttonId": "nope"}), 404),
            (json!({"buttonId": "screen"}), 400),
            (json!({"buttonId": "action"}), 409),
            (json!({"buttonId": "gear", "profile": "drak_marauder"}), 409),
        ] {
            assert_eq!(ask(&app, body.clone()).await.0, status, "{body}");
        }
        assert_eq!(fake.downs().len(), 3, "nothing else was sent");
        std::fs::remove_dir_all(&app.folder).unwrap();
    }

    #[tokio::test]
    async fn quick_presses_are_all_sent_one_after_the_other() {
        let fake = Arc::new(Fake::default());
        let app = app(&fake, json!([step("KeyU", 0)]));
        let up = json!({"buttonId": "gear", "action": "up"});
        let (first, second, third) = tokio::join!(ask(&app, json!({"buttonId": "gear"})), ask(&app, up.clone()), ask(&app, json!({"buttonId": "gear"})));
        assert_eq!((first.0, second.0, third.0), (200, 200, 200));
        let tap = |scan| [(scan, false, false), (scan, false, true)];
        assert_eq!(*fake.events.lock().unwrap(), [tap(N), tap(U), tap(N)].concat(), "never two keys down");
        // Behind a key held for long: too late to be sent.
        let held = app.keys.turn.clone().lock_owned().await;
        assert_eq!(ask(&app, up).await.0, 409);
        drop(held);
        assert_eq!(fake.downs().len(), 3);
        std::fs::remove_dir_all(&app.folder).unwrap();
    }

    #[tokio::test]
    async fn a_sequence_takes_the_focus_once_and_stops_if_the_player_leaves() {
        let fake = Arc::new(Fake::default());
        let app = app(&fake, json!([step("KeyU", 20), step("KeyN", 0)]));
        assert_eq!(ask(&app, json!({"buttonId": "takeoff"})).await, (200, json!({"pressed": "takeoff", "steps": 2})));
        assert_eq!((fake.downs(), *fake.focused.lock().unwrap()), (vec![U, N], 1));
        fake.in_front.store(false, Ordering::Relaxed);
        let (status, answer) = ask(&app, json!({"buttonId": "takeoff"})).await;
        assert_eq!((status, &answer["step"]), (409, &json!(2)));
        assert_eq!(fake.downs(), [U, N, U]);
        assert!(app.sequence().is_none());
        std::fs::remove_dir_all(&app.folder).unwrap();
    }

    #[tokio::test]
    async fn pressing_a_sequence_again_stops_it() {
        let fake = Arc::new(Fake::default());
        let app = app(&fake, json!([step("KeyU", 5000), step("KeyN", 0)]));
        let first = tokio::spawn({
            let app = app.clone();
            async move { ask(&app, json!({"buttonId": "takeoff"})).await }
        });
        while fake.downs().is_empty() {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        assert_eq!(app.sequence(), Some(json!({"buttonId": "takeoff", "step": 1, "steps": 2})));
        assert_eq!(ask(&app, json!({"buttonId": "gear"})).await.0, 409, "no key slips into a sequence");
        assert_eq!(ask(&app, json!({"buttonId": "takeoff"})).await.1, json!({"ignored": "takeoff"}), "a double-click");
        tokio::time::sleep(STOP_GRACE).await;
        assert_eq!(ask(&app, json!({"buttonId": "takeoff"})).await.1, json!({"stopping": "takeoff"}));
        let answer = tokio::time::timeout(Duration::from_secs(2), first).await.unwrap().unwrap();
        assert_eq!(answer, (200, json!({"stopped": "takeoff", "step": 1})));
        assert_eq!(fake.downs(), [U]);
        std::fs::remove_dir_all(&app.folder).unwrap();
    }
}
