//! KEEP IN STEP (LOGBOOK → BLUEPRINTS → TO CRAFT): the blueprints the player ticks on scmdb.net, as they tick them.
//!
//! The site's "sync sinks" (https://scmdb.net/docs/sync-sink-schema.md) are made for other tools: the player gives it an
//! address, and its page, open in their browser, posts there what changes. The address is this PC's, with a secret in it.
//! Off until the player turns it on. Only the blueprints' names are read: each message also holds the player's account
//! and name on the site, which are never kept, shown nor logged. Nothing goes back to the site.

use std::{
    collections::HashMap,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Path as UrlPath, Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::post,
};
use chrono::Utc;
use serde_json::{Value, json};
use tokio::{
    net::TcpListener,
    sync::{Notify, watch},
};

use crate::{
    crafting::{self, MOST_IMPORTED},
    rewards::{blueprint_key, known_name},
    scmdb::ORIGINS,
    server::{self, Body, Failure, Shared, error},
    settings,
    stream_deck::new_token,
};

/// Always the same: the address given to the site holds it.
const PORT: u16 = 23471;
const SETTING: &str = "scmdb-sync.json";
/// The only version of the messages there is.
const SCHEMA: u64 = 1;
const NEWS: usize = 4;
const RETRY: Duration = Duration::from_secs(5);
const CLOSING_TIME: Duration = Duration::from_secs(1);

/// The messages may come in any order, and twice: the last word of the site counts, by its own clock.
#[derive(Default)]
struct Order {
    /// When the last whole list was made.
    whole: i64,
    /// By blueprint, what was said since: when, its name, and whether the player has it.
    since: HashMap<String, (i64, String, bool)>,
}

impl Order {
    /// The list as it is now, or None when a newer one came before.
    fn whole(&mut self, at: i64, mut owned: Vec<String>) -> Option<Vec<String>> {
        if at <= self.whole {
            return None;
        }
        self.whole = at;
        self.since.retain(|_, (when, _, _)| *when > at);
        for (name, has) in self.since.values().map(|(_, name, has)| (name, *has)) {
            set(&mut owned, name, has);
        }
        Some(owned)
    }

    /// Whether this is news.
    fn change(&mut self, at: i64, name: &str, has: bool) -> bool {
        let key = blueprint_key(name);
        if at < self.whole || self.since.get(&key).is_some_and(|(when, _, _)| *when >= at) {
            return false;
        }
        self.since.insert(key, (at, name.to_owned(), has));
        true
    }
}

fn set(names: &mut Vec<String>, name: &str, has: bool) {
    let key = blueprint_key(name);
    let known = names.iter().any(|known| blueprint_key(known) == key);
    match has {
        true if !known => names.push(name.to_owned()),
        false if known => names.retain(|known| blueprint_key(known) != key),
        _ => {}
    }
}

#[derive(Default)]
struct Link {
    token: Option<String>,
    /// The last message, in milliseconds; None since it was turned on, or since the address changed.
    at: Option<i64>,
    /// The last ones, the newest first: `{at, count}` for a whole list, `{at, name, has}` for one blueprint.
    news: Vec<Value>,
    order: Order,
    listening: bool,
    port_taken: bool,
    /// The site speaks another version.
    unknown: bool,
}

impl Link {
    fn to_json(&self, enabled: bool) -> Value {
        json!({"enabled": enabled, "token": self.token, "at": self.at, "news": self.news})
    }

    fn start_over(&mut self) {
        (self.at, self.news, self.order, self.unknown) = (None, Vec::new(), Order::default(), false);
    }
}

pub struct ScmdbSync {
    path: PathBuf,
    port: u16,
    retry: Duration,
    on: watch::Sender<bool>,
    link: Mutex<Link>,
    changed: Arc<Notify>,
}

