//! The optional account, with Discord: what the player shared in the gallery is theirs on any PC (`gallery.rs`), and so are their
//! settings, when they save them (SETTINGS → CLOUD SAVE). Kept by the gallery's Worker (`gallery/src/accounts.mjs`, `vault.mjs`).
//!
//! CONNECT opens Discord in the player's browser. It comes back to this app, on this PC only, with a ticket that is good for nothing without
//! the secret made here at the start. The app never sees Discord's password nor who the player is there: only a key of its own, `session`,
//! in `account.json`: never in an answer, the state message, a log or a backup.
//!
//! A save holds the settings of a BACKUP (`backup.rs`) but the pictures, the voices and the gallery's keys; the LOGBOOK only when asked.
//! Nothing of a save comes to a PC by itself.

use std::{
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, atomic::Ordering},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::Notify;

use crate::{
    app_log::say,
    backup, gallery, http_get,
    server::{Body, Failure, Shared},
    settings, windows,
};

/// The Worker forgets a connection not finished by then.
const LOGIN_TIME: Duration = Duration::from_secs(10 * 60);
const TIMEOUT: Duration = Duration::from_secs(30);
/// SAVE BY ITSELF, once the window is closed: the app does not stay for long.
const CLOSING_TIMEOUT: Duration = Duration::from_secs(8);
const MAX_ANSWER: u64 = 4 * 1024 * 1024;
/// Of a save, in base64: the Worker's (`gallery/src/vault.mjs`), a test compares them.
const MAX_SETTINGS: usize = 600_000;
const MAX_LOGBOOK: usize = 1_300_000;
/// Discord's own page: nothing else is opened.
const DISCORD: &str = "https://discord.com/oauth2/authorize?";
/// Our saves remembered as made here: more than the Worker keeps.
const MAX_MINE: usize = 10;

pub const ENDED: &str = "You are not connected any more: connect again.";

/// `account.json`.
#[derive(Default, Clone, PartialEq, Debug)]
struct Kept {
    session: Option<String>,
    /// The saves made from this PC.
    mine: Vec<String>,
    /// SAVE BY ITSELF and LOGBOOK TOO.
    auto: bool,
    logbook: bool,
    /// What the last save held.
    print: Option<String>,
}

struct Login {
    state: String,
    proof: String,
    url: String,
    at: Instant,
}

#[derive(Default)]
struct Live {
    kept: Kept,
    login: Option<Login>,
    /// Why the player is not connected: "no", "down", "late" or "ended".
    problem: Option<&'static str>,
}

pub struct Account {
    path: PathBuf,
    folder: PathBuf,
    /// None with a made-up game, where nothing leaves the app.
    api: Option<String>,
    changed: Arc<Notify>,
    live: Mutex<Live>,
}

