//! SCMDB (scmdb.net): the player's missions and blueprints, for the site open in their browser.
//!
//! The site looks for its own Log Watcher on this PC. With its author's agreement (2026-12-21), this speaks the same
//! protocol, described in the watcher's README, under our own name. Off until the player turns it on; on this PC only,
//! and only for SCMDB's pages. It says what Game.log says of the missions: never the player's name nor telemetry.

use std::{
    cmp::Ordering,
    collections::{HashMap, HashSet, VecDeque},
    convert::Infallible,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::{Request, State},
    http::{HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{
        IntoResponse, Response, Sse,
        sse::{Event, KeepAlive},
    },
    routing::{get, post},
};
use chrono::{DateTime, SecondsFormat, Utc};
use futures_util::{Stream, StreamExt, stream};
use serde_json::{Value, json};
use tokio::{
    net::TcpListener,
    sync::{Notify, broadcast, watch},
};

use crate::{
    app_log, game, game_log,
    logbook::{self, SessionReader, plain_title},
    missions::{Blueprint, Mission, MissionTracker},
    packs,
    server::{self, Body, Failure, Shared, error},
    settings,
};

/// Where the site looks for the watcher.
const PORT: u16 = 23456;
/// The version of the watcher whose protocol this is: the site refuses those too old for it.
const PROTOCOL: &str = "0.1.10";
pub const ORIGINS: [&str; 2] = ["https://scmdb.net", "https://www.scmdb.net"];
const SETTING: &str = "scmdb.json";
/// Told again to a page that connects.
const MAX_HISTORY: usize = 500;
/// The game writes a blueprint this close to the mission that gives it, in seconds.
const BLUEPRINT_WINDOW: f64 = 5.0;
/// The port is taken (the Log Watcher runs): tried again, as the player may close it.
const RETRY: Duration = Duration::from_secs(5);
const CLOSING_TIME: Duration = Duration::from_secs(1);

/// What was told of a mission.
#[derive(Default)]
struct Told {
    started: bool,
    ending: Option<(String, String)>,
}

#[derive(Default)]
struct Feed {
    /// LIVE, PTU…; None without a Game.log.
    channel: Option<String>,
    told: HashMap<String, Told>,
    blueprints: usize,
    history: VecDeque<Value>,
    active: Vec<Value>,
    /// The pages connected.
    pages: usize,
    listening: bool,
    port_taken: bool,
}

pub struct Scmdb {
    path: PathBuf,
    port: u16,
    retry: Duration,
    on: watch::Sender<bool>,
    feed: Mutex<Feed>,
    news: broadcast::Sender<Arc<str>>,
    changed: Arc<Notify>,
}

// --- what the log says, as events ---------------------------------------------------------------------

fn seconds(time: &str) -> Option<f64> {
    Some(DateTime::parse_from_rfc3339(time).ok()?.timestamp_millis() as f64 / 1000.0)
}

fn time(time: &Option<String>) -> Option<f64> {
    seconds(time.as_deref()?)
}

/// What every event says of its mission.
fn named(mission: &Mission) -> Value {
    json!({
        "guid": mission.id,
        "debugName": mission.contract,
        "generator": mission.generator,
        "contractDefinitionId": mission.definition_id,
        "title": mission.title.as_deref().and_then(plain_title),
    })
}

fn with(mut event: Value, more: Value) -> Value {
    if let (Some(event), Value::Object(more)) = (event.as_object_mut(), more) {
        event.extend(more);
    }
    event
}

/// Without either, the site cannot tell which mission it is.
fn known(mission: &Mission) -> bool {
    mission.contract.is_some() || mission.title.is_some()
}

fn started(mission: &Mission) -> bool {
    (mission.accepted || mission.announced) && known(mission)
}

/// The mission accepted or completed nearest to the blueprint: the log does not name it.
fn giver<'a>(missions: &'a [Mission], at: f64) -> Option<(&'a Mission, &'static str)> {
    let moments = missions.iter().flat_map(|mission| {
        let completed = mission.ended_at.as_ref().filter(|_| mission.state == "completed");
        let accepted = mission.accepted_at.as_ref().filter(|_| started(mission));
        [(completed, "complete"), (accepted, "accept")]
            .into_iter()
            .filter_map(move |(time, trigger)| Some(((seconds(time?)? - at).abs(), mission, trigger)))
    });
    let near = moments.filter(|(distance, ..)| *distance <= BLUEPRINT_WINDOW);
    near.min_by(|one, other| one.0.total_cmp(&other.0)).map(|(_, mission, trigger)| (mission, trigger))
}

