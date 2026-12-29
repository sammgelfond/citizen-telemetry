//! The GALLERY: cockpit panels, HUDs, dashboards, widgets and app themes made by players, from our Cloudflare Worker (`gallery/`), whose robot checks each one.
//!
//! All travel in the shape of a panel, as in `gallery/src/panel.mjs`: a HUD has its window in `hud`, a widget is alone on
//! its page with its `size`, a theme has no button but its colours and choices in `look`. What comes from there is checked here as well, as strictly as what the player saves: it is data,
//! never run. What is sent is that, what the player wrote about it, and nothing else. The key that changes a panel or takes it back
//! stays in `gallery.json` and in the player's own backups: never in an answer or a log. A player with an account (`account.rs`) finds what
//! they shared on their other PCs, without those keys.

use std::{
    collections::{HashMap, HashSet},
    env,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    routing::{get, post},
};
use serde_json::{Map, Value, json};

use crate::{
    account::{Account, ENDED},
    app_log::say,
    cockpit, dashboards, http_get, huds, packs,
    server::{Body, Failure, Shared},
    settings, themes,
};

/// Every installed copy has this address: it can never change.
const API_URL: &str = "https://gallery.citizen-telemetry.workers.dev";
/// Tests and tools only: `node gallery/local.mjs`, on this PC, never anything else.
const TEST_API: &str = "CT_GALLERY_API";
/// The same lists and limits as the Worker's (`gallery/src`): a test compares them.
const PANEL_KINDS: [&str; 5] = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "PHONE"];
const HUD_KINDS: [&str; 5] = ["FLYING", "COMBAT", "HAULING", "MINING & SALVAGE", "ON FOOT"];
/// ON FOOT is found by the Worker: a dashboard says what it is for.
const DASHBOARD_KINDS: [&str; 5] = HUD_KINDS;
/// The Worker finds a widget's own, and a theme's.
const WIDGET_KINDS: [&str; 5] = ["BUTTONS", "SWITCHES", "SCREENS", "DASHBOARD", "DECOR"];
const THEME_KINDS: [&str; 2] = ["DARK", "LIGHT"];
const RISKS: [&str; 2] = ["eject", "destruct"];
const WHYS: [&str; 3] = ["words", "honest", "broken"];
/// Why a panel was not accepted.
const REASONS: [&str; 5] = ["words", "honest", "broken", "personal", "other"];
/// What a player says of a panel, for themselves only: never sent.
const MARKS: [&str; 2] = ["favourite", "hidden"];
const MAX_ABOUT: usize = 140;
const MAX_BY: usize = 24;
const MAX_AT_ONCE: usize = 12;
/// The Worker says how each of the panels sent stands, for this many at a time.
const MAX_SENT: usize = 100;

const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_ANSWER: u64 = 4 * 1024 * 1024;
/// Short: a panel the gallery removed must not stay on the screen. The Worker keeps its own list for a minute.
const LIST_MAX_AGE: Duration = Duration::from_secs(30);
/// Panels kept in memory while the app runs.
const MAX_KEPT: usize = 300;

/// For every player since 2.8.0. False takes the tab, the account and the players' things out of the app: no route, nothing asked of the server. Ours stay (web/src/ours.ts).
pub const OFFERED: bool = true;

pub struct Gallery {
    path: PathBuf,
    marks: PathBuf,
    /// None with a made-up game, where nothing leaves the app (see CLAUDE.md).
    api: Option<String>,
    account: Arc<Account>,
    known: Mutex<Known>,
}

#[derive(Default)]
struct Known {
    list: Option<(Instant, Option<String>, Value)>,
    panels: HashMap<String, Value>,
    /// Each panel's version in the last list: one its maker changed is read again.
    versions: HashMap<String, u64>,
    /// Those of the player's account.
    tied: HashSet<String>,
}

/// An identifier of the Worker's: it goes into an address.
fn valid_id(id: &str) -> bool {
    (3..=40).contains(&id.len()) && id.bytes().all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit() || letter == b'-')
}

fn id_of(body: &Value) -> Result<&str, Failure> {
    body["id"].as_str().filter(|id| valid_id(id)).ok_or_else(|| "This is not in the gallery.".into())
}

fn version_of(body: &Value) -> Result<u64, Failure> {
    body["version"].as_u64().ok_or_else(|| "'version' must be a number.".into())
}

fn words(value: &Value, max: usize) -> Option<&str> {
    let text = value.as_str()?.trim();
    (text.chars().count() <= max && !text.contains(char::is_control)).then_some(text)
}

/// Neither a picture nor a hidden button anywhere in it: the gallery takes none, and the app takes none from it.
fn open(panel: &Value) -> bool {
    match panel {
        Value::Object(fields) => fields.iter().all(|(name, value)| match name.as_str() {
            "image" => value.is_null(),
            "hidden" => value != true,
            _ => open(value),
        }),
        Value::Array(items) => items.iter().all(open),
        _ => true,
    }
}

/// What a shape is, by what it holds.
fn what_of(shape: &Value) -> &'static str {
    if shape["look"].is_object() {
        "theme"
    } else if shape["dash"].is_object() {
        "dashboard"
    } else if shape["hud"].is_object() {
        "hud"
    } else if shape["size"].is_object() {
        "widget"
    } else {
        "panel"
    }
}

/// None for what this version does not know.
fn kinds(what: &str) -> Option<&'static [&'static str]> {
    match what {
        "panel" => Some(&PANEL_KINDS),
        "hud" => Some(&HUD_KINDS),
        "dashboard" => Some(&DASHBOARD_KINDS),
        "widget" => Some(&WIDGET_KINDS),
        "theme" => Some(&THEME_KINDS),
        _ => None,
    }
}

/// A clean copy of what is shared, by the same checks as the player's own.
fn checked(shape: &Value) -> Result<Value, String> {
    if what_of(shape) == "dashboard" {
        return dashboards::shared(shape);
    }
    let mut panel = cockpit::one_panel(shape)?;
    match what_of(shape) {
        "hud" => {
            let window = &shape["hud"];
            let mut hud = huds::validate_hud(&json!({
                "id": panel["id"], "name": panel["title"], "theme": panel["theme"], "buttons": panel["buttons"], "width": window["width"],
                "height": window["height"], "background": window["background"], "opacity": window["opacity"], "show": window["show"]
            }))?;
            panel["grid"] = "48x27".into();
            panel["pageShow"] = json!([]);
            panel["buttons"] = hud["buttons"].take();
            panel["hud"] = json!({"width": hud["width"], "height": hud["height"], "background": hud["background"], "opacity": hud["opacity"], "show": hud["show"]});
        }
        "theme" => {
            let look = themes::look(&shape["look"]).filter(|_| panel["buttons"].as_array().is_some_and(Vec::is_empty));
            panel["look"] = look.ok_or("This is not a theme the app knows.")?.into();
        }
        "widget" => {
            if panel["buttons"].as_array().is_none_or(|buttons| buttons.len() != 1) {
                return Err("This is not one widget.".into());
            }
            let template = json!({"id": "widget", "name": panel["title"], "size": shape["size"], "widget": panel["buttons"][0]});
            panel["size"] = cockpit::validate_template(&template)?["size"].take();
        }
        _ => {}
    }
    Ok(panel)
}

