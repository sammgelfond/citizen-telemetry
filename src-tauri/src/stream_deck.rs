//! SETTINGS → STREAM DECK: the player's cockpit buttons on an Elgato Stream Deck, through a plugin of its own.
//!
//! Off until the player turns it on. The plugin gets a port of its own, on this PC only, with one address: a WebSocket.
//! Port and token change each time and are written in the settings folder, where the plugin reads them: a web page can
//! read neither. The plugin names a saved button, never a key: a press follows the rules of the cockpit's (press.rs).

use std::{
    env, io,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    process::Command,
    ptr,
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{
        Request, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio::{
    net::TcpListener,
    sync::{Notify, mpsc, watch},
    time::Instant,
};
use windows_sys::Win32::{
    Foundation::ERROR_SUCCESS,
    System::Registry::{HKEY_CLASSES_ROOT, RRF_RT_REG_SZ, RegGetValueW},
};

use crate::{
    app_log::{self, say},
    cockpit, press,
    server::{self, Body, Failure, Shared, error},
    settings,
};

/// Read by the plugin: `{enabled, port, token}`.
const SETTING: &str = "stream-deck.json";
/// The plugin itself, built by stream-deck/build.mjs: the one made for this app, so it always matches.
const PLUGIN: &[u8] = include_bytes!("../../stream-deck/dist/CitizenTelemetry.streamDeckPlugin");
const PLUGIN_FILE: &str = "CitizenTelemetry.streamDeckPlugin";
/// What opens such a file, as the Stream Deck software tells Windows.
const OPENED_BY: &str = r"StreamDeck.streamDeckPlugin\shell\open\command";
/// The plugin says when the app is too old for it, or too new.
const PROTOCOL: u32 = 1;
/// At most 5 readings a second: a key of the deck is a picture, sent over USB.
const INTERVAL: Duration = Duration::from_millis(200);
const PING_INTERVAL: Duration = Duration::from_secs(25);
const RETRY: Duration = Duration::from_secs(5);
const CLOSING_TIME: Duration = Duration::from_secs(1);
const MAX_MESSAGE: usize = 64 * 1024;
const MAX_ANSWER: usize = 64 * 1024;
/// More than the keys of the largest deck, on every page.
const MAX_FIELDS: usize = 512;
/// Presses waiting for their answer.
const MAX_PRESSES: usize = 16;

#[derive(Default)]
struct Link {
    /// The plugins connected: one, unless the player runs several copies of the Stream Deck software.
    plugins: usize,
    /// The version of the last one to connect.
    version: Option<String>,
    problem: Option<String>,
}

pub struct StreamDeck {
    path: PathBuf,
    /// Counts the changes, odd while it is on: turned off then on again at once, it still starts over.
    turn: watch::Sender<u64>,
    link: Mutex<Link>,
    /// Held while the file is written, so that it always says the last choice.
    writing: Mutex<()>,
    changed: Arc<Notify>,
}

fn is_on(turn: u64) -> bool {
    turn % 2 == 1
}

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

pub fn new_token() -> io::Result<String> {
    let mut random = [0_u8; 32];
    getrandom::fill(&mut random).map_err(io::Error::other)?;
    Ok(random.iter().map(|byte| format!("{byte:02x}")).collect())
}

impl StreamDeck {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let path = folder.join(SETTING);
        let on = settings::read(&path).ok().flatten().unwrap_or_default()["enabled"] == true;
        Self { path, turn: watch::Sender::new(on.into()), link: Mutex::default(), writing: Mutex::default(), changed }
    }

    /// For the windows: never the token.
    pub fn state(&self) -> Value {
        let (on, link) = (is_on(*self.turn.borrow()), locked(&self.link));
        let status = match () {
            () if !on => "off",
            () if link.problem.is_some() => "problem",
            () if link.plugins > 0 => "connected",
            () => "waiting",
        };
        let outdated = status == "connected" && link.version.as_deref() != Some(app_log::version());
        json!({"enabled": on, "status": status, "problem": link.problem.as_ref().filter(|_| on), "outdated": outdated})
    }

    fn show(&self, change: impl FnOnce(&mut Link)) {
        change(&mut locked(&self.link));
        self.changed.notify_one();
    }

    fn set(&self, on: bool) -> io::Result<()> {
        let _writing = locked(&self.writing);
        if on == is_on(*self.turn.borrow()) {
            return Ok(());
        }
        let saved = settings::write(&self.path, &json!({"enabled": on}));
        // Off holds until the app closes, even when it cannot be saved.
        if !on || saved.is_ok() {
            self.turn.send_modify(|turn| *turn += 1);
            self.show(|link| link.problem = None);
        }
        saved
    }

    /// Where the plugin finds the app, unless it was turned off meanwhile.
    fn publish(&self, turn: u64, port: u16, token: &str) -> io::Result<()> {
        let _writing = locked(&self.writing);
        if *self.turn.borrow() != turn {
            return Ok(());
        }
        settings::write(&self.path, &json!({"enabled": true, "port": port, "token": token}))
    }
}

async fn turned(mut turns: watch::Receiver<u64>, from: u64) {
    let _ = turns.wait_for(|turn| *turn != from).await;
}

/// Listens while it is on.
pub async fn run(app: Shared) {
    let deck = &app.stream_deck;
    let mut turns = deck.turn.subscribe();
    loop {
        let Ok(turn) = turns.wait_for(|turn| is_on(*turn)).await.map(|turn| *turn) else { return };
        let opened = async {
            let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await?;
            let token = new_token()?;
            deck.publish(turn, listener.local_addr()?.port(), &token)?;
            io::Result::Ok((listener, token))
        };
        let (listener, token) = match opened.await {
            Ok(opened) => opened,
            Err(problem) => {
                deck.show(|link| link.problem = Some(format!("The plugin cannot reach the app: {problem}")));
                let _ = tokio::time::timeout(RETRY, turned(turns.clone(), turn)).await;
                continue;
            }
        };
        deck.show(|link| link.problem = None);
        let off = || turned(turns.clone(), turn);
        let serving = axum::serve(listener, plugin_router(app.clone(), token.into(), turn)).with_graceful_shutdown(off());
        tokio::select! {
            _ = serving => {}
            () = async {
                off().await;
                tokio::time::sleep(CLOSING_TIME).await;
            } => {}
        }
    }
}

// --- for the plugin -----------------------------------------------------------------------------------------

/// The plugin only: a web page always gives its Origin, and cannot know the token.
async fn guard(State(token): State<Arc<str>>, request: Request, next: Next) -> Response {
    let headers = request.headers();
    if server::host_name(headers) != Some("127.0.0.1") {
        return error(StatusCode::MISDIRECTED_REQUEST, "Unknown host.");
    }
    if headers.contains_key(header::ORIGIN) {
        return error(StatusCode::FORBIDDEN, "Web pages cannot use this.");
    }
    let given = headers.get(header::AUTHORIZATION).and_then(|value| value.to_str().ok()?.strip_prefix("Bearer "));
    if given != Some(&*token) {
        return error(StatusCode::UNAUTHORIZED, "Wrong token.");
    }
    next.run(request).await
}

fn plugin_router(app: Shared, token: Arc<str>, turn: u64) -> Router {
    let connect = async move |State(app): State<Shared>, headers: HeaderMap, upgrade: WebSocketUpgrade| {
        let version = headers.get("x-plugin-version").and_then(|version| Some(version.to_str().ok()?.to_owned()));
        upgrade.max_message_size(MAX_MESSAGE).on_upgrade(async move |socket| {
            let _plugin = Plugin::new(app.clone(), version);
            let off = turned(app.stream_deck.turn.subscribe(), turn);
            tokio::select! {
                () = off => {}
                () = serve(&app, socket) => {}
            }
        })
    };
    Router::new().route("/deck", get(connect)).layer(middleware::from_fn_with_state(token, guard)).with_state(app)
}

/// A plugin connected, until its socket closes.
struct Plugin(Shared);

impl Plugin {
    fn new(app: Shared, version: Option<String>) -> Self {
        app.stream_deck.show(|link| (link.plugins, link.version) = (link.plugins + 1, version));
        Self(app)
    }
}

impl Drop for Plugin {
    fn drop(&mut self) {
        self.0.stream_deck.show(|link| link.plugins -= 1);
    }
}

/// What the plugin was told last, to tell it only what changed.
#[derive(Default)]
struct Told {
    controls: Option<u64>,
    readings: Value,
}

/// The cockpit in use when it changed (another ship may have its own), then the values the keys show.
fn news(app: &Shared, told: &mut Told, fields: &[String]) -> Vec<Value> {
    let mut news = Vec::new();
    let (revision, readings) = app.deck_view(fields);
    if told.controls != Some(revision) {
        told.controls = Some(revision);
        news.push(match cockpit::in_use(app) {
            Ok((profile, controls)) => json!({"type": "controls", "profile": profile, "panels": controls["panels"]}),
            Err(Failure(_, problem)) => json!({"type": "controls", "profile": null, "panels": [], "error": problem}),
        });
    }
    if told.readings != readings {
        told.readings = readings.clone();
        news.push(readings);
    }
    news
}

async fn serve(app: &Shared, socket: WebSocket) {
    let (mut output, mut input) = socket.split();
    let (answers, mut answered) = mpsc::channel::<Value>(MAX_PRESSES);
    let mut states = app.states();
    let (mut told, mut fields) = (Told::default(), Vec::new());
    let mut ping = tokio::time::interval(PING_INTERVAL);
    let mut waiting = vec![json!({"type": "hello", "protocol": PROTOCOL, "version": app_log::version()})];
    let mut look = true;
    let mut next = Instant::now();
    loop {
        if look {
            states.mark_unchanged();
            waiting.extend(news(app, &mut told, &fields));
            next = Instant::now() + INTERVAL;
            look = false;
        }
        for message in waiting.drain(..) {
            if output.send(Message::Text(message.to_string().into())).await.is_err() {
                return;
            }
        }
        let changed = async {
            tokio::time::sleep_until(next).await;
            states.changed().await
        };
        tokio::select! {
            changed = changed => match changed {
                Ok(()) => look = true,
                Err(_) => return,
            },
            Some(answer) = answered.recv() => waiting.push(answer),
            _ = ping.tick() => if output.send(Message::Ping(Default::default())).await.is_err() {
                return;
            },
            received = input.next() => match received {
                Some(Ok(Message::Text(text))) => match ask(app, &text, &answers) {
                    Asked::Watch(names) => (fields, look) = (names, true),
                    Asked::Answer(answer) => waiting.push(answer),
                    Asked::Later => {}
                },
                Some(Ok(Message::Close(_)) | Err(_)) | None => return,
                Some(Ok(_)) => {}
            },
        }
    }
}

enum Asked {
    Watch(Vec<String>),
    Answer(Value),
    /// A press answers when it is done: a sequence takes seconds, and its second press stops it.
    Later,
}

fn ask(app: &Shared, text: &str, answers: &mpsc::Sender<Value>) -> Asked {
    let asked: Value = serde_json::from_str(text).unwrap_or_default();
    match asked["type"].as_str() {
        // The values its keys show: nothing else is sent.
        Some("watch") => {
            let names = asked["fields"].as_array().into_iter().flatten().filter_map(Value::as_str);
            Asked::Watch(names.take(MAX_FIELDS).map(str::to_owned).collect())
        }
        Some("press") => {
            let id = asked["id"].clone();
            let Ok(place) = answers.clone().try_reserve_owned() else {
                return Asked::Answer(json!({"type": "pressed", "id": id, "ok": false, "error": "Too many presses at once."}));
            };
            let app = app.clone();
            tokio::spawn(async move { place.send(pressed(app, id, &asked).await) });
            Asked::Later
        }
        _ => Asked::Answer(json!({"type": "error", "error": "Unknown message."})),
    }
}

/// Like a phone's press: the game is never brought forward, and nothing is typed in another app.
async fn pressed(app: Shared, id: Value, asked: &Value) -> Value {
    let response = press::press_saved(app, asked, true).await.unwrap_or_else(IntoResponse::into_response);
    let ok = response.status().is_success();
    let body = axum::body::to_bytes(response.into_body(), MAX_ANSWER).await.unwrap_or_default();
    let body: Value = serde_json::from_slice(&body).unwrap_or_default();
    json!({"type": "pressed", "id": id, "ok": ok, "error": body["error"]})
}

// --- on the PC --------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/stream-deck", post(enable)).route("/api/stream-deck/install", post(install))
}

