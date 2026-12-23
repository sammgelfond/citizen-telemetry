//! SOCIAL: a party by code. The members' cards go through our relay (`party/`, a Cloudflare Worker), which keeps
//! nothing. Outside a party nothing is sent; alone in one, only the name; with others, only what WHAT I SHARE says.
//!
//! The names stay between the party's members: never in the state message (a phone gets it), the log or a bug report.
//! The windows only learn there that something changed, and ask `/api/social`, which a phone cannot: it only gets
//! `/api/social/dots`, where the others are, without any name.

use std::{
    collections::BTreeMap,
    env,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard, OnceLock},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::State,
    http::{HeaderValue, StatusCode, header},
    routing::{get, post},
};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::{
    net::TcpStream,
    sync::{Notify, mpsc, oneshot},
    time::{Instant, sleep, timeout},
};
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async_with_config,
    tungstenite::{Error, Message, client::IntoClientRequest, protocol::WebSocketConfig},
};

use crate::{
    app_log::say,
    clipboard,
    frame::Values,
    http_get,
    injuries::BODY_PARTS,
    logbook::plain_title,
    missions,
    server::{Body, Failure, Shared},
    settings,
};

// Beside the others: a test of phone.rs reads every file of this folder.
#[path = "party_news.rs"]
mod news;

use news::{Kind, News};

/// Where the relay is, so it can move without an update; the address below when GitHub does not answer.
const SERVER_FILE: &str = "https://raw.githubusercontent.com/sammgelfond/citizen-telemetry/main/party/server.json";
const SERVER: &str = "wss://party.citizen-telemetry.workers.dev";
/// Tests and tools only: a relay on this PC (`ws://127.0.0.1:PORT`), never anything else.
const TEST_SERVER: &str = "CT_PARTY_API";

const CHOICES: &str = "social.json";
/// The same characters, length and limits as the relay's (`party/src`; a test checks them).
const LETTERS: &[u8; 31] = b"23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH: usize = 10;
const ASK_PAUSE_EVERY: Duration = Duration::from_secs(600);
const MAX_NAME: usize = 24;
const MAX_TEXT: usize = 120;
const MAX_PLACES: usize = 6;
const MAX_FACES: usize = 8;
/// Before a place's name: around it, as far as we know. The map reads it too (partyMap.ts).
pub const NEAR: &str = "Near ";
const MAX_MEMBERS: usize = 16;
const MAX_TEAMS: usize = 8;
const MAX_TEAM_NAME: usize = 16;
/// Members the relay remembers, those cut off included.
const MAX_KNOWN: usize = 32;
/// Changes of the teams waiting to be sent.
const MAX_WAITING: usize = 16;

/// A card is looked at this often, and sent when it changed.
const LOOK_EVERY: Duration = Duration::from_secs(2);
/// Sent again even without a change: the relay forgets who says nothing.
const SEND_AT_LEAST: Duration = Duration::from_secs(30);
const PING_EVERY: Duration = Duration::from_secs(25);
/// The relay answers every ping: past this, the connection is dead.
const SILENT: Duration = Duration::from_secs(70);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const SEND_TIMEOUT: Duration = Duration::from_secs(10);
const FIRST_WAIT: Duration = Duration::from_secs(2);
const LONGEST_WAIT: Duration = Duration::from_secs(30);
/// A connection that held this long worked: the next cut starts over.
const STEADY: Duration = Duration::from_secs(60);
const GIVE_UP: Duration = Duration::from_secs(600);
/// 16 cards, however long their texts.
const MAX_ANSWER: usize = 512 * 1024;

type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

// --- a member's card --------------------------------------------------------------------------

/// What a member shows, the relay's protocol 1 (`party/src/card.mjs`). What is not shared is not there.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Card {
    name: String,
    /// Not playing: "off" (the game is closed, or not heard), "menu" or "loading".
    #[serde(skip_serializing_if = "Option::is_none")]
    game: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ship: Option<Ship>,
    #[serde(skip_serializing_if = "Option::is_none")]
    posture: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    shields: Option<u8>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    faces: Vec<Option<u8>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    hull: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    health: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    food: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    water: Option<u8>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    injuries: Vec<Hurt>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    place: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pos: Option<Position>,
    #[serde(skip_serializing_if = "Option::is_none")]
    jump: Option<Jump>,
    #[serde(skip_serializing_if = "Option::is_none")]
    mission: Option<Mission>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Ship {
    class: String,
    name: String,
}

