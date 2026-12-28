//! The LOGBOOK: one entry per game session, read from Star Citizen's Game.log files (read only), and the
//! player's notes, in `logbook.json`. The log says nothing of the mission rewards: the balance comes from the telemetry.
//!
//! The game keeps each session's log in `logbackups`, so past sessions fill in too. Only technical lines are
//! read, never the localized texts, except the mission titles and the blueprints received. The log also holds the player's name, ids,
//! addresses and hardware: none of it is kept. The player's id is used while reading a log, to tell their own
//! ships apart, and forgotten afterwards.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, LazyLock, Mutex, MutexGuard},
    time::{Duration, Instant, SystemTime},
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use chrono::{DateTime, TimeDelta, Utc};
use regex_lite::Regex;
use serde_json::{Map, Value, json};
use tokio::sync::Notify;

use crate::{
    game::BRANCHES,
    game_log,
    game_tables::Tables,
    missions::{MissionTracker, one_line, timestamp},
    rewards::blueprint_key,
    runs::{self, Mark, Marks, Watch},
    server::{Body, Failure, Shared},
    settings,
};

/// Bump when the reader learns something new: sessions still in logbackups are read again.
const READER_VERSION: u64 = 5;
/// Same file as the Python app's.
const FORMAT: &str = "citizen-telemetry-logbook";
const MAX_NOTE: usize = 2000;
/// While the history is read, the file is saved this often (logs read), so a closed app keeps them.
const SAVE_EVERY: usize = 25;
/// The session being played is saved at most this often; it is complete only once in logbackups.
const LIVE_SAVE: Duration = Duration::from_secs(30);
/// A request to a shop older than this was not made just now: where the player is says nothing of it.
const JUST_NOW: TimeDelta = TimeDelta::seconds(60);
/// The header comes first; past it, the version lines are never looked for again.
const HEADER_LINES: usize = 200;
/// A vehicle at this level is gone for good (1 is crippled, still there).
const DESTROYED_LEVEL: u64 = 2;
/// A blueprint comes about a second after the mission that gives it ends (or is accepted, for some).
const BLUEPRINT_DELAY: TimeDelta = TimeDelta::seconds(5);

macro_rules! patterns {
    ($($name:ident = $pattern:expr;)*) => {$(
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($pattern).expect("a valid pattern"));
    )*};
}

patterns! {
    BACKUP_NAME = r#"BackupNameAttachment="\s*([^"]+?)\s*""#;
    FILE_VERSION = r"> FileVersion: (\d+\.\d+\.\d+)";
    // The launcher copies whole branch folders (logbackups included) into others: the folder a log sits in
    // does not say where the game ran. Only the branch word is kept, never the path.
    EXECUTABLE = r"(?i)> Executable: .*[\\/](LIVE|PTU|EPTU|TECH-PREVIEW)[\\/]Bin64[\\/]";
    ENVIRONMENT = r"\] Environment:\s+(\S+)";
    CHARACTER = r"<AccountLoginCharacterStatus_Character> Character: .*? geid (\d+) .*?state STATE_CURRENT";
    RELEASE = r"<Vehicle Control Flow> .*?releasing control token for '([^']+)' \[(\d+)\]";
    DESTROYED = concat!(
        r"<Vehicle Destroyed> Vehicle '[^']*' \[(?P<entity>\d+)\] class '(?P<ship>[^']+)' ",
        r"\(owner player \[(?P<owner>\d+)\].*?reason \[(?P<reason>[^\]]*)\] level \[\d+\] -> \[(?P<level>\d+)\]",
    );
    BUY = concat!(
        r"<CEntityComponentShopUIProvider::SendShopBuyRequest> .*?shopName\[(?P<shop>[^\]]*)\] ",
        r".*?client_price\[(?P<price>[\d.]+)\].*?itemName\[(?P<item>[^\]]*)\] quantity\[(?P<quantity>\d+)\]",
    );
    SELL = concat!(
        r"<CEntityComponentCommodityUIProvider::SendCommoditySellRequest> .*?shopName\[(?P<shop>[^\]]*)\] ",
        r".*?amount\[(?P<amount>[\d.]+)\].*?quantity\[(?P<quantity>\d+)\]",
    );
    // What the game loads: SC_Frontend (the menus), SC_Default (the universe) or EA_… (Arena Commander).
    GAME_RULES = r#"gamerules="(\w+)"#;
    MARKUP = r"(?s)<EM\d>.*?</EM\d>|</?EM\d>";
}

/// 'ANVL_Gladiator_9876543' → 'ANVL_Gladiator': the entity's class, as telemetry names it.
pub fn ship_class(entity: &str) -> &str {
    match entity.rsplit_once('_') {
        Some((class, number)) if !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit()) => class,
        _ => entity,
    }
}

/// A mission title without the game's markup ('… <EM4>[25/50 Rep]</EM4>').
pub fn plain_title(text: &str) -> Option<String> {
    Some(one_line(&MARKUP.replace_all(text, ""))).filter(|title| !title.is_empty())
}

/// 750.000000 → 750, 12.345000 → 12.35.
fn number(text: &str) -> Option<Value> {
    let value: f64 = text.parse().ok()?;
    Some(if value.fract() == 0.0 { json!(value as i64) } else { json!(format!("{value:.2}").parse::<f64>().ok()?) })
}

struct Destroyed {
    entity: String,
    owner: String,
    ship: String,
    reason: String,
}

/// One session's entry, from its Game.log lines fed in order.
#[derive(Default)]
pub struct SessionReader {
    missions: MissionTracker,
    lines: usize,
    name: Option<String>,
    version: Option<String>,
    /// From the Executable line, else the Environment one.
    branch: Option<&'static str>,
    environment: Option<&'static str>,
    started: Option<String>,
    last: String,
    quit: bool,
    /// The quit line says the window was closed (Alt+F4 too), not the game's own menu.
    closed: bool,
    universe: bool,
    /// In the universe: from, and to once it is left.
    visits: Vec<(String, Option<String>)>,
    /// In Arena Commander now: the ships flown there are not the player's.
    arena: bool,
    quantum: u64,
    /// Classes flown, in order.
    ships: Vec<String>,
    /// Entity numbers flown, and the player's id: never kept.
    flown: HashSet<String>,
    player: Option<String>,
    destroyed: Vec<Destroyed>,
    purchases: Vec<Value>,
    sales: Vec<Value>,
    /// Goods bought and sold, for MY RUNS (runs.rs).
    trades: Vec<Value>,
}

impl SessionReader {
    pub fn feed(&mut self, line: &str) {
        self.lines += 1;
        if let Some((time, _)) = timestamp(line) {
            self.started.get_or_insert_with(|| time.into());
            self.last.clear();
            self.last.push_str(time);
        }
        self.missions.feed(line);
        if self.lines <= HEADER_LINES {
            self.header(line);
        }
        if line.contains('<') {
            self.event(line);
        }
    }