async fn enable(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let on = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    app.stream_deck.set(on).map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    Ok(Json(app.stream_deck.state()))
}

/// The program in a command such as `"C:\…\StreamDeck.exe" "%1"`.
fn program(command: &str) -> Option<PathBuf> {
    let path = command.trim().strip_prefix('"')?.split_once('"')?.0;
    Path::new(path).file_name()?.eq_ignore_ascii_case("StreamDeck.exe").then(|| path.into())
}

/// The Stream Deck software, when it is installed.
fn software() -> Option<PathBuf> {
    let key: Vec<u16> = OPENED_BY.encode_utf16().chain([0]).collect();
    let mut text = vec![0_u16; 1024];
    let mut size = (text.len() * 2) as u32;
    // SAFETY: the key ends with a zero, and `size` is the room in `text`, in bytes.
    let result = unsafe {
        let data = text.as_mut_ptr().cast();
        RegGetValueW(HKEY_CLASSES_ROOT, key.as_ptr(), ptr::null(), RRF_RT_REG_SZ, ptr::null_mut(), data, &mut size)
    };
    let command = String::from_utf16_lossy(&text[..size as usize / 2]);
    if result != ERROR_SUCCESS {
        return None;
    }
    program(command.trim_end_matches('\0')).filter(|path| path.is_file())
}