/// The last injury announced for a part of the body, and the medical bed it needs (3 is the lightest).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Hurt {
    part: String,
    tier: u8,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Jump {
    phase: String,
    to: Option<String>,
    eta: Option<u32>,
    /// The km left.
    #[serde(skip_serializing_if = "Option::is_none")]
    distance: Option<u64>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
struct Mission {
    title: String,
    done: Option<u16>,
    total: Option<u16>,
}

/// Where the player said they were (MY POSITION): in km from the star of the system `place` starts with.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
struct Position {
    x: i64,
    y: i64,
    z: i64,
    /// When, in ms.
    at: i64,
}

/// In km: every system is smaller.
const MAX_AWAY: i64 = 1_000_000_000;

/// What the game's own `/showlocation` copies: "Coordinates: x:9650000400.25 y:-11480000300.5 z:-900.75", in metres.
fn position_in(text: &str, at: i64) -> Option<Position> {
    let mut parts = text.trim().strip_prefix("Coordinates:")?.split_whitespace();
    let mut next = |axis: &str| {
        let metres: f64 = parts.next()?.strip_prefix(axis)?.strip_prefix(':')?.parse().ok()?;
        let km = (metres / 1000.0).round();
        (km.abs() <= MAX_AWAY as f64).then_some(km as i64)
    };
    let position = Position { x: next("x")?, y: next("y")?, z: next("z")?, at };
    parts.next().is_none().then_some(position)
}

/// One short line, without control characters nor those that turn the direction of the text.
fn line(text: &str, most: usize) -> Option<String> {
    let hidden = |letter: char| {
        letter.is_control()
            || matches!(letter, '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{2069}' | '\u{feff}')
    };
    let clean: String = text.chars().filter(|letter| !hidden(*letter)).collect();
    let short: String = clean.trim().chars().take(most).collect();
    let short = short.trim_end();
    (!short.is_empty()).then(|| short.to_owned())
}

impl Card {
    /// Within the limits, or None without a name. The relay checked it already: this is for one that did not.
    fn checked(mut self) -> Option<Self> {
        let short = |text: Option<String>| text.and_then(|text| line(&text, MAX_TEXT));
        let level = |level: Option<u8>| level.filter(|level| *level <= 100);
        self.name = line(&self.name, MAX_NAME)?;
        self.ship = self.ship.and_then(|ship| {
            let class = line(&ship.class, MAX_TEXT)?;
            Some(Ship { name: line(&ship.name, MAX_TEXT).unwrap_or_else(|| class.clone()), class })
        });
        self.game = short(self.game);
        self.posture = short(self.posture);
        self.role = short(self.role);
        self.mode = short(self.mode);
        for value in [&mut self.shields, &mut self.hull, &mut self.health, &mut self.food, &mut self.water] {
            *value = level(*value);
        }
        self.faces.truncate(MAX_FACES);
        self.faces.iter_mut().for_each(|face| *face = level(*face));
        // One for each part, always in the same order.
        let known = |part: &&str| self.injuries.iter().find(|hurt| hurt.part == **part && (1..=3).contains(&hurt.tier)).cloned();
        self.injuries = BODY_PARTS.iter().filter_map(known).collect();
        self.place = self.place.iter().filter_map(|step| line(step, MAX_TEXT)).take(MAX_PLACES).collect();
        self.pos = self.pos.filter(|pos| !self.place.is_empty() && [pos.x, pos.y, pos.z].iter().all(|away| (-MAX_AWAY..=MAX_AWAY).contains(away)));
        self.jump = self.jump.and_then(|jump| Some(Jump { phase: line(&jump.phase, MAX_TEXT)?, to: short(jump.to), distance: jump.distance.filter(|km| *km <= MAX_AWAY as u64), ..jump }));
        // Without the game's colour marks and what is in them, which mods add to ("… <EM4>[175 Rep]</EM4>"): the same
        // mission has the same title for everyone, and an older app still sends them.
        self.mission = self.mission.and_then(|mission| Some(Mission { title: line(&plain_title(&mission.title)?, MAX_TEXT)?, ..mission }));
        Some(self)
    }

    /// All that leaves this PC while nobody else is in the party: the relay needs a name, to show who is there.
    fn only_name(self) -> Self {
        Self { name: self.name, ..Self::default() }
    }

    /// What is left of a jump changes all the time: alone, the time is sent every 10 s only, and the distance each time
    /// it is halved, when the game says no time.
    fn same_to_send(&self, other: &Self) -> bool {
        let rough = |card: &Self| {
            let mut card = card.clone();
            if let Some(jump) = card.jump.as_mut() {
                let timed = jump.eta.is_some_and(|eta| eta > 0);
                jump.eta = jump.eta.map(|eta| eta / 10);
                jump.distance = jump.distance.filter(|_| !timed).map(|km| km.checked_ilog2().unwrap_or(0).into());
            }
            card
        };
        rough(self) == rough(other)
    }
}

// --- the teams --------------------------------------------------------------------------------

/// The party's teams, as the relay says them (`party/src/teams.mjs`). They are its alone to change.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Teams {
    list: Vec<Team>,
    /// Who is in which.
    places: BTreeMap<String, u8>,
    /// In the order they came: the first one connected leads. Only kept to say it again (`restore`).
    order: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Team {
    id: u8,
    name: String,
}

impl Teams {
    fn checked(mut self) -> Self {
        self.list.truncate(MAX_TEAMS);
        self.list.retain_mut(|team| line(&team.name, MAX_TEAM_NAME).map(|name| team.name = name).is_some());
        self.order.truncate(MAX_KNOWN);
        self.places.retain(|id, team| self.order.contains(id) && self.list.iter().any(|known| known.id == *team));
        self
    }

    fn name_of(&self, member: &str) -> Option<&str> {
        let team = self.places.get(member)?;
        self.list.iter().find(|known| known.id == *team).map(|team| team.name.as_str())
    }
}

/// What the player changes. The relay decides: only the leader does more than `pick`.
#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "do", rename_all = "lowercase")]
enum TeamChange {
    Pick { team: Option<u8> },
    Move { who: String, team: Option<u8> },
    Add { name: String },
    Rename { team: u8, name: String },
    Remove { team: u8 },
}

impl TeamChange {
    fn checked(self) -> Option<Self> {
        let short = |name: String| line(&name, MAX_TEAM_NAME);
        Some(match self {
            Self::Add { name } => Self::Add { name: short(name)? },
            Self::Rename { team, name } => Self::Rename { team, name: short(name)? },
            Self::Move { who, .. } if who.len() > 32 => return None,
            other => other,
        })
    }

    fn message(&self) -> String {
        let mut message = json!(self);
        message["type"] = "team".into();
        message.to_string()
    }
}

/// WHAT I SHARE.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
struct Choices {
    /// Typed; without one, the game's.
    name: Option<String>,
    ship: bool,
    state: bool,
    seat: bool,
    place: bool,
    mission: bool,
}

impl Default for Choices {
    fn default() -> Self {
        Self { name: None, ship: true, state: true, seat: true, place: true, mission: true }
    }
}

impl Choices {
    fn load(path: &Path) -> Self {
        let saved = settings::read(path).ok().flatten();
        let choices: Self = saved.and_then(|saved| serde_json::from_value(saved).ok()).unwrap_or_default();
        Self { name: choices.name.and_then(|name| line(&name, MAX_NAME)), ..choices }
    }
}

/// "TEST_Hauler_200000305711" → "TEST_Hauler": the number is that very ship's, and nobody else's business.
fn without_number(class: &str) -> &str {
    let number = |part: &str| part.len() >= 6 && part.bytes().all(|byte| byte.is_ascii_digit());
    class.rsplit_once('_').filter(|(_, last)| number(last)).map_or(class, |(class, _)| class)
}

/// A ship the game's files do not name: "TEST_Hauler_Mk2" → "Hauler Mk2".
fn plain_name(class: &str) -> String {
    let maker = |part: &str| (2..=5).contains(&part.len()) && part.bytes().all(|byte| byte.is_ascii_uppercase());
    class.split_once('_').filter(|(first, _)| maker(first)).map_or(class, |(_, name)| name).replace('_', " ")
}

/// The player's card now. `values` is empty while the game sends nothing.
fn own_card(
    choices: &Choices,
    game_name: Option<&str>,
    values: &Values,
    missions: &Value,
    injuries: Value,
    ship_name: Option<String>,
) -> Option<Card> {
    let name = choices.name.as_deref().or(game_name).and_then(|name| line(name, MAX_NAME))?;
    let mut card = Card { name, ..Card::default() };
    let away = match values.get("game.state").and_then(Value::as_str) {
        _ if values.is_empty() => Some("off"),
        Some("GAME_STATE_FRONT_END") => Some("menu"),
        Some("GAME_STATE_LOADING") => Some("loading"),
        _ => None,
    };
    if let Some(away) = away {
        // What the game sends there is empty, or of before: a health of 0 is not news.
        card.game = choices.seat.then(|| away.into());
        return Some(card);
    }
    let text = |path: &str| values.get(path).and_then(Value::as_str).and_then(|text| line(text, MAX_TEXT));
    let number = |path: &str| values.get(path).and_then(Value::as_f64).filter(|number| number.abs() < 1e30);
    let percent = |ratio: f64| (ratio.clamp(0.0, 1.0) * 100.0).round() as u8;
    // As the interface shows it (gaugePercent): a maximum the game does not say leaves a ratio, or a percentage.
    let vital = |name: &str| {
        let current = number(&format!("actor.vitals.{name}.current"))?;
        let ratio = match number(&format!("actor.vitals.{name}.max")).filter(|max| *max > 0.0) {
            Some(max) => current / max,
            None if current.abs() <= 1.0 => current,
            None => current / 100.0,
        };
        Some(percent(ratio))
    };
    let posture = match text("actor.state.locomotion").as_deref() {
        Some("ACTOR_LOCOMOTION_STATE_SEATED") => Some("seated"),
        Some("ACTOR_LOCOMOTION_STATE_ON_FOOT") => Some("foot"),
        Some("ACTOR_LOCOMOTION_STATE_EVA") => Some("eva"),
        _ => None,
    };
    let class = text("vehicle.state.class_name").filter(|_| !matches!(posture, Some("foot" | "eva")));
    let class = class.map(|class| without_number(&class).to_owned());
    if choices.state {
        card.health = vital("health");
        card.food = vital("hunger");
        card.water = vital("thirst");
        card.injuries = serde_json::from_value(injuries).unwrap_or_default();
        if class.is_some() {
            // 0: what the game says of a vehicle whose hull it does not follow.
            card.hull = number("vehicle.state.health").filter(|hull| *hull > 0.0).map(percent);
            card.shields = number("vehicle.state.shields.level").map(percent);
            let faces = (0..MAX_FACES).map_while(|face| values.get(&format!("vehicle.state.shields.faces.{face}")));
            card.faces = faces.map(|face| face.as_f64().map(percent)).collect();
        }
    }
    if choices.seat {
        card.posture = posture.map(str::to_owned);
        if class.is_some() {
            card.role = match text("actor.state.crew_role").as_deref() {
                Some("ACTOR_CREW_ROLE_PILOT") => Some("pilot".into()),
                Some("ACTOR_CREW_ROLE_GUNNER") => Some("gunner".into()),
                Some("ACTOR_CREW_ROLE_CREW") => Some("crew".into()),
                _ => None,
            };
            card.mode = match text("vehicle.state.master_mode.mode").as_deref() {
                Some("VEHICLE_MASTER_MODE_NAVIGATION") => Some("NAV".into()),
                Some("VEHICLE_MASTER_MODE_SCM") => Some("SCM".into()),
                Some("VEHICLE_MASTER_MODE_STEALTH") => Some("STEALTH".into()),
                _ => None,
            };
        }
    }
    if choices.ship {
        card.ship = class.map(|class| Ship { name: ship_name.unwrap_or_else(|| plain_name(&class)), class });
    }
    if choices.place {
        let steps = (0..16).filter_map(|step| text(&format!("actor.state.location.hierarchy.{step}.display_name")));
        let steps: Vec<_> = steps.collect();
        // Outermost first: the last ones say where the player is.
        card.place = steps[steps.len().saturating_sub(MAX_PLACES)..].to_vec();
        let phase = match text("vehicle.state.quantum_travel.state").as_deref() {
            Some("QUANTUM_TRAVEL_STATE_ALIGNING") => Some("aligning"),
            Some("QUANTUM_TRAVEL_STATE_TRAVELING") => Some("traveling"),
            Some("QUANTUM_TRAVEL_STATE_COOLDOWN") => Some("cooldown"),
            _ => None,
        };
        card.jump = phase.map(|phase| Jump {
            phase: phase.into(),
            to: text("vehicle.state.quantum_travel.destination.display_name"),
            eta: number("vehicle.state.quantum_travel.eta_seconds")
                .filter(|eta| phase == "traveling" && (0.0..=86_400.0).contains(eta))
                .map(|eta| eta.round() as u32),
            distance: number("vehicle.state.quantum_travel.remaining_distance_m")
                .filter(|metres| phase == "traveling" && *metres >= 0.0)
                .map(|metres| (metres / 1000.0).round() as u64),
        });
    }
    if choices.mission {
        let missions = missions::with_tracked_contract(missions, values);
        let mut all = missions["missions"].as_array().into_iter().flatten();
        let tracked = all.find(|mission| mission["tracked"] == true && mission["state"] == "active");
        card.mission = tracked.and_then(|mission| {
            let count = |key: &str| mission["progress"][key].as_u64().filter(|count| *count <= 999).map(|count| count as u16);
            Some(Mission { title: mission["title"].as_str()?.to_owned(), done: count("done"), total: count("total") })
        });
    }
    card.checked()
}

/// In open space the game only names the system, even at the end of a jump: where the last one ended is kept.
#[derive(Default)]
struct Arrival {
    /// The jump under way: where to, and its last time left.
    jump: Option<(String, Option<u32>)>,
    /// The system, and the place reached there.
    near: Option<(String, String)>,
    /// MY POSITION, and the place the game named then.
    fixed: Option<(Vec<String>, Position)>,
}

impl Arrival {
    /// A jump that stops with more than this left, in seconds, was cut short.
    const ENDED: u32 = 10;

    /// The player says where they are, from what `/showlocation` copied.
    fn fix(&mut self, card: &Card, position: Position) -> Result<(), &'static str> {
        if card.jump.as_ref().is_some_and(|jump| jump.phase == "traveling") {
            return Err("Wait for the end of the jump.");
        }
        let named: Vec<_> = card.place.iter().filter(|step| !step.starts_with(NEAR)).cloned().collect();
        if named.is_empty() {
            return Err("The app does not know which system you are in: be in the game, with Where I am turned on in WHAT I SHARE.");
        }
        self.fixed = Some((named, position));
        Ok(())
    }

    /// Follows the player's card, and adds MY POSITION, and "Near …" to its place. The next place the game names, or
    /// jump, ends both.
    fn follow(&mut self, card: &mut Card) {
        let flying = card.jump.as_ref().is_some_and(|jump| jump.phase == "traveling");
        self.fixed = self.fixed.take().filter(|(named, _)| !flying && *named == card.place);
        card.pos = self.fixed.as_ref().map(|(_, position)| *position);
        if let Some(jump) = card.jump.as_ref().filter(|jump| jump.phase == "traveling") {
            self.near = None;
            if let Some(to) = &jump.to {
                let before = self.jump.take().filter(|(known, _)| known == to).and_then(|(_, eta)| eta);
                self.jump = Some((to.clone(), jump.eta.or(before)));
            }
            return;
        }
        let ended = self.jump.take().filter(|(_, eta)| eta.is_some_and(|eta| eta <= Self::ENDED));
        let [system] = card.place.as_slice() else {
            self.near = None;
            return;
        };
        if let Some((to, _)) = ended {
            self.near = Some((system.clone(), to));
        }
        self.near = self.near.take().filter(|(known, _)| known == system);
        if let Some(near) = self.near.as_ref().and_then(|(_, to)| line(&format!("{NEAR}{to}"), MAX_TEXT)) {
            card.place.push(near);
        }
    }
}