/// A line in the list, with only what the window shows.
fn entry(one: &Value) -> Option<Value> {
    let known = |value: &Value, names: &[&str]| value.as_str().is_some_and(|name| names.contains(&name));
    let what = one["what"].as_str().unwrap_or("panel");
    if !valid_id(one["id"].as_str()?) || !known(&one["kind"], kinds(what)?) {
        return None;
    }
    let risks: Vec<_> = one["risks"].as_array()?.iter().filter(|risk| known(risk, &RISKS)).collect();
    Some(json!({
        "id": one["id"], "title": words(&one["title"], 40)?, "by": words(&one["by"], MAX_BY)?, "about": words(&one["about"], MAX_ABOUT)?,
        "what": what, "kind": one["kind"], "version": one["version"].as_u64().unwrap_or(0), "at": one["at"].as_i64()?, "added": one["added"].as_u64()?, "risks": risks, "ours": one["ours"] == true
    }))
}

/// Why a request did not work, for the player.
fn refused(status: u16) -> Failure {
    let (status, text) = match status {
        401 => (StatusCode::UNAUTHORIZED, ENDED),
        404 => (StatusCode::NOT_FOUND, "This is not in the gallery any more."),
        429 => (StatusCode::TOO_MANY_REQUESTS, "That is enough for today: try again tomorrow."),
        503 => (StatusCode::SERVICE_UNAVAILABLE, "The gallery takes nothing new for now. Try again later."),
        _ => (StatusCode::BAD_GATEWAY, "The gallery does not answer. Try again later."),
    };
    Failure(status, text.into())
}

pub fn address() -> Option<String> {
    let test = env::var(TEST_API).ok().filter(|api| api.starts_with("http://127.0.0.1:"));
    test.or_else(|| (!cfg!(test) && env::var_os("CT_GAME_FOLDER").is_none()).then(|| API_URL.into()))
}

// --- requests: they wait for the network, never on the server's own threads ------------------------------------------

/// `gallery.json` with only what is right in it: see `Gallery::file`.
fn clean(saved: &Value) -> Value {
    let key = |key: &Value| key.as_str().is_some_and(|key| (16..=64).contains(&key.len()) && key.bytes().all(|letter| matches!(letter, b'0'..=b'9' | b'a'..=b'f')));
    let sent = saved["sent"].as_array().into_iter().flatten();
    let sent: Vec<_> = sent.filter(|one| one["id"].as_str().is_some_and(valid_id) && key(&one["key"]) && one["title"].is_string()).collect();
    let numbers = saved["versions"].as_object().into_iter().flatten().filter(|(_, version)| version.is_u64());
    let versions: Map<_, _> = numbers.map(|(id, version)| (id.clone(), version.clone())).collect();
    json!({"sent": sent, "added": saved["added"].as_object().cloned().unwrap_or_default(), "versions": versions})
}

/// A backup's file and the one here: every panel sent stays the player's. What was added is the backup's, as the cockpit is.
pub fn merged(here: &Value, there: &Value) -> Value {
    let (here, mut file) = (clean(here), clean(there));
    if let (Some(sent), Some(all)) = (here["sent"].as_array(), file["sent"].as_array_mut()) {
        all.retain(|one| !sent.iter().any(|other| other["id"] == one["id"]));
        all.extend(sent.iter().cloned());
    }
    file
}

impl Gallery {
    pub fn load(folder: &Path, account: Arc<Account>) -> Self {
        Self::with(folder, address(), account)
    }

    fn with(folder: &Path, api: Option<String>, account: Arc<Account>) -> Self {
        Self { path: folder.join("gallery.json"), marks: folder.join("gallery-marks.json"), api, account, known: Mutex::default() }
    }

