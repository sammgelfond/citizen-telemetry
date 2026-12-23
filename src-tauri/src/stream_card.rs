//! STREAM CARD (HUDS tab): a small card of the ship and its flight, or of the player on foot, and banners for what just
//! happened, for a browser source of OBS or the like.
//!
//! The app's own port changes at each start, so this has one that does not: the link pasted in OBS keeps working. Off
//! until the player turns it on; on this PC only. What it gives is seen by everyone who watches the stream: the values
//! of `shown()`, what the player ticked, and never the player's name, the ship's (they may write anything there) nor where they are.

use std::{
    convert::Infallible,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Request, State},
    http::StatusCode,
    middleware::{self, Next},
    response::{
        IntoResponse, Response, Sse,
        sse::{Event, KeepAlive},
    },
    routing::{get, post},
};
use futures_util::{Stream, stream};
use serde_json::{Value, json};
use tokio::{
    net::TcpListener,
    sync::{Notify, watch},
};

use crate::{
    frame::Values,
    logbook::{self, plain_title},
    server::{self, Body, Failure, Shared, error},
    settings, ship_images,
};

/// Not in the app for players yet: CIG has not said whether telemetry may be shown on a stream (their issue 12), and the
/// banners are still to see in the game. Without it: no state (so no panel in the HUDS tab), no route, no port.
const OFFERED: bool = !settings::FOR_PLAYERS;
const PORT: u16 = 23470;
const SETTING: &str = "stream-card.json";
/// The port is taken: tried again.
const RETRY: Duration = Duration::from_secs(5);
/// The pages connected are left this long to see that it was turned off.
const CLOSING_TIME: Duration = Duration::from_secs(1);
/// A video needs no more.
const INTERVAL: Duration = Duration::from_millis(100);

/// The values the card shows, or needs to know what to show. Nothing else leaves by this port.
const SHOWN: [&str; 10] = [
    "actor.state.locomotion",
    "vehicle.state.class_name",
    "vehicle.state.type",
    "vehicle.state.health",
    "vehicle.state.master_mode.mode",
    "vehicle.state.flight.instruments.speed",
    "vehicle.state.flight.instruments.g_meter.current",
    "vehicle.state.flight.instruments.altitude",
    "vehicle.state.flight.instruments.hydrogen_fuel",
    "vehicle.state.flight.instruments.quantum_fuel",
];
const SHIELD_FACES: &str = "vehicle.state.shields.faces.";
const QUANTUM_STATE: &str = "vehicle.state.quantum_travel.state";
/// The last missions or blueprints told: the page makes a banner of those just come.
const MAX_NEWS: usize = 5;

/// What the player ticked. A mission's title may say where they are: off until they want it.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Options {
    foot: bool,
    missions: bool,
    blueprints: bool,
    quantum: bool,
}

impl Options {
    /// Those `saved` gives; the others as they were.
    fn with(self, saved: &Value) -> Self {
        let get = |key: &str, now: bool| saved[key].as_bool().unwrap_or(now);
        Self {
            foot: get("foot", self.foot),
            missions: get("missions", self.missions),
            blueprints: get("blueprints", self.blueprints),
            quantum: get("quantum", self.quantum),
        }
    }

    fn json(self) -> Value {
        json!({"foot": self.foot, "missions": self.missions, "blueprints": self.blueprints, "quantum": self.quantum})
    }
}

impl Default for Options {
    fn default() -> Self {
        Self { foot: true, missions: false, blueprints: true, quantum: true }
    }
}

fn shown(path: &str, foot: bool) -> bool {
    let vital = |path: &str| {
        let gauge = path.split_once('.').is_some_and(|(name, end)| {
            matches!(name, "health" | "oxygen" | "hunger" | "thirst" | "body_temperature") && matches!(end, "current" | "max")
        });
        gauge || path == "heart_rate"
    };
    SHOWN.contains(&path) || path.starts_with(SHIELD_FACES) || (foot && path.strip_prefix("actor.vitals.").is_some_and(vital))
}

#[derive(Default)]
struct Use {
    options: Options,
    /// TEST was pressed this many times: the page shows an example when it changes.
    tests: u64,
    /// The pages connected.
    pages: usize,
    listening: bool,
    port_taken: bool,
}