    pub fn missions(&self) -> &MissionTracker {
        &self.missions
    }

    /// Where the game ran, as the log says.
    pub fn branch(&self) -> Option<&'static str> {
        self.branch.or(self.environment)
    }

    fn header(&mut self, line: &str) {
        let find = |pattern: &Regex| pattern.captures(line).map(|found| found[1].to_owned());
        if line.contains("BackupNameAttachment=") && self.name.is_none() {
            self.name = find(&BACKUP_NAME);
        } else if line.contains("> FileVersion:") && self.version.is_none() {
            self.version = find(&FILE_VERSION);
        } else if line.contains("Executable:") && self.branch.is_none() {
            let found = find(&EXECUTABLE);
            self.branch = found.and_then(|found| BRANCHES.into_iter().find(|branch| branch.eq_ignore_ascii_case(&found)));
        } else if line.contains("Environment:") && self.environment.is_none() {
            let found = find(&ENVIRONMENT).map(|found| if found.eq_ignore_ascii_case("PUB") { "LIVE".into() } else { found });
            self.environment = found.and_then(|found| BRANCHES.into_iter().find(|branch| branch.eq_ignore_ascii_case(&found)));
        }
    }

    /// Joining again (another server) goes on with the same visit.
    fn enter(&mut self) {
        self.arena = false;
        if self.visits.last().is_none_or(|(_, to)| to.is_some()) {
            self.visits.push((self.last.clone(), None));
        }
    }

    fn leave(&mut self) {
        if let Some((_, to @ None)) = self.visits.last_mut() {
            *to = Some(self.last.clone());
        }
    }

    fn event(&mut self, line: &str) {
        if line.contains("<Vehicle Control Flow>") {
            if let Some(found) = RELEASE.captures(line).filter(|_| !self.arena) {
                let class = ship_class(&found[1]);
                if !self.ships.iter().any(|ship| ship == class) {
                    self.ships.push(class.into());
                }
                self.flown.insert(found[2].into());
            }
        } else if line.contains("<Quantum Drive Arrived - Arrived at Final Destination>") {
            self.quantum += 1;
        } else if line.contains("<Vehicle Destroyed>") {
            let found = DESTROYED.captures(line).filter(|_| !self.arena);
            if let Some(found) = found.filter(|found| found["level"].parse::<u64>().is_ok_and(|level| level >= DESTROYED_LEVEL)) {
                let get = |name: &str| found[name].to_owned();
                self.destroyed.push(Destroyed { entity: get("entity"), owner: get("owner"), ship: get("ship"), reason: get("reason") });
            }
        } else if line.contains("SendShopBuyRequest>") {
            self.purchases.extend(BUY.captures(line).and_then(|found| {
                let quantity: u64 = found["quantity"].parse().ok()?;
                Some(json!({"shop": &found["shop"], "item": &found["item"], "quantity": quantity, "price": number(&found["price"])?}))
            }));
        } else if line.contains("SendCommodityBuyRequest>") {
            self.trades.extend(runs::read(line, &self.last));
        } else if line.contains("SendCommoditySellRequest>") {
            self.trades.extend(runs::read(line, &self.last));
            self.sales.extend(SELL.captures(line).and_then(|found| {
                let quantity: u64 = found["quantity"].parse().ok()?;
                Some(json!({"shop": &found["shop"], "quantity": quantity, "amount": number(&found["amount"])?}))
            }));
        } else if line.contains("<AccountLoginCharacterStatus_Character>") {
            if let Some(found) = CHARACTER.captures(line) {
                self.player = Some(found[1].into());
            }
        } else if line.contains("<Join PU>") {
            self.universe = true;
            self.enter();
        } else if line.contains("<SystemQuit>") {
            self.quit = true;
            self.closed = line.contains("reason=User closed the application");
        } else if let Some(found) = line.contains("gamerules=").then(|| GAME_RULES.captures(line)).flatten() {
            match &found[1] {
                "SC_Default" if self.universe => self.enter(),
                "SC_Default" => {}
                rules => {
                    self.arena = rules.starts_with("EA_");
                    self.leave();
                }
            }
        }
    }

    /// Ships destroyed for good that the player flew this session or owns.
    fn lost(&self) -> Vec<Value> {
        let mut seen = HashSet::new();
        let mine = |ship: &&Destroyed| self.flown.contains(&ship.entity) || self.player.as_ref() == Some(&ship.owner);
        let lost = self.destroyed.iter().filter(mine).filter(|ship| seen.insert(&ship.entity));
        lost.map(|ship| json!({"ship": ship.ship, "reason": ship.reason})).collect()
    }

    /// The title of the mission that ended, or was accepted, just before.
    fn mission_before(&self, at: &str) -> Option<String> {
        let at = DateTime::parse_from_rfc3339(at).ok()?;
        let delay = |time: &Option<String>| {
            let delay = at - DateTime::parse_from_rfc3339(time.as_deref()?).ok()?;
            (TimeDelta::zero()..=BLUEPRINT_DELAY).contains(&delay).then_some(delay)
        };
        let missions = self.missions.missions.iter();
        let near = missions.filter_map(|mission| Some((delay(&mission.ended_at).into_iter().chain(delay(&mission.accepted_at)).min()?, mission)));
        near.min_by_key(|(delay, _)| *delay)?.1.title.as_deref().and_then(plain_title)
    }

    /// None for a log without a single timed line. `finished`: the log is over (in logbackups), so a mission
    /// still going was cut short; else the game may still be writing it, and the entry is marked live.
    pub fn entry(&self, folder_branch: &str, name: Option<&str>, finished: bool) -> Option<Value> {
        let started = self.started.as_deref()?;
        let known = self.branch();
        let branch = known.unwrap_or(folder_branch);
        let name = self.name.as_deref().or(name).unwrap_or(started);
        // Not a mission only seen in passing.
        let missions = self.missions.missions.iter().filter(|mission| mission.accepted || !mission.active());
        let missions: Vec<_> = missions
            .map(|mission| {
                json!({
                    "title": mission.title.as_deref().and_then(plain_title),
                    "type": mission.kind,
                    "organization": mission.organization,
                    "definitionId": mission.definition_id,
                    "state": if finished && mission.active() { "interrupted" } else { mission.state },
                    "acceptedAt": mission.accepted_at,
                    "endedAt": mission.ended_at,
                })
            })
            .collect();
        let blueprints = self.missions.blueprints.iter().filter_map(|blueprint| {
            Some(json!({"name": plain_title(&blueprint.name)?, "at": blueprint.at, "mission": self.mission_before(&blueprint.at)}))
        });
        let blueprints: Vec<_> = blueprints.collect();
        let visits: Vec<_> = self.visits.iter().map(|(from, to)| [from, to.as_ref().unwrap_or(&self.last)]).collect();
        Some(json!({
            "id": format!("{branch}/{name}"),
            "branch": branch,
            "logBranch": known.is_some(),
            "version": self.version,
            "started": started,
            "ended": self.last,
            "quit": self.quit,
            "closed": self.closed,
            "universe": self.universe,
            "visits": visits,
            "ships": self.ships,
            "lost": self.lost(),
            "quantum": self.quantum,
            "missions": missions,
            "blueprints": blueprints,
            "purchases": self.purchases,
            "sales": self.sales,
            "trades": self.trades,
            "reader": READER_VERSION,
            "live": !finished,
        }))
    }
}