    /// The account is deleted with what was shared: nothing is left to change from here.
    pub fn forget_shares(&self) -> Result<(), Failure> {
        let tied = self.known().tied.clone();
        self.change(|file| {
            if let Some(sent) = file["sent"].as_array_mut() {
                sent.retain(|one| !one["id"].as_str().is_some_and(|id| tied.contains(id)));
            }
        })?;
        self.known().list = None;
        Ok(())
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// `{"sent": [{id, key, title, what, panel: the player's own it was made from}], "added": {id: the player's copy},
    /// "versions": {id: the last one the player took, or chose not to}}`
    fn file(&self) -> Value {
        clean(&settings::read(&self.path).ok().flatten().unwrap_or_default())
    }

    /// Read, changed and written back while nothing else does.
    fn change(&self, change: impl FnOnce(&mut Value)) -> Result<(), Failure> {
        let _held = self.known();
        let mut file = self.file();
        change(&mut file);
        settings::write(&self.path, &file).map_err(|problem| Failure::broken("Could not save this", problem))
    }

    /// `{id: "favourite" or "hidden"}`: a panel is never both.
    fn marks(&self) -> Map<String, Value> {
        let mut marks = settings::read(&self.marks).ok().flatten().and_then(|saved| saved.as_object().cloned()).unwrap_or_default();
        marks.retain(|id, mark| valid_id(id) && mark.as_str().is_some_and(|mark| MARKS.contains(&mark)));
        marks
    }

    /// `None` takes the mark off.
    fn mark(&self, id: &str, mark: Option<&str>) -> Result<(), Failure> {
        let _held = self.known();
        let mut marks = self.marks();
        match mark {
            Some(mark) => marks.insert(id.into(), mark.into()),
            None => marks.remove(id),
        };
        settings::write(&self.marks, &Value::Object(marks)).map_err(|problem| Failure::broken("Could not save this", problem))
    }

    fn api(&self) -> Result<&str, Failure> {
        self.api.as_deref().ok_or_else(|| Failure(StatusCode::BAD_GATEWAY, "The gallery is closed with a made-up game folder.".into()))
    }

    fn read(&self, path: &str) -> Result<Value, Failure> {
        let mut data = Vec::new();
        let read = http_get::get(&format!("{}/v1/{path}", self.api()?), TIMEOUT, MAX_ANSWER, &mut data);
        let answer = read.and_then(|()| serde_json::from_slice(&data).map_err(|problem| problem.to_string()));
        answer.map_err(|problem| {
            say!("The gallery could not be read: {problem}");
            refused(502)
        })
    }

    /// The answer of what worked; the rest is told in the player's words, and never holds what was sent.
    fn send(&self, path: &str, body: &Value) -> Result<Value, Failure> {
        match http_get::post_json(&format!("{}/v1/{path}", self.api()?), body, TIMEOUT, MAX_ANSWER) {
            Ok((200 | 201, answer)) => Ok(answer),
            Ok((status, _)) => {
                say!("The gallery answered {status} to {path}.");
                if status == 401 {
                    self.account.ended();
                }
                Err(refused(status))
            }
            Err(problem) => {
                say!("The gallery did not answer to {path}: {problem}");
                Err(refused(502))
            }
        }
    }

    fn read_list(&self) -> Result<Value, Failure> {
        let list = self.read("panels")?;
        let panels: Vec<_> = list["panels"].as_array().ok_or_else(|| refused(502))?.iter().filter_map(entry).collect();
        let sent = self.file()["sent"].take();
        let sent = sent.as_array().map(Vec::as_slice).unwrap_or_default();
        let asked: Vec<_> = sent.iter().rev().take(MAX_SENT).map(|one| json!({"id": one["id"], "key": one["key"]})).collect();
        let session = self.account.session();
        let mut body = json!({"panels": asked});
        if let Some(session) = &session {
            body["session"] = session.as_str().into();
        }
        // A list without news of the player's own is better than no list.
        let said = if asked.is_empty() && session.is_none() { Value::Null } else { self.send("mine", &body).unwrap_or_default() };
        if session.is_some() && said["session"] == false {
            self.account.ended();
        }
        let theirs: Vec<_> = said["account"].as_array().into_iter().flatten().filter(|one| one["id"].as_str().is_some_and(valid_id)).collect();
        let tied: HashSet<String> = theirs.iter().filter_map(|one| one["id"].as_str().map(str::to_owned)).collect();
        let elsewhere: Vec<_> = theirs.iter().filter(|one| !sent.iter().any(|other| other["id"] == one["id"])).filter_map(|one| {
            Some(json!({"id": one["id"], "title": words(&one["title"], 40)?, "what": one["what"], "far": true}))
        }).collect();
        let mine: Vec<_> = elsewhere.iter().chain(sent.iter().rev()).map(|one| {
            let find = |list: &Value| list.as_array().and_then(|list| list.iter().find(|other| other["id"] == one["id"])).cloned();
            let found = find(&said["account"]).or_else(|| find(&said["panels"])).unwrap_or_default();
            let known = |name: &str, names: &[&str]| found[name].as_str().filter(|value| names.contains(value));
            // Those from before the HUDs and the widgets do not say it.
            let (what, kinds) = one["what"].as_str().and_then(|what| Some((what, kinds(what)?))).unwrap_or(("panel", &PANEL_KINDS));
            json!({
                "id": one["id"], "title": words(&found["title"], 40).filter(|title| !title.is_empty()).map_or_else(|| one["title"].clone(), Value::from), "what": what, "panel": one["panel"],
                "status": known("status", &["online", "waiting", "refused", "hidden", "gone"]), "reason": known("reason", &REASONS),
                "kind": known("kind", kinds), "about": words(&found["about"], MAX_ABOUT), "by": words(&found["by"], MAX_BY),
                "at": found["at"].as_i64(), "added": found["added"].as_u64(), "version": found["version"].as_u64(),
                "tied": one["id"].as_str().is_some_and(|id| tied.contains(id)), "here": one["far"] != true
            })
        }).collect();
        let mut known = self.known();
        known.tied = tied;
        for one in &panels {
            let (id, version) = (one["id"].as_str().unwrap_or_default(), one["version"].as_u64().unwrap_or(0));
            if known.versions.insert(id.into(), version).is_some_and(|before| before != version) {
                known.panels.remove(id);
            }
        }
        drop(known);
        Ok(json!({"open": list["open"] == true, "sends": list["sends"] == true, "panels": panels, "mine": mine}))
    }

    /// The list, read again when it is old, with what this player did. The window sorts out what they hid.
    fn list(&self) -> Result<Value, Failure> {
        let session = self.account.session();
        let kept = self.known().list.clone().filter(|(read, whose, _)| read.elapsed() < LIST_MAX_AGE && *whose == session);
        let mut list = match kept {
            Some((_, _, list)) => list,
            None => {
                let list = self.read_list()?;
                self.known().list = Some((Instant::now(), self.account.session(), list.clone()));
                list
            }
        };
        list["marks"] = self.marks().into();
        let mut file = self.file();
        list["added"] = file["added"].take();
        // Sent from another PC: which of the player's own it is here, once they took it.
        let (added, sent) = (list["added"].clone(), file["sent"].take());
        for one in list["mine"].as_array_mut().into_iter().flatten() {
            let copy = match one["here"] == true {
                true => sent.as_array().and_then(|sent| sent.iter().find(|other| other["id"] == one["id"])).map_or(&Value::Null, |other| &other["panel"]),
                false => &added[one["id"].as_str().unwrap_or_default()],
            };
            one["panel"] = copy.clone();
        }
        list["versions"] = file["versions"].take();
        Ok(list)
    }

    /// What needs no answer from the gallery: the player's marks, and what they took from it.
    fn kept(&self) -> Value {
        let mut file = self.file();
        json!({"marks": self.marks(), "added": file["added"].take(), "versions": file["versions"].take()})
    }

    /// The panels themselves, checked, with identifiers of their own; one that is not right is left out.
    fn panels(&self, ids: &[&str]) -> Result<Value, Failure> {
        let missing: Vec<_> = {
            let known = self.known();
            ids.iter().filter(|id| !known.panels.contains_key(**id)).copied().collect()
        };
        if !missing.is_empty() {
            let mut found = self.read(&format!("drawings?ids={}", missing.join(",")))?;
            // The player's own, whatever became of them: everybody else sees only what is in the gallery.
            let own: Vec<_> = {
                let known = self.known();
                missing.iter().filter(|id| found["panels"][**id].is_null() && known.tied.contains(**id)).collect()
            };
            if let Some(session) = self.account.session().filter(|_| !own.is_empty()) {
                let said = self.send("account/drawings", &json!({"session": session, "ids": own})).unwrap_or_default();
                for id in own {
                    found["panels"][*id] = said["panels"][*id].clone();
                }
            }
            let mut known = self.known();
            if known.panels.len() + missing.len() > MAX_KEPT {
                known.panels.clear();
            }
            for id in missing {
                match checked(&found["panels"][id]) {
                    Ok(mut panel) if open(&panel) => {
                        panel["id"] = packs::new_id(what_of(&panel)).into();
                        cockpit::buttons(&mut panel).for_each(|button| button["id"] = packs::new_id("button").into());
                        known.panels.insert(id.into(), panel);
                    }
                    _ => say!("Something of the gallery was not taken."),
                }
            }
        }
        let known = self.known();
        Ok(json!({"panels": ids.iter().filter_map(|id| Some((id.to_string(), known.panels.get(*id)?.clone()))).collect::<serde_json::Map<_, _>>()}))
    }

    /// A new panel, HUD or widget, or with `update` a new version of one that was sent from here.
    fn share(&self, body: &Value) -> Result<Value, Failure> {
        let key = match &body["update"] {
            Value::Null => None,
            update => Some(self.right_to(update.as_str().unwrap_or_default())?),
        };
        let panel = checked(&body["panel"])?;
        if !open(&panel) {
            return Err("Nothing is shared with a picture or a hidden button.".into());
        }
        let what = what_of(&panel);
        let kind = body["kind"].as_str().filter(|kind| kinds(what).is_some_and(|kinds| kinds.contains(kind))).ok_or("Choose its kind.")?;
        let about = words(&body["about"], MAX_ABOUT).ok_or_else(|| format!("What it is for: {MAX_ABOUT} characters at most."))?;
        let by = words(&body["by"], MAX_BY).ok_or_else(|| format!("The name to show: {MAX_BY} characters at most."))?;
        let mut sent = json!({"what": what, "panel": panel, "kind": kind, "about": about, "by": by});
        let answer = if let Some((name, secret)) = &key {
            sent["id"] = body["update"].clone();
            sent[*name] = secret.clone();
            self.send("update", &sent)?
        } else {
            if let Some(session) = self.account.session() {
                sent["session"] = session.into();
            }
            self.send("panels", &sent)?
        };
        if answer["session"] == false {
            self.account.ended();
        }
        let said = answer["answer"].as_str().filter(|said| ["online", "waiting", "refused"].contains(said)).ok_or_else(|| refused(502))?;
        let id = answer["id"].as_str().filter(|id| valid_id(id));
        // Changed by the account, without its key: this PC has a copy, which is now that version.
        if let (Some(id), Some(("session", _))) = (id, &key) {
            self.change(|file| {
                file["added"][id] = panel["id"].clone();
                file["versions"][id] = answer["version"].as_u64().unwrap_or(0).into();
            })?;
            let mut known = self.known();
            known.list = None;
            known.panels.remove(id);
        }
        let key = key.map_or_else(|| answer["key"].as_str().map(Into::into), |(name, secret)| (name == "key").then_some(secret));
        if let Some((id, key)) = id.zip(key) {
            let line = json!({"id": id, "key": key, "title": panel["title"], "what": what, "panel": panel["id"]});
            self.change(|file| {
                if let Some(sent) = file["sent"].as_array_mut() {
                    match sent.iter_mut().find(|one| one["id"] == id) {
                        Some(one) => *one = line,
                        None => sent.push(line),
                    }
                }
            })?;
            let mut known = self.known();
            known.list = None;
            known.panels.remove(id);
        }
        Ok(json!({"answer": said, "checks": answer["checks"], "id": id}))
    }

    /// `panel`: its identifier among the player's own, so that the gallery says it is there; `version`: the one it was.
    fn added(&self, id: &str, panel: &str, version: u64) -> Result<(), Failure> {
        let mut first = false;
        self.change(|file| {
            first = file["added"][id].is_null();
            file["added"][id] = panel.into();
            file["versions"][id] = version.into();
            // Their own, which was not here any more.
            if let Some(one) = file["sent"].as_array_mut().and_then(|sent| sent.iter_mut().find(|one| one["id"] == id)) {
                one["panel"] = panel.into();
            }
        })?;
        // Only the gallery's count: the player has it whatever it answers. A new version is not one add more, nor is their own on another PC.
        let own = self.known().tied.contains(id);
        if first && !own {
            let _ = self.send("added", &json!({"id": id}));
        }
        Ok(())
    }

    /// The player keeps theirs: this version is not offered again, the next one is.
    fn keep(&self, id: &str, version: u64) -> Result<(), Failure> {
        self.change(|file| file["versions"][id] = version.into())
    }

    /// A panel this player reports is hidden for them at once.
    fn report(&self, id: &str, why: &str) -> Result<(), Failure> {
        self.send("report", &json!({"id": id, "why": why}))?;
        self.mark(id, Some("hidden"))
    }

    /// The secret that says a panel was sent from here.
    fn key_of(&self, id: &str) -> Result<Value, Failure> {
        let file = self.file();
        let mine = file["sent"].as_array().and_then(|sent| sent.iter().find(|one| one["id"] == id));
        mine.map(|one| one["key"].clone()).ok_or_else(|| "It was not sent from this PC.".into())
    }

    /// Its key, or the account it is in when it was sent from another PC, each under its name in a request.
    fn right_to(&self, id: &str) -> Result<(&'static str, Value), Failure> {
        let own = self.known().tied.contains(id);
        self.key_of(id).map(|key| ("key", key)).or_else(|refusal| match self.account.session() {
            Some(session) if own => Ok(("session", session.into())),
            _ => Err(refusal),
        })
    }

    /// What was sent from here goes in the account: one of them, or all.
    fn attach(&self, only: Option<&str>) -> Result<(), Failure> {
        let session = self.account.session().ok_or_else(|| refused(401))?;
        let sent = self.file()["sent"].take();
        let keys: Vec<_> = sent.as_array().into_iter().flatten().filter(|one| only.is_none_or(|id| one["id"] == id)).map(|one| json!({"id": one["id"], "key": one["key"]})).collect();
        for some in keys.chunks(MAX_SENT) {
            self.send("account/attach", &json!({"session": session, "panels": some}))?;
        }
        self.known().list = None;
        Ok(())
    }

    fn take_back(&self, id: &str) -> Result<(), Failure> {
        let (name, secret) = self.right_to(id)?;
        match self.send("take-back", &json!({"id": id, name: secret})) {
            // Not there any more: nothing is left to take back.
            Ok(_) | Err(Failure(StatusCode::NOT_FOUND, _)) => {}
            Err(problem) => return Err(problem),
        }
        self.change(|file| {
            if let Some(sent) = file["sent"].as_array_mut() {
                sent.retain(|one| one["id"] != id);
            }
        })?;
        self.known().list = None;
        Ok(())
    }
}

// --- the window's requests --------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    if !OFFERED {
        return Router::new();
    }
    Router::new()
        .route("/api/gallery", get(list))
        .route("/api/gallery/kept", get(kept))
        .route("/api/gallery/panels", get(panels))
        .route("/api/gallery/share", post(share))
        .route("/api/gallery/added", post(added))
        .route("/api/gallery/keep", post(keep))
        .route("/api/gallery/report", post(report))
        .route("/api/gallery/mark", post(mark))
        .route("/api/gallery/take-back", post(take_back))
        .route("/api/gallery/attach", post(attach))
}