pub struct StreamCard {
    path: PathBuf,
    port: u16,
    retry: Duration,
    on: watch::Sender<bool>,
    used: Mutex<Use>,
    changed: Arc<Notify>,
}

impl StreamCard {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let path = folder.join(SETTING);
        let saved = settings::read(&path).ok().flatten().unwrap_or_default();
        let on = watch::Sender::new(saved["enabled"] == true);
        let used = Mutex::new(Use { options: Options::default().with(&saved), ..Use::default() });
        Self { path, port: PORT, retry: RETRY, on, used, changed }
    }

    fn used(&self) -> MutexGuard<'_, Use> {
        self.used.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For the windows.
    pub fn state(&self) -> Value {
        if !OFFERED {
            return Value::Null;
        }
        let (enabled, used) = (*self.on.borrow(), self.used());
        let status = match () {
            () if !enabled => "off",
            () if used.port_taken => "port",
            () if used.pages > 0 => "connected",
            () => "waiting",
        };
        json!({"enabled": enabled, "status": status, "port": self.port, "options": used.options.json()})
    }

    /// What leaves for the stream, of the game's `values` and of what Game.log says of the `missions`: the values, and
    /// what the page makes banners of.
    pub fn view(&self, values: &Values, missions: &Value) -> (Values, Value) {
        let (options, tests) = {
            let used = self.used();
            (used.options, used.tests)
        };
        let kept = values.iter().filter(|(path, _)| shown(path, options.foot));
        let list = |key: &str, wanted: bool| missions[key].as_array().filter(|_| wanted).into_iter().flatten();
        let completed = list("missions", options.missions).filter(|mission| mission["state"] == "completed").map(|mission| {
            let title = mission["title"].as_str().and_then(plain_title);
            json!({"id": mission["id"], "title": title, "at": mission["endedAt"]})
        });
        let received = list("received", options.blueprints).map(|blueprint| {
            let name = blueprint["name"].as_str().and_then(plain_title);
            json!({"name": name, "at": blueprint["at"]})
        });
        let traveling = values.get(QUANTUM_STATE).is_some_and(|state| state == "QUANTUM_TRAVEL_STATE_TRAVELING");
        let news = json!({
            "missions": completed.take(MAX_NEWS).collect::<Vec<_>>(),
            "blueprints": received.collect::<Vec<_>>(),
            // Never where to.
            "quantum": options.quantum && traveling,
            "tests": tests,
        });
        (kept.map(|(path, value)| (path.clone(), value.clone())).collect(), news)
    }

    fn show(&self, change: impl FnOnce(&mut Use)) {
        change(&mut self.used());
        self.changed.notify_one();
    }
}

// --- for the streaming software -----------------------------------------------------------------------------

async fn guard(request: Request, next: Next) -> Response {
    let headers = request.headers();
    if !matches!(server::host_name(headers), Some("127.0.0.1" | "localhost")) {
        return error(StatusCode::MISDIRECTED_REQUEST, "Unknown host.");
    }
    match server::foreign(request.method(), headers) {
        Some((status, text)) => error(status, text),
        None => next.run(request).await,
    }
}

fn card_router(app: Shared) -> Router {
    Router::new()
        .route("/card", get(server::file))
        .route("/assets/{name}", get(server::file))
        .route("/card/events", get(events))
        .route("/summary", get(server::file))
        .route("/summary/session", get(session))
        .route("/api/ship-image/{name}", get(ship_images::get_picture))
        .fallback(async || error(StatusCode::NOT_FOUND, "Unknown address.").into_response())
        .layer(middleware::from_fn(guard))
        .with_state(app)
}

/// A page connected, until its stream ends.
struct Page(Shared);

impl Page {
    fn new(app: Shared) -> Self {
        app.stream_card.show(|used| used.pages += 1);
        Self(app)
    }
}

impl Drop for Page {
    fn drop(&mut self) {
        self.0.stream_card.show(|used| used.pages -= 1);
    }
}

async fn turned_off(mut on: watch::Receiver<bool>) {
    let _ = on.wait_for(|on| !*on).await;
}