/// 'Game Build(123) 08 Dec 26 (15 08 30).log' → 'Build(123) 08 Dec 26 (15 08 30)'.
fn backup_name(path: &Path) -> Option<String> {
    let name = path.file_stem()?.to_str()?.strip_prefix("Game ").filter(|name| name.starts_with("Build"))?;
    Some(name.trim().to_owned())
}

/// (branch, log) for every past session the game keeps, oldest first.
pub fn past_logs(folders: &[PathBuf]) -> Vec<(&'static str, PathBuf)> {
    let mut found: Vec<(SystemTime, &str, PathBuf)> = Vec::new();
    for (folder, branch) in folders.iter().flat_map(|folder| BRANCHES.map(|branch| (folder, branch))) {
        for entry in fs::read_dir(game_log::backups(&folder.join(branch))).into_iter().flatten().flatten() {
            let path = entry.path();
            let log = path.extension().is_some_and(|extension| extension.eq_ignore_ascii_case("log"));
            if let (true, Some(time)) = (log && backup_name(&path).is_some(), entry.metadata().ok().and_then(|data| data.modified().ok())) {
                found.push((time, branch, path));
            }
        }
    }
    found.sort();
    found.into_iter().map(|(_, branch, path)| (branch, path)).collect()
}

// --- the stored logbook -----------------------------------------------------------------------------

#[derive(Default)]
struct Book {
    sessions: BTreeMap<String, Value>,
    notes: BTreeMap<String, String>,
    /// aUEC, by session: the first balance the game sent, and the last.
    balances: BTreeMap<String, (i64, i64)>,
    /// What the app saw of the goods bought and sold, and the requests the balance has not answered yet.
    marks: Marks,
    watch: Watch,
    /// The interface reads MY RUNS again when it changes.
    trades_revision: u64,
    revision: u64,
    /// (done, total) while the history is read.
    importing: Option<(usize, usize)>,
    /// The session of the Game.log followed now.
    live: Option<String>,
    live_saved: Option<Instant>,
    /// Changed since the last save.
    changed: bool,
}

/// The history is read on its own thread, the live session on the log watcher's, the notes on the server's.
pub struct Logbook {
    path: PathBuf,
    book: Mutex<Book>,
    /// Held while the file is written; true once the app closes: nothing is written any more.
    closed: Mutex<bool>,
    /// The state's status changed: the windows fetch the logbook again.
    changed: Arc<Notify>,
}

fn is_live(entry: &Value) -> bool {
    entry["live"] == true
}

/// The same session, whatever branch it was filed under.
fn session_name(id: &str) -> &str {
    id.split_once('/').map_or(id, |(_, name)| name)
}

/// '4.10.201' → '4.10': the release a session belongs to.
fn release(entry: &Value) -> String {
    entry["version"].as_str().unwrap_or_default().split('.').take(2).collect::<Vec<_>>().join(".")
}

impl Book {
    fn load(path: &Path) -> Self {
        let data = match settings::read(path) {
            Ok(None) => return Self::default(),
            Ok(Some(data)) if data["format"] == FORMAT => data,
            // Not lost: the player's notes may be in it.
            _ => {
                settings::set_aside(path);
                return Self::default();
            }
        };
        Self::from_data(&data)
    }

    fn from_data(data: &Value) -> Self {
        let sessions = data["sessions"].as_array().into_iter().flatten();
        let notes = data["notes"].as_object().into_iter().flatten();
        let balances = data["balances"].as_object().into_iter().flatten();
        Self {
            marks: serde_json::from_value(data["trades"].clone()).unwrap_or_default(),
            sessions: sessions.filter_map(|entry| Some((entry["id"].as_str()?.to_owned(), entry.clone()))).collect(),
            notes: notes.filter_map(|(id, note)| Some((id.clone(), note.as_str()?.to_owned()))).collect(),
            balances: balances.filter_map(|(id, pair)| Some((id.clone(), (pair[0].as_i64()?, pair[1].as_i64()?)))).collect(),
            ..Self::default()
        }
    }

    fn data(&self) -> Value {
        let sessions: Vec<_> = self.by_start().into_iter().map(|(_, entry)| entry).collect();
        json!({"format": FORMAT, "version": 1, "sessions": sessions, "notes": self.notes, "balances": self.balances, "trades": self.marks})
    }

    /// What the player won or spent in this session; None when the app was not receiving the telemetry.
    fn gain(&self, id: &str) -> Option<i64> {
        self.balances.get(id).map(|(first, last)| last.saturating_sub(*first))
    }

    fn by_start(&self) -> Vec<(&String, &Value)> {
        let mut sessions: Vec<_> = self.sessions.iter().collect();
        sessions.sort_by_key(|(_, entry)| entry["started"].as_str().unwrap_or_default());
        sessions
    }

    fn put(&mut self, id: &str, entry: Value) -> bool {
        let known = self.sessions.get(id);
        if known == Some(&entry) {
            return false;
        }
        let traded = |entry: Option<&Value>| entry.and_then(|entry| entry["trades"].as_array()).map_or(0, Vec::len);
        self.trades_revision += u64::from(traded(known) != traded(Some(&entry)));
        self.sessions.insert(id.into(), entry);
        true
    }