impl ScmdbSync {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let path = folder.join(SETTING);
        let saved = settings::read(&path).ok().flatten().unwrap_or_default();
        let token = saved["token"].as_str().filter(|token| token.len() == 64 && token.bytes().all(|byte| byte.is_ascii_hexdigit())).map(str::to_owned);
        let on = watch::Sender::new(saved["enabled"] == true && token.is_some());
        let news = saved["news"].as_array().into_iter().flatten().filter(|one| one["at"].is_i64()).take(NEWS).cloned().collect();
        let link = Link { token, at: saved["at"].as_i64(), news, ..Link::default() };
        Self { path, port: PORT, retry: RETRY, on, link: Mutex::new(link), changed }
    }

    fn link(&self) -> MutexGuard<'_, Link> {
        self.link.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn enabled(&self) -> bool {
        *self.on.borrow()
    }

    /// For the windows: never the token.
    pub fn state(&self) -> Value {
        let (enabled, link) = (self.enabled(), self.link());
        let status = match () {
            () if !enabled => "off",
            () if link.port_taken => "port",
            () if link.unknown => "unknown",
            () if link.at.is_some() => "synced",
            () => "waiting",
        };
        json!({"enabled": enabled, "status": status, "port": self.port, "at": link.at, "news": link.news})
    }

    fn show(&self, change: impl FnOnce(&mut Link)) {
        change(&mut self.link());
        self.changed.notify_one();
    }
}

// --- for the site ---------------------------------------------------------------------------------------

/// The site's pages only; the secret in the address is checked after.
async fn guard(request: Request, next: Next) -> Response {
    if !matches!(server::host_name(request.headers()), Some("127.0.0.1" | "localhost")) {
        return error(StatusCode::MISDIRECTED_REQUEST, "Unknown host.");
    }
    let origin = request.headers().get(header::ORIGIN).cloned().filter(|origin| ORIGINS.iter().any(|known| origin == known));
    let Some(origin) = origin else {
        return error(StatusCode::FORBIDDEN, "Only scmdb.net can write here.");
    };
    let mut response = if request.method() == Method::OPTIONS {
        // What a browser may ask before a site reaches this PC.
        let answers = [
            ("access-control-allow-methods", "POST"),
            ("access-control-allow-headers", "content-type"),
            ("access-control-allow-private-network", "true"),
        ];
        (StatusCode::NO_CONTENT, answers).into_response()
    } else {
        next.run(request).await
    };
    let headers = response.headers_mut();
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
    headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    response
}

fn site_router(app: Shared) -> Router {
    Router::new().route("/scmdb/{token}", post(receive)).layer(middleware::from_fn(guard)).with_state(app)
}

/// One message of the site: JSON, sent as plain text.
async fn receive(State(app): State<Shared>, UrlPath(token): UrlPath<String>, body: String) -> Response {
    if app.scmdb_sync.link().token.as_deref() != Some(&*token) {
        return error(StatusCode::UNAUTHORIZED, "This link is no longer the one of the app.");
    }
    match read(&app, &serde_json::from_str(&body).unwrap_or_default()) {
        Ok(()) => Json(json!({"ok": true})).into_response(),
        Err(problem) => problem.into_response(),
    }
}