// --- the party --------------------------------------------------------------------------------

struct Member {
    id: String,
    card: Card,
    /// When their last card came, on this PC's clock.
    seen: i64,
}

impl Session {
    /// A member's card, their first or not.
    fn update(&mut self, member: Member, mine: Option<&str>) {
        if let Some(known) = self.members.iter_mut().find(|known| known.id == member.id) {
            self.news.compare(&member.id, &known.card, &member.card, mine);
            *known = member;
        } else if self.members.len() < MAX_MEMBERS {
            self.news.came(&member.id, &member.card.name);
            self.members.push(member);
        }
    }

    fn remove(&mut self, id: &str) {
        if let Some(place) = self.members.iter().position(|member| member.id == id) {
            let gone = self.members.remove(place);
            self.news.left(id, &gone.card.name);
        }
    }

    /// The relay's teams. `my_name`: for the news.
    fn set_teams(&mut self, teams: Teams, leader: Option<String>, my_name: &str) {
        let known = self.leader.is_some();
        let everyone = self.members.iter().map(|member| (member.id.as_str(), member.id.as_str(), member.card.name.as_str()));
        for (id, shown, name) in everyone.chain([(self.id.as_str(), "me", my_name)]) {
            let moved = teams.places.get(id).filter(|team| self.teams.places.get(id) != Some(team)).and_then(|_| teams.name_of(id));
            if let Some(team) = moved.filter(|_| known) {
                self.news.add(shown, name, Kind::Team, format!("joined {team}"));
            }
            if known && self.leader != leader && leader.as_deref() == Some(id) {
                self.news.add(shown, name, Kind::Party, "leads the party".into());
            }
        }
        (self.teams, self.leader) = (teams, leader);
    }
}

/// The party the player is in. Dropping it leaves.
struct Session {
    number: u64,
    code: String,
    id: String,
    since: i64,
    connected: bool,
    /// In the order they came.
    members: Vec<Member>,
    teams: Teams,
    /// Who makes the teams: the party's creator, or the first of those still there.
    leader: Option<String>,
    /// What is sent beside the cards.
    say: mpsc::Sender<String>,
    news: News,
    _leave: oneshot::Sender<()>,
}

#[derive(Default)]
struct Inner {
    choices: Choices,
    arrival: Arrival,
    /// The same for the player's own map, whatever they share.
    own_arrival: Arrival,
    session: Option<Session>,
    /// Why the last party ended, when the player did not leave it.
    lost: Option<&'static str>,
    /// SOCIAL is paused for everybody; None while the relay has not said.
    paused: Option<bool>,
    pause_asked: Option<Instant>,
    revision: u64,
    sessions: u64,
}

pub struct Party {
    file: PathBuf,
    changed: Arc<Notify>,
    inner: Mutex<Inner>,
    /// Held while a party is created or joined.
    entering: tokio::sync::Mutex<()>,
    /// The relay in use, once GitHub said it.
    server: OnceLock<String>,
}

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

impl Party {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let file = folder.join(CHOICES);
        let inner = Inner { choices: Choices::load(&file), ..Inner::default() };
        Self { file, changed, inner: Mutex::new(inner), entering: tokio::sync::Mutex::default(), server: OnceLock::new() }
    }

    fn inner(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For every window, phones included: no name, no code.
    pub fn state(&self) -> Value {
        let inner = self.inner();
        let members = inner.session.as_ref().map(|session| session.members.len() + 1);
        json!({"revision": inner.revision, "members": members})
    }

    /// Where the player is, for the map in their own windows: the state's `here`. Without a name, and never sent to the party.
    pub fn here(&self, values: &Values) -> Value {
        let mut card = place_card(values);
        self.inner().own_arrival.follow(&mut card);
        json!({"place": card.place, "pos": card.pos, "jump": card.jump})
    }

    /// The others on the MAP card, phones included: where they are, and what gives their colour. No name, no team's
    /// name, no code.
    fn dots(&self) -> Value {
        let inner = self.inner();
        let party = inner.session.as_ref().map(|session| {
            let team = |id: &str| session.teams.places.get(id);
            let members = session.members.iter().map(|Member { id, card, seen }| {
                let card = json!({"game": card.game, "place": card.place, "pos": card.pos, "jump": card.jump});
                json!({"id": id, "card": card, "seen": seen, "team": team(id)})
            });
            let teams = session.teams.list.iter().map(|team| json!({"id": team.id}));
            json!({"members": members.collect::<Vec<_>>(), "teams": teams.collect::<Vec<_>>(), "team": team(&session.id)})
        });
        json!({"party": party, "now": now()})
    }

    fn change<T>(&self, change: impl FnOnce(&mut Inner) -> T) -> T {
        let mut inner = self.inner();
        let result = change(&mut inner);
        inner.revision += 1;
        drop(inner);
        self.changed.notify_one();
        result
    }

    /// Changes the party `number`; nothing once the player left it.
    fn in_session(&self, number: u64, change: impl FnOnce(&mut Session)) {
        if self.is_in(number) {
            self.change(|inner| inner.session.as_mut().filter(|session| session.number == number).map(change));
        }
    }

    fn is_in(&self, number: u64) -> bool {
        self.inner().session.as_ref().is_some_and(|session| session.number == number)
    }

    /// Nobody else is in the party `number`; None until the relay said who is there.
    fn alone(&self, number: u64) -> Option<bool> {
        let inner = self.inner();
        let session = inner.session.as_ref().filter(|session| session.number == number && session.connected)?;
        Some(session.members.is_empty())
    }

    fn lose(&self, number: u64, why: &'static str) {
        if self.is_in(number) {
            say!("The party ended: {why}");
            self.change(|inner| {
                inner.session = None;
                inner.lost = Some(why);
            });
        }
    }

    /// What the relay says. `sent`: the player's own last card.
    fn receive(&self, number: u64, text: &str, sent: Option<&Card>) {
        let mine = sent.and_then(|card| card.mission.as_ref()).map(|mission| mission.title.as_str());
        let Ok(news) = serde_json::from_str::<Value>(text) else { return };
        let read_id = |id: &Value| id.as_str().filter(|id| (1..=32).contains(&id.len())).map(str::to_owned);
        let read_card = |card: &Value| serde_json::from_value::<Card>(card.clone()).ok().and_then(Card::checked);
        let Some(id) = read_id(&news["id"]) else { return };
        match news["type"].as_str() {
            Some("hello") => {
                let members = news["members"].as_array().into_iter().flatten().take(MAX_MEMBERS);
                let members = members.filter_map(|member| {
                    let age = member["age"].as_i64().unwrap_or_default().clamp(0, 600_000);
                    Some(Member { id: read_id(&member["id"])?, card: read_card(&member["card"])?, seen: now() - age })
                });
                let members: Vec<_> = members.collect();
                self.in_session(number, |session| {
                    if session.id.is_empty() {
                        session.members = members;
                    } else {
                        // Back after a cut: some came or left meanwhile.
                        let gone = session.members.iter().filter(|known| members.iter().all(|member| member.id != known.id));
                        for id in gone.map(|member| member.id.clone()).collect::<Vec<_>>() {
                            session.remove(&id);
                        }
                        members.into_iter().for_each(|member| session.update(member, mine));
                    }
                    session.id = id;
                    session.connected = true;
                });
            }
            Some("card") => {
                let Some(card) = read_card(&news["card"]) else { return };
                self.in_session(number, |session| session.update(Member { id, card, seen: now() }, mine));
            }
            Some("teams") => {
                let teams = serde_json::from_value::<Teams>(news["teams"].clone()).unwrap_or_default().checked();
                let leader = read_id(&news["leader"]);
                let name = sent.map(|card| card.name.as_str()).unwrap_or_default();
                self.in_session(number, |session| {
                    // Everyone was cut off, the relay forgot: what it was is told again, and it answers with it.
                    if news["reborn"] == true && !session.teams.order.is_empty() {
                        let again = json!({"type": "team", "do": "restore", "teams": session.teams});
                        if session.say.try_send(again.to_string()).is_ok() {
                            return;
                        }
                    }
                    session.set_teams(teams, leader, name);
                });
            }
            Some("left") => self.in_session(number, |session| session.remove(&id)),
            _ => {}
        }
    }

    /// The relay's address; None with a made-up game, where nothing leaves the app (see CLAUDE.md).
    async fn server(&self) -> Option<String> {
        if let Some(server) = self.server.get() {
            return Some(server.clone());
        }
        if let Some(test) = env::var(TEST_SERVER).ok().filter(|server| server.starts_with("ws://127.0.0.1:")) {
            return Some(test);
        }
        if cfg!(test) || env::var_os("CT_GAME_FOLDER").is_some() {
            return None;
        }
        let found = tokio::task::spawn_blocking(|| {
            let mut file = Vec::new();
            http_get::get(SERVER_FILE, Duration::from_secs(5), 4096, &mut file).ok()?;
            server_in(&serde_json::from_slice(&file).ok()?)
        });
        match found.await.ok().flatten() {
            Some(server) => Some(self.server.get_or_init(|| server).clone()),
            None => Some(SERVER.into()),
        }
    }
}