async fn aside<T: Send + 'static>(app: Shared, work: impl FnOnce(&Gallery) -> Result<T, Failure> + Send + 'static) -> Result<T, Failure> {
    let done = tokio::task::spawn_blocking(move || work(&app.gallery));
    done.await.map_err(|problem| Failure::broken("The gallery did not work", problem))?
}

async fn list(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    aside(app, Gallery::list).await.map(Json)
}

async fn kept(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    aside(app, |gallery| Ok(gallery.kept())).await.map(Json)
}

async fn panels(State(app): State<Shared>, Query(query): Query<HashMap<String, String>>) -> Result<Json<Value>, Failure> {
    let ids = query.get("ids").cloned().unwrap_or_default();
    let list: Vec<_> = ids.split(',').collect();
    if list.len() > MAX_AT_ONCE || !list.iter().all(|id| valid_id(id)) {
        return Err("This is not in the gallery.".into());
    }
    aside(app, move |gallery| gallery.panels(&ids.split(',').collect::<Vec<_>>())).await.map(Json)
}

async fn share(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    aside(app, move |gallery| gallery.share(&body)).await.map(Json)
}

async fn added(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let id = id_of(&body)?.to_owned();
    let panel = body["panel"].as_str().filter(|panel| crate::controls::valid_id(panel)).ok_or("'panel' must be an identifier.")?.to_owned();
    let version = version_of(&body)?;
    aside(app, move |gallery| gallery.added(&id, &panel, version)).await?;
    Ok(Json(json!({})))
}

async fn keep(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let (id, version) = (id_of(&body)?.to_owned(), version_of(&body)?);
    aside(app, move |gallery| gallery.keep(&id, version)).await?;
    Ok(Json(json!({})))
}

async fn report(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let id = id_of(&body)?.to_owned();
    let why = body["why"].as_str().filter(|why| WHYS.contains(why)).ok_or("Choose what is wrong with it.")?.to_owned();
    aside(app, move |gallery| gallery.report(&id, &why)).await?;
    Ok(Json(json!({})))
}