/// What the card shows, each time it changes.
async fn events(State(app): State<Shared>) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let (on, states) = (app.stream_card.on.subscribe(), app.states());
    let events = stream::unfold((Page::new(app), on, states, String::new()), async |(page, on, mut states, last)| {
        loop {
            states.mark_unchanged();
            let text = page.0.stream_card_view().to_string();
            if text != last {
                return Some((Ok(Event::default().data(&text)), (page, on, states, text)));
            }
            tokio::select! {
                () = turned_off(on.clone()) => return None,
                changed = states.changed() => changed.ok()?,
            }
            tokio::time::sleep(INTERVAL).await;
        }
    });
    Sse::new(events).keep_alive(KeepAlive::default())
}

/// Enough for a game that crashed a few times: the page joins the starts that follow each other.
const MAX_STARTS: usize = 6;

/// The logbook's last sessions with only what the summary counts: no title, shop, amount nor note.
fn summary(book: &Value) -> Value {
    let sessions: Vec<&Value> = book["sessions"].as_array().into_iter().flatten().take(MAX_STARTS).collect();
    let list = |session: &Value, key: &str| session[key].as_array().cloned().unwrap_or_default();
    let ships = sessions.iter().flat_map(|session| list(session, "ships"));
    let names = ships.filter_map(|ship| Some((ship.as_str()?.to_owned(), book["names"].get(ship.as_str()?)?.clone())));
    let names: Values = names.collect();
    let sessions = sessions.iter().enumerate().map(|(index, session)| {
        let missions = list(session, "missions").into_iter().map(|mission| json!({"state": mission["state"]}));
        let blueprints = list(session, "blueprints").into_iter().map(|blueprint| json!({"name": "Blueprint", "at": blueprint["at"]}));
        json!({
            "id": index.to_string(),
            "branch": session["branch"],
            "started": session["started"],
            "ended": session["ended"],
            "visits": session["visits"],
            "universe": session["universe"],
            "live": session["live"],
            "ships": session["ships"],
            "quantum": session["quantum"],
            "missions": missions.collect::<Vec<_>>(),
            "blueprints": blueprints.collect::<Vec<_>>(),
        })
    });
    json!({"sessions": sessions.collect::<Vec<_>>(), "names": names})
}

/// For the end of the stream.
async fn session(State(app): State<Shared>) -> Json<Value> {
    let theme = app.stream_card_view()["appTheme"].take();
    let Json(book) = logbook::get_logbook(State(app)).await;
    let mut summary = summary(&book);
    summary["appTheme"] = theme;
    Json(summary)
}

/// Listens while it is on.
pub async fn run(app: Shared) {
    if !OFFERED {
        return;
    }
    let card = &app.stream_card;
    let mut on = card.on.subscribe();
    loop {
        if on.wait_for(|on| *on).await.is_err() {
            return;
        }
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, card.port)).await else {
            card.show(|used| used.port_taken = true);
            let _ = tokio::time::timeout(card.retry, turned_off(on.clone())).await;
            continue;
        };
        card.show(|used| (used.listening, used.port_taken) = (true, false));
        let serving = axum::serve(listener, card_router(app.clone())).with_graceful_shutdown(turned_off(on.clone()));
        tokio::select! {
            _ = serving => {}
            () = async {
                turned_off(on.clone()).await;
                tokio::time::sleep(CLOSING_TIME).await;
            } => {}
        }
        card.show(|used| used.listening = false);
    }
}

// --- on the PC ------------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    if !OFFERED {
        return Router::new();
    }
    Router::new().route("/api/stream-card", post(change)).route("/api/stream-card/test", post(test))
}

/// Shows an example, wherever the player is.
async fn test(State(app): State<Shared>) -> Json<Value> {
    app.stream_card.show(|used| used.tests += 1);
    Json(json!({}))
}