fn server_in(file: &Value) -> Option<String> {
    let server = file["server"].as_str()?;
    let host = server.strip_prefix("wss://")?;
    let plain = |byte: u8| byte.is_ascii_alphanumeric() || b".-:".contains(&byte);
    ((1..=200).contains(&host.len()) && host.bytes().all(plain)).then(|| server.to_owned())
}

/// Only where the player is.
fn place_card(values: &Values) -> Card {
    let only = Choices { name: Some("-".into()), ship: false, state: false, seat: false, place: true, mission: false };
    own_card(&only, None, values, &Value::Null, Value::Null, None).unwrap_or_default()
}

fn own(app: &Shared) -> Option<Card> {
    let choices = app.party.inner().choices.clone();
    let injuries = app.injuries();
    let mut card = app.with_player(|name, values, missions, ship_name| own_card(&choices, name, values, missions, injuries, ship_name))?;
    app.party.inner().arrival.follow(&mut card);
    Some(card)
}

fn new_code() -> Result<String, getrandom::Error> {
    let mut code = String::new();
    while code.len() < CODE_LENGTH {
        let mut random = [0; 32];
        getrandom::fill(&mut random)?;
        // 248 = 8 × 31: with the bytes past it, the first letters would come more often.
        let letters = random.iter().filter(|byte| **byte < 248).map(|byte| char::from(LETTERS[usize::from(*byte) % LETTERS.len()]));
        code.extend(letters.take(CODE_LENGTH - code.len()));
    }
    Ok(code)
}

/// The code in what the player pasted: "k7qm · 4rxw · 2p".
fn read_code(text: &str) -> Option<String> {
    let code: String = text.chars().filter(char::is_ascii_alphanumeric).take(CODE_LENGTH + 1).collect();
    let code = code.to_ascii_uppercase();
    (code.len() == CODE_LENGTH && code.bytes().all(|letter| LETTERS.contains(&letter))).then_some(code)
}

/// Why the relay did not let us in.
#[derive(Debug, PartialEq)]
enum Refused {
    NoParty,
    Full,
    Taken,
    Limit,
    Paused,
    NoAnswer,
}

impl Refused {
    fn text(&self) -> &'static str {
        match self {
            Self::NoParty => "No party has this code. Check it, or ask your friend for a new one.",
            Self::Full => "This party is full.",
            Self::Taken => "This code is in use. Try again.",
            Self::Limit => "Too many tries. Wait a minute.",
            Self::Paused => "SOCIAL is paused while we ask CIG whether players may share their telemetry in a party. Nothing is sent.",
            Self::NoAnswer => "The party server does not answer. Try again later.",
        }
    }
}

impl From<Refused> for Failure {
    fn from(refused: Refused) -> Self {
        let status = if refused == Refused::NoAnswer { StatusCode::BAD_GATEWAY } else { StatusCode::CONFLICT };
        Self(status, refused.text().into())
    }
}

/// Where the relay is, the party, and what makes us the same member again after a cut.
struct Way {
    server: String,
    code: String,
    secret: String,
}

impl Way {
    async fn connect(&self, mode: &str) -> Result<Socket, Refused> {
        let Self { server, code, secret } = self;
        let url = format!("{server}/v1/party/{code}?mode={mode}&me={secret}");
        let mut request = url.into_client_request().map_err(|_| Refused::NoAnswer)?;
        request.headers_mut().insert(header::USER_AGENT, HeaderValue::from_static("CitizenTelemetry"));
        let config = WebSocketConfig::default().max_message_size(Some(MAX_ANSWER)).max_frame_size(Some(MAX_ANSWER));
        match timeout(CONNECT_TIMEOUT, connect_async_with_config(request, Some(config), false)).await {
            Ok(Ok((socket, _))) => Ok(socket),
            Ok(Err(Error::Http(answer))) => {
                Err(match answer.headers().get("party-refusal").and_then(|reason| reason.to_str().ok()) {
                    Some("no-party") => Refused::NoParty,
                    Some("full") => Refused::Full,
                    Some("taken") => Refused::Taken,
                    Some("limit") => Refused::Limit,
                    Some("paused") => Refused::Paused,
                    _ => {
                        say!("The party server answered {}.", answer.status());
                        Refused::NoAnswer
                    }
                })
            }
            // The problem's own text is not logged: it may hold the address, and so the code.
            Ok(Err(_)) | Err(_) => Err(Refused::NoAnswer),
        }
    }
}

/// Passes the cards both ways until the connection is cut.
async fn talk(app: &Shared, number: u64, socket: &mut Socket, said: &mut mpsc::Receiver<String>) {
    let (mut look, mut ping) = (tokio::time::interval(LOOK_EVERY), tokio::time::interval(PING_EVERY));
    let mut sent: Option<(Card, Instant)> = None;
    let mut heard = Instant::now();
    loop {
        let message = tokio::select! {
            received = socket.next() => {
                heard = Instant::now();
                match received {
                    Some(Ok(Message::Text(text))) => {
                        let before = app.party.alone(number);
                        app.party.receive(number, &text, sent.as_ref().map(|(card, _)| card));
                        // The first one to come sees the card at once; when the last one leaves, the relay loses it.
                        if app.party.alone(number) != before {
                            look.reset_immediately();
                        }
                    }
                    Some(Ok(Message::Close(_)) | Err(_)) | None => return,
                    Some(Ok(_)) => {}
                }
                continue;
            }
            Some(text) = said.recv() => Message::text(text),
            _ = look.tick() => {
                let (Some(alone), Some(card)) = (app.party.alone(number), own(app)) else { continue };
                let card = if alone { card.only_name() } else { card };
                if sent.as_ref().is_some_and(|(last, when)| last.same_to_send(&card) && when.elapsed() < SEND_AT_LEAST) {
                    continue;
                }
                let text = json!(card).to_string();
                sent = Some((card, Instant::now()));
                Message::text(text)
            }
            _ = ping.tick() => {
                if heard.elapsed() > SILENT {
                    return;
                }
                Message::Ping(Default::default())
            }
        };
        if !matches!(timeout(SEND_TIMEOUT, socket.send(message)).await, Ok(Ok(()))) {
            return;
        }
    }
}