fn hexadecimal(text: &str, lengths: std::ops::RangeInclusive<usize>) -> bool {
    lengths.contains(&text.len()) && text.bytes().all(|letter| matches!(letter, b'0'..=b'9' | b'a'..=b'f'))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn read(path: &Path) -> Kept {
    let saved = settings::read(path).ok().flatten().unwrap_or_default();
    let text = |value: &Value| value.as_str().filter(|text| hexadecimal(text, 16..=64)).map(str::to_owned);
    Kept {
        session: text(&saved["session"]).filter(|session| session.len() == 64),
        mine: saved["mine"].as_array().into_iter().flatten().filter_map(text).take(MAX_MINE).collect(),
        auto: saved["auto"] == true,
        logbook: saved["logbook"] == true,
        print: text(&saved["print"]),
    }
}

/// Why the Worker did not do it, for the player.
fn refused(status: u16) -> Failure {
    let (status, text) = match status {
        401 => (StatusCode::UNAUTHORIZED, ENDED),
        404 => (StatusCode::NOT_FOUND, "This save is not there any more."),
        429 => (StatusCode::TOO_MANY_REQUESTS, "That is enough for today: try again tomorrow."),
        503 => (StatusCode::SERVICE_UNAVAILABLE, "Accounts are closed for now. Try again later."),
        _ => (StatusCode::BAD_GATEWAY, "The server does not answer. Try again later."),
    };
    Failure(status, text.into())
}

impl Account {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        Self::with(folder, gallery::address(), changed)
    }

    pub fn with(folder: &Path, api: Option<String>, changed: Arc<Notify>) -> Self {
        let path = folder.join("account.json");
        let live = Live { kept: read(&path), ..Live::default() };
        Self { path, folder: folder.into(), api, changed, live: Mutex::new(live) }
    }

    fn live(&self) -> MutexGuard<'_, Live> {
        self.live.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For the state message: never the key.
    pub fn state(&self) -> Value {
        if !gallery::OFFERED {
            return Value::Null;
        }
        let live = self.live();
        json!({"connected": live.kept.session.is_some(), "waiting": live.login.is_some(), "problem": live.problem, "auto": live.kept.auto, "logbook": live.kept.logbook})
    }

    /// The key of this app, for the gallery's requests too.
    pub fn session(&self) -> Option<String> {
        self.live().kept.session.clone()
    }

    fn change(&self, change: impl FnOnce(&mut Live)) -> Result<(), Failure> {
        let mut live = self.live();
        let before = live.kept.clone();
        change(&mut live);
        let Kept { session, mine, auto, logbook, print } = &live.kept;
        let written = if live.kept == before {
            Ok(())
        } else {
            settings::write(&self.path, &json!({"session": session, "mine": mine, "auto": auto, "logbook": logbook, "print": print}))
        };
        drop(live);
        self.changed.notify_one();
        written.map_err(|problem| Failure::broken("Could not save this", problem))
    }

    /// The Worker does not know this key any more: the account was deleted from another PC, or nobody used it for long.
    pub fn ended(&self) {
        say!("The account is not connected any more.");
        let _ = self.change(|live| *live = Live { problem: Some("ended"), ..Live::default() });
    }

    /// What does not work is told in the player's words, and never holds what was sent.
    fn send(&self, path: &str, body: &Value, timeout: Duration) -> Result<Value, Failure> {
        let api = self.api.as_deref().ok_or_else(|| Failure(StatusCode::BAD_GATEWAY, "There is no account with a made-up game folder.".into()))?;
        match http_get::post_json(&format!("{api}/v1/{path}"), body, timeout, MAX_ANSWER) {
            Ok((200, answer)) => Ok(answer),
            Ok((status, _)) => {
                say!("The account's server answered {status} to {path}.");
                Err(refused(status))
            }
            Err(problem) => {
                say!("The account's server did not answer to {path}: {problem}");
                Err(refused(502))
            }
        }
    }

    /// The same with this app's key.
    fn ask(&self, path: &str, mut body: Value, timeout: Duration) -> Result<Value, Failure> {
        body["session"] = self.session().ok_or_else(|| refused(401))?.into();
        self.send(&format!("account/{path}"), &body, timeout).inspect_err(|failure| {
            if failure.0 == StatusCode::UNAUTHORIZED {
                self.ended();
            }
        })
    }

    // --- connecting -------------------------------------------------------------------------------------------------

    /// The address to open in the browser. `port`: this app's, where the browser comes back.
    fn start(&self, port: u16) -> Result<String, Failure> {
        let mut random = [0; 32];
        getrandom::fill(&mut random).map_err(|problem| Failure::broken("Could not connect", problem))?;
        let proof = hex(&random);
        let said = self.send("login", &json!({"challenge": hex(&Sha256::digest(&proof)), "port": port}), TIMEOUT)?;
        let test = self.api.as_deref().is_some_and(|api| api.starts_with("http://127.0.0.1:"));
        let url = said["url"].as_str().filter(|url| url.starts_with(DISCORD) || (test && url.starts_with("http://127.0.0.1:"))).ok_or_else(|| refused(502))?;
        let state = said["state"].as_str().filter(|state| hexadecimal(state, 16..=64)).ok_or_else(|| refused(502))?;
        self.change(|live| {
            live.login = Some(Login { state: state.into(), proof, url: url.into(), at: Instant::now() });
            live.problem = None;
        })?;
        Ok(url.into())
    }

    /// Too late: the player closed the page of Discord, most often.
    fn give_up(&self, state: &str) {
        if self.live().login.as_ref().is_some_and(|login| login.state == state) {
            let _ = self.change(|live| (live.login, live.problem) = (None, Some("late")));
        }
    }

    /// The browser is back. Any page may open this address: without the right `state`, nothing happens.
    fn finish(&self, back: &Back) -> bool {
        let login = {
            let mut live = self.live();
            if live.login.as_ref().is_none_or(|login| login.state != back.state) {
                return false;
            }
            live.login.take()
        };
        let Some(login) = login.filter(|login| login.at.elapsed() < LOGIN_TIME) else {
            let _ = self.change(|live| live.problem = Some("late"));
            return false;
        };
        let done = match &back.ticket {
            Some(ticket) => self.send("login/finish", &json!({"state": login.state, "ticket": ticket, "proof": login.proof}), TIMEOUT).map_err(|_| "down"),
            None => Err(if back.problem.as_deref() == Some("no") { "no" } else { "down" }),
        };
        let session = done.and_then(|said| said["session"].as_str().filter(|session| hexadecimal(session, 64..=64)).map(str::to_owned).ok_or("down"));
        let connected = session.is_ok();
        let kept = self.change(|live| match session {
            Ok(session) => *live = Live { kept: Kept { session: Some(session), ..Kept::default() }, ..Live::default() },
            Err(problem) => live.problem = Some(problem),
        });
        if connected {
            say!("The account is connected.");
        }
        connected && kept.is_ok()
    }

    /// On this PC only. Without an answer, the key is forgotten here all the same.
    fn leave(&self) -> Result<(), Failure> {
        if self.session().is_some() {
            let _ = self.ask("leave", json!({}), TIMEOUT);
        }
        self.forget()
    }

    fn forget(&self) -> Result<(), Failure> {
        self.change(|live| *live = Live::default())
    }

    /// Nothing is left of it on the server. `shares`: "all" or "keep".
    fn delete(&self, shares: &str) -> Result<(), Failure> {
        self.ask("delete", json!({"shares": shares}), TIMEOUT).map(drop)
    }

    // --- the saves --------------------------------------------------------------------------------------------------

    /// The Worker's list, with those made from this PC marked.
    fn listed(&self, said: &Value) -> Value {
        let mine = self.live().kept.mine.clone();
        let saves = said["saves"].as_array().into_iter().flatten().filter_map(|save| {
            let id = save["id"].as_str().filter(|id| hexadecimal(id, 16..=16))?;
            Some(json!({"id": id, "at": save["at"].as_i64()?, "bytes": save["bytes"].as_u64()?, "logbook": save["logbook"] == true, "here": mine.iter().any(|one| one == id)}))
        });
        json!({"saves": saves.collect::<Vec<_>>()})
    }

    fn saves(&self) -> Result<Value, Failure> {
        Ok(self.listed(&self.ask("saves", json!({}), TIMEOUT)?))
    }

    /// `only_new`: nothing is sent when nothing changed since the last save made here.
    fn save(&self, only_new: bool, timeout: Duration) -> Result<Value, Failure> {
        let (with_logbook, last) = {
            let live = self.live();
            (live.kept.logbook, live.kept.print.clone())
        };
        let made = backup::for_cloud(&self.folder, with_logbook).map_err(|problem| Failure::broken("Could not read your settings", problem))?;
        if only_new && last.as_ref() == Some(&made.print) {
            return Ok(Value::Null);
        }
        let (settings, logbook) = (STANDARD.encode(&made.settings), made.logbook.as_ref().map(|logbook| STANDARD.encode(logbook)));
        if settings.len() > MAX_SETTINGS {
            return Err("Your settings are too big for a cloud save. BACK UP, in HELP, takes them all.".into());
        }
        if logbook.as_ref().is_some_and(|logbook| logbook.len() > MAX_LOGBOOK) {
            return Err("Your LOGBOOK is too big for a cloud save: turn LOGBOOK TOO off. BACK UP, in HELP, takes it.".into());
        }
        let said = self.ask("save", json!({"settings": settings, "logbook": logbook}), timeout)?;
        self.change(|live| {
            live.kept.print = Some(made.print);
            if let Some(id) = said["id"].as_str().filter(|id| hexadecimal(id, 16..=16)) {
                live.kept.mine.insert(0, id.into());
                live.kept.mine.truncate(MAX_MINE);
            }
        })?;
        Ok(self.listed(&said))
    }

    /// Put aside for the next start (backup::apply), which keeps a copy of the present settings first.
    fn bring(&self, id: &str) -> Result<(), Failure> {
        let said = self.ask("get", json!({"id": id}), TIMEOUT)?;
        let read = |name: &str| said[name].as_str().map(|text| STANDARD.decode(text)).transpose().map_err(|_| "This save is damaged: nothing was changed.");
        let settings = read("settings")?.ok_or_else(|| refused(502))?;
        Ok(backup::from_cloud(&self.folder, &settings, read("logbook")?.as_deref())?)
    }

    /// LOGBOOK TOO off: it leaves every save first, or the switch stays on.
    fn choose(&self, auto: Option<bool>, logbook: Option<bool>) -> Result<Value, Failure> {
        let mut said = Value::Null;
        if logbook == Some(false) && self.live().kept.logbook {
            said = self.listed(&self.ask("no-logbook", json!({}), TIMEOUT)?);
        }
        self.change(|live| {
            live.kept.auto = auto.unwrap_or(live.kept.auto);
            live.kept.logbook = logbook.unwrap_or(live.kept.logbook);
        })?;
        Ok(said)
    }

    /// SAVE BY ITSELF, as the app closes.
    pub fn close(&self) {
        let wanted = {
            let live = self.live();
            live.kept.auto && live.kept.session.is_some()
        };
        if gallery::OFFERED && wanted && let Err(Failure(_, problem)) = self.save(true, CLOSING_TIMEOUT) {
            say!("The cloud save was not made: {problem}");
        }
    }
}