fn received(blueprint: &Blueprint, missions: &[Mission]) -> Option<(f64, Value)> {
    let at = seconds(&blueprint.at)?;
    let (mission, trigger) = giver(missions, at).unzip();
    let event = json!({
        "type": "blueprint_received",
        "productName": plain_title(&blueprint.name)?,
        "missionGuid": mission.map(|mission| &mission.id),
        "missionDebugName": mission.map(|mission| &mission.contract),
        "missionContractDefinitionId": mission.map(|mission| &mission.definition_id),
        "missionTrigger": trigger,
        "ts": at,
    });
    Some((at, event))
}

impl Feed {
    /// What the log says that was not told yet, in the order it happened.
    fn events(&mut self, tracker: &MissionTracker) -> Vec<Value> {
        let mut events = Vec::new();
        for mission in &tracker.missions {
            let told = self.told.entry(mission.id.clone()).or_default();
            if !told.started
                && started(mission)
                && let Some(at) = time(&mission.accepted_at)
            {
                told.started = true;
                events.push((at, with(json!({"type": "mission_start", "startTs": at}), named(mission))));
            }
            if told.ending != mission.ending
                && known(mission)
                && let (Some((completion, reason)), Some(at)) = (&mission.ending, time(&mission.ended_at))
            {
                told.ending.clone_from(&mission.ending);
                let kind = if completion == "Complete" { "mission_complete" } else { "mission_ended" };
                let event = json!({"type": kind, "completion": completion, "reason": reason, "endTs": at});
                events.push((at, with(event, named(mission))));
            }
        }
        let new = tracker.blueprints.iter().skip(self.blueprints);
        events.extend(new.filter_map(|blueprint| received(blueprint, &tracker.missions)));
        self.blueprints = tracker.blueprints.len();
        events.sort_by(|(one, _), (other, _)| one.partial_cmp(other).unwrap_or(Ordering::Equal));
        events.into_iter().map(|(_, event)| self.on_channel(event)).collect()
    }

    fn on_channel(&self, event: Value) -> Value {
        with(event, json!({"channel": self.channel}))
    }

    fn snapshot(&self) -> Value {
        self.on_channel(json!({"type": "state_snapshot", "active": self.active}))
    }

    /// For a page that connects: what it missed, marked so it opens no dialog, then where things stand.
    fn past(&self) -> Vec<Arc<str>> {
        let missed = self.history.iter().map(|event| replayed(event.clone()));
        missed.chain([self.snapshot()]).map(|event| event.to_string().into()).collect()
    }
}

fn replayed(event: Value) -> Value {
    with(event, json!({"replay": true}))
}

