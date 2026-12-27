//! Missions read from Game.log lines.
//!
//! The game writes every accepted contract, each objective and the end of each mission. The notification
//! texts are in the game's language, so missions and objectives are keyed on the technical lines (ids,
//! states, tags); the texts are only shown. Only mission data is kept: never the player's name, ids,
//! addresses or hardware, which the log also holds.

use std::{
    borrow::Cow,
    cmp::Reverse,
    collections::{HashMap, HashSet},
    sync::LazyLock,
};

use regex_lite::Regex;
use serde_json::{Value, json};

use crate::{frame::Values, game_tables::Brief, injuries::InjuryTracker};

const ZERO_GUID: &str = "00000000-0000-0000-0000-000000000000";
/// Ended missions shown, newest first, so the card can say how they ended.
const MAX_ENDED: usize = 5;
/// Objectives shown per mission (the newest).
const MAX_OBJECTIVES: usize = 6;
/// A notification text spread over more lines than this is given up.
const MAX_NOTIFICATION_LINES: usize = 12;
/// The state of a mission the game dropped without a word (see `MissionTracker::enter_universe`).
const DROPPED: &str = "interrupted";
const NOTIFICATION_START: &str = "<SHUDEvent_OnNotification> Added notification \"";
const TRACKED_CONTRACT: &str = "actor.state.tracked_contract.details.";
/// There for as long as the player tracks a contract.
const TRACKED_REVISION: &str = "actor.state.tracked_contract.revision";

/// `GUID` in a pattern stands for a mission id.
macro_rules! patterns {
    ($($name:ident = $pattern:expr;)*) => {$(
        static $name: LazyLock<Regex> = LazyLock::new(|| {
            let guid = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
            Regex::new(&$pattern.replace("GUID", guid)).expect("a valid pattern")
        });
    )*};
}

patterns! {
    ACCEPT = r"SendCommsNotification (?P<tags>\S+) - \[[^\]]*\] - Mission: \[(?P<id>GUID)\]";
    MARKER = concat!(
        r"<CLocalMissionPhaseMarker::CreateMarker> .*?missionId \[(?P<id>GUID)\], generator name \[(?P<generator>[^\]]*)\], ",
        r"contract \[(?P<contract>[^\]]*)\], contractDefinitionId\[(?P<definition>GUID)\], objectiveId \[(?P<objective>[^\]]*)\]",
    );
    MARKER_ZONE = r" zoneHostId \[(?P<zone>\d+)\]";
    PLANET = r"> Planet '(?P<name>[A-Za-z]+\d[a-z]?)' \(entity (?P<zone>\d+)\)";
    NOTIFICATION = concat!(
        r#"(?s)Added notification "(?P<text>.*?)" \[\d+\] to queue\..*?MissionId: \[(?P<id>GUID)\], "#,
        r"ObjectiveId: \[(?P<objective>[^\]]*)\]",
    );
    UPSERTED = concat!(
        r"<ObjectiveUpserted> .*?mission_id (?P<id>GUID) - objective_id (?P<objective>\S+) - ",
        r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+) - created \d+ - flags=(?P<flags>\S*)",
    );
    OBJECTIVE_COMPLETE = concat!(
        r"<ObjectiveComplete> .*?mission_id (?P<id>GUID) - objective_id (?P<objective>\S+) - ",
        r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+)",
    );
    ACTIVE_OBJECTIVE = concat!(
        r"<CMissionLogEntry::UpdateActiveObjective> Objective updated id=(?P<objective>[^,\s]+), ",
        r"flags=(?P<flags>\S*), hidden=\d, hiddenInUI=(?P<hidden>\d), .*?\[Text=(?P<text>.*?)\] \[Team_",
    );
    MISSION_ENDED = r"<MissionEnded> .*?mission_id (?P<id>GUID) - mission_state MISSION_STATE_(?P<state>[A-Z_]+)";
    END_MISSION = r"<EndMission> .*?MissionId\[(?P<id>GUID)\] .*?CompletionType\[(?P<type>\w+)\] Reason\[(?P<reason>[^\]]*)\]";
    DATABANK_ADD = r"<CObjectiveMarkerComponent::AddToPlayerDataBank> .*?missionId\[(?P<id>GUID)\]";
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum ObjectiveState {
    Active,
    Completed,
    Failed,
    Withdrawn,
}

#[derive(Debug)]
struct Objective {
    id: String,
    text: Option<String>,
    state: ObjectiveState,
    hidden: bool,
    /// A notification named it already.
    announced: bool,
}