// --- the window's requests, and the browser's ----------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    if !gallery::OFFERED {
        return Router::new();
    }
    Router::new()
        .route("/account/back", get(back))
        .route("/api/account/connect", post(connect))
        .route("/api/account/open", post(open_again))
        .route("/api/account/cancel", post(cancel))
        .route("/api/account/disconnect", post(disconnect))
        .route("/api/account/delete", post(delete))
        .route("/api/account/choices", post(choices))
        .route("/api/account/saves", get(saves))
        .route("/api/account/save", post(save))
        .route("/api/account/drop", post(drop_save))
        .route("/api/account/get", post(bring))
}

type Answer = Result<Json<Value>, Failure>;

async fn aside<T: Send + 'static>(app: Shared, work: impl FnOnce(&Account) -> Result<T, Failure> + Send + 'static) -> Result<T, Failure> {
    let done = tokio::task::spawn_blocking(move || work(&app.account));
    done.await.map_err(|problem| Failure::broken("The account did not work", problem))?
}

fn done() -> Answer {
    Ok(Json(json!({})))
}

async fn connect(State(app): State<Shared>, headers: HeaderMap) -> Answer {
    // The guard let only our own address in: its port is this app's.
    let host = headers.get(header::HOST).and_then(|host| host.to_str().ok()).unwrap_or_default();
    let port = host.rsplit_once(':').and_then(|(_, port)| port.parse().ok()).ok_or("The app has no address.")?;
    let url = aside(app.clone(), move |account| account.start(port)).await?;
    windows::open_in_browser(&url);
    let state = app.account.live().login.as_ref().map(|login| login.state.clone()).unwrap_or_default();
    tokio::spawn(async move {
        tokio::time::sleep(LOGIN_TIME).await;
        app.account.give_up(&state);
    });
    done()
}