async fn mark(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let id = id_of(&body)?.to_owned();
    let mark = match &body["mark"] {
        Value::Null => None,
        mark => Some(mark.as_str().filter(|mark| MARKS.contains(mark)).ok_or("'mark' must be favourite, hidden or null.")?.to_owned()),
    };
    aside(app, move |gallery| gallery.mark(&id, mark.as_deref())).await?;
    Ok(Json(json!({})))
}

async fn take_back(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let id = id_of(&body)?.to_owned();
    aside(app, move |gallery| gallery.take_back(&id)).await?;
    Ok(Json(json!({})))
}

async fn attach(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    aside(app, move |gallery| gallery.attach(body["id"].as_str())).await?;
    Ok(Json(json!({})))
}

#[cfg(test)]
pub mod tests {
    use std::{
        io::{Read, Write},
        net::TcpListener,
        sync::Arc,
        thread,
    };

    use super::*;

    const ROBOT: &str = include_str!("../../gallery/src/robot.mjs");
    const KEY: &str = "00112233445566778899aabbccddeeff0011223344556677";

    /// The panels that come with the Worker.
    fn ours() -> Vec<Value> {
        let text = include_str!("../../gallery/src/ours.mjs");
        let (start, end) = (text.find("= [").unwrap() + 2, text.rfind(']').unwrap() + 1);
        serde_json::from_str(&text[start..end]).unwrap()
    }

    /// Without an account.
    fn gallery(folder: &Path, api: Option<String>) -> Gallery {
        Gallery::with(folder, api, Arc::new(Account::with(folder, None, Arc::default())))
    }

    fn line(id: &str) -> Value {
        json!({"id": id, "title": "MY RUN", "by": "", "kind": "HAULING", "about": "", "at": 5, "added": 2, "risks": ["eject", "new"], "address": "x"})
    }

    pub type Asked = Arc<Mutex<Vec<(String, String)>>>;

    /// A made-up Worker: what it was asked (the first line and headers, the body) is kept.
    pub fn worker(answer: impl Fn(&str) -> (u16, Value) + Send + 'static) -> (Option<String>, Asked) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let (url, asked) = (format!("http://{}", listener.local_addr().unwrap()), Asked::default());
        let kept = asked.clone();
        thread::spawn(move || {
            for stream in listener.incoming() {
                let (mut stream, mut data) = (stream.unwrap(), Vec::new());
                let (head, body) = loop {
                    let mut part = [0; 65536];
                    let read = stream.read(&mut part).unwrap();
                    assert!(read > 0, "cut short");
                    data.extend_from_slice(&part[..read]);
                    let text = String::from_utf8_lossy(&data).into_owned();
                    let Some((head, body)) = text.split_once("\r\n\r\n") else { continue };
                    let head = head.to_lowercase();
                    let length = head.lines().find_map(|line| line.strip_prefix("content-length: ")?.parse().ok()).unwrap_or(0);
                    if body.len() >= length {
                        break (head, body.to_owned());
                    }
                };
                let path = head.split(' ').nth(1).unwrap().to_owned();
                kept.lock().unwrap().push((head, body));
                let (status, said) = answer(&path);
                let said = said.to_string();
                write!(stream, "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{said}", said.len()).unwrap();
            }
        });
        (Some(url), asked)
    }

    fn usual(path: &str) -> (u16, Value) {
        match path {
            "/v1/panels" => (200, json!({"open": true, "sends": true, "panels": [line("ours-cargo-run"), line("abc-1"), line("../x"), {"id": "abc-2"}]})),
            "/v1/mine" => (200, json!({"panels": [{"id": "sent-1", "status": "refused", "reason": "honest", "kind": "COMBAT", "about": "Up.", "by": "x".repeat(99)}]})),
            _ => (200, json!({})),
        }
    }

    fn sending(_: &str) -> (u16, Value) {
        (201, json!({"answer": "waiting", "checks": [], "id": "sent-1", "key": KEY}))
    }

    fn mine() -> Value {
        json!({"panel": ours()[0]["panel"], "kind": "FLYING", "about": " Up. ", "by": "", "address": "x"})
    }

    #[test]
    fn the_lists_and_limits_are_the_workers() {
        let main = include_str!("../../gallery/src/worker.mjs");
        let names = |list: &[&str]| list.iter().map(|name| format!("\"{name}\"")).collect::<Vec<_>>().join(", ");
        for (name, list) in [("PANEL_KINDS", PANEL_KINDS), ("HUD_KINDS", HUD_KINDS), ("WIDGET_KINDS", WIDGET_KINDS)] {
            assert!(ROBOT.contains(&format!("const {name} = [{}];", names(&list))), "{name}");
        }
        assert!(ROBOT.contains(&format!("const THEME_KINDS = [{}];", names(&THEME_KINDS))));
        assert!(ROBOT.contains("const DASHBOARD_KINDS = HUD_KINDS;"));
        assert!(include_str!("../../gallery/src/panel.mjs").contains("const WHATS = [\"panel\", \"hud\", \"dashboard\", \"widget\", \"theme\"];"));
        assert!(ROBOT.contains(&format!("const MAX_ABOUT = {MAX_ABOUT};")) && ROBOT.contains(&format!("const MAX_BY = {MAX_BY};")));
        assert!(RISKS.iter().all(|id| ROBOT.contains(&format!("id: \"{id}\""))));
        assert!(WHYS.iter().all(|why| include_str!("../../gallery/src/messages.mjs").contains(&format!("  {why}: {{"))));
        assert!(REASONS.iter().all(|why| include_str!("../../gallery/src/messages.mjs").split("REASONS = {").nth(1).unwrap().contains(&format!("  {why}: {{"))));
        assert!(main.contains(&format!("const MAX_AT_ONCE = {MAX_AT_ONCE};")) && main.contains(&format!("panels.length <= {MAX_SENT} ")));
        assert!(include_str!("../../gallery/wrangler.jsonc").contains("\"name\": \"gallery\"") && API_URL.starts_with("https://gallery."));
    }

    #[test]
    fn the_list_holds_only_what_is_right_and_what_the_player_did() {
        let folder = settings::test_folder();
        let (api, asked) = worker(usual);
        let gallery = gallery(&folder, api);
        gallery.change(|file| file["sent"] = json!([{"id": "sent-1", "key": KEY, "title": "MINE"}])).unwrap();
        let list = gallery.list().unwrap();
        assert_eq!(list["panels"].as_array().unwrap().iter().map(|one| &one["id"]).collect::<Vec<_>>(), ["ours-cargo-run", "abc-1"]);
        assert_eq!(list["panels"][1]["risks"], json!(["eject"]));
        assert_eq!(list["panels"][1]["address"], Value::Null);
        assert_eq!(list["mine"], json!([{
            "id": "sent-1", "title": "MINE", "what": "panel", "panel": null, "status": "refused", "reason": "honest", "kind": "COMBAT", "about": "Up.", "by": null,
            "at": null, "added": null, "version": null, "tied": false, "here": true
        }]));
        assert!(!list.to_string().contains(KEY));

        gallery.report("abc-1", "words").unwrap();
        gallery.added("ours-cargo-run", "panel-1", 0).unwrap();
        let list = gallery.list().unwrap();
        assert_eq!((&list["added"], &list["marks"]), (&json!({"ours-cargo-run": "panel-1"}), &json!({"abc-1": "hidden"})), "a reported panel is hidden");
        assert_eq!(list["panels"].as_array().unwrap().len(), 2, "still there, to be shown again");
        let asked = asked.lock().unwrap();
        let paths: Vec<_> = asked.iter().map(|(head, _)| head.split(' ').nth(1).unwrap()).collect();
        assert_eq!(paths, ["/v1/panels", "/v1/mine", "/v1/report", "/v1/added"], "the list is read once");
        assert!(asked.iter().all(|(head, _)| head.contains("user-agent: citizentelemetry") && !head.contains("origin:")));
    }