#[derive(Debug)]
pub struct Mission {
    pub id: String,
    pub title: Option<String>,
    pub contract: Option<String>,
    /// Who gives it, as the game names it (a contract board).
    pub generator: Option<String>,
    pub definition_id: Option<String>,
    pub kind: Option<String>,
    pub organization: Option<String>,
    /// The planet or moon of its last marker, as the game's files name it ("nyx1", "stanton2c"). None in space.
    world: Option<String>,
    /// "active", or how it ended. "interrupted": gone, the game never said how.
    pub state: &'static str,
    pub accepted_at: Option<String>,
    pub ended_at: Option<String>,
    /// This log has its accept lines (else it began in the session before).
    pub accepted: bool,
    /// 'Contract Accepted' was shown: the only sign of some missions. With the game in English.
    pub announced: bool,
    /// Another player took it and shared it. With the game in English.
    shared: bool,
    /// How the game says it ended, and why: 'Complete', 'Mission Ended'.
    pub ending: Option<(String, String)>,
    objectives: Vec<Objective>,
}

/// `<2030-01-01T10:00:00.000Z>` at the start of a line: the time, and what follows.
pub fn timestamp(line: &str) -> Option<(&str, &str)> {
    let (time, rest) = line.strip_prefix('<')?.split_once('>')?;
    let (day, hour) = (time.get(..11)?, time.get(11..)?.strip_suffix('Z')?);
    let digits = day.bytes().zip(*b"0000-00-00T").all(|(byte, like)| if like == b'0' { byte.is_ascii_digit() } else { byte == like });
    let clock = !hour.is_empty() && hour.bytes().all(|byte| byte.is_ascii_digit() || byte == b':' || byte == b'.');
    (digits && clock).then_some((time, rest))
}

pub fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// '  Go to Yela\n: ' → 'Go to Yela': the game ends notification texts with ': '.
fn clean_text(text: &str) -> String {
    one_line(text).trim_end_matches([':', ' ']).to_owned()
}

/// 'Received Blueprint: ParaMed Refill: ' → 'ParaMed Refill'. In the game's language: only English is read.
fn blueprint_name(text: &str) -> Option<String> {
    let (label, name) = text.split_once(':')?;
    let name = clean_text(name);
    (one_line(label).eq_ignore_ascii_case("received blueprint") && !name.is_empty()).then_some(name)
}

/// The log's own objective text, unless it is a template ('Go to ~mission(Location)') or a label for a
/// value the log never gives ('Ship Health:').
fn plain_objective_text(text: &str) -> Option<String> {
    let text = text.trim();
    let plain = !text.is_empty() && !text.ends_with(':') && !text.contains(['~', '%']) && !text.starts_with('<');
    plain.then(|| clean_text(text))
}

/// The shortest of the tags that start this way, without the prefix.
fn tag_value(tags: &str, prefix: &str) -> Option<String> {
    let values = tags.split(',').filter_map(|tag| tag.trim_start_matches('+').strip_prefix(prefix));
    values.filter(|value| !value.is_empty()).min_by_key(|value| value.chars().count()).map(str::to_owned)
}

fn fill(field: &mut Option<String>, value: Option<&str>) {
    if field.as_ref().is_none_or(String::is_empty) && value.is_some() {
        *field = value.map(str::to_owned);
    }
}

impl Mission {
    fn new(id: &str) -> Self {
        Self {
            id: id.into(),
            title: None,
            contract: None,
            generator: None,
            definition_id: None,
            kind: None,
            organization: None,
            world: None,
            state: "active",
            accepted_at: None,
            ended_at: None,
            accepted: false,
            announced: false,
            shared: false,
            ending: None,
            objectives: Vec::new(),
        }
    }

    pub fn active(&self) -> bool {
        self.state == "active"
    }

    fn end(&mut self, state: &'static str, time: Option<&str>) {
        if state == "ended" && !self.active() {
            return;
        }
        self.state = state;
        fill(&mut self.ended_at, time);
    }

    /// What this log does not say, from the session before.
    pub fn complete_from(&mut self, old: &Self) {
        fill(&mut self.title, old.title.as_deref());
        fill(&mut self.contract, old.contract.as_deref());
        fill(&mut self.generator, old.generator.as_deref());
        fill(&mut self.definition_id, old.definition_id.as_deref());
        fill(&mut self.kind, old.kind.as_deref());
        fill(&mut self.organization, old.organization.as_deref());
        fill(&mut self.world, old.world.as_deref());
        fill(&mut self.accepted_at, old.accepted_at.as_deref());
        self.shared |= old.shared;
        for objective in self.objectives.iter_mut().filter(|objective| objective.text.is_none()) {
            objective.text = old.objectives.iter().find(|known| known.id == objective.id).and_then(|known| known.text.clone());
        }
    }