async fn open_again(State(app): State<Shared>) -> Answer {
    let url = app.account.live().login.as_ref().map(|login| login.url.clone()).ok_or("Connect again.")?;
    windows::open_in_browser(&url);
    done()
}

async fn cancel(State(app): State<Shared>) -> Answer {
    app.account.change(|live| (live.login, live.problem) = (None, None))?;
    done()
}

#[derive(Deserialize)]
struct Back {
    #[serde(default)]
    state: String,
    ticket: Option<String>,
    problem: Option<String>,
}

const PAGE: &str = include_str!("account_back.html");

/// In the player's browser, not in the app's window.
async fn back(State(app): State<Shared>, Query(back): Query<Back>) -> Response {
    let connected = aside(app, move |account| Ok(account.finish(&back))).await.unwrap_or(false);
    let (title, text) = if connected {
        ("✓ You are connected", "You can close this page and go back to Citizen Telemetry.")
    } else {
        ("You are not connected", "Nothing was changed. Close this page and go back to Citizen Telemetry.")
    };
    let headers = [
        (header::CONTENT_TYPE, "text/html; charset=utf-8"),
        (header::CACHE_CONTROL, "no-store"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::CONTENT_SECURITY_POLICY, "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"),
    ];
    (headers, PAGE.replace("{title}", title).replace("{text}", text)).into_response()
}

