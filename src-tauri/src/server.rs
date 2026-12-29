//! The local server the windows talk to: the interface's files, the state over /ws, and /api.
//! Same routes and messages as the Python app; a route not ported yet answers 404.

use std::{
    collections::HashMap,
    io,
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, Once, OnceLock, atomic::AtomicBool},
    time::{Duration, Instant},
};

use axum::{
    Extension, Json, Router,
    extract::{
        DefaultBodyLimit, FromRequest, Query, Request, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tauri::{AppHandle, WebviewWindow};
use tokio::{
    net::TcpListener,
    sync::{Notify, watch},
    task::JoinHandle,
};

use crate::{
    account::{self, Account},
    actions, app_log,
    app_log::say,
    backup, cockpit, diagnostics, feedback,
    frame::Values,
    gallery::{self, Gallery},
    game, game_log,
    game_tables::{self, GameTables, Tables},
    hud_key::HudKey,
    hud_windows::HudWindows,
    huds,
    injuries::{self, Cleared, Injury},
    keybinds,
    keys::Sender,
    log_writer::LogWriter,
    logbook::{self, Logbook},
    missions,
    packs,
    party::{self, Party},
    phone::{self, FromPhone, PhoneAccess},
    preferences::{self, Preferences},
    press::{self, Running},
    quantum::QuantumUse,
    hydrogen::HydrogenUse,
    rewards, runs, schema,
    scmdb::{self, Scmdb},
    scmdb_sync::{self, ScmdbSync},
    settings::{self, Style, View},
    ship_images::{self, ShipImages},
    sounds,
    stream_card::{self, StreamCard},
    stream_deck::{self, StreamDeck},
    telemetry::{self, End, News, Prepared, Refusal},
    uex::{self, Uex},
    updates::{self, Updates},
    windows::{self, AppWindows, TauriBackend, Windows},
    worlds::{self, Worlds},
};

const MAX_BODY: usize = 64 * 1024 * 1024;
const MAX_COMMAND: usize = 16 * 1024;
/// At most 20 states a second, however fast the game sends.
const STATE_INTERVAL: Duration = Duration::from_millis(50);
const KEEP_HUDS_OVER_EVERY: Duration = Duration::from_secs(1);
const PING_INTERVAL: Duration = Duration::from_secs(25);
const NO_FRAMES_AFTER: Duration = Duration::from_secs(15);
const RETRY_AFTER: Duration = Duration::from_secs(3);
const MAX_RETRIES: u32 = 5;
/// After MAX_RETRIES failures of a port that is open: whatever answers there, it is not ready soon.
const SLOW_RETRY: Duration = Duration::from_secs(30);
/// How often the game's port is tried while the app waits for it.
const LOOK_EVERY: Duration = Duration::from_secs(5);
const NO_GAME_STATUS: &str = "WAITING FOR THE GAME";
const NO_TELEMETRY_STATUS: &str = "THE GAME IS OPEN · WAITING FOR ITS TELEMETRY";
const NO_FRAMES_STATUS: &str = "SERVER REACHABLE · NO FRAMES YET, SPAWN IN GAME";
const QUIET_STATUS: &str = "NO NEW VALUES FROM THE GAME";

#[derive(rust_embed::RustEmbed)]
#[folder = "../web/dist"]
struct Interface;

pub struct Live {
    values: Values,
    status: String,
    good: bool,
    frames: u64,
    address: String,
    /// Where the last connection's schema came from, and the values only the game's has.
    schema: Option<(&'static str, Vec<String>)>,
    seen_fields: Vec<String>,
    /// Connections that ended without a frame since the port last opened.
    retries: u32,
    /// The app connects by itself once the game answers.
    waiting: bool,
    pub preferences: Preferences,
    log: LogWriter,
    /// The ship the player was last in, and the cockpit profile in use.
    ship: Option<String>,
    profile: String,
    sequence: Option<Running>,
    /// What the game lets apps trigger, asked once per connection.
    pub game_actions: Value,
    /// What Game.log says, and when each part of the body was cleared.
    pub missions: Value,
    /// The branch (LIVE…) of the Game.log followed.
    branch: Option<PathBuf>,
    pub injuries: Vec<Injury>,
    pub injuries_cleared: Cleared,
    /// The player's name in the game: for their party only, never in the state message.
    player: Option<String>,
    /// The settings files damaged since the last start (settings::check).
    damaged: Vec<Value>,
    /// What became of the backup restored at this start (backup::apply); null without one.
    restored: Value,
    connection: Option<JoinHandle<()>>,
    /// Counts connections: news of an older one is dropped.
    connection_number: u64,
    revisions: HashMap<&'static str, (u64, Option<String>)>,
}

pub struct App {
    live: Mutex<Live>,
    changed: Arc<Notify>,
    state: watch::Sender<Arc<str>>,
    pub folder: PathBuf,
    pub keys: Arc<Sender>,
    huds: Mutex<Value>,
    hud_windows: OnceLock<HudWindows>,
    pub hud_key: HudKey,
    windows: OnceLock<AppWindows>,
    /// Held while a cockpit file is read, changed and written back.
    writing: Mutex<()>,
    /// The last file exported of each kind: SHOW FILE opens only these.
    pub exports: Mutex<HashMap<&'static str, PathBuf>>,
    pub logbook: Logbook,
    pub tables: Arc<GameTables>,
    pub ship_images: ShipImages,
    pub worlds: Worlds,
    pub phone: PhoneAccess,
    pub party: Party,
    pub scmdb: Scmdb,
    pub scmdb_sync: ScmdbSync,
    pub uex: Uex,
    pub account: Arc<Account>,
    pub gallery: Gallery,
    quantum: QuantumUse,
    hydrogen: HydrogenUse,
    pub stream_deck: StreamDeck,
    pub stream_card: StreamCard,
    pub updates: Arc<Updates>,
    /// The player picked another game folder: Game.log is looked for again.
    pub game_moved: AtomicBool,
    /// Once closed, the app starts again: a backup waits to be restored.
    pub start_again: AtomicBool,
}

pub type Shared = Arc<App>;

impl Live {
    fn warn(&mut self, status: impl Into<String>) {
        self.status = status.into();
        self.good = false;
    }

    /// The innermost place the game names.
    fn last_place(&self) -> Option<&str> {
        let name = |step| self.values.get(&format!("actor.state.location.hierarchy.{step}.display_name")).and_then(Value::as_str);
        (0..16).rev().find_map(name)
    }

    fn schema_state(&self) -> Value {
        self.schema.as_ref().map_or(Value::Null, |(source, fields)| {
            let unseen: Vec<_> = fields.iter().filter(|field| !self.seen_fields.contains(field)).collect();
            json!({"source": source, "newFields": fields, "unseen": unseen})
        })
    }

    fn message(
        &self,
        tables: &Arc<GameTables>,
        (windows, hud_windows): (Value, Value),
        logbook: Value,
        (ship_images, images_cleared, shape_wanted): (bool, i64, Value),
        phone_access: Value,
        (social, (here, quantum_use, hydrogen_use), scmdb, trade, stream_deck, stream_card, (account, update)): (Value, (Value, Value, Value), Value, Value, Value, Value, (Value, Value)),
    ) -> String {
        // The first reading takes a while: only once there is something to name.
        let named = game_tables::classes_on_screen(&self.values).next().is_some();
        let tables = self.branch.as_ref().filter(|_| named).and_then(|branch| tables.get(branch));
        let revisions: serde_json::Map<_, _> = ["grid", "sounds", "controls", "huds", "dashboards", "crafting"]
            .into_iter()
            .map(|key| {
                let (n, by) = self.revisions.get(key).cloned().unwrap_or_default();
                (key.to_owned(), json!({"n": n, "by": by}))
            })
            .collect();
        json!({
            "type": "state",
            "values": self.values,
            "statusText": self.status,
            "statusTone": if self.good { "good" } else { "warning" },
            "frameCount": self.frames,
            "address": self.address,
            "connectionActive": self.connection.is_some(),
            "waitingForGame": self.waiting,
            "telemetrySchema": self.schema_state(),
            "hudWindows": hud_windows,
            "shipProfile": {"ship": self.ship, "controls": self.profile},
            "revisions": revisions,
            "macro": self.sequence.as_ref().map(Running::view),
            "logActive": self.log.is_active(),
            "logStatus": self.log.status(),
            "dashboardAutoSwitch": self.preferences.dashboard_auto,
            "cockpitAutoSwitch": self.preferences.cockpit_auto,
            "appTheme": self.preferences.theme,
            "textSize": self.preferences.text_size,
            "mapStyle": self.preferences.map_style,
            "dashboardStyle": self.preferences.dashboard_style,
            "welcome": self.preferences.welcome,
            "whatsNewSeen": self.preferences.news_seen,
            "sessionEnd": self.preferences.session_end,
            "tips": self.preferences.tips,
            "wantedBlueprints": self.preferences.wanted,
            "wantedSound": self.preferences.wanted_sound,
            "alertSounds": self.preferences.alert_sounds,
            "landingCalls": self.preferences.landing_calls,
            "titles": self.preferences.titles,
            "placeKind": tables.as_ref().and_then(|tables| tables.place_kind(self.last_place()?)),
            "animations": self.preferences.animations,
            "missions": *missions::with_tracked_contract(&self.missions, &self.values),
            "injuries": injuries::view(&self.injuries, &self.injuries_cleared),
            "logbook": logbook,
            "itemNames": tables.as_ref().map_or_else(|| json!({}), |tables| tables.names_on_screen(&self.values)),
            "shipSpecs": tables.as_ref().map_or(Value::Null, |tables| tables.specs_on_screen(&self.values)),
            "quantumUse": quantum_use,
            "hydrogenUse": hydrogen_use,
            "shipImages": ship_images,
            "shipImagesCleared": images_cleared,
            "shapeWanted": shape_wanted,
            "damagedSettings": self.damaged,
            "restored": self.restored,
            "windowsAvailable": windows["available"],
            "detachedTabs": windows["tabs"],
            "fullscreenWindows": windows["fullscreen"],
            "phoneAccess": phone_access,
            "social": social,
            "here": here,
            "scmdb": scmdb,
            "trade": trade,
            "streamDeck": stream_deck,
            "streamCard": stream_card,
            "gallery": gallery::OFFERED,
            "account": account,
            "update": update,
        })
        .to_string()
    }
}

impl App {
    fn live(&self) -> MutexGuard<'_, Live> {
        self.live.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Change the state, then let every window know.
    pub fn update<T>(&self, change: impl FnOnce(&mut Live) -> T) -> T {
        let result = change(&mut self.live());
        self.changed.notify_one();
        result
    }

    pub fn bump(&self, key: &'static str, headers: &HeaderMap) {
        let client = headers.get("x-client-id").and_then(|id| id.to_str().ok());
        let client = client.filter(|id| (1..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'));
        self.update(|live| {
            let (n, _) = live.revisions.get(key).cloned().unwrap_or_default();
            live.revisions.insert(key, (n + 1, client.map(str::to_owned)));
        });
    }

    fn message(&self) -> String {
        let no_windows = || json!({"available": false, "open": [], "moving": false, "off": false});
        // Each has a lock of its own: never taken while the state's is held.
        let mut hud_windows = self.hud_windows.get().map_or_else(no_windows, HudWindows::state);
        let (key, problem) = self.hud_key.state();
        hud_windows["toggleKey"] = key;
        hud_windows["toggleKeyProblem"] = problem.into();
        let windows = self.windows.get();
        let windows = json!({
            "available": windows.is_some(),
            "tabs": windows.map(Windows::open_tabs).unwrap_or_default(),
            "fullscreen": windows.map(Windows::fullscreen).unwrap_or_default(),
        });
        let (images, cleared) = self.ship_images.status();
        let images = (images, cleared, self.ship_images.wished());
        let (logbook, phone) = (self.logbook.status(), self.phone.state());
        let here = self.with_player(|_, values, _, _| (self.party.here(values), self.quantum.state(values), self.hydrogen.state(values)));
        let (deck, card) = (self.stream_deck.state(), self.stream_card.state());
        let mut scmdb = self.scmdb.state();
        scmdb["sync"] = self.scmdb_sync.state();
        let news = (self.party.state(), here, scmdb, self.uex.state(), deck, card, (self.account.state(), self.updates.state()));
        self.live().message(&self.tables, (windows, hud_windows), logbook, images, phone, news)
    }

    /// The passphrase to send (typed, else the game's) with where it comes from.
    pub fn passphrase(&self, branches: &[PathBuf]) -> Option<(String, Value)> {
        if let Some(typed) = settings::typed_passphrase(&self.folder) {
            return Some((typed, json!({"source": "typed", "branch": null})));
        }
        game::passphrase(branches).map(|(passphrase, branch)| (passphrase, json!({"source": "game", "branch": branch})))
    }

    fn prepare(&self) -> Prepared {
        let branches = game::branches(&game::folders(&self.folder));
        let schema = schema::load(&branches);
        let new_fields = schema::new_fields(&schema);
        Prepared { new_fields, schema, passphrase: self.passphrase(&branches).map(|(passphrase, _)| passphrase) }
    }

    fn open_connection(self: &Arc<Self>, live: &mut Live) {
        live.values.clear();
        live.frames = 0;
        live.game_actions = actions::none_listed();
        live.connection_number += 1;
        live.waiting = false;
        live.warn(format!("CONNECTING TO {}…", live.address));
        let (app, files, number) = (self.clone(), self.clone(), live.connection_number);
        // The task's first news waits for the caller's lock, so `connection` is set before it.
        live.connection = Some(tokio::spawn(telemetry::run(live.address.clone(), move || files.prepare(), move |news| {
            let app = app.clone();
            async move { app.receive(number, news) }
        })));
    }

    /// Connects once the game answers: from the app's start, and after a connection that ended by itself.
    /// CONNECT and DISCONNECT end the wait.
    fn wait_for_game(self: &Arc<Self>, live: &mut Live, first_look: Duration) {
        live.waiting = true;
        let (app, address, number) = (self.clone(), live.address.clone(), live.connection_number);
        tokio::spawn(async move {
            tokio::time::sleep(first_look).await;
            while app.still_waits(number, telemetry::answers(&address).await) {
                tokio::time::sleep(LOOK_EVERY).await;
            }
        });
    }

    /// One look at the game's port is done. False once the wait is over.
    fn still_waits(self: &Arc<Self>, number: u64, answers: bool) -> bool {
        let status = if self.keys.game_is_open() { NO_TELEMETRY_STATUS } else { NO_GAME_STATUS };
        let mut live = self.live();
        if !live.waiting || live.connection_number != number {
            return false;
        }
        if answers {
            self.open_connection(&mut live);
        } else {
            live.retries = 0;
            if live.status == status {
                return true;
            }
            // The game is gone, and so are its last values.
            live.values.clear();
            live.frames = 0;
            live.game_actions = actions::none_listed();
            live.warn(status);
        }
        drop(live);
        self.changed.notify_one();
        !answers
    }

    /// After a connection ended by itself: wait for the game again. A refused passphrase is sent again only when the
    /// game may be about to save the new one, a few times at most: too many wrong ones and it refuses them all.
    fn finish(self: &Arc<Self>, live: &mut Live, end: End) {
        live.connection = None;
        live.warn(end.status);
        say!("{}", live.status);
        let refused = end.refusal.is_some_and(|refusal| !refusal.passes());
        if (refused && !(1..MAX_RETRIES).contains(&live.retries)) || !telemetry::is_address(&live.address) {
            return;
        }
        if end.streamed && end.refusal.is_none() {
            live.status = "THE TELEMETRY STOPPED · RECONNECTING…".into();
        }
        // However long the game took to make its passphrase, it may still save it late.
        live.retries = if end.refusal == Some(Refusal::NotYet) { 1 } else { live.retries + 1 };
        self.wait_for_game(live, if live.retries > MAX_RETRIES { SLOW_RETRY } else { RETRY_AFTER });
    }

    pub fn main_window(&self) -> Option<WebviewWindow> {
        self.hud_windows.get().and_then(HudWindows::main_window)
    }

    /// The windows can open now: the main one, where it was. On the main thread.
    pub fn open_main_window(&self, app: AppHandle, url: String) -> Result<(), String> {
        let path = self.folder.join("windows.json");
        self.windows.get_or_init(|| Windows::new(TauriBackend(app), url, path, self.changed.clone())).open_main()
    }

    pub fn windows(&self) -> Option<&AppWindows> {
        self.windows.get()
    }

    /// Show the HUDs of last time and listen to their key. Not on the main thread.
    pub fn attach_huds(self: &Arc<Self>, windows: HudWindows) {
        let _ = self.hud_windows.set(windows);
        let app = self.clone();
        self.hud_key.start(move || {
            if let Some(windows) = app.hud_windows() {
                windows.toggle_off();
                app.changed.notify_one();
            }
        });
        if let Err(problem) = self.sync_huds() {
            say!("{problem}");
        }
        let app = self.clone();
        std::thread::spawn(move || {
            loop {
                std::thread::sleep(KEEP_HUDS_OVER_EVERY);
                if let Some(windows) = app.hud_windows() {
                    windows.keep_over(|| app.keys.find_game());
                }
            }
        });
    }

    pub fn hud_windows(&self) -> Option<&HudWindows> {
        self.hud_windows.get()
    }

    pub fn writing(&self) -> MutexGuard<'_, ()> {
        self.writing.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn ship(&self) -> Option<String> {
        self.live().ship.clone()
    }

    /// Where to send an action: the game is streaming now.
    pub fn streaming(&self) -> Option<String> {
        let live = self.live();
        (live.connection.is_some() && live.frames > 0).then(|| live.address.clone())
    }

    pub fn game_actions(&self) -> Value {
        self.live().game_actions.clone()
    }

    /// The sequence being played, as the windows see it.
    pub fn sequence(&self) -> Option<Value> {
        self.live().sequence.as_ref().map(Running::view)
    }

    pub fn update_sequence<T>(&self, change: impl FnOnce(&mut Option<Running>) -> T) -> T {
        self.update(|live| change(&mut live.sequence))
    }

    /// What Game.log says now.
    pub fn follow_log(&self, branch: Option<PathBuf>, missions: Value, injuries: Vec<Injury>) {
        self.update(|live| {
            live.branch = branch;
            live.missions = missions;
            rewards::mark_wanted(&mut live.missions, &live.preferences.wanted);
            live.injuries = injuries;
        });
    }

    /// What the player wants to craft, and the materials they have.
    pub fn craft_list(&self) -> crate::crafting::CraftList {
        self.live().preferences.craft_list.clone()
    }

    /// Those the player has on scmdb.net.
    pub fn imported_blueprints(&self) -> Vec<String> {
        self.live().preferences.imported.clone()
    }

    /// The names of the blueprints the player wants.
    pub fn wanted_blueprints(&self) -> Vec<String> {
        self.live().preferences.wanted.clone()
    }

    /// The branch whose Game.log is followed.
    pub fn followed_branch(&self) -> Option<PathBuf> {
        self.live().branch.clone()
    }

    /// What the followed branch's files say, once read.
    pub fn branch_tables(&self) -> Option<Arc<Tables>> {
        let branch = self.followed_branch()?;
        self.tables.get(&branch)
    }

    /// For the party's card: the player's name in the game, the values (none while the game sends nothing), what
    /// Game.log says of the missions, and the ship's name.
    pub fn with_player<T>(&self, read: impl FnOnce(Option<&str>, &Values, &Value, Option<String>) -> T) -> T {
        let live = self.live();
        let none = Values::new();
        let values = if live.connection.is_some() { &live.values } else { &none };
        let class = values.get("vehicle.state.class_name").and_then(Value::as_str);
        let ship = class.and_then(|class| self.tables.get(live.branch.as_ref()?)?.name(class)?["name"].as_str().map(str::to_owned));
        read(live.player.as_deref(), values, &live.missions, ship)
    }

    /// Where the player is, outermost first; empty while the game does not say it.
    pub fn place(&self) -> Vec<String> {
        let here = self.with_player(|_, values, _, _| self.party.here(values));
        here["place"].as_array().into_iter().flatten().filter_map(|step| step.as_str().map(str::to_owned)).collect()
    }

    /// For the card in a stream: only the values it shows, and what the game's files say of the ship.
    pub fn stream_card_view(&self) -> Value {
        let (images, cleared) = self.ship_images.status();
        let live = self.live();
        let connected = live.connection.is_some() && live.good;
        let none = Values::new();
        let (values, news) = self.stream_card.view(if connected { &live.values } else { &none }, &live.missions);
        let tables = live.branch.as_ref().filter(|_| !values.is_empty()).and_then(|branch| self.tables.get(branch));
        json!({
            "live": connected,
            "itemNames": tables.as_ref().map_or_else(|| json!({}), |tables| tables.names_on_screen(&values)),
            "shipSpecs": tables.as_ref().map_or(Value::Null, |tables| tables.specs_on_screen(&values)),
            "values": values,
            "news": news,
            "shipImages": images,
            "shipImagesCleared": cleared,
            "appTheme": live.preferences.theme,
        })
    }

    /// For the Stream Deck: how many times the cockpit changed, then the values asked for (none while the game sends
    /// nothing) and the sequence being played.
    pub fn deck_view(&self, fields: &[String]) -> (u64, Value) {
        let live = self.live();
        let connected = live.connection.is_some() && live.frames > 0 && live.good;
        let found = fields.iter().filter(|_| connected).filter_map(|field| Some((field.clone(), live.values.get(field)?.clone())));
        let values: Values = found.collect();
        let running = live.sequence.as_ref().map(Running::view);
        let revision = live.revisions.get("controls").map_or(0, |(n, _)| *n);
        (revision, json!({"type": "readings", "connected": connected, "values": values, "running": running}))
    }

    /// Marked at each change of the state.
    pub fn states(&self) -> watch::Receiver<Arc<str>> {
        self.state.subscribe()
    }

    /// Those not cleared, as in the state.
    pub fn injuries(&self) -> Value {
        let live = self.live();
        injuries::view(&live.injuries, &live.injuries_cleared)
    }

    pub fn use_profile(&self, name: &str) {
        self.update(|live| live.profile = name.into());
    }

    /// What the window of a TITLE needs beside it.
    pub fn title_view(&self) -> Value {
        let (ship_images, images_cleared) = self.ship_images.status();
        let live = self.live();
        json!({
            "titles": live.preferences.titles, "appTheme": live.preferences.theme, "animations": live.preferences.animations,
            "sound": live.preferences.alert_sounds, "shipImages": ship_images, "shipImagesCleared": images_cleared,
        })
    }

    pub fn huds(&self) -> MutexGuard<'_, Value> {
        self.huds.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Save a changed copy of the HUDs.
    pub fn change_huds(&self, change: impl FnOnce(&Value) -> Result<Value, Failure>) -> Result<(), Failure> {
        let mut huds = self.huds();
        let changed = change(&huds)?;
        huds::save(&self.folder, &changed)?;
        *huds = changed;
        Ok(())
    }

    pub fn sync_huds(&self) -> Result<(), String> {
        let shown = huds::shown(&self.huds());
        let result = self.hud_windows.get().map_or(Ok(()), |windows| windows.sync(&shown));
        self.changed.notify_one();
        result
    }

    /// MOVE HUDS; turning it off keeps where they were left. Not on the main thread.
    pub fn move_huds(&self, on: bool) -> Result<(), Failure> {
        let places = self.hud_windows.get().map(|windows| windows.set_moving(on)).unwrap_or_default();
        self.changed.notify_one();
        if places.is_empty() {
            return Ok(());
        }
        self.change_huds(|huds| {
            Ok(places.iter().fold(huds.clone(), |huds, (id, place)| huds::with_place(&huds, id, *place).unwrap_or(huds)))
        })
    }

    /// What a bug report needs to know about the app now: never a telemetry value, the passphrase, a phone's
    /// name or the player's layouts (diagnostics.rs takes out the rest).
    pub fn diagnostic(&self, mut game: Value) -> Value {
        let (phone, windows, huds) = (self.phone.state(), self.windows.get(), self.huds()["huds"].as_array().map(Vec::len));
        let detached = windows.map(Windows::open_tabs).unwrap_or_default();
        let fullscreen = windows.map(Windows::fullscreen).unwrap_or_default();
        let shown = self.hud_windows.get().map(|windows| windows.state()["open"].take());
        let (ship_images, _) = self.ship_images.status();
        let data = self.tables.summary();
        let live = self.live();
        if !game.is_object() {
            game = json!({});
        }
        game["followedLog"] = json!(live.branch.as_ref().map(|branch| branch.join("Game.log")));
        game["missions"] = json!(live.missions["missions"].as_array().map(Vec::len));
        game["data"] = data.into();
        json!({
            "app": {"version": app_log::version(), "update": self.updates.state()},
            "connection": {
                "address": live.address,
                "active": live.connection.is_some(),
                "status": live.status,
                "frames": live.frames,
                "log": live.log.is_active(),
            },
            // The names of the values the game sends now, not what they hold.
            "telemetryFields": live.values.keys().collect::<std::collections::BTreeSet<_>>(),
            "telemetrySchema": live.schema_state(),
            "game": game,
            "settings": {
                "appTheme": live.preferences.theme,
                "textSize": live.preferences.text_size,
                "mapStyle": live.preferences.map_style,
                "dashboardStyle": live.preferences.dashboard_style,
                "animations": live.preferences.animations,
                "shipImages": ship_images,
                "dashboardAutoSwitch": live.preferences.dashboard_auto,
                "cockpitAutoSwitch": live.preferences.cockpit_auto,
                "detachedTabs": detached,
                "fullscreenWindows": fullscreen,
                "huds": huds,
                "hudsShown": shown,
                "damaged": live.damaged,
            },
            "phone": phone,
        })
    }

    #[cfg(test)]
    pub fn receive_values(&self, values: Value) {
        self.update(|live| live.values = values.as_object().cloned().unwrap_or_default());
    }

    #[cfg(test)]
    pub fn pretend_connected(&self) {
        self.update(|live| (live.connection, live.frames, live.good) = (Some(tokio::spawn(async {})), 1, true));
    }

    fn connect(self: &Arc<Self>, address: &str) {
        let address = address.trim().to_owned();
        self.update(|live| {
            if address.is_empty() {
                return live.warn("ENTER A HOST:PORT ADDRESS");
            }
            if live.connection.is_some() {
                return live.warn("A CONNECTION IS ALREADY ACTIVE");
            }
            live.address = address;
            live.retries = 0;
            self.open_connection(live);
        });
    }

    fn disconnect(&self) {
        self.update(|live| {
            if let Some(task) = live.connection.take() {
                task.abort();
            }
            live.connection_number += 1;
            live.waiting = false;
            live.warn("DISCONNECTED");
        });
    }

    fn receive(self: &Arc<Self>, number: u64, news: News) {
        if matches!(news, News::Connected) {
            let app = self.clone();
            tokio::spawn(async move {
                tokio::time::sleep(NO_FRAMES_AFTER).await;
                let waiting = |live: &Live| live.connection_number == number && live.connection.is_some() && live.frames == 0;
                if waiting(&app.live()) {
                    app.update(|live| live.warn(NO_FRAMES_STATUS));
                }
            });
        }
        if let News::Frame(values) = &news
            && self.live().connection_number == number
        {
            self.logbook.follow_balance(values.get("actor.state.uec_balance"));
            self.quantum.follow(values, Instant::now());
            self.hydrogen.follow(values, Instant::now());
        }
        self.update(|live| {
            if live.connection_number != number {
                return;
            }
            match news {
                News::Connected => {
                    live.status = "SERVER CONNECTED · WAITING FOR FRAMES".into();
                    live.good = true;
                }
                News::Schema { source, new_fields } => {
                    say!("Telemetry decoded with the {source} schema.");
                    live.schema = Some((source, new_fields));
                }
                News::Player(name) => live.player = name,
                // Before the first frame, the status already says that none came.
                News::Quiet if live.frames == 0 => {}
                News::Quiet => live.warn(QUIET_STATUS),
                News::Frame(mut values) => {
                    missions::keep_tracked_contract(&live.values, &mut values);
                    self.follow_ship(live, &values);
                    live.log.record(&values);
                    // Not on the first frame: its events may be older than the injuries.
                    if !live.values.is_empty() && injuries::new_body(&live.values, &values) {
                        live.injuries_cleared = injuries::all_cleared();
                    }
                    live.values = values;
                    live.frames += 1;
                    if live.frames == 1 {
                        tokio::spawn(press::list_actions(self.clone()));
                    }
                    live.retries = 0;
                    live.status = "LIVE TELEMETRY".into();
                    live.good = true;
                }
                News::Finished(end) => self.finish(live, end),
            }
        });
    }

    /// Another ship may have a cockpit profile of its own.
    fn follow_ship(&self, live: &mut Live, values: &Values) {
        let ship = values.get("vehicle.state.class_name").and_then(Value::as_str).and_then(cockpit::ship_key);
        let Some(ship) = ship.filter(|ship| live.ship.as_ref() != Some(ship)) else { return };
        let profile = cockpit::active_profile(&self.folder, &ship);
        live.ship = Some(ship);
        if live.profile != profile {
            live.profile = profile;
            let (n, _) = live.revisions.get("controls").cloned().unwrap_or_default();
            live.revisions.insert("controls", (n + 1, None));
        }
    }

    /// One text for every window; a window that lags gets only the latest.
    pub async fn publish(self: Arc<Self>) {
        loop {
            self.changed.notified().await;
            let text = self.message();
            self.state.send_replace(text.into());
            tokio::time::sleep(STATE_INTERVAL).await;
        }
    }
}

/// A request's JSON; anything else is answered the way the interface reads errors.
pub struct Body(pub Value);

impl<S: Send + Sync> FromRequest<S> for Body {
    type Rejection = Response;

    async fn from_request(request: Request, state: &S) -> Result<Self, Response> {
        let body = Json::<Value>::from_request(request, state).await;
        body.map(|Json(body)| Self(body)).map_err(|problem| match problem.status() {
            StatusCode::PAYLOAD_TOO_LARGE => error(StatusCode::PAYLOAD_TOO_LARGE, "This is too big."),
            _ => error(StatusCode::BAD_REQUEST, "Invalid JSON body."),
        })
    }
}

// --- answers ----------------------------------------------------------------------------------

pub fn error(status: StatusCode, text: impl Into<String>) -> Response {
    (status, Json(json!({"error": text.into()}))).into_response()
}

/// Why a request was refused: `?` on a check's text answers 400.
#[derive(Debug)]
pub struct Failure(pub StatusCode, pub String);

impl Failure {
    /// Not the request's fault: a file or a window that did not work.
    pub fn broken(what: &str, problem: impl std::fmt::Display) -> Self {
        Self(StatusCode::INTERNAL_SERVER_ERROR, format!("{what}: {problem}"))
    }
}

impl From<String> for Failure {
    fn from(text: String) -> Self {
        Self(StatusCode::BAD_REQUEST, text)
    }
}

impl From<&str> for Failure {
    fn from(text: &str) -> Self {
        text.to_owned().into()
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        error(self.0, self.1)
    }
}

pub fn read_error(text: String) -> Response {
    error(StatusCode::INTERNAL_SERVER_ERROR, text)
}

type Refused = Option<(StatusCode, &'static str)>;

fn text(headers: &HeaderMap, name: header::HeaderName) -> Option<&str> {
    headers.get(name).and_then(|value| value.to_str().ok())
}

/// The host asked for, without its port.
pub fn host_name(headers: &HeaderMap) -> Option<&str> {
    text(headers, header::HOST).map(|host| host.rsplit_once(':').map_or(host, |(name, _)| name))
}

/// DNS rebinding: the PC's windows only use our own loopback name.
fn refusal(method: &Method, headers: &HeaderMap) -> Refused {
    if !matches!(host_name(headers), Some("127.0.0.1" | "localhost")) {
        return Some((StatusCode::MISDIRECTED_REQUEST, "Unknown host."));
    }
    foreign(method, headers)
}

/// Requests made by other web pages: their Origin is a different site.
pub fn foreign(method: &Method, headers: &HeaderMap) -> Refused {
    let text = |name| text(headers, name);
    let host = text(header::HOST).unwrap_or_default();
    if headers.contains_key(header::ORIGIN) && text(header::ORIGIN) != Some(&format!("http://{host}")) {
        return Some((StatusCode::FORBIDDEN, "Cross-origin requests are not allowed."));
    }
    let kind = text(header::CONTENT_TYPE).and_then(|kind| kind.split(';').next()).map(str::trim);
    // None can be sent by another site's form: its browser asks first.
    if *method == Method::POST && !matches!(kind, Some("application/json" | "application/zip" | "application/octet-stream")) {
        return Some((StatusCode::UNSUPPORTED_MEDIA_TYPE, "Expected a JSON request body."));
    }
    None
}

async fn guard(request: Request, next: Next) -> Response {
    match refusal(request.method(), request.headers()) {
        Some((status, text)) => error(status, text),
        None => next.run(request).await,
    }
}

pub async fn file(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    if path.starts_with("api/") {
        return error(StatusCode::NOT_FOUND, "Unknown address.");
    }
    let has_extension = path.rsplit('/').next().is_some_and(|name| name.contains('.'));
    let name = if has_extension { path } else { "index.html" };
    match Interface::get(name) {
        Some(found) => {
            let kind = mime_guess::from_path(name).first_or_octet_stream();
            let mut answer = ([(header::CONTENT_TYPE, kind.as_ref())], found.data).into_response();
            if name == "index.html" {
                // It names the files of this version: a browser that kept it (Safari) must ask again.
                answer.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            } else if name.starts_with("assets/") {
                // Named after what they hold: another version has other names.
                answer.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=31536000, immutable"));
            }
            answer
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn get_layout(State(app): State<Shared>) -> Response {
    settings::load_layout(&app.folder).map_or_else(read_error, |layout| Json(json!({"layout": layout})).into_response())
}

async fn save_layout(State(app): State<Shared>, Body(body): Body) -> Response {
    let layout = match settings::validate_layout(&body["layout"]) {
        Ok(layout) => layout,
        Err(text) => return error(StatusCode::BAD_REQUEST, text),
    };
    match settings::write(&settings::layout_path(&app.folder), &layout) {
        Ok(()) => Json(json!({"layout": layout})).into_response(),
        Err(problem) => read_error(format!("Could not save layout: {problem}")),
    }
}

fn view(query: &HashMap<String, String>) -> Option<View> {
    View::named(query.get("view").map_or("ship", String::as_str))
}

/// The phone, and a page of an older version, do not say it: the layouts everybody has.
fn style(query: &HashMap<String, String>) -> Option<Style> {
    Style::named(query.get("style").map_or("original", String::as_str))
}

pub async fn get_grid(State(app): State<Shared>, Query(query): Query<HashMap<String, String>>) -> Response {
    let Some((view, style)) = view(&query).zip(style(&query)) else {
        return error(StatusCode::BAD_REQUEST, "Unknown dashboard view.");
    };
    settings::load_grid(&app.folder, view, style).map_or_else(read_error, |layout| Json(layout).into_response())
}

/// `?view=ship|foot`, `&style=original|bridge`, and `&mine=1` for the player's own preset (SAVE AS MINE).
async fn save_grid(
    State(app): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    headers: HeaderMap,
    Body(body): Body,
) -> Response {
    let Some((view, style)) = view(&query).zip(style(&query)) else {
        return error(StatusCode::BAD_REQUEST, "Unknown dashboard view.");
    };
    let (fit, mine) = (body["fit"] == true, query.contains_key("mine"));
    let grid = match settings::validate_grid(&body["grid"], view) {
        Ok(grid) => grid,
        Err(text) => return error(StatusCode::BAD_REQUEST, text),
    };
    if let Err(problem) = settings::save_grid(&app.folder, view, style, &grid, fit, mine) {
        return read_error(format!("Could not save grid: {problem}"));
    }
    app.bump("grid", &headers);
    Json(json!({"grid": grid, "fit": fit})).into_response()
}

/// `?view=ship|foot`: the layout on screen, in a file to share. The page reads such a file itself (IMPORT), then saves
/// it like any other change.
async fn export_grid(
    State(app): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    Body(body): Body,
) -> Result<Json<Value>, Failure> {
    let view = view(&query).ok_or("Unknown dashboard view.")?;
    let pack = settings::pack_grid(view, &body["grid"], body["fit"] == true)?;
    let name = if view == View::Foot { "dashboard on foot" } else { "dashboard ship" };
    Ok(Json(json!({"file": packs::export(&app, "dashboards", name, &pack)?})))
}

async fn show_grid_file(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    packs::show(&app, "dashboards", "Export a layout first.")
}

/// OK on the NEW TELEMETRY notice.
async fn see_new_fields(State(app): State<Shared>) -> Response {
    let seen = app.live().schema.as_ref().map(|(_, fields)| fields.clone()).unwrap_or_default();
    if let Err(problem) = settings::write(&settings::seen_fields_path(&app.folder), &json!({"seen": seen})) {
        return read_error(format!("Could not save the setting: {problem}"));
    }
    app.update(|live| live.seen_fields.clone_from(&seen));
    Json(json!({"seen": seen})).into_response()
}

pub async fn websocket(State(app): State<Shared>, phone: FromPhone, upgrade: WebSocketUpgrade) -> Response {
    upgrade.max_message_size(MAX_COMMAND).on_upgrade(async move |socket| match phone {
        None => serve_socket(&app, socket, command).await,
        // Connecting, logging and settings stay on the PC.
        Some(Extension(phone)) => {
            let refuse: Command = |_, _| Err("Not available from the phone.");
            app.phone.with_socket(&phone, serve_socket(&app, socket, refuse)).await;
        }
    })
}

type Command = fn(&Shared, &str) -> Result<(), &'static str>;

async fn serve_socket(app: &Shared, socket: WebSocket, command: Command) {
    static FIRST: Once = Once::new();
    FIRST.call_once(|| say!("The interface is connected."));
    let (mut output, mut input) = socket.split();
    let mut states = app.state.subscribe();
    states.mark_unchanged();
    let first = app.message();
    if output.send(Message::Text(first.into())).await.is_err() {
        return;
    }
    let mut ping = tokio::time::interval(PING_INTERVAL);
    loop {
        let message = tokio::select! {
            changed = states.changed() => {
                if changed.is_err() {
                    return;
                }
                let text = states.borrow_and_update().clone();
                Message::Text(text.as_ref().into())
            }
            _ = ping.tick() => Message::Ping(Default::default()),
            received = input.next() => match received {
                Some(Ok(Message::Text(text))) => match command(app, &text) {
                    Ok(()) => continue,
                    Err(text) => Message::Text(json!({"type": "error", "message": text}).to_string().into()),
                },
                Some(Ok(Message::Close(_)) | Err(_)) | None => return,
                Some(Ok(_)) => continue,
            },
        };
        if output.send(message).await.is_err() {
            return;
        }
    }
}

fn command(app: &Shared, text: &str) -> Result<(), &'static str> {
    let command: Value = serde_json::from_str(text).map_err(|_| "Invalid command JSON.")?;
    match command["command"].as_str() {
        Some("connect") => app.connect(command["address"].as_str().unwrap_or_default()),
        Some("disconnect") => app.disconnect(),
        Some("start_log") => app.update(|live| live.log.start(&app.folder)),
        Some("stop_log") => app.update(|live| live.log.stop()),
        _ => return Err("Unknown command."),
    }
    Ok(())
}

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/ws", get(websocket))
        .route("/api/layout", get(get_layout).post(save_layout))
        .route("/api/grid", get(get_grid).post(save_grid))
        .route("/api/grid/export", post(export_grid))
        .route("/api/grid/show", post(show_grid_file))
        .merge(preferences::routes())
        .merge(crate::autostart::routes())
        .merge(sounds::routes())
        .route("/api/telemetry-schema/seen", post(see_new_fields))
        .merge(cockpit::routes())
        .merge(press::routes())
        .merge(keybinds::routes())
        .merge(packs::routes())
        .merge(huds::routes())
        .merge(crate::dashboards::routes())
        .merge(crate::themes::routes())
        .merge(crate::titles::routes())
        .merge(windows::routes())
        .merge(injuries::routes())
        .merge(logbook::routes())
        .merge(runs::routes())
        .merge(rewards::routes())
        .merge(game_tables::routes())
        .merge(crate::crafting::routes())
        .merge(ship_images::routes())
        .merge(phone::pc_routes())
        .merge(diagnostics::routes())
        .merge(backup::routes())
        .merge(feedback::routes())
        .merge(party::routes())
        .merge(worlds::routes())
        .merge(scmdb::routes())
        .merge(scmdb_sync::routes())
        .merge(uex::routes())
        .merge(account::routes())
        .merge(gallery::routes())
        .merge(stream_deck::routes())
        .merge(stream_card::routes())
        .merge(updates::routes())
        .fallback(file)
        .layer(middleware::from_fn(guard))
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .with_state(app)
}

/// The app's state, from its settings; not connected.
pub fn app(address: String, folder: PathBuf, keys: Sender) -> Shared {
    let changed = Arc::new(Notify::new());
    // First: the rest reads the files.
    let restored = backup::apply(&folder);
    let mut damaged = settings::check(&folder);
    let (huds, all) = huds::load(&folder);
    if !all {
        damaged.push(json!({"what": "HUDS", "how": "part"}));
    }
    let account = Arc::new(Account::load(&folder, changed.clone()));
    Arc::new(App {
        live: Mutex::new(Live {
            values: Values::new(),
            status: "DISCONNECTED".into(),
            good: false,
            frames: 0,
            address,
            schema: None,
            seen_fields: settings::seen_fields(&folder),
            retries: 0,
            waiting: false,
            preferences: Preferences::load(&folder),
            log: LogWriter::default(),
            ship: None,
            profile: cockpit::DEFAULT_PROFILE.into(),
            sequence: None,
            game_actions: actions::none_listed(),
            missions: missions::none(),
            branch: None,
            injuries: Vec::new(),
            injuries_cleared: Cleared::new(),
            player: None,
            damaged,
            restored,
            connection: None,
            connection_number: 0,
            revisions: HashMap::new(),
        }),
        logbook: Logbook::load(folder.join("logbook.json"), changed.clone()),
        tables: GameTables::new(folder.clone(), changed.clone()),
        ship_images: ShipImages::new(&folder),
        worlds: Worlds::default(),
        phone: PhoneAccess::load(&folder, changed.clone()),
        party: Party::load(&folder, changed.clone()),
        scmdb: Scmdb::load(&folder, changed.clone()),
        scmdb_sync: ScmdbSync::load(&folder, changed.clone()),
        uex: Uex::load(&folder, changed.clone()),
        gallery: Gallery::load(&folder, account.clone()),
        account,
        quantum: QuantumUse::load(&folder),
        hydrogen: HydrogenUse::load(&folder),
        stream_deck: StreamDeck::load(&folder, changed.clone()),
        stream_card: StreamCard::load(&folder, changed.clone()),
        updates: Arc::new(Updates::load(&folder, changed.clone())),
        game_moved: AtomicBool::new(false),
        start_again: AtomicBool::new(false),
        changed,
        state: watch::Sender::new("".into()),
        keys: Arc::new(keys),
        huds: Mutex::new(huds),
        hud_windows: OnceLock::new(),
        hud_key: HudKey::load(&folder),
        windows: OnceLock::new(),
        writing: Mutex::new(()),
        exports: Mutex::default(),
        folder,
    })
}

/// Starts the server on a free loopback port and returns its address.
pub async fn start(address: String, folder: PathBuf) -> io::Result<(String, Shared)> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let url = format!("http://{}/", listener.local_addr()?);
    let app = app(address, folder, Sender::new());
    tokio::spawn(app.clone().publish());
    game_log::start(&app);
    app.updates.start();
    app.update(|live| app.wait_for_game(live, Duration::ZERO));
    let routes = router(app.clone());
    tokio::spawn(async move { axum::serve(listener, routes).await });
    phone::start(&app).await;
    tokio::spawn(scmdb::run(app.clone()));
    tokio::spawn(scmdb_sync::run(app.clone()));
    tokio::spawn(stream_deck::run(app.clone()));
    tokio::spawn(stream_card::run(app.clone()));
    Ok((url, app))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn a_browser_keeps_the_files_of_a_version_but_not_the_page() {
        let kept = async |path: &str| file(path.parse().unwrap()).await.headers().get(header::CACHE_CONTROL).map(|value| value.to_str().unwrap().to_owned());
        assert_eq!(kept("/").await.as_deref(), Some("no-cache"));
        let script = Interface::iter().find(|name| name.starts_with("assets/") && name.ends_with(".js")).expect("the interface is built");
        assert!(kept(&format!("/{script}")).await.unwrap().contains("immutable"));
        let clip = Interface::iter().find(|name| name.starts_with("titles/")).unwrap();
        assert_eq!(kept(&format!("/{clip}")).await, None, "its name stays when it changes");
    }

    #[test]
    fn only_our_own_pages_are_answered() {
        let check = |method: Method, pairs: &[(&'static str, &'static str)]| {
            let headers = pairs.iter().map(|(name, value)| (name.parse().unwrap(), value.parse().unwrap())).collect();
            refusal(&method, &headers).map(|(status, _)| status.as_u16())
        };
        let host = ("host", "127.0.0.1:5000");
        assert_eq!(check(Method::GET, &[host]), None);
        assert_eq!(check(Method::GET, &[host, ("origin", "http://127.0.0.1:5000")]), None);
        assert_eq!(check(Method::GET, &[]), Some(421));
        assert_eq!(check(Method::GET, &[("host", "example.com")]), Some(421));
        assert_eq!(check(Method::GET, &[host, ("origin", "http://example.com")]), Some(403));
        assert_eq!(check(Method::POST, &[host, ("content-type", "text/plain")]), Some(415));
        assert_eq!(check(Method::POST, &[host]), Some(415));
        // The page's own: settings, a backup, a ship's shape.
        for kind in ["application/json; charset=utf-8", "application/zip", "application/octet-stream"] {
            assert_eq!(check(Method::POST, &[host, ("content-type", kind)]), None, "{kind}");
            assert_eq!(check(Method::POST, &[host, ("content-type", kind), ("origin", "http://example.com")]), Some(403), "{kind}");
        }
    }

    #[tokio::test]
    async fn the_players_name_is_for_their_party_only() {
        let folder = settings::test_folder();
        let app = app(String::new(), folder.clone(), Sender::new());
        app.receive(0, News::Player(Some("Kestrel".into())));
        assert_eq!(app.with_player(|name, _, _, _| name.map(str::to_owned)).as_deref(), Some("Kestrel"));
        assert!(!app.message().contains("Kestrel") && !app.diagnostic(Value::Null).to_string().contains("Kestrel"));
        let _ = std::fs::remove_dir_all(folder);
    }

    /// Nothing here may let a connection's task run: it would read the player's own game files.
    #[tokio::test]
    async fn the_app_connects_once_the_game_answers() {
        let folder = settings::test_folder();
        let keys = Sender::with(Box::new(Arc::new(crate::keys::tests::Fake::default())));
        let app = app("127.0.0.1:1".into(), folder.clone(), keys);
        let state = || serde_json::from_str::<Value>(&app.message()).unwrap();
        app.update(|live| {
            live.values.insert("vehicle.state.class_name".into(), "TEST_Hauler".into());
            app.wait_for_game(live, Duration::from_secs(600));
        });
        let number = app.live().connection_number;

        assert!(app.still_waits(number, false), "no game yet");
        assert_eq!((&state()["waitingForGame"], &state()["values"]), (&json!(true), &json!({})));
        assert_eq!(state()["statusText"], NO_TELEMETRY_STATUS, "the made-up game has a window");

        assert!(!app.still_waits(number, true), "it answers: the wait is over");
        assert_eq!((&state()["waitingForGame"], &state()["connectionActive"]), (&json!(false), &json!(true)));

        app.disconnect();
        assert!(!app.still_waits(number, true) && !app.still_waits(number + 2, true), "DISCONNECT holds");
        assert_eq!((&state()["statusText"], &state()["connectionActive"]), (&json!("DISCONNECTED"), &json!(false)));
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn a_refused_passphrase_is_not_sent_again_and_again() {
        let folder = settings::test_folder();
        let app = app("127.0.0.1:1".into(), folder.clone(), Sender::with(Box::new(Arc::new(crate::keys::tests::Fake::default()))));
        // What the app does after an end: whether it waits for the game again.
        let waits = |refusal: Option<Refusal>, streamed: bool| {
            app.update(|live| {
                live.waiting = false;
                app.finish(live, End { status: "OVER".into(), refusal, passphrase_sent: true, streamed });
                live.waiting
            })
        };
        assert!(!waits(Some(Refusal::Wrong), false) && !waits(Some(Refusal::Missing), false));
        assert!(waits(None, false), "the game closed, or did not answer");

        // REGENERATE: the stream stops, then the game may save its new passphrase late.
        app.update(|live| live.retries = 0);
        assert!(waits(None, true));
        let sent = (0..20).take_while(|_| waits(Some(Refusal::Wrong), false)).count();
        assert_eq!(sent as u32, MAX_RETRIES - 1);

        for _ in 0..20 {
            assert!(waits(Some(Refusal::NotYet), false), "the game is still loading");
        }
        assert!(waits(Some(Refusal::Missing), false));

        app.update(|live| (live.address, live.retries) = ("not an address".into(), 0));
        assert!(!waits(None, false));
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn a_game_that_sends_nothing_more_is_not_live() {
        let folder = settings::test_folder();
        let app = app(String::new(), folder.clone(), Sender::new());
        let status = || {
            let state = serde_json::from_str::<Value>(&app.message()).unwrap();
            (state["statusText"].as_str().unwrap().to_owned(), state["statusTone"] == "good")
        };
        let speed = || app.deck_view(&["vehicle.state.flight.speed".into()]).1["values"].clone();
        app.update(|live| live.connection = Some(tokio::spawn(async {})));
        app.receive(0, News::Quiet);
        assert_eq!(status().0, "DISCONNECTED", "no frame came yet: another status says it");

        let frame = || News::Frame(json!({"vehicle.state.flight.speed": 120.0}).as_object().unwrap().clone());
        app.receive(0, frame());
        assert_eq!((status(), speed()), (("LIVE TELEMETRY".into(), true), json!({"vehicle.state.flight.speed": 120.0})));
        app.receive(0, News::Quiet);
        assert_eq!((status(), speed()), ((QUIET_STATUS.into(), false), json!({})));
        assert!(app.streaming().is_some(), "a press still reaches the game");
        app.receive(0, frame());
        assert!(status().1, "it goes on");
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn the_map_says_where_the_player_is_whatever_they_share() {
        let folder = settings::test_folder();
        settings::write(&folder.join("social.json"), &json!({"place": false})).unwrap();
        let app = app(String::new(), folder.clone(), Sender::new());
        let here = || serde_json::from_str::<Value>(&app.message()).unwrap()["here"].clone();
        assert_eq!(here(), json!({"place": [], "pos": null, "jump": null}));
        app.pretend_connected();
        app.receive(0, News::Player(Some("Kestrel".into())));
        app.receive_values(json!({
            "game.state": "GAME_STATE_IN_GAME",
            "actor.state.location.hierarchy.0.display_name": "Stanton",
            "actor.state.location.hierarchy.1.display_name": "Hurston",
        }));
        assert_eq!(here(), json!({"place": ["Stanton", "Hurston"], "pos": null, "jump": null}));
        assert!(!app.message().contains("Kestrel"));
        let _ = std::fs::remove_dir_all(folder);
    }

    #[tokio::test]
    async fn a_new_body_clears_the_injuries() {
        let folder = settings::test_folder();
        let app = app(String::new(), folder.clone(), Sender::new());
        let mut tracker = injuries::InjuryTracker::default();
        tracker.notification("Severe Injury Detected - Head - Tier 1", Some("2020-01-01T10:00:00.000Z"));
        app.follow_log(None, missions::none(), tracker.snapshot());
        app.update(|live| live.frames = 1); // else it asks the game for its actions
        let shown = || serde_json::from_str::<Value>(&app.message()).unwrap()["injuries"].as_array().unwrap().len();
        let frame = |names: &[&str]| {
            let events = names.iter().enumerate();
            let values = events.map(|(n, name)| (format!("events.events.{n}.type"), json!(format!("GAME_EVENT_TYPE_ACTOR_{name}"))));
            app.receive(0, News::Frame(values.collect()));
        };
        frame(&["DEAD"]);
        assert_eq!(shown(), 1, "the first frame's events may be older than the injury");
        frame(&["DEAD", "RESPAWN"]);
        assert_eq!(shown(), 0);

        // Nothing to name: the game's files are not read.
        app.follow_log(Some(folder.join("LIVE")), missions::none(), Vec::new());
        app.message();
        assert!(!app.tables.asked());
        app.update(|live| live.values.insert("vehicle.state.class_name".into(), "TEST_Hauler".into()));
        app.message();
        assert!(app.tables.asked());
        let _ = std::fs::remove_dir_all(folder);
    }
}