    fn view(&self, tracked: bool, briefs: Option<&Briefs>) -> Value {
        let brief = self.definition_id.as_ref().and_then(|id| briefs?.get(id));
        // The log's title is filled in; the game's own may hold [placeholders]: only as a stand-in.
        let stand_in = || brief?.title.as_deref().filter(|title| !title.contains('['));
        let shown = self.objectives.iter().filter(|objective| !objective.hidden && objective.state != ObjectiveState::Withdrawn);
        let shown: Vec<_> = shown.filter_map(|objective| Some((objective.text.as_deref().filter(|text| !text.is_empty())?, objective.state))).collect();
        let current = shown.iter().rev().find(|(_, state)| *state == ObjectiveState::Active).filter(|_| self.active());
        let objectives: Vec<_> = shown[shown.len().saturating_sub(MAX_OBJECTIVES)..]
            .iter()
            .map(|(text, state)| {
                let state = match state {
                    ObjectiveState::Completed => "completed",
                    ObjectiveState::Failed => "failed",
                    _ => "active",
                };
                json!({"text": text, "state": state})
            })
            .collect();
        let mut view = json!({
            "id": self.id,
            "title": self.title.as_deref().filter(|title| !title.is_empty()).or_else(stand_in),
            "contract": self.contract,
            "type": self.kind,
            "organization": self.organization,
            "state": self.state,
            "tracked": tracked,
            "acceptedAt": self.accepted_at,
            "endedAt": self.ended_at,
            "objective": current.map(|(text, _)| text),
            "objectives": objectives,
            "description": brief.and_then(|brief| brief.description.as_deref()),
            "definitionId": self.definition_id,
        });
        if let Some(world) = self.world.as_ref().filter(|_| self.active()) {
            view["world"] = json!(world);
        }
        if self.shared {
            view["shared"] = true.into();
        }
        view
    }
}

/// A notification whose text goes on over the next lines.
struct Pending {
    text: String,
    lines: usize,
    time: Option<String>,
}

/// The game's own texts, by contract id.
pub type Briefs = HashMap<String, Brief>;

/// A blueprint the game says the player received. The line names no mission.
pub struct Blueprint {
    pub name: String,
    pub at: String,
}

/// Builds the missions (and the injuries and blueprints) from Game.log lines, fed in order.
#[derive(Default)]
pub struct MissionTracker {
    /// In the order they came.
    pub missions: Vec<Mission>,
    /// The mission of each objective.
    owners: HashMap<String, String>,
    tracked: Option<String>,
    /// The planets and moons by the number markers call them: another one on each server.
    worlds: HashMap<String, String>,
    /// The game quit at the end of this log.
    pub closed: bool,
    pub injuries: InjuryTracker,
    /// In the order they came.
    pub blueprints: Vec<Blueprint>,
    /// The title of the contract another player shares, until one is accepted.
    shared: Option<String>,
    pending: Option<Pending>,
}

impl MissionTracker {
    pub fn find(&self, id: &str) -> Option<&Mission> {
        self.missions.iter().find(|mission| mission.id == id)
    }

    fn mission(&mut self, id: &str) -> &mut Mission {
        let index = self.missions.iter().position(|mission| mission.id == id).unwrap_or_else(|| {
            self.missions.push(Mission::new(id));
            self.missions.len() - 1
        });
        let mission = &mut self.missions[index];
        if mission.state == DROPPED {
            mission.state = "active"; // the game speaks of it again
        }
        mission
    }

    /// The player enters the universe, maybe again after the menu: the game tells once more the missions they still
    /// have, and nothing of those it dropped.
    fn enter_universe(&mut self) {
        for mission in self.missions.iter_mut().filter(|mission| mission.active()) {
            mission.state = DROPPED;
        }
    }

    fn objective(&mut self, mission: &str, id: &str) -> &mut Objective {
        if !self.mission(mission).objectives.iter().any(|objective| objective.id == id) {
            self.owners.insert(id.into(), mission.into());
            let new = Objective { id: id.into(), text: None, state: ObjectiveState::Active, hidden: false, announced: false };
            self.mission(mission).objectives.push(new);
        }
        let objectives = &mut self.mission(mission).objectives;
        objectives.iter_mut().find(|objective| objective.id == id).expect("just added")
    }

    pub fn feed(&mut self, line: &str) {
        let (time, body) = timestamp(line).map_or((None, line), |(time, rest)| (Some(time), rest.strip_prefix(' ').unwrap_or(rest)));
        if let Some(mut pending) = self.pending.take() {
            pending.text.push('\n');
            pending.text.push_str(body);
            pending.lines += 1;
            if !self.notification(&pending.text, pending.time.as_deref()) && pending.lines < MAX_NOTIFICATION_LINES {
                self.pending = Some(pending);
            }
        } else if body.contains(NOTIFICATION_START) {
            if !self.notification(body, time) {
                self.pending = Some(Pending { text: body.into(), lines: 1, time: time.map(str::to_owned) });
            }
        } else if body.contains('<') || body.contains("SendCommsNotification ") {
            self.event(body, time);
        }
    }