async fn disconnect(State(app): State<Shared>) -> Answer {
    aside(app, Account::leave).await?;
    done()
}

async fn delete(State(app): State<Shared>, Body(body): Body) -> Answer {
    let shares = body["shares"].as_str().filter(|shares| ["all", "keep"].contains(shares)).ok_or("Choose what happens to what you shared.")?.to_owned();
    let all = shares == "all";
    aside(app.clone(), move |account| account.delete(&shares)).await?;
    let shares = if all { app.gallery.forget_shares() } else { Ok(()) };
    app.account.forget()?;
    shares?;
    done()
}

async fn choices(State(app): State<Shared>, Body(body): Body) -> Answer {
    let choice = |name: &str| match &body[name] {
        Value::Null => Ok(None),
        value => value.as_bool().map(Some).ok_or_else(|| format!("'{name}' must be true or false.")),
    };
    let (auto, logbook) = (choice("auto")?, choice("logbook")?);
    aside(app, move |account| account.choose(auto, logbook)).await.map(Json)
}

async fn saves(State(app): State<Shared>) -> Answer {
    aside(app, Account::saves).await.map(Json)
}

async fn save(State(app): State<Shared>) -> Answer {
    aside(app, |account| account.save(false, TIMEOUT)).await.map(Json)
}

fn id_of(body: &Value) -> Result<String, Failure> {
    body["id"].as_str().filter(|id| hexadecimal(id, 16..=16)).map(str::to_owned).ok_or_else(|| refused(404))
}

async fn drop_save(State(app): State<Shared>, Body(body): Body) -> Answer {
    let id = id_of(&body)?;
    aside(app, move |account| Ok(account.listed(&account.ask("drop", json!({"id": id}), TIMEOUT)?))).await.map(Json)
}