impl Scmdb {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let path = folder.join(SETTING);
        let on = settings::read(&path).ok().flatten().unwrap_or_default()["enabled"] == true;
        let news = broadcast::Sender::new(MAX_HISTORY);
        Self { path, port: PORT, retry: RETRY, on: watch::Sender::new(on), feed: Mutex::default(), news, changed }
    }

    fn feed(&self) -> MutexGuard<'_, Feed> {
        self.feed.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn tell(&self, event: &Value) {
        let _ = self.news.send(event.to_string().into()); // no page is connected: it will ask
    }

    /// What Game.log says now, read even while this is off: turned on later, it has the whole session.
    /// `another`: this log is not the one before.
    pub fn follow(&self, log: Option<(&str, &MissionTracker)>, another: bool) {
        let mut feed = self.feed();
        if another {
            let (pages, listening, port_taken) = (feed.pages, feed.listening, feed.port_taken);
            *feed = Feed { pages, listening, port_taken, ..Feed::default() };
        }
        feed.channel = log.map(|(channel, _)| channel.to_owned());
        if another {
            self.tell(&feed.on_channel(json!({"type": "session_reset"})));
        }
        let Some((_, tracker)) = log else { return };
        let events = feed.events(tracker);
        let active = tracker.missions.iter().filter(|mission| mission.active() && started(mission));
        feed.active = active.map(|mission| with(named(mission), json!({"startTs": time(&mission.accepted_at)}))).collect();
        for event in events {
            // A log just opened tells the past.
            self.tell(&if another { replayed(event.clone()) } else { event.clone() });
            feed.history.push_back(event);
        }
        let extra = feed.history.len().saturating_sub(MAX_HISTORY);
        feed.history.drain(..extra);
        if another {
            self.tell(&feed.snapshot());
        }
    }

    /// For the windows.
    pub fn state(&self) -> Value {
        let (enabled, feed) = (*self.on.borrow(), self.feed());
        let status = match () {
            () if !enabled => "off",
            () if feed.port_taken => "port",
            () if feed.pages > 0 => "connected",
            () => "waiting",
        };
        json!({"enabled": enabled, "status": status, "port": self.port})
    }

    fn show(&self, change: impl FnOnce(&mut Feed)) {
        change(&mut self.feed());
        self.changed.notify_one();
    }
}

// --- the past sessions, in a file -------------------------------------------------------------------------

/// The site refuses the others: their progress is wiped.
const KEPT_CHANNEL: &str = "LIVE";
const EXPORT: &str = "scmdb";

/// What the Log Watcher's own import writes, for the site's "Import past session history": the missions completed and
/// the blueprints they gave, from the logs the game still keeps.
#[derive(Default)]
struct History {
    logs: Vec<String>,
    missions: Vec<Value>,
    blueprints: Vec<Value>,
    /// The launcher copies logs from a branch to another.
    seen: HashSet<String>,
}

impl History {
    fn read(&mut self, folder_branch: &str, path: &Path) {
        let mut reader = SessionReader::default();
        if game_log::read_lines(path, |line| reader.feed(line)).is_err()
            || reader.branch().unwrap_or(folder_branch) != KEPT_CHANNEL
        {
            return;
        }
        self.logs.extend(path.file_name().map(|name| name.to_string_lossy().into_owned()));
        let missions = &reader.missions().missions;
        for mission in missions {
            if let Some((completion, reason)) = &mission.ending
                && completion == "Complete"
                && known(mission)
                && let (Some(start), Some(end)) = (time(&mission.accepted_at), time(&mission.ended_at))
                && self.seen.insert(mission.id.clone())
            {
                let run = json!({"startTs": start, "endTs": end, "durationSec": end - start, "reason": reason});
                self.missions.push(with(named(mission), run));
            }
        }
        for blueprint in &reader.missions().blueprints {
            if let Some((_, mut event)) = received(blueprint, missions)
                && !event["missionGuid"].is_null()
                && self.seen.insert(format!("{} {}", blueprint.at, blueprint.name))
            {
                event.as_object_mut().and_then(|event| event.remove("type"));
                self.blueprints.push(event);
            }
        }
    }

    fn file(&self, now: DateTime<Utc>) -> Value {
        json!({
            "exportSchemaVersion": 1,
            "watcherVersion": PROTOCOL,
            "client": "Citizen Telemetry",
            "clientVersion": app_log::version(),
            "channel": KEPT_CHANNEL,
            "exportedAt": now.to_rfc3339_opts(SecondsFormat::Secs, false),
            "sourceLogs": self.logs,
            "missions": self.missions,
            "blueprints": self.blueprints,
        })
    }
}