/// Hands the plugin to the Stream Deck software, which asks the player before it installs it.
async fn install(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    let file = app.folder.join(PLUGIN_FILE);
    settings::write_bytes(&file, PLUGIN).map_err(|problem| Failure::broken("Could not write the plugin", problem))?;
    // In a test or with a made-up game, nothing leaves the app: see CLAUDE.md.
    if cfg!(test) || env::var_os("CT_GAME_FOLDER").is_some() {
        say!("The Stream Deck plugin is ready to install.");
        return Ok(Json(json!({"ok": true})));
    }
    let software = software();
    let software = software.ok_or_else(|| Failure(StatusCode::CONFLICT, "The Stream Deck software is not installed on this PC.".into()))?;
    // From its own folder: started from ours, it would keep it busy, and an update could not replace it.
    let folder = software.parent().unwrap_or(&app.folder);
    let opened = Command::new(&software).arg(&file).current_dir(folder).spawn();
    opened.map_err(|problem| Failure::broken("Could not open the Stream Deck software", problem))?;
    Ok(Json(json!({"ok": true})))
}

#[cfg(test)]
mod tests {
    use std::{fs, sync::atomic::Ordering};

    use tokio::net::TcpStream;
    use tokio_tungstenite::{
        MaybeTlsStream, WebSocketStream,
        tungstenite::{self, client::IntoClientRequest},
    };