/// GET IT & RESTART.
async fn bring(State(app): State<Shared>, Body(body): Body) -> Answer {
    let id = id_of(&body)?;
    aside(app.clone(), move |account| account.bring(&id)).await?;
    app.start_again.store(true, Ordering::Relaxed);
    backup::close_window(app);
    Ok(Json(json!({"restarting": true})))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::gallery::tests::worker;

    const SESSION: &str = "0011223344556677889900112233445566778899001122334455667788990011";
    const STATE: &str = "aabbccddeeff00112233445566778899aabbccddeeff0011";
    const SAVE: &str = "0123456789abcdef";

    fn made(folder: &Path, api: Option<String>) -> Account {
        Account::with(folder, api, Arc::default())
    }

    fn connected(folder: &Path, api: Option<String>) -> Account {
        settings::write(&folder.join("account.json"), &json!({"session": SESSION})).unwrap();
        made(folder, api)
    }

    fn usual(path: &str) -> (u16, Value) {
        match path {
            "/v1/login" => (200, json!({"url": "https://discord.com/oauth2/authorize?state=x", "state": STATE})),
            "/v1/login/finish" => (200, json!({"session": SESSION})),
            "/v1/account/save" => (200, json!({"id": SAVE, "saves": [{"id": SAVE, "at": 5, "bytes": 9, "logbook": false}, {"id": "../x", "at": 5, "bytes": 9}]})),
            _ => (200, json!({"saves": []})),
        }
    }

    fn back(state: &str, ticket: Option<&str>, problem: Option<&str>) -> Back {
        Back { state: state.into(), ticket: ticket.map(str::to_owned), problem: problem.map(str::to_owned) }
    }

    #[test]
    fn the_limits_are_the_workers() {
        let vault = include_str!("../../gallery/src/vault.mjs");
        for (name, value) in [("MAX_SETTINGS = 600_000", MAX_SETTINGS), ("MAX_LOGBOOK = 1_300_000", MAX_LOGBOOK)] {
            assert!(vault.contains(name) && name.replace('_', "").ends_with(&value.to_string()), "{name}");
        }
        assert!(include_str!("../../gallery/src/accounts.mjs").contains("LOGIN_MS = 10 * 60_000;") && LOGIN_TIME.as_secs() == 600);
    }

    #[test]
    fn the_player_connects_and_the_key_stays_here() {
        let folder = settings::test_folder();
        let (api, asked) = worker(usual);
        let account = made(&folder, api);
        assert_eq!(account.start(51234).unwrap(), "https://discord.com/oauth2/authorize?state=x");
        assert_eq!(account.state()["waiting"], true);
        // Any page may open the app's address.
        assert!(!account.finish(&back("", Some("aa"), None)) && !account.finish(&back("ffff", Some("aa"), None)));
        assert_eq!(account.state()["waiting"], true, "somebody else's changes nothing");
        assert!(account.finish(&back(STATE, Some("ticket"), None)));
        assert!(!account.finish(&back(STATE, Some("ticket"), None)), "once");
        let asked: Vec<Value> = asked.lock().unwrap().iter().map(|(_, body)| serde_json::from_str(body).unwrap()).collect();
        let proof = asked[1]["proof"].as_str().unwrap();
        assert_eq!(asked[0], json!({"challenge": hex(&Sha256::digest(proof)), "port": 51234}));
        assert_eq!((asked.len(), &asked[1]["ticket"]), (2, &json!("ticket")));
        assert_eq!(account.state(), json!({"connected": true, "waiting": false, "problem": null, "auto": false, "logbook": false}));
        assert_eq!(made(&folder, None).session().as_deref(), Some(SESSION), "kept for the next start");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_no_or_a_page_that_is_not_discords_connects_nobody() {
        let folder = settings::test_folder();
        let account = made(&folder, worker(usual).0);
        for (problem, told) in [("no", "no"), ("down", "down"), ("<b>", "down")] {
            account.start(51234).unwrap();
            assert!(!account.finish(&back(STATE, None, Some(problem))));
            assert_eq!((&account.state()["problem"], &account.state()["connected"]), (&json!(told), &json!(false)));
        }
        account.start(51234).unwrap();
        account.give_up("another");
        assert_eq!(account.state()["waiting"], true);
        account.give_up(STATE);
        assert_eq!((&account.state()["problem"], &account.state()["waiting"]), (&json!("late"), &json!(false)));
        for url in ["https://discord.com.example/oauth2/authorize?", "http://discord.com/oauth2/authorize?", "file:///C:/a.exe", "https://discord.com/other"] {
            let account = Account { api: worker(move |_| (200, json!({"url": url, "state": STATE}))).0, ..made(&folder, None) };
            assert!(account.start(51234).is_err() && account.state()["waiting"] == false, "{url}");
        }
        assert!(made(&folder, None).start(51234).is_err(), "nothing leaves with a made-up game");
        assert_eq!(made(&folder, worker(|_| (503, json!({}))).0).start(51234).unwrap_err().0, StatusCode::SERVICE_UNAVAILABLE);
        assert!(!folder.join("account.json").exists());
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn a_connection_that_ended_is_forgotten() {
        let folder = settings::test_folder();
        let account = connected(&folder, worker(|_| (401, json!({}))).0);
        account.change(|live| live.kept.auto = true).unwrap();
        assert_eq!(account.saves().unwrap_err().0, StatusCode::UNAUTHORIZED);
        assert_eq!(account.state(), json!({"connected": false, "waiting": false, "problem": "ended", "auto": false, "logbook": false}));
        assert!(account.saves().is_err() && !fs::read_to_string(folder.join("account.json")).unwrap().contains(SESSION));
        // Another trouble is not the end.
        let account = connected(&folder, worker(|_| (500, json!({}))).0);
        assert!(account.saves().is_err() && account.delete("keep").is_err() && account.session().is_some());
        account.leave().unwrap();
        assert!(account.session().is_none(), "but the player may always leave");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_save_holds_the_settings_and_the_logbook_only_when_asked() {
        let folder = settings::test_folder();
        let put = |name: &str, text: &str| settings::write_bytes(&folder.join(name), text.as_bytes()).unwrap();
        put("huds.json", "1");
        put("logbook.json", r#"{"sessions": []}"#);
        put("gallery.json", r#"{"sent": []}"#);
        put("social.json", "1");
        put("voices/my-line.json", "{}");
        let (api, asked) = worker(usual);
        let account = connected(&folder, api);
        assert_eq!(account.save(true, TIMEOUT).unwrap(), json!({"saves": [{"id": SAVE, "at": 5, "bytes": 9, "logbook": false, "here": true}]}));
        assert_eq!(account.save(true, TIMEOUT).unwrap(), Value::Null, "nothing changed");
        put("logbook.json", r#"{"sessions": [1]}"#);
        account.close();
        assert_eq!(asked.lock().unwrap().len(), 1, "nor in the settings, and SAVE BY ITSELF is off");
        account.choose(Some(true), Some(true)).unwrap();
        account.close();
        account.close();
        let sent: Vec<Value> = asked.lock().unwrap().iter().map(|(_, body)| serde_json::from_str(body).unwrap()).collect();
        assert_eq!((sent.len(), &sent[0]["logbook"], &sent[0]["session"]), (2, &Value::Null, &json!(SESSION)));
        let names = |text: &Value| {
            let zip = zip::ZipArchive::new(std::io::Cursor::new(STANDARD.decode(text.as_str().unwrap()).unwrap())).unwrap();
            let mut names: Vec<_> = zip.file_names().map(|name| name.unwrap().into_owned()).collect();
            names.sort();
            names
        };
        assert_eq!(names(&sent[0]["settings"]), ["backup.json", "settings/huds.json"], "no picture, voice, key nor secret");
        assert_eq!(names(&sent[1]["logbook"]), ["backup.json", "settings/logbook.json"]);

        // Off again: out of the saves first.
        account.choose(None, Some(false)).unwrap();
        assert!(asked.lock().unwrap().last().unwrap().0.contains("/v1/account/no-logbook"));
        assert_eq!((&account.state()["logbook"], &account.state()["auto"]), (&json!(false), &json!(true)));
        let account = Account { api: worker(|_| (500, json!({}))).0, ..made(&folder, None) };
        account.change(|live| live.kept.logbook = true).unwrap();
        assert!(account.choose(None, Some(false)).is_err() && account.state()["logbook"] == true, "still in the saves: still on");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_save_comes_to_another_pc() {
        let (here, there) = (settings::test_folder(), settings::test_folder());
        let put = |folder: &Path, name: &str, text: &str| settings::write_bytes(&folder.join(name), text.as_bytes()).unwrap();
        let text = |name: &str| fs::read_to_string(there.join(name)).unwrap_or_default();
        put(&here, "huds.json", "1");
        put(&here, "logbook.json", r#"{"format": "citizen-telemetry-logbook", "version": 1, "sessions": [], "notes": {"LIVE/1": "here"}}"#);
        put(&there, "huds.json", "2");
        put(&there, "app-theme.json", "2");
        put(&there, "voices/my-line.json", "{}");
        put(&there, "gallery.json", &json!({"sent": [{"id": "abc-1", "key": "a".repeat(48), "title": "X"}]}).to_string());
        let sent = backup::for_cloud(&here, true).unwrap();
        let (settings, logbook) = (STANDARD.encode(sent.settings), STANDARD.encode(sent.logbook.unwrap()));
        let account = connected(&there, worker(move |_| (200, json!({"settings": settings, "logbook": logbook}))).0);
        account.bring(SAVE).unwrap();
        assert_eq!(text("huds.json"), "2", "not before the app starts again");
        assert_eq!(backup::apply(&there)["how"], "done");
        assert_eq!([text("huds.json"), text("app-theme.json"), text("voices/my-line.json")], ["1", "", "{}"]);
        assert!(text("logbook.json").contains("here") && text("gallery.json").contains("abc-1") && text("account.json").contains(SESSION));
        assert_eq!(fs::read_dir(there.join("saves/backups")).unwrap().count(), 1, "a copy of what was there");

        for wrong in [json!({"settings": "AAAA", "logbook": null}), json!({"settings": "é", "logbook": null}), json!({"settings": null})] {
            let account = Account { api: worker(move |_| (200, wrong.clone())).0, ..made(&there, None) };
            assert!(account.bring(SAVE).is_err() && !there.join("restore").exists());
        }
        [here, there].iter().for_each(|folder| fs::remove_dir_all(folder).unwrap());
    }

    #[test]
    fn a_damaged_file_connects_nobody() {
        let folder = settings::test_folder();
        for text in ["{half", "5", r#"{"session": "short"}"#, r#"{"session": 5, "mine": "x"}"#] {
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("account.json"), text).unwrap();
            assert_eq!(made(&folder, None).live().kept, Kept::default(), "{text}");
        }
        fs::remove_dir_all(folder).unwrap();
    }
}