    /// Connected: "far-1" was sent from another PC, "sent-1" from this one, in the account too.
    #[test]
    fn what_the_account_shared_is_the_players_on_any_pc() {
        const SESSION: &str = "0011223344556677889900112233445566778899001122334455667788990011";
        let folder = settings::test_folder();
        settings::write(&folder.join("account.json"), &json!({"session": SESSION})).unwrap();
        let (api, asked) = worker(|path| match path {
            "/v1/mine" => {
                let one = |id: &str, title: &str| json!({"id": id, "status": "online", "title": title, "kind": "COMBAT", "about": "", "by": "", "at": 7, "what": "panel", "version": 3, "added": 4, "reason": null});
                (200, json!({"session": true, "panels": [{"id": "sent-1", "status": "online"}], "account": [one("far-1", "FAR"), one("sent-1", "NEW NAME"), {"id": "../x"}]}))
            }
            "/v1/update" => (200, json!({"id": "far-1", "answer": "online", "checks": [], "version": 4})),
            "/v1/account/drawings" => (200, json!({"panels": {"far-1": ours()[0]["panel"]}})),
            "/v1/drawings?ids=far-1" => (200, json!({"panels": {}})),
            "/v1/account/attach" => (200, json!({"tied": 1})),
            "/v1/report" => (401, json!({"error": "session"})),
            "/v1/panels" => {
                let mut said = usual(path).1;
                said.as_object_mut().unwrap().extend(json!({"id": "new-1", "key": KEY, "answer": "online", "checks": [], "session": true}).as_object().unwrap().clone());
                (200, said)
            }
            _ => usual(path),
        });
        let account = Arc::new(Account::with(&folder, None, Arc::default()));
        let gallery = Gallery::with(&folder, api, account.clone());
        gallery.change(|file| file["sent"] = json!([{"id": "sent-1", "key": KEY, "title": "MINE", "what": "panel", "panel": "panel-1"}])).unwrap();
        let list = gallery.list().unwrap();
        let seen: Vec<_> = list["mine"].as_array().unwrap().iter().map(|one| json!([one["id"], one["title"], one["panel"], one["here"], one["tied"], one["added"]])).collect();
        assert_eq!(seen, [json!(["far-1", "FAR", null, false, true, 4]), json!(["sent-1", "NEW NAME", "panel-1", true, true, 4])]);
        assert!(!list.to_string().contains(SESSION) && !list.to_string().contains(KEY));

        // On this PC, then changed and taken back from it.
        assert_eq!(gallery.panels(&["far-1"]).unwrap()["panels"]["far-1"]["title"], ours()[0]["panel"]["title"]);
        gallery.added("far-1", "panel-9", 3).unwrap();
        gallery.added("sent-1", "panel-8", 3).unwrap();
        let mine_now = gallery.list().unwrap()["mine"].take();
        assert_eq!((&mine_now[0]["panel"], &mine_now[1]["panel"]), (&json!("panel-9"), &json!("panel-8")));
        let mut newer = mine();
        newer["update"] = "far-1".into();
        gallery.share(&newer).unwrap();
        gallery.take_back("far-1").unwrap();
        gallery.take_back("sent-1").unwrap();
        gallery.share(&mine()).unwrap();
        gallery.attach(None).unwrap();
        gallery.attach(Some("other")).unwrap();
        assert!(gallery.take_back("abc-1").is_err(), "somebody else's");
        assert_eq!((&gallery.file()["versions"]["far-1"], gallery.file()["sent"].as_array().unwrap().len()), (&json!(4), 1));

        let asked: Vec<_> = asked.lock().unwrap().iter().map(|(head, body)| (head.split(' ').nth(1).unwrap().to_owned(), serde_json::from_str::<Value>(body).unwrap_or_default())).collect();
        let sent = |path: &str| asked.iter().filter(|(to, _)| to == path).map(|(_, body)| body.clone()).collect::<Vec<_>>();
        assert!(sent("/v1/added").is_empty(), "their own on another PC is not one add more");
        assert_eq!((&sent("/v1/update")[0]["session"], &sent("/v1/update")[0]["key"]), (&json!(SESSION), &Value::Null));
        assert_eq!(sent("/v1/take-back"), [json!({"id": "far-1", "session": SESSION}), json!({"id": "sent-1", "key": KEY})]);
        assert_eq!(sent("/v1/panels").last().unwrap()["session"], SESSION);
        assert_eq!(sent("/v1/account/attach")[0]["panels"].as_array().unwrap().len(), 1);

        assert_eq!(gallery.report("abc-1", "words").unwrap_err().0, StatusCode::UNAUTHORIZED);
        assert!(account.session().is_none() && gallery.right_to("far-1").is_err(), "the connection ended");
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_panel_is_a_favourite_or_hidden_and_nobody_else_knows() {
        let folder = settings::test_folder();
        let (api, asked) = worker(usual);
        let gallery = gallery(&folder, api);
        gallery.mark("abc-1", Some("favourite")).unwrap();
        gallery.mark("abc-2", Some("favourite")).unwrap();
        gallery.mark("abc-1", Some("hidden")).unwrap();
        assert_eq!(Value::Object(gallery.marks()), json!({"abc-1": "hidden", "abc-2": "favourite"}));
        gallery.mark("abc-1", None).unwrap();
        gallery.mark("never-marked", None).unwrap();
        assert_eq!(Value::Object(self::gallery(&folder, None).marks()), json!({"abc-2": "favourite"}), "kept for the next start");
        assert!(asked.lock().unwrap().is_empty());
        settings::write(&folder.join("gallery-marks.json"), &json!({"abc-1": "loved", "../x": "hidden", "abc-3": "hidden", "abc-4": 5})).unwrap();
        assert_eq!(Value::Object(gallery.marks()), json!({"abc-3": "hidden"}));
    }

    #[test]
    fn a_panel_is_checked_before_it_is_shown() {
        let (api, asked) = worker(|_| {
            let good = &ours()[4]["panel"];
            let (mut picture, mut hidden, mut wrong) = (good.clone(), good.clone(), good.clone());
            picture["buttons"][0]["look"] = json!({"idle": {"background": {"image": "0123456789abcdef0123456789abcdef.png"}}});
            hidden["buttons"][0]["hidden"] = true.into();
            wrong["buttons"][0]["key"] = json!({"code": "MetaLeft"});
            (200, json!({"panels": {"good": good, "picture": picture, "hidden": hidden, "wrong": wrong, "other": good}}))
        });
        let gallery = gallery(&settings::test_folder(), api);
        let ids = ["good", "picture", "hidden", "wrong", "absent"];
        let found = gallery.panels(&ids).unwrap();
        assert_eq!(found["panels"].as_object().unwrap().keys().collect::<Vec<_>>(), ["good"]);
        assert_ne!(found["panels"]["good"]["id"], "panel");
        assert_eq!(gallery.panels(&["good"]).unwrap()["panels"]["good"], found["panels"]["good"]);
        assert_eq!(asked.lock().unwrap().len(), 1, "read once");
    }

    #[test]
    fn our_own_panels_are_taken_as_they_are() {
        for one in ours() {
            let panel = checked(&one["panel"]).unwrap();
            assert!(open(&panel), "{}", one["id"]);
            assert_eq!(panel["buttons"].as_array().unwrap().len(), one["panel"]["buttons"].as_array().unwrap().len());
        }
    }

    #[test]
    fn only_the_panel_and_what_was_written_are_sent() {
        let (api, asked) = worker(sending);
        let gallery = gallery(&settings::test_folder(), api);
        let answer = gallery.share(&mine()).unwrap();
        assert_eq!(answer, json!({"answer": "waiting", "checks": [], "id": "sent-1"}), "never the key");
        let sent: Value = serde_json::from_str(&asked.lock().unwrap()[0].1).unwrap();
        assert_eq!(sent.as_object().unwrap().keys().collect::<Vec<_>>(), ["about", "by", "kind", "panel", "what"]);
        assert_eq!((&sent["about"], &sent["by"], &sent["kind"]), (&json!("Up."), &json!(""), &json!("FLYING")));
        assert_eq!(gallery.file()["sent"], json!([{"id": "sent-1", "key": KEY, "title": "COMPLETE", "what": "panel", "panel": "panel"}]));

        gallery.take_back("sent-1").unwrap();
        assert_eq!(serde_json::from_str::<Value>(&asked.lock().unwrap()[1].1).unwrap(), json!({"id": "sent-1", "key": KEY}));
        assert_eq!(gallery.file()["sent"], json!([]));
        assert!(gallery.take_back("sent-1").is_err());
    }

    fn hud() -> Value {
        let card = json!({"id": "b1", "type": "card", "card": "fuel", "label": "FUEL", "pos": {"page": 0, "x": 0, "y": 0, "w": 48, "h": 27}});
        json!({"id": "hud-7", "title": "MY HUD", "grid": "48x27", "theme": "clear", "buttons": [card],
            "hud": {"width": 400, "height": 200, "background": "glass", "opacity": 90, "show": {"when": "foot"}}})
    }

    fn widget() -> Value {
        let button = json!({"id": "b1", "label": "LIGHTS", "key": {"code": "KeyL", "label": "L"}, "pos": {"page": 0, "x": 0, "y": 0, "w": 8, "h": 5}});
        json!({"id": "tpl-7", "title": "MY LIGHTS", "grid": "8x5", "buttons": [button], "size": {"w": 2, "h": 1.3334}})
    }

    #[test]
    fn a_hud_and_a_widget_are_checked_as_the_players_own() {
        let (api, _) = worker(|_| {
            let (mut presses, mut wide, mut two, mut flat) = (hud(), hud(), widget(), widget());
            presses["buttons"][0] = widget()["buttons"][0].clone();
            wide["hud"]["width"] = 9999.into();
            two["buttons"].as_array_mut().unwrap().push(json!({"id": "b2", "type": "decor", "decor": "plate", "pos": {"page": 0, "x": 0, "y": 0, "w": 1, "h": 1}}));
            flat["size"]["h"] = 0.into();
            (200, json!({"panels": {"hud": hud(), "widget": widget(), "presses": presses, "wide": wide, "two": two, "flat": flat}}))
        });
        let gallery = gallery(&settings::test_folder(), api);
        let found = gallery.panels(&["hud", "widget", "presses", "wide", "two", "flat"]).unwrap();
        assert_eq!(found["panels"].as_object().unwrap().keys().collect::<Vec<_>>(), ["hud", "widget"]);
        let (hud, widget) = (&found["panels"]["hud"], &found["panels"]["widget"]);
        assert_eq!(hud["hud"], json!({"width": 400, "height": 200, "background": "glass", "opacity": 90, "show": {"when": "foot", "field": null, "equals": null}}));
        assert_eq!((&hud["title"], &hud["theme"], &widget["size"]), (&json!("MY HUD"), &json!("clear"), &json!({"w": 2.0, "h": 1.333})));
        assert!(hud["id"].as_str().unwrap().starts_with("hud-") && widget["id"].as_str().unwrap().starts_with("widget-"));
    }

    #[test]
    fn a_hud_and_a_widget_are_sent_with_what_they_are() {
        let (api, asked) = worker(sending);
        let gallery = gallery(&settings::test_folder(), api);
        let share = |panel: Value, kind: &str| gallery.share(&json!({"panel": panel, "kind": kind, "about": "", "by": ""}));
        assert!(share(hud(), "PHONE").is_err() && share(widget(), "FLYING").is_err() && share(widget(), "ON FOOT").is_err());
        let mut presses = hud();
        presses["buttons"][0]["actions"] = json!([{"id": "a", "label": "A", "key": {"code": "KeyN"}}]);
        share(presses, "ON FOOT").unwrap();
        share(widget(), "BUTTONS").unwrap();
        let asked = asked.lock().unwrap();
        let sent: Vec<Value> = asked.iter().map(|(_, body)| serde_json::from_str(body).unwrap()).collect();
        assert_eq!((&sent[0]["what"], &sent[1]["what"]), (&json!("hud"), &json!("widget")));
        assert_eq!(sent[0]["panel"]["buttons"][0]["actions"], json!([]), "a HUD has no key");
        assert_eq!(gallery.file()["sent"][0], json!({"id": "sent-1", "key": KEY, "title": "MY LIGHTS", "what": "widget", "panel": "tpl-7"}));
    }

    #[test]
    fn a_dashboard_is_checked_as_the_players_own_and_sent_with_what_it_is() {
        let screen = |piece: Value| json!({"id": "b1", "type": "card", "card": "dash-sc-screen", "label": "SCREEN", "piece": piece, "pos": {"page": 0, "x": 0, "y": 0, "w": 16, "h": 20}});
        let dashboard = move |button: Value, theme: &str| {
            json!({"id": "dash-7", "title": "MINE", "grid": "48x27", "theme": "clear", "buttons": [button], "dash": {"view": "ship", "theme": theme, "back": {"kind": "metal"}}})
        };
        let mine = move || dashboard(screen(json!({"page": "NAV", "tone": "red", "size": 9})), "strike");
        let (api, _) = worker(move |_| {
            let presses = dashboard(widget()["buttons"][0].clone(), "strike");
            (200, json!({"panels": {"mine": mine(), "presses": presses, "none": dashboard(screen(json!({"page": "XXX"})), "strike")}}))
        });
        let found = gallery(&settings::test_folder(), api).panels(&["mine", "presses", "none"]).unwrap();
        assert_eq!(found["panels"].as_object().unwrap().keys().collect::<Vec<_>>(), ["mine"]);
        let one = &found["panels"]["mine"];
        assert_eq!((&one["dash"]["theme"], &one["dash"]["back"]["kind"], &one["buttons"][0]["piece"]), (&json!("strike"), &json!("metal"), &json!({"page": "NAV"})));
        assert!(one["id"].as_str().unwrap().starts_with("dashboard-"));

        let (api, asked) = worker(sending);
        let gallery = gallery(&settings::test_folder(), api);
        let share = |panel: Value, kind: &str| gallery.share(&json!({"panel": panel, "kind": kind, "about": "", "by": ""}));
        assert!(share(mine(), "PHONE").is_err());
        share(dashboard(screen(Value::Null), "theme-mine"), "COMBAT").unwrap();
        let sent: Value = serde_json::from_str(&asked.lock().unwrap()[0].1).unwrap();
        assert_eq!((&sent["what"], &sent["panel"]["dash"]["theme"]), (&json!("dashboard"), &Value::Null), "a theme of the player's own is not sent");
        assert!(sent["panel"]["buttons"][0].get("piece").is_none() && sent["panel"].get("auto").is_none());
    }

    #[test]
    fn each_kind_goes_with_what_it_is() {
        let of = |what: Value, kind: &str| {
            let mut one = line("abc-1");
            one["kind"] = kind.into();
            one["what"] = what;
            entry(&one).map(|one| one["what"].clone())
        };
        assert_eq!([of(Value::Null, "PHONE"), of("hud".into(), "ON FOOT"), of("widget".into(), "DECOR")], [Some(json!("panel")), Some(json!("hud")), Some(json!("widget"))]);
        assert_eq!([of("hud".into(), "PHONE"), of("widget".into(), "FLYING"), of("macro".into(), "FLYING")], [None, None, None]);
    }

    #[test]
    fn a_new_version_goes_with_its_key_and_is_read_again() {
        let folder = settings::test_folder();
        let (api, asked) = worker(|path| match path {
            "/v1/update" => (200, json!({"answer": "online", "checks": [], "id": "sent-1"})),
            path if path.starts_with("/v1/drawings") => (200, json!({"panels": {"sent-1": ours()[0]["panel"]}})),
            _ => usual(path),
        });
        let gallery = gallery(&folder, api);
        let mut body = mine();
        body["update"] = "sent-1".into();
        assert!(gallery.share(&body).is_err() && asked.lock().unwrap().is_empty(), "not sent from here");
        gallery.change(|file| file["sent"] = json!([{"id": "sent-0", "key": KEY, "title": "A"}, {"id": "sent-1", "key": KEY, "title": "OLD"}])).unwrap();
        gallery.panels(&["sent-1"]).unwrap();
        assert_eq!(gallery.share(&body).unwrap(), json!({"answer": "online", "checks": [], "id": "sent-1"}), "never the key");
        let sent: Value = serde_json::from_str(&asked.lock().unwrap()[1].1).unwrap();
        assert_eq!((&sent["id"], &sent["key"], &sent["about"]), (&json!("sent-1"), &json!(KEY), &json!("Up.")));
        let file = gallery.file();
        assert_eq!((file["sent"].as_array().unwrap().len(), &file["sent"][1]["title"], &file["sent"][1]["key"]), (2, &json!("COMPLETE"), &json!(KEY)));
        gallery.panels(&["sent-1"]).unwrap();
        assert_eq!(asked.lock().unwrap().len(), 3, "its drawing is read again");
    }

    #[test]
    fn the_version_the_player_has_is_kept_and_counted_once() {
        let folder = settings::test_folder();
        let (api, asked) = worker(usual);
        let gallery = gallery(&folder, api);
        gallery.added("abc-1", "panel-1", 2).unwrap();
        gallery.added("abc-1", "panel-2", 3).unwrap();
        gallery.keep("abc-1", 4).unwrap();
        assert_eq!(asked.lock().unwrap().len(), 1, "a new version is not one add more");
        let list = gallery.list().unwrap();
        assert_eq!((&list["added"], &list["versions"]), (&json!({"abc-1": "panel-2"}), &json!({"abc-1": 4})));
        // A file from before the versions, or a damaged one.
        settings::write(&folder.join("gallery.json"), &json!({"added": {"abc-1": "panel-1"}, "versions": {"abc-1": "x", "abc-2": -1}})).unwrap();
        assert_eq!(gallery.list().unwrap()["versions"], json!({}));
    }

    #[test]
    fn a_panel_its_maker_changed_is_read_again() {
        let version = Arc::new(Mutex::new(0));
        let now = version.clone();
        let (api, asked) = worker(move |path| {
            let mut one = line("abc-1");
            one["version"] = (*now.lock().unwrap()).into();
            if path == "/v1/panels" { (200, json!({"open": true, "sends": true, "panels": [one]})) } else { (200, json!({"panels": {"abc-1": ours()[0]["panel"]}})) }
        });
        let gallery = gallery(&settings::test_folder(), api);
        let read = |changed| {
            *version.lock().unwrap() = changed;
            gallery.known().list = None;
            gallery.list().unwrap();
            gallery.panels(&["abc-1"]).unwrap();
            asked.lock().unwrap().iter().filter(|(head, _)| head.contains("/v1/drawings")).count()
        };
        assert_eq!([read(0), read(0), read(1), read(1)], [1, 1, 2, 2]);
    }

    #[test]
    fn a_panel_with_a_picture_or_something_hidden_never_leaves() {
        let (api, asked) = worker(sending);
        let gallery = gallery(&settings::test_folder(), api);
        let refuse = |change: fn(&mut Value)| {
            let mut body = mine();
            change(&mut body);
            assert!(gallery.share(&body).is_err());
        };
        refuse(|body| body["panel"]["buttons"][0]["look"] = json!({"idle": {"background": {"image": "0123456789abcdef0123456789abcdef.png"}}}));
        refuse(|body| body["panel"]["buttons"][0]["hidden"] = true.into());
        refuse(|body| body["kind"] = "OTHER".into());
        refuse(|body| body["about"] = "x".repeat(MAX_ABOUT + 1).into());
        refuse(|body| body["by"] = "x".repeat(MAX_BY + 1).into());
        refuse(|body| body["panel"] = Value::Null);
        assert!(asked.lock().unwrap().is_empty());
    }

    #[test]
    fn a_refusal_is_told_and_nothing_is_sent_with_a_made_up_game() {
        let folder = settings::test_folder();
        for (status, told) in [(429, StatusCode::TOO_MANY_REQUESTS), (503, StatusCode::SERVICE_UNAVAILABLE), (500, StatusCode::BAD_GATEWAY)] {
            let gallery = gallery(&folder, worker(move |_| (status, json!({}))).0);
            assert_eq!(gallery.share(&mine()).unwrap_err().0, told);
            assert!(gallery.report("abc-1", "words").is_err() && gallery.list().is_err());
            // The panel is in the cockpit all the same.
            gallery.added("abc-1", "panel-1", 0).unwrap();
        }
        assert_eq!(address(), None);
        let closed = gallery(&folder, None);
        assert!(closed.list().is_err());
        // Our dashboards come with the app: it still knows which the player has.
        closed.mark("abc-2", Some("favourite")).unwrap();
        assert_eq!(closed.kept(), json!({"marks": {"abc-2": "favourite"}, "added": {"abc-1": "panel-1"}, "versions": {"abc-1": 0}}));
    }

    #[test]
    fn an_identifier_never_leaves_its_place_in_an_address() {
        assert!(valid_id("ours-cargo-run") && valid_id("0123456789abcdef"));
        for wrong in ["", "ab", "../secret", "a b c", "ABC", "a,b,c", "a?b=c", &"a".repeat(41)] {
            assert!(!valid_id(wrong), "{wrong}");
        }
    }
}