    use super::*;
    use crate::keys::{Sender, tests::Fake};

    type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

    struct Desk {
        app: Shared,
        keyboard: Arc<Fake>,
    }

    impl Desk {
        /// Made-up buttons and a fake keyboard, never connected to a game.
        fn new() -> Self {
            let folder = settings::test_folder();
            let step = |code: &str, wait: u64| json!({"key": {"code": code}, "delayMs": wait});
            let buttons = json!([
                {"id": "gear", "label": "GEAR", "key": {"code": "KeyN"}, "actions": [{"id": "up", "key": {"code": "KeyU"}}]},
                {"id": "takeoff", "label": "T", "press": "sequence", "steps": [step("KeyU", 5000), step("KeyN", 0)]},
            ]);
            settings::write(&folder.join("controls.json"), &json!({"panels": [{"id": "p", "title": "P", "buttons": buttons}]})).unwrap();
            let keyboard = Arc::new(Fake::default());
            let app = server::app("127.0.0.1:1".into(), folder, Sender::with(Box::new(keyboard.clone())));
            tokio::spawn(app.clone().publish());
            tokio::spawn(run(app.clone()));
            Self { app, keyboard }
        }

        async fn set(&self, on: bool) {
            let answer = enable(State(self.app.clone()), Body(json!({"enabled": on}))).await.unwrap();
            assert_eq!(answer.0["enabled"], on);
        }

        fn file(&self) -> Value {
            settings::read(&self.app.folder.join(SETTING)).unwrap().unwrap_or_default()
        }

        /// Turned on, once the plugin can find it.
        async fn on(&self) -> (u64, String) {
            self.set(true).await;
            until(|| self.file()["port"].is_u64()).await;
            let file = self.file();
            (file["port"].as_u64().unwrap(), file["token"].as_str().unwrap().to_owned())
        }