    fn event(&mut self, body: &str, time: Option<&str>) {
        if body.contains("<CObjectiveMarkerComponent::AddToPlayerDataBank>") {
            if let Some(found) = DATABANK_ADD.captures(body).filter(|found| &found["id"] != ZERO_GUID) {
                self.mission(&found["id"]);
                self.tracked = Some(found["id"].into());
            }
        } else if body.contains("<ObjectiveUpserted>") {
            if let Some(found) = UPSERTED.captures(body) {
                self.objective_state(&found["id"], &found["objective"], &found["state"], Some(&found["flags"]));
            }
        } else if body.contains("<CMissionLogEntry::UpdateActiveObjective>") {
            if let Some(found) = ACTIVE_OBJECTIVE.captures(body) {
                // This line has no mission id: only objectives already seen are updated.
                let Some(mission) = self.owners.get(&found["objective"]).cloned() else { return };
                // The game may still write some while it leaves the universe: no sign that the player has it.
                if self.find(&mission).is_some_and(|mission| mission.state == DROPPED) {
                    return;
                }
                let objective = self.objective(&mission, &found["objective"]);
                objective.hidden = &found["hidden"] == "1" || found["flags"].split('|').any(|flag| flag == "Hidden");
                if objective.text.is_none() {
                    objective.text = plain_objective_text(&found["text"]);
                }
            }
        } else if body.contains("<ObjectiveComplete>") {
            if let Some(found) = OBJECTIVE_COMPLETE.captures(body) {
                self.objective_state(&found["id"], &found["objective"], &found["state"], None);
            }
        } else if body.contains("SendCommsNotification ") && body.contains("MissionAccept") {
            if let Some(found) = ACCEPT.captures(body) {
                let mission = self.mission(&found["id"]);
                fill(&mut mission.kind, tag_value(&found["tags"], "Missions.MissionType.").as_deref());
                fill(&mut mission.organization, tag_value(&found["tags"], "Missions.Organization.").as_deref());
                if let Some((kind, _)) = mission.kind.as_deref().and_then(|kind| kind.split_once('.')) {
                    mission.kind = Some(kind.into());
                }
                fill(&mut mission.accepted_at, time);
                mission.accepted = true;
            }
        } else if body.contains("<CLocalMissionPhaseMarker::CreateMarker>") {
            if let Some(found) = MARKER.captures(body) {
                // A marker inside a building or a ship is in a zone of its own: the planet said before stays.
                let world = MARKER_ZONE.captures(body).and_then(|zone| self.worlds.get(&zone["zone"]).cloned());
                let mission = self.mission(&found["id"]);
                mission.world = world.or(mission.world.take());
                if !found["contract"].is_empty() {
                    mission.contract = Some(found["contract"].into());
                }
                fill(&mut mission.generator, Some(&found["generator"]).filter(|name| !name.is_empty()));
                mission.definition_id = Some(found["definition"].to_lowercase());
                fill(&mut mission.accepted_at, time);
                mission.accepted = true;
                if mission.active() && !found["objective"].is_empty() {
                    self.objective(&found["id"], &found["objective"]);
                }
            }
        } else if body.contains("<MissionEnded>") {
            if let Some(found) = MISSION_ENDED.captures(body) {
                let mission = self.mission(&found["id"]);
                let precise = matches!(mission.state, "completed" | "failed" | "abandoned");
                match &found["state"] {
                    "COMPLETED" if !precise => mission.end("completed", time),
                    "FAILED" if !precise => mission.end("failed", time),
                    _ => mission.end("ended", time),
                }
            }
        } else if body.contains("<EndMission>") {
            if let Some(found) = END_MISSION.captures(body) {
                // The most precise end; MissionEnded comes before or after it.
                let state = match &found["type"] {
                    "Complete" => "completed",
                    "Fail" => "failed",
                    "Abandon" => "abandoned",
                    _ => "ended",
                };
                let mission = self.mission(&found["id"]);
                mission.end(state, time);
                mission.ending = Some((found["type"].into(), found["reason"].into()));
            }
        } else if body.contains("> Planet '") {
            if let Some(found) = PLANET.captures(body) {
                self.worlds.insert(found["zone"].into(), found["name"].to_lowercase());
            }
        } else if body.contains("<MED BED HEAL>") {
            self.injuries.surgery(body);
        } else if body.contains("<Join PU>") {
            self.enter_universe();
        } else if body.contains("<SystemQuit>") {
            self.closed = true;
        }
    }