/// `{enabled, foot, missions, blueprints, quantum}`: those given change.
async fn change(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let given = body.as_object().filter(|given| !given.is_empty() && given.values().all(Value::is_boolean));
    let given = given.ok_or("Each setting must be true or false.")?;
    let card = &app.stream_card;
    let enabled = given.get("enabled").map_or(*card.on.borrow(), |on| on == true);
    let options = card.used().options.with(&body);
    let mut file = options.json();
    file["enabled"] = enabled.into();
    let saved = settings::write(&card.path, &file);
    // Off holds until the app closes, even when it cannot be saved.
    if !enabled || saved.is_ok() {
        card.on.send_replace(enabled);
        card.show(|used| (used.port_taken, used.options) = (false, options));
    }
    saved.map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    Ok(Json(card.state()))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpStream,
    };

    use super::*;
    use crate::keys::Sender;

    /// Also run with the builds' own choice: `cargo test --features players players_do_not_get_it_yet`.
    #[test]
    fn players_do_not_get_it_yet() {
        let folder = settings::test_folder();
        settings::write(&folder.join(SETTING), &json!({"enabled": true})).unwrap();
        let state = StreamCard::load(&folder, Arc::new(Notify::new())).state();
        assert_eq!((state.is_null(), routes().has_routes()), (settings::FOR_PLAYERS, !settings::FOR_PLAYERS));
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn nothing_says_who_or_where() {
        for path in ["vehicle.state.class_name", "vehicle.state.shields.faces.0"] {
            assert!(shown(path, false), "{path}");
        }
        for path in ["actor.state.player_name", "vehicle.state.name", "actor.state.location.name", "vehicle.state.shields.level", QUANTUM_STATE] {
            assert!(!shown(path, true), "{path}");
        }
        assert!(shown("actor.vitals.health.current", true) && !shown("actor.vitals.health.current", false));
    }

    #[test]
    fn only_what_is_ticked_leaves() {
        let folder = settings::test_folder();
        let card = StreamCard::load(&folder, Arc::default());
        let values = json!({
            "vehicle.state.class_name": "TEST_Ship", "vehicle.state.name": "TestPilot's own", "actor.vitals.heart_rate": 70,
            QUANTUM_STATE: "QUANTUM_TRAVEL_STATE_TRAVELING", "vehicle.state.quantum_travel.destination.display_name": "Secret Place",
        });
        let values = values.as_object().unwrap();
        let missions = json!({
            "missions": [
                {"id": "a", "title": "Go to Secret Place <EM4>[175 Rep]</EM4>", "state": "completed", "endedAt": "2026-12-23T10:00:00.000Z"},
                {"id": "b", "title": "Not Done", "state": "active", "endedAt": null},
            ],
            "received": [{"name": "Test Blade", "at": "2026-12-23T10:00:01.000Z", "mission": "Go to Secret Place", "wanted": true}],
        });
        let (kept, news) = card.view(values, &missions);
        assert_eq!(kept.keys().collect::<Vec<_>>(), ["actor.vitals.heart_rate", "vehicle.state.class_name"]);
        let blade = json!([{"name": "Test Blade", "at": "2026-12-23T10:00:01.000Z"}]);
        assert_eq!(news, json!({"missions": [], "blueprints": blade, "quantum": true, "tests": 0}));

        card.used().options = Options { foot: false, missions: true, blueprints: false, quantum: false };
        let (kept, news) = card.view(values, &missions);
        assert_eq!(kept.len(), 1);
        let done = json!([{"id": "a", "title": "Go to Secret Place", "at": "2026-12-23T10:00:00.000Z"}]);
        assert_eq!(news, json!({"missions": done, "blueprints": [], "quantum": false, "tests": 0}));
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn the_summary_only_counts() {
        let book = json!({
            "sessions": [{
                "id": "LIVE/Build(1)", "branch": "LIVE", "started": "2026-12-23T10:00:00Z", "ended": "2026-12-23T11:00:00Z", "live": true,
                "universe": true, "visits": [], "ships": ["TEST_Ship"], "quantum": 2, "note": "Secret note", "gain": 5000,
                "missions": [{"title": "Go to Secret Place", "state": "completed"}],
                "blueprints": [{"name": "Test Blade", "at": "2026-12-23T10:30:00Z", "mission": "Go to Secret Place"}],
                "purchases": [{"shop": "Secret Shop", "item": "TEST_Item", "quantity": 1, "price": 5}],
            }],
            "names": {"TEST_Ship": "Test Ship", "TEST_Item": "Test Item"},
        });
        let told = summary(&book);
        assert_eq!(told["names"], json!({"TEST_Ship": "Test Ship"}));
        assert_eq!((&told["sessions"][0]["missions"], &told["sessions"][0]["quantum"]), (&json!([{"state": "completed"}]), &json!(2)));
        let text = told.to_string();
        assert!(["Secret", "Build", "gain", "Blade", "Item"].iter().all(|word| !text.contains(word)), "{text}");
    }

    /// The answer's start: a stream goes on.
    async fn ask(port: u16, path: &str, host: &str, origin: Option<&str>, until: &str) -> String {
        let origin = origin.map(|origin| format!("Origin: {origin}\r\n")).unwrap_or_default();
        let request = format!("GET {path} HTTP/1.1\r\nHost: {host}\r\n{origin}Connection: close\r\n\r\n");
        let mut socket = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.unwrap();
        socket.write_all(request.as_bytes()).await.unwrap();
        let mut answer = Vec::new();
        let reading = async {
            while !String::from_utf8_lossy(&answer).contains(until) && socket.read_buf(&mut answer).await.unwrap() > 0 {}
        };
        tokio::time::timeout(Duration::from_secs(5), reading).await.expect("an answer");
        String::from_utf8_lossy(&answer).into_owned()
    }

    async fn until(what: impl Fn() -> bool) {
        let waiting = async {
            while !what() {
                tokio::time::sleep(Duration::from_millis(10)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(8), waiting).await.expect("in time");
    }

    #[tokio::test]
    async fn it_shows_only_its_card_and_only_while_it_is_on() {
        let folder = settings::test_folder();
        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let port = taken.local_addr().unwrap().port();
        let mut app = server::app(String::new(), folder.clone(), Sender::new());
        let card = &mut Arc::get_mut(&mut app).unwrap().stream_card;
        (card.port, card.retry) = (port, Duration::from_millis(100));
        tokio::spawn(run(app.clone()));
        let status = || app.stream_card.state()["status"].as_str().unwrap().to_owned();
        let set = |on: bool| change(State(app.clone()), Body(json!({"enabled": on})));
        assert_eq!(status(), "off", "until the player turns it on");

        assert!(set(true).await.is_ok());
        until(|| status() == "port").await;
        drop(taken);
        until(|| app.stream_card.used().listening).await;
        assert_eq!(status(), "waiting");
        assert!(change(State(app.clone()), Body(json!({"missions": true}))).await.is_ok());
        assert!(change(State(app.clone()), Body(json!({"missions": "yes"}))).await.is_err());
        let saved = json!({"enabled": true, "foot": true, "missions": true, "blueprints": true, "quantum": true});
        assert_eq!(settings::read(&folder.join(SETTING)).unwrap(), Some(saved));

        let host = format!("127.0.0.1:{port}");
        for (path, host, origin, expected) in [
            ("/card", &*host, None, "200"),
            ("/card/events", &host, None, "200"),
            ("/summary", &host, None, "200"),
            ("/summary/session", &host, None, "200"),
            ("/summary/session", &host, Some("https://example.com"), "403"),
            ("/card/events", &host, Some("https://example.com"), "403"),
            ("/card/events", "example.com", None, "421"),
            ("/", &host, None, "404"),
            ("/ws", &host, None, "404"),
            ("/api/logbook", &host, None, "404"),
            ("/api/stream-card", &host, None, "404"),
        ] {
            let answer = ask(port, path, host, origin, "\r\n\r\n").await;
            assert!(answer.starts_with(&format!("HTTP/1.1 {expected}")), "{path} {host} {origin:?}: {answer}");
        }

        let page = tokio::spawn({
            let host = host.clone();
            async move { ask(port, "/card/events", &host, None, "never sent").await }
        });
        until(|| status() == "connected").await;
        assert!(set(false).await.is_ok());
        let stream = page.await.unwrap(); // ended by turning it off
        assert!(stream.contains("\"live\":false"), "{stream}");
        assert_eq!(status(), "off");
        until(|| !app.stream_card.used().listening).await;
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.is_err());
        until(|| app.stream_card.used().pages == 0).await;
        fs::remove_dir_all(folder).unwrap();
    }
}