        fn status(&self) -> String {
            self.app.stream_deck.state()["status"].as_str().unwrap().to_owned()
        }
    }

    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.app.folder);
        }
    }

    async fn until(what: impl Fn() -> bool) {
        let waiting = async {
            while !what() {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(8), waiting).await.expect("in time");
    }

    async fn connect(port: u64, headers: &[(&'static str, &str)]) -> Result<Socket, u16> {
        let mut request = format!("ws://127.0.0.1:{port}/deck").into_client_request().unwrap();
        for (name, value) in headers {
            request.headers_mut().insert(*name, value.parse().unwrap());
        }
        match tokio_tungstenite::connect_async(request).await {
            Ok((socket, _)) => Ok(socket),
            Err(tungstenite::Error::Http(answer)) => Err(answer.status().as_u16()),
            Err(problem) => panic!("{problem}"),
        }
    }

    /// The next message that is not a ping, or None once closed.
    async fn next(socket: &mut Socket) -> Option<Value> {
        let wait = async {
            loop {
                match socket.next().await {
                    Some(Ok(tungstenite::Message::Text(text))) => return serde_json::from_str(&text).ok(),
                    Some(Ok(tungstenite::Message::Close(_)) | Err(_)) | None => return None,
                    Some(Ok(_)) => {}
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(5), wait).await.expect("a message, or the end")
    }

    async fn say(socket: &mut Socket, message: Value) {
        socket.send(tungstenite::Message::text(message.to_string())).await.unwrap();
    }

    /// Connected, after the first three messages.
    async fn plugged(desk: &Desk) -> Socket {
        let (port, token) = desk.on().await;
        let mut socket = connect(port, &[("authorization", &format!("Bearer {token}"))]).await.unwrap();
        let hello = next(&mut socket).await.unwrap();
        assert_eq!((&hello["type"], &hello["protocol"]), (&json!("hello"), &json!(PROTOCOL)));
        let controls = next(&mut socket).await.unwrap();
        assert_eq!((&controls["type"], &controls["profile"]), (&json!("controls"), &json!("default")));
        assert_eq!(controls["panels"][0]["buttons"][0]["label"], "GEAR");
        assert_eq!(next(&mut socket).await.unwrap(), json!({"type": "readings", "connected": false, "values": {}, "running": null}));
        socket
    }

    #[tokio::test]
    async fn only_the_plugin_connects_and_only_while_it_is_on() {
        let desk = Desk::new();
        assert_eq!((desk.status(), desk.file()), ("off".into(), Value::Null));
        let (port, token) = desk.on().await;
        assert_eq!((desk.status(), token.len()), ("waiting".into(), 64));
        assert!(!desk.app.stream_deck.state().to_string().contains(&token));
        let bearer = format!("Bearer {token}");
        for (headers, status) in [
            (vec![], 401),
            (vec![("authorization", "Bearer 0000")], 401),
            (vec![("authorization", &*bearer), ("origin", "https://example.com")], 403),
            (vec![("authorization", &*bearer), ("host", "example.com")], 421),
        ] {
            assert_eq!(connect(port, &headers).await.err(), Some(status), "{headers:?}");
        }
        let mut socket = connect(port, &[("authorization", &bearer)]).await.unwrap();
        until(|| desk.status() == "connected").await;

        // Off then on at once: the old socket closes, and the old token is worth nothing.
        desk.set(false).await;
        assert_eq!((desk.status(), desk.file()), ("off".into(), json!({"enabled": false})));
        let (new_port, new_token) = desk.on().await;
        assert_ne!(token, new_token);
        while next(&mut socket).await.is_some() {}
        until(|| desk.status() == "waiting").await;
        assert_eq!(connect(new_port, &[("authorization", &bearer)]).await.err(), Some(401));

        desk.set(false).await;
        until(|| std::net::TcpStream::connect(("127.0.0.1", new_port as u16)).is_err()).await;
    }

    #[test]
    fn only_the_stream_deck_software_gets_the_plugin() {
        let found = program(r#""C:\Program Files\Elgato\StreamDeck\StreamDeck.exe" "%1""#);
        assert_eq!(found, Some(r"C:\Program Files\Elgato\StreamDeck\StreamDeck.exe".into()));
        for other in ["", "StreamDeck.exe", r#""C:\Windows\notepad.exe" "%1""#, r#""C:\StreamDeck.exe"#] {
            assert_eq!(program(other), None, "{other}");
        }
    }

    #[tokio::test]
    async fn the_plugin_comes_with_the_app() {
        let desk = Desk::new();
        assert!(install(State(desk.app.clone())).await.is_ok());
        let mut zip = zip::ZipArchive::new(fs::File::open(desk.app.folder.join(PLUGIN_FILE)).unwrap()).unwrap();
        let manifest = zip.by_name("com.citizentelemetry.cockpit.sdPlugin/manifest.json").unwrap();
        let manifest: Value = serde_json::from_reader(manifest).unwrap();
        let version = app_log::version().split('-').next().unwrap();
        assert_eq!(manifest["Version"], format!("{version}.0"), "run node stream-deck/build.mjs");

        let (port, token) = desk.on().await;
        let bearer = format!("Bearer {token}");
        for (version, outdated) in [(app_log::version(), false), ("0.0.1", true)] {
            let _socket = connect(port, &[("authorization", &bearer), ("x-plugin-version", version)]).await.unwrap();
            until(|| desk.status() == "connected" && desk.app.stream_deck.state()["outdated"] == outdated).await;
        }
    }

    #[tokio::test]
    async fn a_press_follows_the_cockpits_rules() {
        let desk = Desk::new();
        let mut socket = plugged(&desk).await;
        say(&mut socket, json!({"type": "press", "id": 1, "buttonId": "gear"})).await;
        assert_eq!(next(&mut socket).await.unwrap(), json!({"type": "pressed", "id": 1, "ok": true, "error": null}));
        say(&mut socket, json!({"type": "press", "id": 2, "buttonId": "gear", "action": "up"})).await;
        assert_eq!(next(&mut socket).await.unwrap()["ok"], true);
        assert_eq!(desk.keyboard.downs().len(), 2, "one press, one key");

        // Only what is saved: a key named by the message is ignored.
        say(&mut socket, json!({"type": "press", "id": 3, "buttonId": "nope", "key": {"code": "KeyN"}})).await;
        let refused = next(&mut socket).await.unwrap();
        assert_eq!((&refused["ok"], refused["error"].is_string()), (&json!(false), true));

        desk.keyboard.in_front.store(false, Ordering::Relaxed);
        say(&mut socket, json!({"type": "press", "id": 4, "buttonId": "gear"})).await;
        assert_eq!(next(&mut socket).await.unwrap()["ok"], false);
        assert_eq!((desk.keyboard.downs().len(), *desk.keyboard.focused.lock().unwrap()), (2, 0), "nothing typed elsewhere");
    }

    #[tokio::test]
    async fn a_second_press_stops_a_sequence() {
        let desk = Desk::new();
        let mut socket = plugged(&desk).await;
        say(&mut socket, json!({"type": "press", "id": 1, "buttonId": "takeoff"})).await;
        let running = loop {
            let message = next(&mut socket).await.unwrap();
            if message["type"] == "readings" && !message["running"].is_null() {
                break message["running"].clone();
            }
        };
        assert_eq!(running, json!({"buttonId": "takeoff", "step": 1, "steps": 2}));
        tokio::time::sleep(Duration::from_millis(450)).await; // not a double-click
        say(&mut socket, json!({"type": "press", "id": 2, "buttonId": "takeoff"})).await;
        let mut ended = Vec::new();
        while ended.len() < 2 {
            let message = next(&mut socket).await.unwrap();
            if message["type"] == "pressed" {
                assert_eq!(message["ok"], true);
                ended.push(message["id"].as_u64().unwrap());
            }
        }
        ended.sort_unstable();
        assert_eq!((ended, desk.keyboard.downs().len()), (vec![1, 2], 1));
    }

    #[tokio::test]
    async fn only_the_values_its_keys_show_are_sent() {
        let desk = Desk::new();
        let mut socket = plugged(&desk).await;
        desk.app.receive_values(json!({"a.speed": 12.5, "a.secret": 1}));
        desk.app.pretend_connected();
        say(&mut socket, json!({"type": "watch", "fields": ["a.speed", "a.missing"]})).await;
        let readings = loop {
            let message = next(&mut socket).await.unwrap();
            if message["values"] != json!({}) {
                break message;
            }
        };
        assert_eq!(readings, json!({"type": "readings", "connected": true, "values": {"a.speed": 12.5}, "running": null}));

        // Another value changes: nothing to say. The cockpit is saved: it is told.
        desk.app.receive_values(json!({"a.speed": 12.5, "a.secret": 2}));
        desk.app.bump("controls", &Default::default());
        assert_eq!(next(&mut socket).await.unwrap()["type"], "controls");
        say(&mut socket, json!({"type": "what"})).await;
        assert_eq!(next(&mut socket).await.unwrap()["type"], "error");
    }
}