    fn objective_state(&mut self, mission: &str, id: &str, state: &str, flags: Option<&str>) {
        // phase_… objectives are the mission's overall phase, never shown.
        if mission == ZERO_GUID || id.starts_with("phase_") {
            return;
        }
        let objective = self.objective(mission, id);
        objective.state = match state {
            "INPROGRESS" => ObjectiveState::Active,
            "COMPLETED" => ObjectiveState::Completed,
            "FAILED" => ObjectiveState::Failed,
            "WITHDRAWN" => ObjectiveState::Withdrawn,
            _ => objective.state,
        };
        if let Some(flags) = flags {
            objective.hidden = flags.split('|').any(|flag| matches!(flag, "Hidden" | "HiddenInUI"));
        }
    }

    /// Handle a whole notification; false while its text is not complete yet.
    fn notification(&mut self, text: &str, time: Option<&str>) -> bool {
        let Some(found) = NOTIFICATION.captures(text) else { return false };
        let (id, text) = (&found["id"], &found["text"]);
        if let Some(name) = blueprint_name(text) {
            self.blueprints.push(Blueprint { name, at: time.unwrap_or_default().into() });
            return true;
        }
        // 'Contract Accepted:  Title: ' → ('contract accepted', 'Title').
        let (label, content) = text.split_once(':').unwrap_or(("", text));
        let (label, content) = (one_line(label).to_lowercase(), clean_text(content));
        if id == ZERO_GUID {
            if label == "contract shared" {
                self.shared = Some(content);
            } else {
                self.injuries.notification(text, time);
            }
            return true;
        }
        let objective = found["objective"].trim();
        if objective.is_empty() {
            let accepted = label == "contract accepted";
            // The offer may still say ~mission(Contractor|Title): the game names it once accepted.
            let shared = accepted && self.shared.take().is_some_and(|title| title == content || title.contains("~mission("));
            let mission = self.mission(id);
            mission.announced |= accepted;
            mission.shared |= shared;
            if mission.title.is_none() && !content.is_empty() {
                mission.title = Some(content);
            }
            fill(&mut mission.accepted_at, time);
            return true;
        }
        let objective = self.objective(id, objective);
        if !content.is_empty() {
            objective.text = Some(content);
        }
        match label.as_str() {
            "objective complete" | "objective completed" => objective.state = ObjectiveState::Completed,
            "objective failed" => objective.state = ObjectiveState::Failed,
            "new objective" | "objective updated" => {}
            // In another language an objective's second notification is its end.
            _ if objective.announced => objective.state = ObjectiveState::Completed,
            _ => {}
        }
        objective.announced = true;
        objective.hidden = false;
        true
    }

    /// The log names each mission's contract, never its brief.
    pub fn has_contracts(&self) -> bool {
        self.missions.iter().any(|mission| mission.definition_id.is_some())
    }

    /// {trackedId, missions}: the active ones, then the last ended. Not those dropped: how they ended is unknown.
    pub fn snapshot(&self, briefs: Option<&Briefs>) -> (Option<&str>, Vec<Value>) {
        let tracked = self.tracked.as_deref().filter(|id| self.find(id).is_some_and(Mission::active));
        let mut ended: Vec<_> = self.missions.iter().enumerate().filter(|(_, mission)| !mission.active() && mission.state != DROPPED).collect();
        ended.sort_by_key(|(index, mission)| Reverse((mission.ended_at.as_deref().unwrap_or_default(), *index)));
        let ended = ended.into_iter().take(MAX_ENDED).map(|(_, mission)| mission);
        let missions = self.missions.iter().filter(|mission| mission.active()).chain(ended);
        (tracked, missions.map(|mission| mission.view(tracked == Some(&mission.id), briefs)).collect())
    }

    /// Missions that began in the session before (crash or Alt+F4), not looked up there yet.
    pub fn untitled<'a>(&'a mut self, looked_up: &'a HashSet<String>) -> impl Iterator<Item = &'a mut Mission> {
        self.missions.iter_mut().filter(|mission| mission.title.is_none() && !mission.accepted && !looked_up.contains(&mission.id))
    }
}

/// What the state says before any log is found.
pub fn none() -> Value {
    json!({"available": false, "branch": null, "gameClosed": false, "trackedId": null, "missions": []})
}

// --- the mission the game says is tracked (telemetry, 5.0 and later) ------------------------------

struct Contract {
    id: Option<String>,
    title: Option<String>,
    giver: Option<String>,
    objective: Option<String>,
    progress: Value,
    ends_at: Option<String>,
}

/// A whole number from the stream (int64 values arrive as text).
fn count(value: Option<&Value>) -> Option<u64> {
    match value? {
        Value::String(text) => text.trim().parse().ok().filter(|_| !text.trim().starts_with('+')),
        value => value.as_u64(),
    }
}