fn read(app: &Shared, message: &Value) -> Result<(), Failure> {
    let sync = &app.scmdb_sync;
    if message["schema"] != SCHEMA {
        if message["schema"].is_u64() {
            sync.show(|link| link.unknown = true);
        }
        return Err("Unsupported schema.".into());
    }
    let (event, payload) = (message["event"].as_str().ok_or("No event.")?, &message["payload"]);
    let has = match event {
        "blueprint.snapshot" => None,
        "blueprint.owned.added" => Some(true),
        "blueprint.owned.removed" => Some(false),
        _ => return Ok(()), // the player ticked more than Blueprints
    };
    let at = message["ts"].as_i64().ok_or("No time.")?;
    let now = Utc::now().timestamp_millis();
    let mut link = sync.link();
    let news = if let Some(has) = has {
        let name = known_name(&payload["product_name"]).ok_or("No name.")?;
        if !link.order.change(at, name, has) {
            return Ok(());
        }
        save(app, |known| {
            let mut names = known.to_vec();
            set(&mut names, name, has);
            names
        })?;
        json!({"at": now, "name": name, "has": has})
    } else {
        let owned = payload["owned"].as_array().ok_or("No list.")?;
        let owned = crafting::names(&owned.iter().map(|one| one["product_name"].clone()).collect(), MOST_IMPORTED);
        let Some(owned) = link.order.whole(at, owned) else { return Ok(()) };
        let count = owned.len();
        save(app, |_| owned)?;
        json!({"at": now, "count": count})
    };
    link.unknown = false;
    link.at = Some(now);
    link.news.insert(0, news);
    link.news.truncate(NEWS);
    let saved = settings::write(&sync.path, &link.to_json(sync.enabled()));
    drop(link);
    sync.changed.notify_one();
    saved.map_err(|problem| Failure::broken("Could not save the setting", problem))
}

/// Every window reads them again.
fn save(app: &Shared, change: impl FnOnce(&[String]) -> Vec<String>) -> Result<(), Failure> {
    crafting::change_imported(app, &HeaderMap::new(), change).map(|_| ()).map_err(|problem| Failure::broken("Could not save the blueprints", problem))
}

async fn turned_off(mut on: watch::Receiver<bool>) {
    let _ = on.wait_for(|on| !*on).await;
}

/// Listens while it is on.
pub async fn run(app: Shared) {
    let sync = &app.scmdb_sync;
    let mut on = sync.on.subscribe();
    loop {
        if on.wait_for(|on| *on).await.is_err() {
            return;
        }
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, sync.port)).await else {
            sync.show(|link| link.port_taken = true);
            let _ = tokio::time::timeout(sync.retry, turned_off(on.clone())).await;
            continue;
        };
        sync.show(|link| (link.listening, link.port_taken) = (true, false));
        let serving = axum::serve(listener, site_router(app.clone())).with_graceful_shutdown(turned_off(on.clone()));
        tokio::select! {
            _ = serving => {}
            () = async {
                turned_off(on.clone()).await;
                tokio::time::sleep(CLOSING_TIME).await;
            } => {}
        }
        sync.show(|link| link.listening = false);
    }
}

// --- on the PC --------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/scmdb/sync", post(enable)).route("/api/scmdb/sync/link", post(copy_link))
}

/// {enabled}. Turned on, it waits for the whole list: what the player ticked meanwhile was not told.
async fn enable(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    let sync = &app.scmdb_sync;
    let saved = {
        let mut link = sync.link();
        if enabled && !sync.enabled() {
            link.start_over();
            if link.token.is_none() {
                link.token = Some(make_token()?);
            }
        }
        settings::write(&sync.path, &link.to_json(enabled))
    };
    // Off holds until the app closes, even when it cannot be saved.
    if !enabled || saved.is_ok() {
        sync.on.send_replace(enabled);
        sync.show(|link| link.port_taken = false);
    }
    saved.map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    Ok(Json(sync.state()))
}

fn make_token() -> Result<String, Failure> {
    new_token().map_err(|problem| Failure::broken("Could not make the link", problem))
}