/// In the party until the player leaves, coming back after each cut.
async fn stay(app: Shared, number: u64, way: Way, mut socket: Socket, mut said: mpsc::Receiver<String>, mut leave: oneshot::Receiver<()>) {
    let (mut wait, mut worked) = (FIRST_WAIT, Instant::now());
    loop {
        let opened = Instant::now();
        tokio::select! {
            () = talk(&app, number, &mut socket, &mut said) => {}
            _ = &mut leave => {
                let _ = timeout(Duration::from_secs(2), socket.close(None)).await;
                return;
            }
        }
        if opened.elapsed() > STEADY {
            (wait, worked) = (FIRST_WAIT, Instant::now());
        }
        app.party.in_session(number, |session| session.connected = false);
        while said.try_recv().is_ok() {}
        say!("The party's connection was cut: trying again.");
        socket = loop {
            if worked.elapsed() > GIVE_UP {
                return app.party.lose(number, "The party server did not answer for 10 minutes.");
            }
            // Not everyone at the same time, after a cut of the relay itself.
            let spread = Duration::from_millis(u64::from(getrandom::u32().unwrap_or_default() % 1000));
            let again = async {
                sleep(wait + spread).await;
                way.connect("back").await
            };
            let result = tokio::select! {
                result = again => result,
                _ = &mut leave => return,
            };
            wait = (wait * 2).min(LONGEST_WAIT);
            match result {
                Ok(socket) => break socket,
                Err(Refused::Paused) => return app.party.lose(number, Refused::Paused.text()),
                Err(Refused::Full) => return app.party.lose(number, "You were cut off, and the party is full now."),
                Err(_) => {}
            }
        };
    }
}

/// Whether SOCIAL is paused, asked to the relay when the tab is open and no party is: said before the player tries.
/// The request says nothing of the player, and its code is nobody's.
fn ask_pause(app: &Shared) {
    {
        let mut inner = app.party.inner();
        if inner.session.is_some() || inner.pause_asked.is_some_and(|asked| asked.elapsed() < ASK_PAUSE_EVERY) {
            return;
        }
        inner.pause_asked = Some(Instant::now());
    }
    let app = app.clone();
    tokio::spawn(async move {
        let Some(server) = app.party.server().await else { return };
        let code = "2".repeat(CODE_LENGTH);
        // ws:// and wss:// become http:// and https://.
        let url = format!("http{}/v1/party/{code}", server.trim_start_matches("ws"));
        let refusal = tokio::task::spawn_blocking(move || http_get::header(&url, "party-refusal", CONNECT_TIMEOUT)).await;
        let Ok(Ok(Some(refusal))) = refusal else { return };
        let paused = Some(refusal == "paused");
        if app.party.inner().paused != paused {
            app.party.change(|inner| inner.paused = paused);
        }
    });
}

async fn enter(app: &Shared, code: String, mode: &str) -> Result<Json<Value>, Failure> {
    let conflict = |text: &str| Err(Failure(StatusCode::CONFLICT, text.into()));
    let Ok(_entering) = app.party.entering.try_lock() else { return conflict("Already connecting: wait a moment.") };
    if app.party.inner().session.is_some() {
        return conflict("You are in a party already. Leave it first.");
    }
    let Some(card) = own(app) else {
        return Err("Write your name in the party first.".into());
    };
    let Some(server) = app.party.server().await else {
        return Err(Failure(StatusCode::BAD_GATEWAY, "Nothing is sent with a made-up game folder.".into()));
    };
    let mut random = [0_u8; 16];
    getrandom::fill(&mut random).map_err(|problem| Failure::broken("Could not join the party", problem))?;
    let secret = random.iter().map(|byte| format!("{byte:02x}")).collect();
    let way = Way { server, code: code.clone(), secret };
    let mut socket = match way.connect(mode).await {
        Ok(socket) => socket,
        Err(refused) => {
            if refused == Refused::Paused {
                app.party.change(|inner| inner.paused = Some(true));
            }
            return Err(refused.into());
        }
    };
    // The relay says who is there at once.
    let Ok(Some(Ok(Message::Text(hello)))) = timeout(CONNECT_TIMEOUT, socket.next()).await else {
        return Err(Refused::NoAnswer.into());
    };
    let (leave, left) = oneshot::channel();
    let (say, said) = mpsc::channel(MAX_WAITING);
    let number = app.party.change(|inner| {
        inner.sessions += 1;
        inner.lost = None;
        inner.paused = Some(false);
        let (number, id, members) = (inner.sessions, String::new(), Vec::new());
        let mut news = News::default();
        news.add("me", &card.name, Kind::Party, format!("{} the party", if mode == "create" { "created" } else { "joined" }));
        let (teams, leader) = (Teams::default(), None);
        inner.session = Some(Session { number, code, id, since: now(), connected: true, members, teams, leader, say, news, _leave: leave });
        number
    });
    app.party.receive(number, &hello, None);
    say!("In a party.");
    tokio::spawn(stay(app.clone(), number, way, socket, said, left));
    Ok(view(app))
}

// --- routes -----------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/social", get(show))
        .route("/api/social/create", post(create))
        .route("/api/social/dots", get(get_dots))
        .route("/api/social/join", post(join))
        .route("/api/social/leave", post(leave))
        .route("/api/social/position", post(position))
        .route("/api/social/share", post(share))
        .route("/api/social/team", post(team))
}

/// What the SOCIAL tab shows.
fn view(app: &Shared) -> Json<Value> {
    let me = own(app);
    let game_name = app.with_player(|name, _, _, _| name.map(str::to_owned));
    let tables = app.branch_tables();
    let inner = app.party.inner();
    // On the ground or in a station, for the places somebody is at: the list under the map says it.
    let others = inner.session.iter().flat_map(|session| session.members.iter().map(|member| &member.card));
    let named = others.chain(me.as_ref()).filter_map(|card| card.place.last());
    let kinds: BTreeMap<&str, &str> = named.filter_map(|place| Some((place.as_str(), tables.as_ref()?.place_kind(place)?))).collect();
    let party = inner.session.as_ref().map(|session| {
        let team = |id: &str| session.teams.places.get(id);
        let members =
            session.members.iter().map(|member| json!({"id": member.id, "card": member.card, "seen": member.seen, "team": team(&member.id)}));
        json!({
            "code": session.code,
            "id": session.id,
            "since": session.since,
            "connected": session.connected,
            "members": members.collect::<Vec<_>>(),
            "news": session.news,
            "teams": session.teams.list,
            "team": team(&session.id),
            "leading": session.leader.as_deref() == Some(session.id.as_str()),
        })
    });
    Json(json!({"choices": inner.choices, "gameName": game_name, "me": me, "party": party, "placeKinds": kinds, "lost": inner.lost, "paused": inner.paused, "now": now()}))
}

/// For the MAP card.
pub async fn get_dots(State(app): State<Shared>) -> Json<Value> {
    Json(app.party.dots())
}

async fn show(State(app): State<Shared>) -> Json<Value> {
    ask_pause(&app);
    view(&app)
}

async fn create(State(app): State<Shared>, Body(_): Body) -> Result<Json<Value>, Failure> {
    let code = new_code().map_err(|problem| Failure::broken("Could not create the party", problem))?;
    enter(&app, code, "create").await
}

async fn join(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let code = body["code"].as_str().and_then(read_code);
    let code = code.ok_or_else(|| format!("This is not a party code: it has {CODE_LENGTH} letters and numbers."))?;
    enter(&app, code, "join").await
}

async fn leave(State(app): State<Shared>, Body(_): Body) -> Json<Value> {
    if app.party.change(|inner| inner.session.take()).is_some() {
        say!("Left the party.");
    }
    view(&app)
}

/// The teams. The relay's answer comes as any other news of the party.
async fn team(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let change = serde_json::from_value::<TeamChange>(body).ok().and_then(TeamChange::checked).ok_or("This is not a change of the teams.")?;
    let say = match &app.party.inner().session {
        Some(session) if session.connected => session.say.clone(),
        Some(_) => return Err(Failure(StatusCode::CONFLICT, "The connection is lost: the teams can change once it is back.".into())),
        None => return Err(Failure(StatusCode::CONFLICT, "You are not in a party.".into())),
    };
    say.try_send(change.message()).map_err(|_| Failure(StatusCode::CONFLICT, "Too many changes at once: wait a moment.".into()))?;
    Ok(view(&app))
}

/// MY POSITION: the clipboard is read here only, and only what the game's `/showlocation` puts there is taken.
async fn position(State(app): State<Shared>, Body(_): Body) -> Result<Json<Value>, Failure> {
    const NOT_THERE: &str = "No position copied: type /showlocation in the game's chat, then press this again.";
    let position = clipboard::short_text(200).and_then(|text| position_in(&text, now())).ok_or(NOT_THERE)?;
    let card = own(&app).ok_or("Write your name first.")?;
    let here = app.with_player(|_, values, _, _| place_card(values));
    app.party.change(|inner| {
        inner.arrival.fix(&card, position)?;
        inner.own_arrival.fix(&here, position)
    })?;
    Ok(view(&app))
}