/// The game sends the tracked contract's details once, each time they change, then only their number: the last ones
/// received hold until the next, or until nothing is tracked.
pub fn keep_tracked_contract(before: &Values, values: &mut Values) {
    let details = |values: &Values| -> Vec<(String, Value)> {
        let found = values.iter().filter(|(path, _)| path.starts_with(TRACKED_CONTRACT));
        found.map(|(path, value)| (path.clone(), value.clone())).collect()
    };
    if values.contains_key(TRACKED_REVISION) && details(values).is_empty() {
        values.extend(details(before));
    }
}

/// The contract the game says the player tracks; None when it sends none (4.10) or an empty one.
fn tracked_contract(values: &Values) -> Option<Contract> {
    let get = |key: &str| values.get(&format!("{TRACKED_CONTRACT}{key}"));
    let text = |key: &str| get(key).and_then(Value::as_str).map(str::trim).filter(|text| !text.is_empty()).map(str::to_owned);
    let (id, title) = (text("contract_id"), text("title"));
    if id.is_none() && title.is_none() {
        return None;
    }
    let ends_at = count(get("ends_at_unix_ms")).filter(|ends| *ends > 0).and_then(|ends| {
        let time = chrono::DateTime::from_timestamp_millis(ends.try_into().ok()?)?.format("%Y-%m-%dT%H:%M:%SZ").to_string();
        (time.len() == 20).then_some(time)
    });
    let progress = count(get("objectives_total")).filter(|total| *total > 0).map_or(Value::Null, |total| {
        json!({"done": count(get("objectives_completed")).unwrap_or(0).min(total), "total": total})
    });
    Some(Contract { id, title, giver: text("giver_name"), objective: text("current_objective.text"), progress, ends_at })
}