/// The address to give the site, for the PC's window only; {new: true}: another one, and the old one is worth nothing.
async fn copy_link(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let sync = &app.scmdb_sync;
    let mut link = sync.link();
    if !sync.enabled() {
        return Err(Failure(StatusCode::CONFLICT, "Turn it on first.".into()));
    }
    if body["new"] == true {
        let before = link.token.replace(make_token()?);
        if let Err(problem) = settings::write(&sync.path, &json!({"enabled": true, "token": link.token})) {
            link.token = before;
            return Err(Failure::broken("Could not save the link", problem));
        }
        link.start_over();
        sync.changed.notify_one();
    }
    let token = link.token.as_deref().unwrap_or_default();
    Ok(Json(json!({"link": format!("http://127.0.0.1:{}/scmdb/{token}", sync.port)})))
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

    fn message(event: &str, ts: i64, payload: &Value) -> Value {
        let user = json!({"id": "made-up-account", "handle": "TestPilot"});
        json!({"schema": 1, "event_id": format!("{event} {ts}"), "event": event, "user": user, "ts": ts, "payload": payload})
    }

    fn one(name: &str) -> Value {
        json!({"tag": "TEST_01", "product_name": name})
    }

    fn whole(ts: i64, names: &[&str]) -> Value {
        message("blueprint.snapshot", ts, &json!({"owned": names.iter().map(|name| one(name)).collect::<Vec<_>>()}))
    }

    #[test]
    fn the_last_word_counts_whatever_the_order() {
        let folder = settings::test_folder();
        let app = server::app(String::new(), folder.clone(), Sender::new());
        let told = |message: Value| read(&app, &message).is_ok();
        let has = || {
            let mut names = app.imported_blueprints();
            names.sort();
            names.join(",")
        };
        // A file imported before is replaced by the site's own list.
        crafting::change_imported(&app, &HeaderMap::new(), |_| vec!["From a file".into()]).unwrap();
        assert!(told(whole(100, &["Test Legs", "Test Gun", "test  legs"])));
        assert_eq!(has(), "Test Gun,Test Legs");
        assert!(told(message("blueprint.owned.added", 120, &one("Test Drive"))));
        assert!(told(message("blueprint.owned.removed", 130, &one("TEST GUN"))));
        assert_eq!(has(), "Test Drive,Test Legs");
        let news = app.scmdb_sync.link().news.len();
        // Late, or told twice.
        assert!(told(message("blueprint.owned.added", 125, &one("Test Gun"))));
        assert!(told(message("blueprint.owned.removed", 130, &one("Test Gun"))));
        assert!(told(whole(90, &["Old"])) && told(whole(100, &["Old"])));
        assert_eq!((has(), app.scmdb_sync.link().news.len()), ("Test Drive,Test Legs".into(), news));
        // A list made before the last changes, that comes after them.
        assert!(told(whole(125, &["Test Gun", "Test Legs", "Test Core"])));
        assert_eq!(has(), "Test Core,Test Legs");
        assert!(told(whole(200, &[])));
        assert_eq!(has(), "");
        assert_eq!(app.scmdb_sync.link().news.len(), NEWS);

        // Nothing of the rest is read, and a damaged message changes nothing.
        assert!(told(message("profile.snapshot", 300, &json!({"display_name": "TestPilot"}))));
        let mut other = whole(400, &["A"]);
        other["schema"] = json!(2);
        for bad in [json!(null), json!({"schema": 1}), other, message("blueprint.snapshot", 400, &json!({})), message("blueprint.owned.added", 400, &json!({"tag": "A"}))] {
            assert!(!told(bad.clone()), "{bad}");
        }
        assert_eq!(has(), "");
        assert_eq!(app.scmdb_sync.link().unknown, true);
        for file in fs::read_dir(&folder).unwrap().map(|file| file.unwrap().path()).filter(|path| path.is_file()) {
            let text = fs::read_to_string(&file).unwrap();
            assert!(!text.contains("TestPilot") && !text.contains("made-up-account"), "{}", file.display());
        }
        fs::remove_dir_all(folder).unwrap();
    }

    async fn ask(port: u16, method: &str, path: &str, origin: Option<&str>, host: &str, body: &str) -> String {
        let origin = origin.map(|origin| format!("Origin: {origin}\r\n")).unwrap_or_default();
        let request = format!("{method} {path} HTTP/1.1\r\nHost: {host}\r\n{origin}Content-Type: text/plain;charset=UTF-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        let mut socket = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.unwrap();
        socket.write_all(request.as_bytes()).await.unwrap();
        let mut answer = String::new();
        tokio::time::timeout(Duration::from_secs(5), socket.read_to_string(&mut answer)).await.expect("an answer").unwrap();
        answer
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
    async fn only_the_site_with_the_link_writes_and_only_while_it_is_on() {
        let folder = settings::test_folder();
        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let port = taken.local_addr().unwrap().port();
        let mut app = server::app(String::new(), folder.clone(), Sender::new());
        let sync = &mut Arc::get_mut(&mut app).unwrap().scmdb_sync;
        (sync.port, sync.retry) = (port, Duration::from_millis(100));
        tokio::spawn(run(app.clone()));
        let status = || app.scmdb_sync.state()["status"].as_str().unwrap().to_owned();
        let set = |on: bool| enable(State(app.clone()), Body(json!({"enabled": on})));
        let link = async |new: bool| copy_link(State(app.clone()), Body(json!({"new": new}))).await.map(|Json(reply)| reply["link"].as_str().unwrap().to_owned());

        assert!(link(false).await.is_err(), "off");
        assert!(set(true).await.is_ok());
        until(|| status() == "port").await;
        drop(taken);
        until(|| app.scmdb_sync.link().listening).await;
        assert_eq!(status(), "waiting");
        let host = format!("127.0.0.1:{port}");
        let address = link(false).await.unwrap();
        let path = address.strip_prefix(&format!("http://{host}")).unwrap().to_owned();
        assert_eq!(path.len(), "/scmdb/".len() + 64);
        assert!(!app.scmdb_sync.state().to_string().contains(&path[7..]));

        let (site, list) = (Some(ORIGINS[0]), whole(100, &["Test Legs"]).to_string());
        for (method, path, origin, host, expected) in [
            ("POST", &*path, None, &*host, "403"),
            ("POST", &path, Some("https://example.com"), &host, "403"),
            ("POST", &path, site, "example.com", "421"),
            ("POST", "/scmdb/0123", site, &host, "401"),
            ("GET", &path, site, &host, "405"),
            ("POST", "/api/controls/press", site, &host, "404"),
        ] {
            let answer = ask(port, method, path, origin, host, &list).await;
            assert!(answer.starts_with(&format!("HTTP/1.1 {expected}")), "{method} {origin:?} {host}: {answer}");
        }
        assert!(app.imported_blueprints().is_empty());
        let before = ask(port, "OPTIONS", &path, site, &host, "").await;
        assert!(before.starts_with("HTTP/1.1 204") && before.to_lowercase().contains("access-control-allow-private-network: true"), "{before}");
        let answer = ask(port, "POST", &path, site, &host, &list).await;
        assert!(answer.starts_with("HTTP/1.1 200") && answer.to_lowercase().contains("access-control-allow-origin: https://scmdb.net\r\n"), "{answer}");
        assert_eq!((app.imported_blueprints(), status()), (vec!["Test Legs".to_owned()], "synced".into()));

        // The next start knows it.
        let again = ScmdbSync::load(&folder, Arc::default()).state();
        assert_eq!((&again["status"], &again["news"][0]["count"]), (&json!("synced"), &json!(1)));

        // Another link: the old one is worth nothing.
        let other = link(true).await.unwrap();
        assert!(other != address && status() == "waiting");
        assert!(ask(port, "POST", &path, site, &host, &list).await.starts_with("HTTP/1.1 401"));

        // Off: the blueprints stay.
        assert!(set(false).await.is_ok());
        until(|| !app.scmdb_sync.link().listening).await;
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.is_err());
        assert_eq!((app.imported_blueprints().len(), status()), (1, "off".into()));
        assert!(set(true).await.is_ok());
        assert_eq!(link(false).await.unwrap(), other, "the site still has it");
        fs::remove_dir_all(folder).unwrap();
    }
}