    /// One entry per session: copies of a log filed under several branches are merged, notes included. The
    /// one whose branch was read from its log wins; else the branch most logs of that release ran from; else
    /// LIVE. True if there were any.
    fn merge_copies(&mut self) -> bool {
        let mut copies: BTreeMap<&str, Vec<&String>> = BTreeMap::new();
        for id in self.sessions.keys() {
            copies.entry(session_name(id)).or_default().push(id);
        }
        copies.retain(|_, ids| ids.len() > 1);
        let known = |entry: &Value| entry["logBranch"] == true;
        let usual_branch = |release_: &str| {
            let logs = self.sessions.values().filter(|entry| known(entry) && release(entry) == release_);
            let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
            for branch in logs.filter_map(|entry| entry["branch"].as_str()) {
                *counts.entry(branch).or_default() += 1;
            }
            counts.into_iter().rev().max_by_key(|(_, count)| *count).map_or("LIVE", |(branch, _)| branch)
        };
        let rank = |id: &str| {
            let entry = &self.sessions[id];
            let current = known(entry) && entry["reader"] == READER_VERSION;
            (current, known(entry), entry["branch"] == usual_branch(&release(entry)))
        };
        let groups: Vec<(String, Vec<String>)> = copies
            .into_values()
            .map(|ids| {
                // The first of the best (max_by_key gives the last).
                let keep: &String = ids.iter().copied().rev().max_by_key(|id| rank(id)).expect("at least two");
                (keep.clone(), ids.into_iter().filter(|id| *id != keep).cloned().collect())
            })
            .collect();
        for (keep, others) in &groups {
            let mut texts: Vec<String> = self.notes.remove(keep).into_iter().collect();
            for other in others {
                self.sessions.remove(other);
                if let Some(balance) = self.balances.remove(other) {
                    self.balances.entry(keep.clone()).or_insert(balance);
                }
                if let Some(marks) = self.marks.remove(other) {
                    let kept = self.marks.entry(keep.clone()).or_default();
                    marks.into_iter().for_each(|(at, mark)| _ = kept.entry(at).or_insert(mark));
                }
                texts.extend(self.notes.remove(other).filter(|text| !texts.contains(text)));
            }
            if !texts.is_empty() {
                self.notes.insert(keep.clone(), texts.join("\n\n").chars().take(MAX_NOTE).collect());
            }
        }
        self.trades_revision += u64::from(!groups.is_empty());
        !groups.is_empty()
    }

    /// The balance answered some of what was asked of the shops.
    fn settle(&mut self) -> bool {
        let settled = self.watch.settle(Instant::now());
        for (session, at, paid) in &settled {
            self.marks.entry(session.clone()).or_default().entry(at.clone()).or_default().paid = Some(*paid);
        }
        self.trades_revision += u64::from(!settled.is_empty());
        !settled.is_empty()
    }

    fn trades_of(&self, id: &str) -> &[Value] {
        self.sessions.get(id).and_then(|entry| entry["trades"].as_array()).map_or(&[], Vec::as_slice)
    }
}

/// A logbook with what only another one holds (a backup's): of a session both know, the better read, else this one's.
pub fn merged(here: &Value, there: &Value) -> Value {
    let (mut book, other) = (Book::from_data(here), Book::from_data(there));
    let rank = |entry: &Value| (!is_live(entry), entry["reader"].as_u64());
    for (id, entry) in other.sessions {
        if book.sessions.get(&id).is_none_or(|known| rank(known) < rank(&entry)) {
            book.sessions.insert(id, entry);
        }
    }
    other.notes.into_iter().for_each(|(id, note)| _ = book.notes.entry(id).or_insert(note));
    other.balances.into_iter().for_each(|(id, pair)| _ = book.balances.entry(id).or_insert(pair));
    for (id, marks) in other.marks {
        let kept = book.marks.entry(id).or_default();
        marks.into_iter().for_each(|(at, mark)| _ = kept.entry(at).or_insert(mark));
    }
    book.data()
}

impl Logbook {
    pub fn load(path: PathBuf, changed: Arc<Notify>) -> Self {
        Self { book: Mutex::new(Book::load(&path)), path, closed: Mutex::new(false), changed }
    }

    fn book(&self) -> MutexGuard<'_, Book> {
        self.book.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Change the book; what the change returns says whether there was one.
    fn change(&self, change: impl FnOnce(&mut Book) -> bool) -> bool {
        let mut book = self.book();
        let changed = change(&mut book);
        if changed {
            book.changed = true;
            book.revision += 1;
            self.changed.notify_one();
        }
        changed
    }

    fn save(&self) -> io::Result<()> {
        let closed = self.closed.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if *closed {
            return Ok(());
        }
        self.write()
    }

    fn write(&self) -> io::Result<()> {
        let text = {
            let mut book = self.book();
            book.changed = false;
            book.data().to_string()
        };
        settings::write_bytes(&self.path, text.as_bytes()).inspect_err(|_| self.book().changed = true)
    }

    /// The app closes: keep the live session as it is now.
    pub fn close(&self) {
        let mut closed = self.closed.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        *closed = true;
        let changed = self.book().changed;
        if let (true, Err(problem)) = (changed, self.write()) {
            crate::app_log::say!("Could not save the logbook: {problem}");
        }
    }

    /// The session being played, saved now and then.
    pub fn update_live(&self, entry: Value) {
        let Some(id) = entry["id"].as_str().map(str::to_owned) else { return };
        let mut save = false;
        self.change(|book| {
            book.live = Some(id.clone());
            if book.sessions.get(&id).is_some_and(|known| !is_live(known)) {
                return false; // already read whole from logbackups
            }
            let changed = book.put(&id, entry);
            save = changed && book.live_saved.is_none_or(|at| at.elapsed() >= LIVE_SAVE);
            if save {
                book.live_saved = Some(Instant::now());
            }
            changed
        });
        if save {
            let _ = self.save(); // tried again at the next change
        }
    }

    /// After `update_live()`: goods asked for just now get the place the player is at, and the balance is watched.
    pub fn follow_trades(&self, place: impl FnOnce() -> Vec<String>) {
        let now = Utc::now();
        let recent = |trade: &&Value| trade["at"].as_str().and_then(|at| DateTime::parse_from_rfc3339(at).ok()).is_some_and(|at| (now - at.to_utc()).abs() <= JUST_NOW);
        let new = |book: &Book| -> Option<(String, Vec<Value>)> {
            let id = book.live.clone()?;
            let marks = book.marks.get(&id);
            let new: Vec<_> = book.trades_of(&id).iter().filter(recent).filter(|trade| !marks.is_some_and(|marks| marks.contains_key(trade["at"].as_str().unwrap_or_default()))).cloned().collect();
            (!new.is_empty()).then_some((id, new))
        };
        let Some((id, new)) = new(&self.book()) else { return };
        // Its lock is never taken while the book's is held.
        let place = place();
        let changed = self.change(|book| {
            let balance = book.balances.contains_key(&id);
            if place.is_empty() && !balance {
                return false; // no telemetry
            }
            for trade in &new {
                let at = trade["at"].as_str().unwrap_or_default().to_owned();
                book.marks.entry(id.clone()).or_default().insert(at, Mark { place: place.clone(), ..Mark::default() });
                if balance {
                    book.watch.ask(&id, trade, Instant::now());
                }
            }
            book.trades_revision += 1;
            true
        });
        if changed {
            let _ = self.save(); // tried again at the next change
        }
    }