/// The log's missions with the game's own tracked contract, which wins over the log's guess: that mission
/// is the tracked one, with its current objective, progress and end time. A contract the log does not know
/// is shown from the telemetry alone. Without one, the missions as they are.
pub fn with_tracked_contract<'a>(snapshot: &'a Value, values: &Values) -> Cow<'a, Value> {
    let Some(contract) = tracked_contract(values) else { return Cow::Borrowed(snapshot) };
    let mut missions = snapshot["missions"].as_array().cloned().unwrap_or_default();
    let active = |mission: &Value| mission["state"] == "active";
    let by_id = contract.id.as_deref().and_then(|id| missions.iter().position(|mission| mission["id"] == id || mission["definitionId"] == id));
    if by_id.is_some_and(|index| !active(&missions[index])) {
        return Cow::Borrowed(snapshot); // the log saw it end: the stream may lag behind
    }
    let by_title = || {
        let title = contract.title.as_ref()?.to_lowercase();
        missions.iter().position(|mission| active(mission) && mission["title"].as_str().unwrap_or_default().to_lowercase() == title)
    };
    let index = by_id.or_else(by_title).unwrap_or_else(|| {
        let index = missions.iter().filter(|mission| active(mission)).count();
        let id = format!("tracked-{}", contract.id.as_deref().unwrap_or("contract"));
        let mission = json!({
            "id": id, "title": null, "contract": null, "type": null, "organization": null, "state": "active",
            "tracked": true, "acceptedAt": null, "endedAt": null, "objective": null, "objectives": [],
            "description": null, "definitionId": null,
        });
        missions.insert(index, mission);
        index
    });
    for (other, mission) in missions.iter_mut().enumerate() {
        mission["tracked"] = (other == index).into();
    }
    let mission = &mut missions[index];
    if mission["title"].as_str().is_none_or(str::is_empty) {
        mission["title"] = json!(contract.title);
    }
    if let Some(objective) = contract.objective {
        if mission["objectives"].as_array().is_none_or(Vec::is_empty) {
            mission["objectives"] = json!([{"text": objective, "state": "active"}]);
        }
        mission["objective"] = objective.into();
    }
    mission["giver"] = json!(contract.giver);
    mission["progress"] = contract.progress;
    mission["endsAt"] = json!(contract.ends_at);
    let mut merged = snapshot.clone();
    merged["available"] = true.into();
    merged["trackedId"] = mission["id"].clone();
    merged["trackedBy"] = "game".into();
    merged["missions"] = missions.into();
    Cow::Owned(merged)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::injuries;

    /// Made by tools/game_log_cases.py: the Python app's answers.
    #[test]
    fn the_missions_are_the_python_apps() {
        let cases: Value = serde_json::from_str(include_str!("../tests/data/game_log.json")).unwrap();
        let text = |value: &Value| value.as_str().map(Box::from);
        let brief = |brief: &Value| Brief { title: text(&brief["title"]), description: text(&brief["description"]) };
        let briefs: Briefs = cases["briefs"].as_object().unwrap().iter().map(|(id, found)| (id.clone(), brief(found))).collect();
        for case in cases["logs"].as_array().unwrap() {
            let mut tracker = MissionTracker::default();
            for line in case["lines"].as_array().unwrap() {
                tracker.feed(line.as_str().unwrap());
            }
            for (briefs, expected) in [(None, &case["snapshot"]), (Some(&briefs), &case["briefed"])] {
                let (tracked, missions) = tracker.snapshot(briefs);
                assert_eq!(json!({"trackedId": tracked, "missions": missions}), *expected, "{}", case["name"]);
            }
            assert_eq!(injuries::view(&tracker.injuries.snapshot(), &HashMap::new()), case["injuries"], "{}", case["name"]);
            assert_eq!(tracker.closed, case["closed"], "{}", case["name"]);
        }
    }

    #[test]
    fn a_mission_the_game_does_not_tell_again_is_gone() {
        const ID: &str = "11111111-2222-3333-4444-555555555555";
        const OBJECTIVE: &str = "aaaaaaaa-2222-3333-4444-555555555555";
        let line = |body: &str| format!("<2030-01-01T10:00:00.000Z> [Notice] {body}");
        let join = line("<Join PU> address[made-up] port[1] shard[made_up_010]");
        let told = line(&format!(
            "<SHUDEvent_OnNotification> Added notification \"Contract Accepted:  Made-up Patrol: \" [1] to queue. New queue size: 1, \
             MissionId: [{ID}], ObjectiveId: [] [Missions]"
        ));
        let marker = line(&format!("<CObjectiveMarkerComponent::AddToPlayerDataBank> Marker_1 - missionId[{ID}], objectiveId[{OBJECTIVE}]"));
        let step = line(&format!(
            "<ObjectiveUpserted> Received push message for: mission_id {ID} - objective_id {OBJECTIVE} - \
             state MISSION_OBJECTIVE_STATE_INPROGRESS - created 1 - flags=ShowInLog|"
        ));
        let late = line(&format!(
            "<CMissionLogEntry::UpdateActiveObjective> Objective updated id={OBJECTIVE}, flags=ShowInLog|, hidden=0, hiddenInUI=0, \
             markerHidden=0, uiDisplay[Priority=1][Text=Go there] [Team_MissionFeatures]"
        ));
        let end = line(&format!("<EndMission> Ending mission. MissionId[{ID}] CompletionType[Complete] Reason[Mission Ended]"));
        let mut tracker = MissionTracker::default();
        let mut after = |lines: &[&String]| {
            lines.iter().for_each(|line| tracker.feed(line));
            let (tracked, missions) = tracker.snapshot(None);
            (tracked.is_some(), missions.iter().map(|mission| mission["state"].as_str().unwrap().to_owned()).collect::<Vec<_>>())
        };
        assert_eq!(after(&[&join, &told, &marker, &step]), (true, vec!["active".into()]));
        assert_eq!(after(&[&join]), (false, vec![]), "back from the menu");
        assert_eq!(after(&[&late]), (false, vec![]), "a late line does not bring it back");
        assert_eq!(after(&[&told]), (true, vec!["active".into()]), "the player still had it");
        assert_eq!(after(&[&end, &join]), (false, vec!["completed".into()]), "one that ended stays so");
    }

    #[test]
    fn a_contract_another_player_shared_is_told_apart() {
        let told = |text: &str, id: &str| {
            format!("<2030-01-01T10:00:00.000Z> [Notice] <SHUDEvent_OnNotification> Added notification \"{text}: \" [1] to queue. New queue size: 1, MissionId: [{id}], ObjectiveId: [] [T]")
        };
        let id = |number: u8| format!("11111111-2222-3333-4444-00000000000{number}");
        let mut tracker = MissionTracker::default();
        for (text, id) in [
            ("Contract Shared: Test Patrol", ZERO_GUID.to_owned()), ("Contract Accepted:  Test Patrol", id(1)), ("Contract Accepted:  Test Patrol", id(2)),
            ("Contract Shared: ~mission(Contractor|Title)", ZERO_GUID.to_owned()), ("Contract Accepted:  Test Haul", id(3)),
            ("Contract Shared: Not Taken", ZERO_GUID.to_owned()), ("Contract Accepted:  Mine", id(4)),
        ] {
            tracker.feed(&told(text, &id));
        }
        let shared: Vec<_> = tracker.snapshot(None).1.iter().map(|mission| mission["shared"] == true).collect();
        assert_eq!(shared, [true, false, true, false]);
    }

    #[test]
    fn the_tracked_contract_holds_between_two_changes() {
        let title = format!("{TRACKED_CONTRACT}title");
        let frame = |values: Value| values.as_object().unwrap().clone();
        let mut shown = Values::new();
        // The title seen after each frame.
        let mut follow = |values: Value| {
            let mut values = frame(values);
            keep_tracked_contract(&shown, &mut values);
            shown = values;
            shown.get(&title).cloned()
        };
        assert_eq!(follow(json!({TRACKED_REVISION: 1, &title: "Made-up Patrol"})), Some("Made-up Patrol".into()));
        assert_eq!(follow(json!({TRACKED_REVISION: 1})), Some("Made-up Patrol".into()));
        assert_eq!(follow(json!({TRACKED_REVISION: 2})), Some("Made-up Patrol".into()), "the new ones come shortly after");
        assert_eq!(follow(json!({TRACKED_REVISION: 2, &title: "Made-up Delivery"})), Some("Made-up Delivery".into()));
        assert_eq!(follow(json!({"actor.state.crime_stat": 0})), None, "nothing is tracked any more");
        assert_eq!(follow(json!({TRACKED_REVISION: 3})), None);
    }

    #[test]
    fn the_tracked_contract_is_the_python_apps() {
        let cases: Value = serde_json::from_str(include_str!("../tests/data/game_log.json")).unwrap();
        for case in cases["contracts"].as_array().unwrap() {
            let merged = with_tracked_contract(&case["snapshot"], case["values"].as_object().unwrap());
            assert_eq!(*merged, case["expected"], "{}", case["values"]);
        }
    }

    #[test]
    fn only_a_whole_time_starts_a_line() {
        assert_eq!(timestamp("<2030-01-01T10:00:00.000Z> x"), Some(("2030-01-01T10:00:00.000Z", " x")));
        for line in ["", "<", "2030", "<2030-01-01T10:00:00>", "<2030-01-01TZ>", "<2030-01-0éT10Z>", "<2030-01-01 10:00Z>", "<EM4>x"] {
            assert_eq!(timestamp(line), None, "{line}");
        }
    }

    #[test]
    fn a_marker_says_the_planet_of_its_mission() {
        let mut tracker = MissionTracker::default();
        let id = "11111111-2222-3333-4444-555555555555";
        let marker = |zone: u32| {
            format!(
                "<2030-01-01T10:00:02.000Z> [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [{id}], \
                 generator name [Board], contract [Test], contractDefinitionId[{id}], objectiveId [go], markerEntityId [7], \
                 zoneHostId [{zone}], position [x: 1.5, y: -2.5, z: 3.5]"
            )
        };
        let world = |tracker: &MissionTracker| tracker.snapshot(None).1[0].get("world").cloned();
        tracker.feed(&marker(41));
        assert_eq!(world(&tracker), None, "a zone nothing names");
        tracker.feed("<2030-01-01T10:00:03.000Z> [Notice] <Planet CPU Maps Loaded> Planet 'pyro5e' (entity 42) CPU maps: splat 4096x2048");
        tracker.feed(&marker(42));
        assert_eq!(world(&tracker), Some("pyro5e".into()));
        tracker.feed(&marker(43));
        assert_eq!(world(&tracker), Some("pyro5e".into()), "in a building there");
        tracker.feed(&format!("<2030-01-01T10:00:04.000Z> [Notice] <MissionEnded> x mission_id {id} - mission_state MISSION_STATE_COMPLETED"));
        assert_eq!(world(&tracker), None, "over");
    }

    #[test]
    fn a_medical_bed_surgery_treats_the_injuries_of_the_log() {
        let mut tracker = MissionTracker::default();
        let zero = "MissionId: [00000000-0000-0000-0000-000000000000], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]";
        for (time, part) in [("10:00:01", "Torso"), ("10:00:02", "Left arm")] {
            let text = format!("Minor Injury Detected - {part} - Tier 3 Treatment Required: ");
            tracker.feed(&format!("<2030-01-01T{time}.000Z> [Notice] {NOTIFICATION_START}{text}\" [7] to queue. New queue size: 1, {zero}"));
        }
        assert_eq!(tracker.injuries.snapshot().len(), 2);
        tracker.feed(
            "<2030-01-01T10:00:09.000Z> [Notice] <MED BED HEAL> Actor: TestPilot (Non-Authoritative CLIENT: TestPilot) | \
             [CEntityComponentMedBed::HandleComponentEvent:1101] | -> Perform surgery event Success, med bed name: Bed_Test, \
             vehicle name: @vehicle_Test, head: false torso: true leftArm: true rightArm: false leftLeg: false rightLeg: false \
             [Team_ActorFeatures][Actor]",
        );
        assert!(tracker.injuries.snapshot().is_empty());
    }
}