/// The logs kept, then the ones being written.
fn history(folders: &[PathBuf]) -> History {
    let mut history = History::default();
    for (branch, path) in logbook::past_logs(folders) {
        history.read(branch, &path);
    }
    for folder in folders {
        history.read(KEPT_CHANNEL, &folder.join(KEPT_CHANNEL).join("Game.log"));
    }
    history
}

async fn export(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    tokio::task::spawn_blocking(move || {
        let history = history(&game::folders(&app.folder));
        if history.missions.is_empty() && history.blueprints.is_empty() {
            return Err(Failure(StatusCode::NOT_FOUND, "The game's logs hold no completed mission on LIVE.".into()));
        }
        let now = Utc::now();
        let file = packs::export(&app, EXPORT, &format!("scmdb-import-{}", now.format("%Y-%m-%d")), &history.file(now))?;
        Ok(Json(json!({
            "file": file, "logs": history.logs.len(), "missions": history.missions.len(), "blueprints": history.blueprints.len(),
        })))
    })
    .await
    .map_err(|problem| Failure::broken("Could not read the logs", problem))?
}

async fn show_export(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    packs::show(&app, EXPORT, "Export the past missions first.")
}

// --- for the site ---------------------------------------------------------------------------------------

/// SCMDB's pages only. An address typed in a browser has no Origin: it may see that this runs, no more.
async fn guard(request: Request, next: Next) -> Response {
    if !matches!(server::host_name(request.headers()), Some("127.0.0.1" | "localhost")) {
        return error(StatusCode::MISDIRECTED_REQUEST, "Unknown host.");
    }
    let origin = request.headers().get(header::ORIGIN).cloned();
    let allowed = match &origin {
        Some(origin) => ORIGINS.iter().any(|known| origin == known),
        None => request.uri().path() == "/ping",
    };
    if !allowed {
        return error(StatusCode::FORBIDDEN, "Only scmdb.net can read this.");
    }
    let mut response = if request.method() == Method::OPTIONS {
        // What a browser may ask before a site reaches this PC.
        let answers = [("access-control-allow-methods", "GET"), ("access-control-allow-private-network", "true")];
        (StatusCode::NO_CONTENT, answers).into_response()
    } else {
        next.run(request).await
    };
    let headers = response.headers_mut();
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
    if let Some(origin) = origin {
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    response
}

fn site_router(app: Shared) -> Router {
    Router::new()
        .route("/ping", get(ping))
        .route("/state", get(snapshot))
        .route("/events", get(events))
        .layer(middleware::from_fn(guard))
        .with_state(app)
}

async fn ping(State(app): State<Shared>) -> Json<Value> {
    Json(json!({
        "status": "ok",
        "version": PROTOCOL,
        "channel": app.scmdb.feed().channel,
        "client": "Citizen Telemetry",
        "clientVersion": app_log::version(),
    }))
}

async fn snapshot(State(app): State<Shared>) -> Json<Value> {
    let feed = app.scmdb.feed();
    Json(json!({"channel": feed.channel, "active": feed.active}))
}

/// A page connected, until its stream ends.
struct Page(Shared);

impl Page {
    /// With what it missed; nothing told meanwhile is lost or told twice.
    fn new(app: Shared) -> (Self, Vec<Arc<str>>, broadcast::Receiver<Arc<str>>) {
        let mut feed = app.scmdb.feed();
        feed.pages += 1;
        let (past, news) = (feed.past(), app.scmdb.news.subscribe());
        drop(feed);
        app.scmdb.changed.notify_one();
        (Self(app), past, news)
    }
}

impl Drop for Page {
    fn drop(&mut self) {
        self.0.scmdb.show(|feed| feed.pages -= 1);
    }
}

async fn turned_off(mut on: watch::Receiver<bool>) {
    let _ = on.wait_for(|on| !*on).await;
}

async fn events(State(app): State<Shared>) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let on = app.scmdb.on.subscribe();
    let (page, past, news) = Page::new(app);
    let live = stream::unfold((page, news, on), async |(page, mut news, on)| {
        let text = tokio::select! {
            () = turned_off(on.clone()) => return None,
            // Too far behind: the page connects again by itself, and is told everything.
            text = news.recv() => text.ok()?,
        };
        Some((text, (page, news, on)))
    });
    let events = stream::iter(past).chain(live).map(|text| Ok(Event::default().data(text)));
    Sse::new(events).keep_alive(KeepAlive::default())
}