/// WHAT I SHARE; the next card sent follows it, within 2 s.
async fn share(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let mut choices: Choices = serde_json::from_value(body).map_err(|_| "This is not what a card can share.")?;
    choices.name = choices.name.and_then(|name| line(&name, MAX_NAME));
    let named = choices.name.is_some() || app.with_player(|name, _, _, _| name.is_some());
    if !named && app.party.inner().session.is_some() {
        return Err("Your party needs a name for you.".into());
    }
    settings::write(&app.party.file, &json!(choices)).map_err(|problem| Failure::broken("Could not save what you share", problem))?;
    app.party.change(|inner| inner.choices = choices);
    Ok(view(&app))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };
    use tokio_tungstenite::accept_async;

    use super::*;
    use crate::{keys::Sender, server};

    fn flying() -> Values {
        let values = json!({
            "actor.state.locomotion": "ACTOR_LOCOMOTION_STATE_SEATED", "actor.state.crew_role": "ACTOR_CREW_ROLE_PILOT",
            "actor.vitals.health.current": 90.0, "actor.vitals.health.max": 100.0,
            "actor.vitals.hunger.current": 0.64, "actor.vitals.thirst.current": 23.0,
            "actor.state.location.hierarchy.0.display_name": "Stanton", "actor.state.location.hierarchy.1.display_name": "Hurston",
            "actor.state.tracked_contract.details.title": "Made-up Patrol", "actor.state.tracked_contract.details.objectives_total": 3,
            "actor.state.tracked_contract.details.objectives_completed": 1, "actor.state.uec_balance": 125_000,
            "vehicle.state.class_name": "TEST_Hauler_200000305711", "vehicle.state.health": 0.978, "vehicle.state.shields.level": 0.84,
            "vehicle.state.shields.faces.0": 0.92, "vehicle.state.shields.faces.1": 0.0,
            "vehicle.state.master_mode.mode": "VEHICLE_MASTER_MODE_NAVIGATION",
            "vehicle.state.quantum_travel.state": "QUANTUM_TRAVEL_STATE_TRAVELING",
            "vehicle.state.quantum_travel.eta_seconds": 42.6, "vehicle.state.quantum_travel.remaining_distance_m": 12_400_600.0, "vehicle.state.quantum_travel.destination.display_name": "ArcCorp",
        });
        values.as_object().unwrap().clone()
    }

    fn card(choices: &Choices, values: &Values) -> Value {
        let injuries = json!([{"part": "right-leg", "tier": 1, "severity": "severe", "at": "t"}, {"part": "head", "tier": 3}]);
        json!(own_card(choices, Some("Kestrel"), values, &missions::none(), injuries, Some("Hauler".into())).unwrap())
    }

    #[test]
    fn a_card_says_what_is_shared_and_nothing_else() {
        let all = Choices::default();
        let expected = json!({
            "name": "Kestrel", "ship": {"class": "TEST_Hauler", "name": "Hauler"}, "posture": "seated", "role": "pilot", "mode": "NAV",
            "shields": 84, "faces": [92, 0], "hull": 98, "health": 90, "food": 64, "water": 23, "place": ["Stanton", "Hurston"],
            "injuries": [{"part": "head", "tier": 3}, {"part": "right-leg", "tier": 1}],
            "jump": {"phase": "traveling", "to": "ArcCorp", "eta": 43, "distance": 12_401}, "mission": {"title": "Made-up Patrol", "done": 1, "total": 3},
        });
        assert_eq!(card(&all, &flying()), expected);
        let hidden = |choices: Choices| {
            let shown = card(&choices, &flying());
            let mut keys: Vec<_> = expected.as_object().unwrap().keys().filter(|key| shown.get(key).is_none()).cloned().collect();
            keys.sort();
            keys.join(" ")
        };
        assert_eq!(hidden(Choices { ship: false, ..all.clone() }), "ship");
        assert_eq!(hidden(Choices { state: false, ..all.clone() }), "faces food health hull injuries shields water");
        assert_eq!(hidden(Choices { seat: false, ..all.clone() }), "mode posture role");
        assert_eq!(hidden(Choices { place: false, ..all.clone() }), "jump place");
        assert_eq!(hidden(Choices { mission: false, ..all.clone() }), "mission");
        assert_eq!(card(&all, &Values::new()), json!({"name": "Kestrel", "game": "off"}), "the game sends nothing");
        assert_eq!(card(&Choices { seat: false, ..all.clone() }, &Values::new()), json!({"name": "Kestrel"}));
        for (state, game) in [("FRONT_END", "menu"), ("LOADING", "loading")] {
            let mut values = flying();
            values.insert("game.state".into(), format!("GAME_STATE_{state}").into());
            assert_eq!(card(&all, &values), json!({"name": "Kestrel", "game": game}), "nothing of the flight before");
        }
        let mut values = flying();
        values.insert("game.state".into(), "GAME_STATE_IN_GAME".into());
        assert_eq!(card(&all, &values), expected);
        assert_eq!(card(&Choices { name: Some("Falcon".into()), ..all.clone() }, &Values::new())["name"], "Falcon");
        let unknown = own_card(&all, Some("Kestrel"), &flying(), &missions::none(), Value::Null, None).unwrap();
        assert_eq!(json!(unknown)["ship"], json!({"class": "TEST_Hauler", "name": "Hauler"}));
        assert_eq!((without_number("TEST_Hauler_Mk2"), plain_name("TEST_Hauler_Mk2").as_str()), ("TEST_Hauler_Mk2", "Hauler Mk2"));
        assert!(own_card(&all, None, &flying(), &missions::none(), Value::Null, None).is_none(), "no card without a name");
    }

    #[test]
    fn the_distance_left_in_a_jump_is_said() {
        let party = Party::load(Path::new("made-up"), Arc::new(Notify::new()));
        let mut values = Values::new();
        values.insert("vehicle.state.quantum_travel.state".into(), "QUANTUM_TRAVEL_STATE_TRAVELING".into());
        values.insert("vehicle.state.quantum_travel.remaining_distance_m".into(), json!(12_400_600.0));
        assert_eq!(party.here(&values)["jump"], json!({"phase": "traveling", "to": null, "eta": null, "distance": 12_401}));
        values.insert("vehicle.state.quantum_travel.state".into(), "QUANTUM_TRAVEL_STATE_COOLDOWN".into());
        assert!(party.here(&values)["jump"].get("distance").is_none());
    }

    #[test]
    fn a_jump_that_ends_in_open_space_says_near_what() {
        let mut arrival = Arrival::default();
        let mut place = |steps: &[&str], jump: Option<(&str, Option<u32>)>| {
            let jump = jump.map(|(to, eta)| Jump { phase: "traveling".into(), to: Some(to.into()), eta, distance: None });
            let mut card = Card { place: steps.iter().map(|step| step.to_string()).collect(), jump, ..Card::default() };
            arrival.follow(&mut card);
            card.place.join(" › ")
        };
        let nyx = &["Nyx System"][..];
        assert_eq!(place(nyx, None), "Nyx System");
        assert_eq!(place(nyx, Some(("Bravo", Some(3)))), "Nyx System");
        assert_eq!(place(nyx, Some(("Bravo", None))), "Nyx System");
        assert_eq!(place(nyx, None), "Nyx System › Near Bravo");
        assert_eq!(place(nyx, None), "Nyx System › Near Bravo", "it stays");
        assert_eq!(place(nyx, Some(("Alpha", Some(40)))), "Nyx System");
        assert_eq!(place(nyx, None), "Nyx System", "cut short");
        place(nyx, Some(("Levski", Some(1))));
        assert_eq!(place(&["Nyx System", "Levski"], None), "Nyx System › Levski", "the game knows better");
        assert_eq!(place(nyx, None), "Nyx System");
        place(nyx, Some(("Bravo", Some(1))));
        assert_eq!(place(nyx, None), "Nyx System › Near Bravo");
        assert_eq!(place(&[], None), "", "not in the game any more, or not shared");
        assert_eq!(place(nyx, None), "Nyx System");
    }

    #[test]
    fn a_position_is_what_the_game_copied() {
        let said = "Coordinates: x:9650000400.250000 y:-11480000300.500000 z:-900.750000";
        let position = Position { x: 9_650_000, y: -11_480_000, z: -1, at: 5 };
        assert_eq!(position_in(&format!(" {said}\r\n"), 5), Some(position));
        for wrong in ["", "my password", "Coordinates: x:1 y:2", "Coordinates: x:1 y:2 z:3 4", "Coordinates: x:NaN y:2 z:3", "Coordinates: x:9e99 y:2 z:3", "Coordinates: y:1 x:2 z:3"] {
            assert_eq!(position_in(wrong, 5), None, "{wrong}");
        }
    }

    #[test]
    fn a_position_goes_with_the_next_place_or_jump() {
        let position = Position { x: 1, y: 2, z: 3, at: 4 };
        let card = |steps: &[&str], phase: Option<&str>| Card {
            place: steps.iter().map(|step| step.to_string()).collect(),
            jump: phase.map(|phase| Jump { phase: phase.into(), to: Some("Bravo".into()), eta: Some(1), distance: None }),
            ..Card::default()
        };
        let mut arrival = Arrival::default();
        let follow = |arrival: &mut Arrival, mut card: Card| {
            arrival.follow(&mut card);
            card
        };
        assert!(arrival.fix(&card(&[], None), position).is_err());
        assert!(arrival.fix(&card(&["Nyx System"], Some("traveling")), position).is_err());
        // Near the end of a jump, it is known as well.
        follow(&mut arrival, card(&["Nyx System"], Some("traveling")));
        let near = follow(&mut arrival, card(&["Nyx System"], None));
        arrival.fix(&near, position).unwrap();
        let shown = follow(&mut arrival, card(&["Nyx System"], Some("aligning")));
        assert_eq!((shown.pos, shown.place.len()), (Some(position), 2));
        assert_eq!(follow(&mut arrival, card(&["Nyx System"], Some("traveling"))).pos, None);
        arrival.fix(&card(&["Nyx System"], None), position).unwrap();
        assert_eq!(follow(&mut arrival, card(&["Nyx System", "Levski"], None)).pos, None);
        assert_eq!(follow(&mut arrival, card(&["Nyx System"], None)).pos, None);
        let far = json!({"name": "A", "place": ["Nyx"], "pos": {"x": MAX_AWAY + 1, "y": 0, "z": 0, "at": 0}});
        assert_eq!(serde_json::from_value::<Card>(far).unwrap().checked().unwrap().pos, None);
    }

    #[test]
    fn on_foot_the_ship_left_behind_is_not_shown() {
        let mut values = flying();
        values.insert("actor.state.locomotion".into(), "ACTOR_LOCOMOTION_STATE_ON_FOOT".into());
        let card = card(&Choices::default(), &values);
        assert_eq!((&card["posture"], &card["food"], &card["water"]), (&json!("foot"), &json!(64), &json!(23)));
        assert!(["ship", "hull", "shields", "faces", "role", "mode"].iter().all(|key| card.get(key).is_none()));
    }

    #[test]
    fn a_jump_under_way_is_not_sent_every_two_seconds() {
        let at = |eta| Card { name: "A".into(), jump: Some(Jump { eta: Some(eta), ..Jump::default() }), ..Card::default() };
        assert!(at(48).same_to_send(&at(42)) && !at(48).same_to_send(&at(38)));
        assert!(!at(48).same_to_send(&Card { hull: Some(5), ..at(48) }));
        let far = |eta, km| Card { jump: Some(Jump { eta, distance: Some(km), ..Jump::default() }), ..at(0) };
        assert!(far(Some(48), 9000).same_to_send(&far(Some(42), 100)), "the time is enough");
        for eta in [None, Some(0)] {
            assert!(far(eta, 9000).same_to_send(&far(eta, 8500)) && !far(eta, 9000).same_to_send(&far(eta, 4000)));
        }
    }

    #[test]
    fn a_code_is_read_however_it_is_pasted() {
        assert_eq!(read_code(" k7qm · 4rxw · 2p ").as_deref(), Some("K7QM4RXW2P"));
        for wrong in ["", "K7QM4RXW2", "K7QM4RXW2PP", "K7QM4RXW2O", "K7QM4RXW21"] {
            assert_eq!(read_code(wrong), None, "{wrong}");
        }
        let codes: std::collections::HashSet<_> = (0..200).map(|_| new_code().unwrap()).collect();
        assert!(codes.len() == 200 && codes.iter().all(|code| read_code(code).as_ref() == Some(code)));
    }

    #[test]
    fn the_limits_are_the_relays() {
        let (worker, card) = (include_str!("../../party/src/worker.mjs"), include_str!("../../party/src/card.mjs"));
        assert!(worker.contains(&format!("([{}]{{{CODE_LENGTH}}})", std::str::from_utf8(LETTERS).unwrap())));
        assert!(worker.contains(&format!("const MAX_MEMBERS = {MAX_MEMBERS};")));
        for (name, value) in [("NAME", MAX_NAME), ("TEXT", MAX_TEXT), ("PLACES", MAX_PLACES), ("FACES", MAX_FACES)] {
            assert!(card.contains(&format!("const MAX_{name} = {value};")), "{name}");
        }
        assert!(card.contains(&format!("const MAX_AWAY = {MAX_AWAY};")));
        assert!(card.contains(&format!("const PARTS = {};", json!(BODY_PARTS).to_string().replace(',', ", "))));
        let teams = include_str!("../../party/src/teams.mjs");
        for (name, value) in [("TEAMS", MAX_TEAMS), ("TEAM_NAME", MAX_TEAM_NAME), ("KNOWN", MAX_KNOWN)] {
            assert!(teams.contains(&format!("const MAX_{name} = {value};")), "{name}");
        }
        let file = serde_json::from_str(include_str!("../../party/server.json")).unwrap();
        assert_eq!(server_in(&file).as_deref(), Some(SERVER));
        assert!(include_str!("../../party/wrangler.jsonc").contains(r#""name": "party""#));
        for wrong in ["ws://party.example", "https://party.example", "wss://", "wss://a/b", "wss://me@party.example"] {
            assert_eq!(server_in(&json!({"server": wrong})), None, "{wrong}");
        }
    }

    #[test]
    fn a_card_that_is_not_right_is_not_shown() {
        let read = |card: Value| serde_json::from_value::<Card>(card).ok().and_then(Card::checked);
        assert_eq!(read(json!({"name": "\u{202e}\u{200b} "})), None);
        assert_eq!(read(json!({"name": "A", "hull": "full"})), None);
        let mission = json!({"title": "Made-up Patrol <EM4>[175 Rep] [BP]</EM4>", "done": null, "total": null});
        assert_eq!(json!(read(json!({"name": "A", "mission": mission})))["mission"]["title"], "Made-up Patrol");
        let hurt = json!([{"part": "torso", "tier": 2}, {"part": "torso", "tier": 1}, {"part": "tail", "tier": 1}, {"part": "head", "tier": 9}]);
        assert_eq!(json!(read(json!({"name": "A", "injuries": hurt})))["injuries"], json!([{"part": "torso", "tier": 2}]));
        let card = read(json!({"name": "é".repeat(50), "hull": 200, "place": vec!["x".repeat(500); 20], "extra": 1})).unwrap();
        assert_eq!((card.name.chars().count(), card.hull, card.place.len(), card.place[0].len()), (MAX_NAME, None, MAX_PLACES, MAX_TEXT));
    }

    #[test]
    fn a_change_of_the_teams_is_said_as_the_relay_reads_it() {
        let said = |change: Value| {
            let change = serde_json::from_value::<TeamChange>(change).ok().and_then(TeamChange::checked);
            change.map(|change| serde_json::from_str::<Value>(&change.message()).unwrap())
        };
        assert_eq!(said(json!({"do": "pick", "team": null})), Some(json!({"type": "team", "do": "pick", "team": null})));
        assert_eq!(said(json!({"do": "move", "who": "a", "team": 1})), Some(json!({"type": "team", "do": "move", "who": "a", "team": 1})));
        assert_eq!(said(json!({"do": "add", "name": " Alpha 1\n", "x": 1})), Some(json!({"type": "team", "do": "add", "name": "Alpha 1"})));
        for wrong in [json!({}), json!({"do": "restore"}), json!({"do": "add", "name": " "}), json!({"do": "remove"}), json!({"do": "pick", "team": -1})] {
            assert_eq!(said(wrong.clone()), None, "{wrong}");
        }
        let teams = json!({"list": [{"id": 1, "name": "\u{202e}"}, {"id": 2, "name": "Bravo 1"}], "places": {"a": 1, "b": 2, "c": 2}, "order": ["a", "b"]});
        let teams = serde_json::from_value::<Teams>(teams).unwrap().checked();
        assert_eq!((teams.list.len(), teams.places.len(), teams.name_of("b"), teams.name_of("a")), (1, 1, Some("Bravo 1"), None));
    }

    #[tokio::test]
    async fn alone_in_a_party_only_the_name_is_sent() {
        let folder = settings::test_folder();
        let app = server::app(String::new(), folder.clone(), Sender::new());
        let _ = share(State(app.clone()), Body(json!({"name": "Kestrel"}))).await.unwrap();
        let relay = TcpListener::bind("127.0.0.1:0").await.unwrap();
        app.party.server.set(format!("ws://{}", relay.local_addr().unwrap())).unwrap();
        let answer = async || {
            let mut socket = accept_async(relay.accept().await.unwrap().0).await.unwrap();
            socket.send(Message::text(json!({"type": "hello", "id": "me", "members": []}).to_string())).await.unwrap();
            socket
        };
        let next = async |socket: &mut WebSocketStream<TcpStream>| loop {
            if let Message::Text(text) = socket.next().await.unwrap().unwrap() {
                break serde_json::from_str::<Value>(&text).unwrap();
            }
        };
        let (name, all) = (json!({"name": "Kestrel"}), json!({"name": "Kestrel", "game": "off"}));
        let moth = || Message::text(json!({"type": "card", "id": "b", "card": {"name": "Moth"}}).to_string());

        let (entered, mut socket) = tokio::join!(create(State(app.clone()), Body(json!({}))), answer());
        let _ = entered.unwrap();
        assert_eq!(next(&mut socket).await, name);
        socket.send(moth()).await.unwrap();
        assert_eq!(next(&mut socket).await, all, "somebody came");
        socket.send(Message::text(json!({"type": "left", "id": "b"}).to_string())).await.unwrap();
        assert_eq!(next(&mut socket).await, name, "the relay forgets the rest");

        // Cut off with somebody there, who is gone when it comes back.
        socket.send(moth()).await.unwrap();
        assert_eq!(next(&mut socket).await, all);
        drop(socket);
        let mut socket = answer().await;
        assert_eq!(next(&mut socket).await, name);
        let _ = leave(State(app.clone()), Body(json!({}))).await;
        fs::remove_dir_all(folder).unwrap();
    }

    #[tokio::test]
    async fn a_pause_is_said_before_the_player_tries() {
        let folder = settings::test_folder();
        let app = server::app(String::new(), folder.clone(), Sender::new());
        let relay = TcpListener::bind("127.0.0.1:0").await.unwrap();
        app.party.server.set(format!("ws://{}", relay.local_addr().unwrap())).unwrap();
        assert_eq!(show(State(app.clone())).await.0["paused"], Value::Null, "not known yet");
        let (mut stream, _) = relay.accept().await.unwrap();
        let mut request = [0; 2048];
        let read = stream.read(&mut request).await.unwrap();
        let request = String::from_utf8_lossy(&request[..read]).to_lowercase();
        assert!(request.starts_with("get /v1/party/2222222222 http/1.1"), "{request}");
        assert!(request.contains("user-agent: citizentelemetry\r\n") && !request.contains("kestrel"), "{request}");
        stream.write_all(b"HTTP/1.1 503 Paused\r\nParty-Refusal: paused\r\nContent-Length: 0\r\n\r\n").await.unwrap();
        for _ in 0..100 {
            if app.party.inner().paused.is_some() {
                break;
            }
            sleep(Duration::from_millis(20)).await;
        }
        assert_eq!(show(State(app.clone())).await.0["paused"], true);
        assert!(timeout(Duration::from_millis(100), relay.accept()).await.is_err(), "not asked again at each refresh");
        fs::remove_dir_all(folder).unwrap();
    }

    #[tokio::test]
    async fn a_party_from_its_start_to_its_end() {
        let folder = settings::test_folder();
        let app = server::app(String::new(), folder.clone(), Sender::new());
        let call = async |path: &'static str, body: Value| match path {
            "create" => create(State(app.clone()), Body(body)).await,
            "join" => join(State(app.clone()), Body(body)).await,
            _ => share(State(app.clone()), Body(body)).await,
        };
        assert_eq!(call("create", json!({})).await.unwrap_err().1, "Write your name in the party first.");
        let _ = call("share", json!({"name": " Kestrel "})).await.unwrap();
        assert_eq!(Choices::load(&folder.join(CHOICES)), Choices { name: Some("Kestrel".into()), ..Choices::default() });
        assert_eq!(call("create", json!({})).await.unwrap_err().0, StatusCode::BAD_GATEWAY, "tests send nothing");

        // A made-up relay. First, it says no, with a body that comes late.
        let relay = TcpListener::bind("127.0.0.1:0").await.unwrap();
        app.party.server.set(format!("ws://{}", relay.local_addr().unwrap())).unwrap();
        let no = async {
            let (mut stream, _) = relay.accept().await.unwrap();
            let _ = stream.read(&mut [0; 2048]).await.unwrap();
            stream.write_all(b"HTTP/1.1 404 Not Found\r\nParty-Refusal: no-party\r\nContent-Length: 20\r\n\r\n").await.unwrap();
        };
        let (refused, ()) = tokio::join!(call("join", json!({"code": "K7QM4RXW2P"})), no);
        assert_eq!(refused.unwrap_err().1, Refused::NoParty.text());
        let hello = json!({"type": "hello", "id": "me", "members": [{"id": "a", "card": {"name": "Nova_77"}, "age": 1000}]});
        let answer = async || {
            let mut socket = accept_async(relay.accept().await.unwrap().0).await.unwrap();
            socket.send(Message::text(hello.to_string())).await.unwrap();
            socket
        };
        let (entered, mut socket) = tokio::join!(call("join", json!({"code": "k7qm 4rxw 2p"})), answer());
        let party = &entered.unwrap()["party"];
        assert_eq!((&party["code"], &party["members"][0]["card"]["name"]), (&json!("K7QM4RXW2P"), &json!("Nova_77")));
        assert_eq!(call("create", json!({})).await.unwrap_err().0, StatusCode::CONFLICT, "one party at a time");
        assert_eq!(call("share", json!({"name": ""})).await.unwrap_err().0, StatusCode::BAD_REQUEST, "a name is needed");

        let sent = loop {
            if let Message::Text(text) = socket.next().await.unwrap().unwrap() {
                break serde_json::from_str::<Value>(&text).unwrap();
            }
        };
        assert_eq!(sent, json!({"name": "Kestrel", "game": "off"}));

        // Every window, phones included, hears of a change: never of a name or the code.
        let state = app.party.state();
        assert_eq!(state["members"], 2);
        let public = format!("{state}{}", app.diagnostic(Value::Null));
        assert!(["Kestrel", "Nova_77", "K7QM"].iter().all(|private| !public.contains(private)));

        socket.send(Message::text(json!({"type": "card", "id": "b", "card": {"name": "Moth", "health": 48}}).to_string())).await.unwrap();
        socket.send(Message::text(json!({"type": "left", "id": "a"}).to_string())).await.unwrap();
        let until = async |ready: &dyn Fn(&Value) -> bool| {
            for _ in 0..500 {
                if ready(&view(&app).0["party"]) {
                    return;
                }
                sleep(Duration::from_millis(10)).await;
            }
            panic!("{}", view(&app).0);
        };
        until(&|party| party["members"].as_array().unwrap().len() == 1 && party["members"][0]["card"]["name"] == "Moth").await;

        // Teams: said to the relay, which decides.
        let next = async |socket: &mut WebSocketStream<TcpStream>| loop {
            if let Message::Text(text) = socket.next().await.unwrap().unwrap() {
                let said = serde_json::from_str::<Value>(&text).unwrap();
                if said["type"] == "team" {
                    break said;
                }
            }
        };
        let teams = |places: Value, reborn: bool| {
            let teams = json!({"list": [{"id": 0, "name": "Alpha 1"}], "places": places, "order": ["me", "b"]});
            Message::text(json!({"type": "teams", "id": "me", "teams": teams, "leader": "me", "reborn": reborn}).to_string())
        };
        socket.send(teams(json!({}), false)).await.unwrap();
        until(&|party| party["leading"] == true && party["teams"][0]["name"] == "Alpha 1" && party["team"].is_null()).await;
        let _ = team(State(app.clone()), Body(json!({"do": "pick", "team": 0}))).await.unwrap();
        assert_eq!(next(&mut socket).await, json!({"type": "team", "do": "pick", "team": 0}));
        assert!(view(&app).0["party"]["team"].is_null(), "not before the relay says so");
        socket.send(teams(json!({"me": 0, "b": 0}), false)).await.unwrap();
        until(&|party| party["team"] == 0 && party["members"][0]["team"] == 0).await;

        // The MAP card, on a phone too: where the others are, and nothing that says who.
        let shown = json!({"name": "Moth", "health": 48, "ship": {"class": "TEST_Hauler", "name": "Hauler"},
            "place": ["Stanton System", "Hurston"], "mission": {"title": "Secret", "done": null, "total": null}});
        socket.send(Message::text(json!({"type": "card", "id": "b", "card": shown}).to_string())).await.unwrap();
        until(&|party| party["members"][0]["card"]["place"][1] == "Hurston").await;
        let dots = app.party.dots();
        let card = json!({"game": null, "place": ["Stanton System", "Hurston"], "pos": null, "jump": null});
        assert_eq!((&dots["party"]["members"][0]["card"], &dots["party"]["members"][0]["team"]), (&card, &json!(0)));
        assert!(["Kestrel", "Moth", "K7QM", "Alpha", "Hauler", "Secret"].iter().all(|private| !dots.to_string().contains(private)));

        // Cut off: it comes back alone, in its place.
        drop(socket);
        until(&|party| party["connected"] == false).await;
        let mut socket = answer().await;
        until(&|party| party["connected"] == true && party["members"][0]["id"] == "a").await;
        // The relay forgot the teams: they are said again.
        let empty = json!({"type": "teams", "id": "me", "teams": {"list": [], "places": {}, "order": ["me"]}, "leader": "me", "reborn": true});
        socket.send(Message::text(empty.to_string())).await.unwrap();
        let again = next(&mut socket).await;
        assert_eq!((&again["do"], &again["teams"]["places"]), (&json!("restore"), &json!({"b": 0, "me": 0})));
        assert_eq!(view(&app).0["party"]["team"], 0, "kept meanwhile");
        let news = view(&app).0["party"]["news"].clone();
        let news: Vec<_> = news.as_array().unwrap().iter().map(|line| format!("{} {}", line["name"], line["text"])).collect();
        // Nova_77 was already there, left, and came back at once: nothing to say.
        let expected = [
            r#""Moth" "left the party""#,
            r#""Kestrel" "joined Alpha 1""#,
            r#""Moth" "joined Alpha 1""#,
            r#""Moth" "joined the party""#,
            r#""Kestrel" "joined the party""#,
        ];
        assert_eq!(news, expected);

        assert_eq!(team(State(app.clone()), Body(json!({"do": "add"}))).await.unwrap_err().0, StatusCode::BAD_REQUEST);
        let Json(left) = leave(State(app.clone()), Body(json!({}))).await;
        assert_eq!((&left["party"], &left["lost"]), (&Value::Null, &Value::Null));
        let goodbye = async { while !matches!(socket.next().await, Some(Ok(Message::Close(_))) | None) {} };
        timeout(Duration::from_secs(5), goodbye).await.expect("the relay is told");
        fs::remove_dir_all(folder).unwrap();
    }
}