    /// Goods bought and sold in the branch being played (else the one played last), oldest first, with what the app saw of
    /// each.
    pub fn trades(&self) -> Vec<Value> {
        let book = self.book();
        let sessions = book.by_start();
        let live = book.live.as_ref().and_then(|id| book.sessions.get(id)).or(sessions.last().map(|(_, entry)| *entry));
        let Some(branch) = live.map(|entry| &entry["branch"]) else { return Vec::new() };
        let of_session = |(id, _): &(&String, &Value)| {
            let marks = book.marks.get(*id);
            let trades = book.trades_of(id).iter().map(|trade| {
                let mut trade = trade.clone();
                let mark = marks.and_then(|marks| marks.get(trade["at"].as_str()?));
                trade["session"] = json!(id);
                if let (Some(trade), Some(Value::Object(mark))) = (trade.as_object_mut(), mark.and_then(|mark| serde_json::to_value(mark).ok())) {
                    trade.extend(mark);
                }
                trade
            });
            trades.collect::<Vec<_>>()
        };
        sessions.iter().filter(|(_, entry)| entry["branch"] == *branch).flat_map(of_session).collect()
    }

    /// The player no longer has what these purchases were for, or has it after all. False when one is not known.
    pub fn set_gone(&self, trades: &[(&str, &str)], gone: bool) -> io::Result<bool> {
        let found = self.change(|book| {
            let known = |(session, at): &(&str, &str)| book.trades_of(session).iter().any(|trade| trade["kind"] == "buy" && trade["at"] == *at);
            if trades.is_empty() || !trades.iter().all(known) {
                return false;
            }
            for (session, at) in trades {
                book.marks.entry((*session).into()).or_default().entry((*at).into()).or_default().gone = gone;
            }
            book.trades_revision += 1;
            true
        });
        if found { self.save().map(|()| true) } else { Ok(false) }
    }

    /// The player's aUEC in a frame: 64 bits, so protobuf's JSON writes it as text. Saved with the live session.
    pub fn follow_balance(&self, balance: Option<&Value>) {
        let balance = balance.and_then(|balance| balance.as_i64().or_else(|| balance.as_str()?.parse().ok()));
        // 0 is also what the game sends before it knows.
        let Some(balance) = balance.filter(|balance| *balance > 0) else { return };
        self.change(|book| {
            let Some(id) = book.live.clone() else { return false };
            // Not the menus, nor a log the game has finished with.
            if !book.sessions.get(&id).is_some_and(|entry| is_live(entry) && entry["universe"] == true && entry["quit"] != true) {
                return false;
            }
            let (first, last) = book.balances.get(&id).copied().unwrap_or((balance, 0));
            if last > 0 && last != balance {
                book.watch.moved(balance - last, Instant::now());
            }
            let settled = book.settle();
            if last == balance {
                return settled;
            }
            book.balances.insert(id, (first, balance));
            true
        });
    }