/// Listens while it is on.
pub async fn run(app: Shared) {
    let scmdb = &app.scmdb;
    let mut on = scmdb.on.subscribe();
    loop {
        if on.wait_for(|on| *on).await.is_err() {
            return;
        }
        let Ok(listener) = TcpListener::bind((Ipv4Addr::LOCALHOST, scmdb.port)).await else {
            scmdb.show(|feed| feed.port_taken = true);
            let _ = tokio::time::timeout(scmdb.retry, turned_off(on.clone())).await;
            continue;
        };
        scmdb.show(|feed| (feed.listening, feed.port_taken) = (true, false));
        let serving = axum::serve(listener, site_router(app.clone())).with_graceful_shutdown(turned_off(on.clone()));
        tokio::select! {
            _ = serving => {}
            () = async {
                turned_off(on.clone()).await;
                tokio::time::sleep(CLOSING_TIME).await;
            } => {}
        }
        scmdb.show(|feed| feed.listening = false);
    }
}

// --- on the PC --------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/scmdb", post(enable))
        .route("/api/scmdb/export", post(export))
        .route("/api/scmdb/show", post(show_export))
}

async fn enable(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    let saved = settings::write(&app.scmdb.path, &json!({"enabled": enabled}));
    // Off holds until the app closes, even when it cannot be saved.
    if !enabled || saved.is_ok() {
        app.scmdb.on.send_replace(enabled);
        app.scmdb.show(|feed| feed.port_taken = false);
    }
    saved.map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    Ok(Json(app.scmdb.state()))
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

    const ONE: &str = "11111111-1111-1111-1111-111111111111";
    const TWO: &str = "33333333-3333-3333-3333-333333333333";
    const DEFINITION: &str = "22222222-2222-2222-2222-222222222222";

    fn marker(at: &str, mission: &str, contract: &str) -> String {
        format!(
            "<2026-12-21T{at}Z> [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [{mission}], \
             generator name [Test_Board], contract [{contract}], contractDefinitionId[{DEFINITION}], objectiveId [a], markerEntityId [1]"
        )
    }

    fn notify(at: &str, text: &str, mission: &str) -> String {
        format!(
            "<2026-12-21T{at}Z> [Notice] <SHUDEvent_OnNotification> Added notification \"{text}: \" [3] to queue. \
             New queue size: 1, MissionId: [{mission}], ObjectiveId: [] [T]"
        )
    }

    fn end(at: &str, mission: &str, completion: &str, reason: &str) -> String {
        format!(
            "<2026-12-21T{at}Z> [Notice] <EndMission> Ending mission for player. MissionId[{mission}] Player[TestPilot] \
             PlayerId[1] CompletionType[{completion}] Reason[{reason}] [T]"
        )
    }

    fn blueprint(at: &str, name: &str) -> String {
        notify(at, &format!("Received Blueprint: {name}"), "00000000-0000-0000-0000-000000000000")
    }

    fn feed(tracker: &mut MissionTracker, lines: &[String]) {
        lines.iter().for_each(|line| tracker.feed(line));
    }

    fn told(news: &mut broadcast::Receiver<Arc<str>>) -> Vec<Value> {
        std::iter::from_fn(|| news.try_recv().ok()).map(|text| serde_json::from_str(&text).unwrap()).collect()
    }

    /// The Log Watcher 0.1.10's answer on the same lines, but for its startTs: it counts from the notification.
    #[test]
    fn the_events_are_the_watchers() {
        let scmdb = Scmdb::load(&settings::test_folder(), Arc::default());
        assert_eq!(scmdb.state()["status"], "off", "until the player turns it on");
        let mut tracker = MissionTracker::default();
        feed(&mut tracker, &[
            marker("10:00:02.000", ONE, "Test_Contract"),
            notify("10:00:02.000", "Contract Accepted:  Practice Run <EM4>[175 Rep]</EM4>", ONE),
            notify("10:00:03.000", "Contract Accepted:  No Marker Here", TWO),
            end("10:05:00.250", ONE, "Complete", "Mission Ended"),
            blueprint("10:05:01.000", "ParaMed Refill"),
            blueprint("10:06:01.000", "Lone Helmet"),
            end("10:07:00.000", TWO, "Abandon", "Player left"),
        ]);
        scmdb.follow(Some(("LIVE", &tracker)), true);
        let names = json!({
            "guid": ONE, "debugName": "Test_Contract", "generator": "Test_Board", "contractDefinitionId": DEFINITION,
            "title": "Practice Run", "channel": "LIVE", "replay": true,
        });
        let unnamed = json!({
            "guid": TWO, "debugName": null, "generator": null, "contractDefinitionId": null, "title": "No Marker Here",
            "channel": "LIVE", "replay": true,
        });
        let past: Vec<Value> = scmdb.feed().past().iter().map(|text| serde_json::from_str(text).unwrap()).collect();
        assert_eq!(past, [
            with(json!({"type": "mission_start", "startTs": 1797847202.0}), names.clone()),
            with(json!({"type": "mission_start", "startTs": 1797847203.0}), unnamed.clone()),
            with(json!({"type": "mission_complete", "completion": "Complete", "reason": "Mission Ended", "endTs": 1797847500.25}), names),
            json!({
                "type": "blueprint_received", "productName": "ParaMed Refill", "missionGuid": ONE, "missionDebugName": "Test_Contract",
                "missionContractDefinitionId": DEFINITION, "missionTrigger": "complete", "ts": 1797847501.0, "channel": "LIVE", "replay": true,
            }),
            json!({
                "type": "blueprint_received", "productName": "Lone Helmet", "missionGuid": null, "missionDebugName": null,
                "missionContractDefinitionId": null, "missionTrigger": null, "ts": 1797847561.0, "channel": "LIVE", "replay": true,
            }),
            with(json!({"type": "mission_ended", "completion": "Abandon", "reason": "Player left", "endTs": 1797847620.0}), unnamed),
            json!({"type": "state_snapshot", "channel": "LIVE", "active": []}),
        ]);
        assert!(!json!(past).to_string().contains("TestPilot"));
    }

    #[test]
    fn each_event_is_told_once_and_a_new_log_starts_over() {
        let scmdb = Scmdb::load(&settings::test_folder(), Arc::default());
        let mut news = scmdb.news.subscribe();
        let types = |events: &[Value]| events.iter().map(|event| event["type"].as_str().unwrap().to_owned()).collect::<Vec<_>>();
        let mut tracker = MissionTracker::default();
        scmdb.follow(Some(("LIVE", &tracker)), true);
        assert_eq!(types(&told(&mut news)), ["session_reset", "state_snapshot"]);

        // A crafting contract gives its blueprint when it is accepted.
        feed(&mut tracker, &[marker("10:00:00.000", ONE, "Craft"), blueprint("10:00:01.000", "R97 Shotgun")]);
        scmdb.follow(Some(("LIVE", &tracker)), false);
        let events = told(&mut news);
        assert_eq!(types(&events), ["mission_start", "blueprint_received"]);
        assert_eq!((&events[1]["missionTrigger"], &events[0]["replay"]), (&json!("accept"), &Value::Null));
        assert_eq!(scmdb.feed().active[0]["startTs"], 1797847200.0);

        // Another marker, after a change of server: nothing new.
        feed(&mut tracker, &[marker("10:20:00.000", ONE, "Craft")]);
        scmdb.follow(Some(("LIVE", &tracker)), false);
        assert!(told(&mut news).is_empty());

        // The game starts again, and shows the mission still going: no dialog, but its timer.
        let mut tracker = MissionTracker::default();
        feed(&mut tracker, &[marker("11:00:00.000", ONE, "Craft")]);
        scmdb.follow(Some(("PTU", &tracker)), true);
        let events = told(&mut news);
        assert_eq!(types(&events), ["session_reset", "mission_start", "state_snapshot"]);
        assert_eq!((&events[1]["replay"], &events[2]["active"][0]["guid"]), (&json!(true), &json!(ONE)));
        assert!(events.iter().all(|event| event["channel"] == "PTU"));

        scmdb.follow(None, true);
        assert_eq!(told(&mut news), [json!({"type": "session_reset", "channel": null})]);
        assert!(scmdb.feed().history.is_empty() && scmdb.feed().active.is_empty());
    }

    #[test]
    fn the_export_has_the_completed_missions_and_their_blueprints() {
        let game = settings::test_folder();
        let write = |path: &str, lines: &[String]| {
            let path = game.join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, lines.join("\r\n") + "\r\n").unwrap();
        };
        let ran = |branch: &str| format!("<2026-12-21T09:00:00.000Z> Executable: C:\\Games\\StarCitizen\\{branch}\\Bin64\\StarCitizen.exe");
        let whole = [
            ran("LIVE"),
            marker("10:00:00.000", ONE, "Test_Contract"),
            notify("10:00:00.000", "Contract Accepted:  Practice Run", ONE),
            notify("10:01:00.000", "Contract Accepted:  Given Up", TWO),
            end("10:05:00.250", ONE, "Complete", "Mission Ended"),
            blueprint("10:05:01.000", "ParaMed Refill"),
            blueprint("10:06:01.000", "Lone Helmet"),
            end("10:07:00.000", TWO, "Abandon", "Player left"),
        ];
        write("LIVE/logbackups/Game Build(1) a.log", &whole);
        write("PTU/logbackups/Game Build(1) a.log", &whole); // copied there by the launcher
        let ptu = "44444444-4444-4444-4444-444444444444";
        write("LIVE/logbackups/Game Build(2) b.log", &[ran("PTU"), marker("11:00:00.000", ptu, "X"), end("11:01:00.000", ptu, "Complete", "")]);
        let now = "55555555-5555-5555-5555-555555555555";
        write("LIVE/Game.log", &[marker("12:00:00.000", now, "Now"), end("12:01:00.000", now, "Complete", "Mission Ended")]);
        let file = history(std::slice::from_ref(&game)).file(Utc::now());
        assert_eq!((&file["exportSchemaVersion"], &file["channel"]), (&json!(1), &json!("LIVE")));
        assert_eq!(file["missions"].as_array().unwrap().len(), 2, "{file}");
        assert_eq!(file["missions"][0], json!({
            "guid": ONE, "debugName": "Test_Contract", "generator": "Test_Board", "contractDefinitionId": DEFINITION,
            "title": "Practice Run", "startTs": 1797847200.0, "endTs": 1797847500.25, "durationSec": 300.25, "reason": "Mission Ended",
        }));
        assert_eq!(file["missions"][1]["debugName"], "Now");
        assert_eq!(file["blueprints"], json!([{
            "productName": "ParaMed Refill", "ts": 1797847501.0, "missionGuid": ONE, "missionDebugName": "Test_Contract",
            "missionContractDefinitionId": DEFINITION, "missionTrigger": "complete",
        }]));
        assert!(!file.to_string().contains("TestPilot"));
        fs::remove_dir_all(game).unwrap();
    }

    /// The answer's start: a stream goes on.
    async fn ask(port: u16, request: &str, until: &str) -> String {
        let mut socket = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.unwrap();
        socket.write_all(request.as_bytes()).await.unwrap();
        let mut answer = Vec::new();
        let reading = async {
            while !String::from_utf8_lossy(&answer).contains(until) && socket.read_buf(&mut answer).await.unwrap() > 0 {}
        };
        tokio::time::timeout(Duration::from_secs(5), reading).await.expect("an answer");
        String::from_utf8(answer).unwrap()
    }

    fn a_request(path: &str, host: &str, origin: Option<&str>) -> String {
        let origin = origin.map(|origin| format!("Origin: {origin}\r\n")).unwrap_or_default();
        format!("GET {path} HTTP/1.1\r\nHost: {host}\r\n{origin}Connection: close\r\n\r\n")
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
    async fn only_scmdb_reads_it_and_only_while_it_is_on() {
        let folder = settings::test_folder();
        let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let port = taken.local_addr().unwrap().port();
        let mut app = server::app(String::new(), folder.clone(), Sender::new());
        let scmdb = &mut Arc::get_mut(&mut app).unwrap().scmdb;
        (scmdb.port, scmdb.retry) = (port, Duration::from_millis(100));
        tokio::spawn(run(app.clone()));
        let status = || app.scmdb.state()["status"].as_str().unwrap().to_owned();
        let set = |on: bool| enable(State(app.clone()), Body(json!({"enabled": on})));

        assert!(set(true).await.is_ok());
        until(|| status() == "port").await;
        drop(taken); // the Log Watcher is closed
        until(|| app.scmdb.feed().listening).await;
        assert_eq!(status(), "waiting");
        assert_eq!(settings::read(&folder.join(SETTING)).unwrap(), Some(json!({"enabled": true})));

        let (host, site) = (format!("127.0.0.1:{port}"), Some(ORIGINS[0]));
        let ping = ask(port, &a_request("/ping", &host, site), "clientVersion\"").await;
        assert!(ping.starts_with("HTTP/1.1 200") && ping.contains("\"client\":\"Citizen Telemetry\""), "{ping}");
        assert!(ping.to_lowercase().contains("access-control-allow-origin: https://scmdb.net\r\n"), "{ping}");
        for (path, host, origin, expected) in [
            ("/ping", &*host, None, "200"),
            ("/state", &host, site, "200"),
            ("/state", &host, None, "403"),
            ("/events", &host, None, "403"),
            ("/events", &host, Some("https://example.com"), "403"),
            ("/ping", &host, Some("https://scmdb.net.example.com"), "403"),
            ("/ping", "example.com", site, "421"),
            ("/api/logbook", &host, site, "404"),
        ] {
            let answer = ask(port, &a_request(path, host, origin), "\r\n\r\n").await;
            assert!(answer.starts_with(&format!("HTTP/1.1 {expected}")), "{path} {host} {origin:?}: {answer}");
        }

        let page = tokio::spawn({
            let request = a_request("/events", &host, site);
            async move { ask(port, &request, "never sent").await }
        });
        until(|| status() == "connected").await;
        let mut tracker = MissionTracker::default();
        feed(&mut tracker, &[marker("10:00:00.000", ONE, "Test_Contract")]);
        app.scmdb.follow(Some(("LIVE", &tracker)), false);
        assert!(set(false).await.is_ok());
        let stream = page.await.unwrap(); // ended by turning it off
        assert!(stream.contains("state_snapshot"), "{stream}");
        assert_eq!(status(), "off");
        until(|| !app.scmdb.feed().listening).await;
        assert!(TcpStream::connect((Ipv4Addr::LOCALHOST, port)).await.is_err());
        until(|| app.scmdb.feed().pages == 0).await;
        fs::remove_dir_all(folder).unwrap();
    }
}