    /// Read the past sessions that are not in the logbook yet, or were read by an older reader or while they
    /// were being played. Returns how many were read.
    pub fn import(&self, logs: &[(&'static str, PathBuf)]) -> usize {
        let todo: Vec<_> = {
            let book = self.book();
            let read = |(_, entry): &(&String, &Value)| entry["reader"] == READER_VERSION && !is_live(entry);
            let done: HashSet<_> = book.sessions.iter().filter(read).map(|(id, _)| session_name(id)).collect();
            logs.iter().filter(|(_, path)| backup_name(path).is_some_and(|name| !done.contains(name.as_str()))).collect()
        };
        let importing = |done: Option<usize>| {
            self.book().importing = done.map(|done| (done, todo.len()));
            self.changed.notify_one();
        };
        for (index, (branch, path)) in todo.iter().enumerate() {
            importing(Some(index));
            let mut reader = SessionReader::default();
            if game_log::read_lines(path, |line| reader.feed(line)).is_ok()
                && let Some(entry) = reader.entry(branch, backup_name(path).as_deref(), true)
            {
                let id = entry["id"].as_str().unwrap_or_default().to_owned();
                self.change(|book| book.put(&id, entry));
            }
            if (index + 1).is_multiple_of(SAVE_EVERY) {
                let _ = self.save(); // saved whole at the end
            }
        }
        if !todo.is_empty() {
            importing(None);
            self.change(|_| true); // the windows fetch it once more, with nothing being read
        }
        if (self.change(Book::merge_copies) || !todo.is_empty())
            && let Err(problem) = self.save()
        {
            crate::app_log::say!("Could not save the logbook: {problem}");
        }
        todo.len()
    }

    /// For the state message: small, so every window knows when to fetch the rest again.
    pub fn status(&self) -> Value {
        let book = self.book();
        // MY SESSION on the dashboard: the log followed now.
        let session = book.live.as_ref().and_then(|id| Some((id, book.sessions.get(id)?))).map(|(id, entry)| {
            let missions = entry["missions"].as_array().map_or(0, |missions| {
                missions.iter().filter(|mission| mission["state"] == "completed").count()
            });
            json!({
                "started": entry["started"], "ended": entry["ended"], "quantum": entry["quantum"], "missions": missions,
                "gain": book.gain(id),
            })
        });
        json!({
            "revision": book.revision, "sessions": book.sessions.len(), "importing": importing_view(&book),
            "session": session, "trades": book.trades_revision,
        })
    }

    /// The blueprints received on a branch, by their keys (rewards.rs), and when each first was.
    pub fn received(&self, branch: &str) -> HashMap<String, String> {
        let book = self.book();
        let sessions = book.sessions.values().filter(|entry| entry["branch"] == branch);
        let mut received: HashMap<String, String> = HashMap::new();
        for blueprint in sessions.filter_map(|entry| entry["blueprints"].as_array()).flatten() {
            let (Some(name), Some(at)) = (blueprint["name"].as_str(), blueprint["at"].as_str()) else { continue };
            let first = received.entry(blueprint_key(name)).or_insert_with(|| at.into());
            if at < first.as_str() {
                *first = at.into();
            }
        }
        received
    }

    /// Every entry, newest first, with its note.
    fn view(&self) -> Value {
        let book = self.book();
        let sessions = book.by_start().into_iter().rev().map(|(id, entry)| {
            let followed = book.live.as_ref() == Some(id);
            let mut entry = entry.clone();
            // unclosed: saved while it was played, but no longer followed and not read whole yet.
            entry["unclosed"] = (is_live(&entry) && !followed).into();
            entry["live"] = (is_live(&entry) && followed).into();
            entry["note"] = json!(book.notes.get(id).map_or("", String::as_str));
            entry["gain"] = json!(book.gain(id));
            entry
        });
        let sessions: Vec<_> = sessions.collect();
        json!({"revision": book.revision, "importing": importing_view(&book), "sessions": sessions})
    }

    /// An empty note is removed.
    fn set_note(&self, id: &str, text: &str) -> Result<(), Failure> {
        let found = self.change(|book| {
            if !book.sessions.contains_key(id) {
                return false;
            }
            match text.trim() {
                "" => book.notes.remove(id),
                text => book.notes.insert(id.into(), text.into()),
            };
            true
        });
        if !found {
            return Err(Failure(StatusCode::NOT_FOUND, "No such session.".into()));
        }
        self.save().map_err(|problem| Failure::broken("Could not save the note", problem))
    }
}

fn importing_view(book: &Book) -> Value {
    book.importing.map_or(Value::Null, |(done, total)| json!({"done": done, "total": total}))
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/logbook", get(get_logbook)).route("/api/logbook/note", post(set_note))
}

/// With the names the game shows for the ships and items in it, once they are read.
pub async fn get_logbook(State(app): State<Shared>) -> Json<Value> {
    let mut view = app.logbook.view();
    let names = app.branch_tables().map(|tables| names(&view, &tables)).unwrap_or_default();
    view["names"] = names.into();
    Json(view)
}

fn names(view: &Value, tables: &Tables) -> Map<String, Value> {
    let each = |list: &'static str| move |session: &'_ Value| session[list].as_array().cloned().unwrap_or_default();
    let mut names = Map::new();
    for session in view["sessions"].as_array().into_iter().flatten() {
        let lost = each("lost")(session).into_iter().map(|mut ship| ship["ship"].take());
        let bought = each("purchases")(session).into_iter().map(|mut item| item["item"].take());
        for class in each("ships")(session).into_iter().chain(lost).chain(bought) {
            if let Value::String(class) = class
                && !names.contains_key(&class)
                && let Some(name) = tables.name(&class)
            {
                names.insert(class, name["name"].clone());
            }
        }
    }
    names
}

pub async fn set_note(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let (Some(id), Some(text)) = (body["id"].as_str(), body["text"].as_str()) else {
        return Err("Expected {id, text}.".into());
    };
    if text.chars().count() > MAX_NOTE {
        return Err(format!("A note holds at most {MAX_NOTE} characters.").into());
    }
    app.logbook.set_note(id, text)?;
    Ok(Json(json!({"ok": true})))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MISSION: &str = "11111111-2222-3333-4444-555555555555";

    fn cases() -> Value {
        serde_json::from_str(include_str!("../tests/data/game_log.json")).unwrap()
    }

    /// An entry without what the Python app's do not have.
    fn as_python(entry: Option<Value>) -> Value {
        let Some(mut entry) = entry else { return Value::Null };
        for added in ["closed", "visits", "blueprints", "trades"] {
            entry.as_object_mut().unwrap().remove(added).unwrap();
        }
        entry["reader"] = PYTHON_READER.into();
        entry
    }

    const PYTHON_READER: u64 = 2;

    #[test]
    fn the_entries_are_the_python_apps() {
        for case in cases()["logs"].as_array().unwrap() {
            let mut reader = SessionReader::default();
            for line in case["lines"].as_array().unwrap() {
                reader.feed(line.as_str().unwrap());
            }
            assert_eq!(as_python(reader.entry("PTU", None, true)), case["entry"], "{}", case["name"]);
            assert_eq!(as_python(reader.entry("LIVE", Some("x"), false)), case["live"], "{}", case["name"]);
        }
    }

    #[test]
    fn only_the_universe_counts_not_arena_commander() {
        let at = |minute: u8, text: &str| format!("<2030-01-01T10:{minute:02}:00.000Z> [Notice] {text}");
        let rules = |minute, rules| at(minute, &format!("<ContextEstablisherTaskFinished> map=\"megamap\" gamerules=\"{rules}\" x"));
        let flown = |minute, ship, id| {
            at(minute, &format!("<Vehicle Control Flow> ClearDriver: node [7] releasing control token for '{ship}_{id}' [{id}] [Team]"))
        };
        let lost = |minute, ship, id| {
            let start = format!("<Vehicle Destroyed> Vehicle '{ship}_{id}' [{id}] class '{ship}' (owner player [0], driver [0]) ");
            at(minute, &format!("{start}destroyed: reason [Combat] level [1] -> [2]"))
        };
        let join = |minute| at(minute, "<Join PU> address[10.0.0.1] port[1] shard[pub_test_1]");
        let mut lines = vec![
            rules(0, "SC_Frontend"), rules(1, "EA_FreeFlight"), flown(2, "AEGS_Gladius", 111), lost(3, "AEGS_Gladius", 111),
            rules(4, "SC_Frontend"), join(5), rules(5, "SC_Default"), flown(6, "ANVL_Gladiator", 222), join(8), rules(8, "SC_Default"),
            lost(9, "ANVL_Gladiator", 222), rules(10, "SC_Frontend"), rules(11, "EA_FPSGunGame"), join(20), flown(21, "DRAK_Cutter", 333),
        ];
        let entry = |lines: &[String]| {
            let mut reader = SessionReader::default();
            lines.iter().for_each(|line| reader.feed(line));
            reader.entry("LIVE", None, true).unwrap()
        };
        let time = |minute: u8| format!("2030-01-01T10:{minute:02}:00.000Z");
        let read = entry(&lines);
        assert_eq!(read["visits"], json!([[time(5), time(10)], [time(20), time(21)]]));
        assert_eq!(read["ships"], json!(["ANVL_Gladiator", "DRAK_Cutter"]));
        assert_eq!(read["lost"], json!([{"ship": "ANVL_Gladiator", "reason": "Combat"}]));
        assert_eq!([&read["started"], &read["ended"]], [&time(0), &time(21)], "the log's own times stay");
        assert_eq!([&read["quit"], &read["closed"]], [false, false]);
        assert_eq!(entry(&lines[..5])["visits"], json!([]));

        lines.push(at(22, "<SystemQuit> CSystem::Quit invoked with - cause=30016, reason=Quit via console command, exitCode=0"));
        assert_eq!([&entry(&lines)["quit"], &entry(&lines)["closed"]], [true, false]);
        *lines.last_mut().unwrap() = at(22, "<SystemQuit> CSystem::Quit invoked with - cause=30016, reason=User closed the application, exitCode=0");
        assert_eq!([&entry(&lines)["quit"], &entry(&lines)["closed"]], [true, true]);
    }

    #[test]
    fn the_blueprints_received_are_those_of_the_branch() {
        let folder = settings::test_folder();
        let logbook = Logbook::load(folder.join("logbook.json"), Arc::default());
        let session = |id: &str, branch: &str, found: &[(&str, &str)]| {
            let blueprints: Vec<_> = found.iter().map(|(name, at)| json!({"name": name, "at": at})).collect();
            json!({"id": id, "branch": branch, "live": true, "blueprints": blueprints})
        };
        logbook.update_live(session("LIVE/one", "LIVE", &[("Test  Legs", "2030-01-02T10:00:00Z")]));
        logbook.update_live(session("LIVE/two", "LIVE", &[("Test Arms", "2030-01-03T10:00:00Z"), ("test legs", "2030-01-01T10:00:00Z")]));
        logbook.update_live(session("PTU/three", "PTU", &[("Test Cooler", "2030-01-01T10:00:00Z")]));
        let expected = [("test legs", "2030-01-01T10:00:00Z"), ("test arms", "2030-01-03T10:00:00Z")];
        assert_eq!(logbook.received("LIVE"), expected.map(|(name, at)| (name.to_owned(), at.to_owned())).into());
        assert!(logbook.received("EPTU").is_empty());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn the_blueprints_and_the_mission_each_came_from() {
        const OTHER: &str = "22222222-2222-3333-4444-555555555555";
        const NONE: &str = "00000000-0000-0000-0000-000000000000";
        let at = |time: &str, text: &str| format!("<2030-01-01T10:{time}Z> [Notice] {text}");
        let notice = |time, text: &str, mission| {
            at(time, &format!("<SHUDEvent_OnNotification> Added notification \"{text}\" [7] to queue. New queue size: 1, MissionId: [{mission}], ObjectiveId: [] [Team]"))
        };
        let end = |time, mission| at(time, &format!("<EndMission> Ending mission for player. MissionId[{mission}] Player[x] CompletionType[Complete] Reason[Mission Ended] [Team]"));
        let lines = [
            notice("00:00.000", "Contract Accepted:  Find Mason <EM4>[BP]</EM4>: ", MISSION),
            notice("00:01.000", "Contract Accepted:  Craft it: ", OTHER),
            notice("00:02.000", "Received Blueprint: Given At Once: ", NONE),
            end("20:00.000", MISSION),
            notice("20:01.100", "Received Blueprint: Test Arms \"Rusty: Old\": ", NONE),
            at("20:01.100", "   \"Received Blueprint: Test Arms \"Rusty: Old\": \" [7]"),
            at("20:09.000", "<UpdateNotificationItem> Notification \"Received Blueprint: Test Arms \"Rusty: Old\": \" [7], Action: Next [Team]"),
            notice("30:00.000", "Received Blueprint: From Nowhere: ", NONE),
            notice("30:01.000", "Received Blueprint: : ", NONE),
        ];
        let mut reader = SessionReader::default();
        lines.iter().for_each(|line| reader.feed(line));
        let time = |time: &str| format!("2030-01-01T10:{time}Z");
        assert_eq!(reader.entry("LIVE", None, true).unwrap()["blueprints"], json!([
            {"name": "Given At Once", "at": time("00:02.000"), "mission": "Craft it"},
            {"name": "Test Arms \"Rusty: Old\"", "at": time("20:01.100"), "mission": "Find Mason"},
            {"name": "From Nowhere", "at": time("30:00.000"), "mission": null},
        ]));
    }

    fn book(path: &Path) -> Logbook {
        Logbook::load(path.into(), Arc::default())
    }

    fn ids(logbook: &Logbook) -> Vec<String> {
        logbook.book().sessions.keys().cloned().collect()
    }

    #[test]
    fn copies_merge_like_the_python_app() {
        let folder = settings::test_folder();
        let path = folder.join("logbook.json");
        for case in cases()["merges"].as_array().unwrap() {
            let mut before = case["before"].clone();
            for entry in before["sessions"].as_array_mut().unwrap().iter_mut().filter(|entry| entry["reader"] == PYTHON_READER) {
                entry["reader"] = READER_VERSION.into(); // read by the current reader, there as here
            }
            settings::write(&path, &before).unwrap();
            assert_eq!(book(&path).import(&[]), 0);
            let after = settings::read(&path).unwrap().unwrap();
            assert_eq!(after["notes"], case["after"]["notes"]);
            let ids = |data: &Value| -> std::collections::BTreeSet<String> {
                data["sessions"].as_array().unwrap().iter().map(|entry| entry["id"].as_str().unwrap().into()).collect()
            };
            assert_eq!(ids(&after), ids(&case["after"]));
        }
        fs::remove_dir_all(folder).unwrap();
    }

    fn session(name: &str, day: u8) -> String {
        let time = format!("<2026-11-{day:02}T10:00:00.000Z>");
        format!(
            "{time} BackupNameAttachment=\" {name}\"  -- used by backup system\r\n\
             {time} FileVersion: 4.10.200.1\r\n\
             {time} [Notice] SendCommsNotification +Missions.MissionType.Delivery,+Missions.CommsNotifications.MissionAccept \
             - [c] - Mission: [{MISSION}] [Team]\r\n"
        )
    }

    fn live(name: &str, day: u8) -> Value {
        let mut reader = SessionReader::default();
        session(name, day).lines().for_each(|line| reader.feed(line));
        reader.entry("LIVE", None, false).unwrap()
    }

    const DAYS: [&str; 4] = ["Build(1) 01 Nov", "Build(1) 02 Nov", "Build(1) 03 Nov", "Build(1) 04 Nov"];

    fn keep_log(game: &Path, branch: &str, day: u8) {
        let name = DAYS[usize::from(day) - 1];
        let folder = game.join(branch).join("logbackups");
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join(format!("Game {name}.log")), session(name, day)).unwrap();
        fs::write(folder.join(format!("PSOCacheGen {name}.log")), "<2026-11-02T10:00:00.000Z> not a session").unwrap();
    }

    #[test]
    fn the_history_is_read_once_and_the_notes_stay() {
        let game = settings::test_folder();
        let path = game.join("settings/logbook.json");
        keep_log(&game, "LIVE", 1);
        keep_log(&game, "LIVE", 2);
        let logs = || past_logs(std::slice::from_ref(&game));
        let logbook = book(&path);
        assert_eq!(logbook.import(&logs()), 2);
        assert_eq!(logbook.status()["importing"], Value::Null);
        assert_eq!(book(&path).import(&logs()), 0, "nothing new: nothing read");
        let id = format!("LIVE/{}", DAYS[0]);
        logbook.set_note(&id, "  Cargo lost near Yéla.  ").unwrap();
        assert_eq!(logbook.set_note("LIVE/nothing", "x").unwrap_err().0, StatusCode::NOT_FOUND);
        logbook.book().sessions.get_mut(&id).unwrap()["reader"] = 0.into();
        assert_eq!(logbook.import(&logs()), 1, "read by an older version");

        // A copy in another branch's folder is the same session.
        keep_log(&game, "PTU", 1);
        assert_eq!(logbook.import(&logs()), 0);
        let again = book(&path);
        let view = again.view();
        let seen = |index: usize, key: &str| view["sessions"][index][key].clone();
        assert_eq!([seen(0, "id"), seen(1, "id")], [json!(format!("LIVE/{}", DAYS[1])), json!(id)], "newest first");
        assert_eq!([seen(0, "note"), seen(1, "note")], [json!(""), json!("Cargo lost near Yéla.")]);
        assert_eq!(view["sessions"][0]["missions"][0]["state"], "interrupted");
        again.set_note(&id, " ").unwrap();
        assert!(book(&path).book().notes.is_empty());
        fs::remove_dir_all(game).unwrap();
    }

    #[test]
    fn the_live_session_is_read_again_once_in_logbackups() {
        let game = settings::test_folder();
        let path = game.join("settings/logbook.json");
        let logbook = book(&path);
        assert_eq!(logbook.status()["session"], Value::Null);
        logbook.update_live(live(DAYS[2], 3));
        logbook.update_live(live(DAYS[3], 4));
        let flags = |logbook: &Logbook| {
            let view = logbook.view();
            let flag = |entry: &Value| (entry["live"] == true, entry["unclosed"] == true);
            view["sessions"].as_array().unwrap().iter().map(flag).collect::<Vec<_>>()
        };
        assert_eq!(flags(&logbook), [(true, false), (false, true)], "only the log followed now is live");
        let (session, entry) = (&logbook.status()["session"], &logbook.view()["sessions"][0]);
        assert_eq!([&session["started"], &session["ended"]], [&entry["started"], &entry["ended"]]);
        assert_eq!(session["missions"], 0, "accepted, not completed");
        logbook.close();
        assert_eq!(flags(&book(&path)), [(false, true), (false, true)], "after a restart, until the log is followed");

        let logbook = book(&path);
        keep_log(&game, "LIVE", 4);
        assert_eq!(logbook.import(&past_logs(std::slice::from_ref(&game))), 1);
        logbook.update_live(live(DAYS[3], 4));
        assert_eq!(flags(&logbook), [(false, false), (false, true)], "the finished entry stays");
        assert_eq!(ids(&logbook).len(), 2);
        fs::remove_dir_all(game).unwrap();
    }

    #[test]
    fn the_balance_of_the_session_being_played() {
        let folder = settings::test_folder();
        let path = folder.join("logbook.json");
        let logbook = book(&path);
        let gain = |logbook: &Logbook| logbook.status()["session"]["gain"].clone();
        logbook.follow_balance(Some(&json!("5")));
        assert!(logbook.book().balances.is_empty(), "no session");
        let mut entry = live(DAYS[0], 1);
        logbook.update_live(entry.clone());
        logbook.follow_balance(Some(&json!("5")));
        assert_eq!(gain(&logbook), Value::Null, "in the menus");
        entry["universe"] = true.into();
        logbook.update_live(entry.clone());
        for (balance, expected) in [(json!("0"), Value::Null), (json!("125000"), json!(0)), (json!("?"), json!(0)), (json!(95000), json!(-30000)), (json!("150000"), json!(25000))] {
            logbook.follow_balance(Some(&balance));
            assert_eq!(gain(&logbook), expected, "{balance}");
        }
        logbook.follow_balance(None);
        let revision = logbook.book().revision;
        logbook.follow_balance(Some(&json!("150000")));
        assert_eq!(logbook.book().revision, revision, "the same: nothing to send again");
        entry["quit"] = true.into();
        logbook.update_live(entry);
        logbook.follow_balance(Some(&json!("1")));
        assert_eq!(logbook.view()["sessions"][0]["gain"], 25000, "the game has quit");
        logbook.close();
        assert_eq!(book(&path).view()["sessions"][0]["gain"], 25000);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn goods_bought_get_a_place_and_an_answer() {
        const GOOD: &str = "0a0a0a0a-1111-2222-3333-444444444444";
        let folder = settings::test_folder();
        let path = folder.join("logbook.json");
        let logbook = book(&path);
        let now = Utc::now();
        let time = |ago: i64| (now - TimeDelta::seconds(ago)).to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        let bought = |ago: i64, price: u32| {
            let request = "<CEntityComponentCommodityUIProvider::SendCommodityBuyRequest> Sending SShopCommodityBuyRequest -";
            format!("<{}> [Notice] {request} shopName[x] price[{price}.0] shopPricePerCentiSCU[1.0] resourceGUID[{GOOD}] quantity[{price} cSCU] [Team]", time(ago))
        };
        let mut lines = vec![format!("<{}> BackupNameAttachment=\" Build(1) now\" -- x", time(5000)), format!("<{}> [Notice] <Join PU> x", time(4900)), bought(4000, 700)];
        let play = |lines: &[String], place: &[&str]| {
            let mut reader = SessionReader::default();
            lines.iter().for_each(|line| reader.feed(line));
            logbook.update_live(reader.entry("LIVE", None, false).unwrap());
            logbook.follow_trades(|| place.iter().map(|step| step.to_string()).collect());
        };
        let seen = |logbook: &Logbook, key: &str| logbook.trades().iter().map(|trade| trade[key].clone()).collect::<Vec<_>>();
        play(&lines, &["Stanton", "Lorville"]);
        assert_eq!(seen(&logbook, "place"), [Value::Null], "long before the app was open");
        assert_eq!(logbook.status()["trades"], 1);

        logbook.follow_balance(Some(&json!("9000")));
        lines.extend([bought(3, 1000), bought(2, 1000)]);
        play(&lines, &["Stanton", "Everus Harbor"]);
        play(&lines, &["Pyro"]);
        logbook.follow_balance(Some(&json!("8000")));
        assert_eq!(seen(&logbook, "place"), [Value::Null, json!(["Stanton", "Everus Harbor"]), json!(["Stanton", "Everus Harbor"])]);
        assert_eq!(seen(&logbook, "paid"), [Value::Null, Value::Null, json!(true)]);
        assert_eq!(seen(&logbook, "scu"), [json!(7.0), json!(10.0), json!(10.0)]);

        let trades = logbook.trades();
        let key = |index: usize| (trades[index]["session"].as_str().unwrap(), trades[index]["at"].as_str().unwrap());
        assert!(!logbook.set_gone(&[key(0), ("LIVE/none", "x")], true).unwrap() && !logbook.set_gone(&[], true).unwrap());
        assert!(logbook.set_gone(&[key(0), key(2)], true).unwrap() && logbook.set_gone(&[key(2)], false).unwrap());
        logbook.close();
        let again = book(&path);
        assert_eq!(seen(&again, "gone"), [json!(true), Value::Null, Value::Null]);
        assert_eq!(seen(&again, "paid"), [Value::Null, Value::Null, json!(true)], "kept");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_damaged_file_starts_an_empty_logbook_and_is_kept_aside() {
        let folder = settings::test_folder();
        let path = folder.join("logbook.json");
        settings::write_bytes(&path, b"{not json").unwrap();
        assert!(ids(&book(&path)).is_empty());
        assert_eq!(fs::read(folder.join("logbook.damaged.json")).unwrap(), b"{not json");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn names() {
        assert_eq!(ship_class("RSI_Constellation_Mk5_Centaurus_123456"), "RSI_Constellation_Mk5_Centaurus");
        assert_eq!(ship_class("ANVL_Hornet_F7CS_Mk2"), "ANVL_Hornet_F7CS_Mk2");
        assert_eq!(backup_name(Path::new("Game Build(1) 01 Dec 26 (21 00 00).log")).as_deref(), Some("Build(1) 01 Dec 26 (21 00 00)"));
        assert_eq!(backup_name(Path::new("PSOCacheGen Build(1).log")), None);
    }
}
