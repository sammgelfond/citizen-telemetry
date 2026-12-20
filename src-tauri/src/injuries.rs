//! Injuries the game announces in Game.log, for the ON FOOT STATUS card.
//!
//! The log says when an injury starts, and a medical bed's surgery says which parts it treated (a medgun or a
//! medpen says nothing): this is the last one announced for each part of the body, until treated. A death or a
//! respawn (telemetry events) starts a new body, a new log starts with none, and the player can clear one by hand. The texts are in the game's language: only English is read.

use std::{collections::HashMap, sync::LazyLock};

use axum::{Json, Router, extract::State, routing::post};
use regex_lite::Regex;
use serde_json::{Value, json};

use crate::{
    frame::Values,
    server::{Body, Failure, Shared},
};

/// "<MED BED HEAL> Actor: NAME (Non-Authoritative CLIENT: NAME) | … Perform surgery event Success, …, head: false
/// torso: true leftArm: true …": the parts, in the order of BODY_PARTS.
static SURGERY: LazyLock<Regex> = LazyLock::new(|| {
    let parts = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map(|part| format!(r"\b{part}: (true|false)\b"));
    let pattern = format!(r"Actor: (\S+) \(Non-Authoritative CLIENT: (\S+)\).*\bPerform surgery event Success\b.*?{}", parts.join(r"\s*"));
    Regex::new(&pattern).expect("a valid pattern")
});

/// Keep in step with PART_NAMES in web/src/injuries.ts.
pub const BODY_PARTS: [&str; 6] = ["head", "torso", "left-arm", "right-arm", "left-leg", "right-leg"];
const NEW_BODY_EVENTS: [&str; 2] = ["GAME_EVENT_TYPE_ACTOR_DEAD", "GAME_EVENT_TYPE_ACTOR_RESPAWN"];

static INJURY: LazyLock<Regex> = LazyLock::new(|| {
    let pattern = r"(?i)^\s*(Minor|Moderate|Severe|No) Injury Detected\b(?:\s*-\s*(Head|Torso|(?:Left|Right) (?:arm|leg))\b)?";
    Regex::new(pattern).expect("a valid pattern")
});

#[derive(Clone, Debug, PartialEq)]
pub struct Injury {
    part: &'static str,
    severity: &'static str,
    /// The medical bed it needs (3 is the lightest).
    tier: u8,
    at: String,
}

/// When each part was last cleared.
pub type Cleared = HashMap<&'static str, String>;

/// The last injury announced for each part, from notification texts fed in order.
#[derive(Default)]
pub struct InjuryTracker(Vec<Injury>);

impl InjuryTracker {
    pub fn notification(&mut self, text: &str, time: Option<&str>) {
        let Some(found) = INJURY.captures(text) else { return };
        let part = found.get(2).map(|part| part.as_str().to_lowercase().replace(' ', "-"));
        let part = part.and_then(|part| BODY_PARTS.into_iter().find(|known| *known == part));
        let (severity, tier) = match found[1].to_lowercase().as_str() {
            "minor" => ("minor", 3),
            "moderate" => ("moderate", 2),
            "severe" => ("severe", 1),
            // "No Injury Detected", for a part or for all of them.
            _ => return self.0.retain(|injury| part.is_some_and(|part| injury.part != part)),
        };
        let Some(part) = part else { return };
        let injury = Injury { part, severity, tier, at: time.unwrap_or_default().into() };
        match self.0.iter_mut().find(|known| known.part == part) {
            Some(known) => *known = injury,
            None => self.0.push(injury),
        }
    }

    /// A `<MED BED HEAL>` line: the parts its surgery treated, when the patient is this PC's player.
    pub fn surgery(&mut self, line: &str) {
        let Some(found) = SURGERY.captures(line) else { return };
        if found[1] != found[2] {
            return;
        }
        let treated: Vec<_> = BODY_PARTS.into_iter().zip(3..).filter(|(_, group)| &found[*group] == "true").map(|(part, _)| part).collect();
        self.0.retain(|injury| !treated.contains(&injury.part));
    }

    /// Newest first.
    pub fn snapshot(&self) -> Vec<Injury> {
        let mut injuries = self.0.clone();
        injuries.sort_by(|a, b| b.at.cmp(&a.at));
        injuries
    }
}

/// For the state: without those announced up to the moment their part was cleared.
pub fn view(injuries: &[Injury], cleared: &Cleared) -> Value {
    injuries
        .iter()
        .filter(|injury| injury.at.as_str() > cleared.get(injury.part).map_or("", String::as_str))
        .map(|injury| json!({"part": injury.part, "severity": injury.severity, "tier": injury.tier, "at": injury.at}))
        .collect()
}

/// Every part cleared now: a new body.
pub fn all_cleared() -> Cleared {
    let now = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%S%.6fZ").to_string();
    BODY_PARTS.into_iter().map(|part| (part, now.clone())).collect()
}

/// Whether this frame brings a death or a respawn the frame before did not have.
pub fn new_body(previous: &Values, current: &Values) -> bool {
    let count = |values: &Values, event: &str| {
        let events = values.iter().filter(|(path, _)| path.starts_with("events.events.") && path.ends_with(".type"));
        events.filter(|(_, value)| value.as_str() == Some(event)).count()
    };
    NEW_BODY_EVENTS.iter().any(|event| count(current, event) > count(previous, event))
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/injuries/clear", post(clear))
}

/// The ✕ of ON FOOT STATUS (treated: the game does not say it). Kept for this run.
async fn clear(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let part = body["part"].as_str().and_then(|part| BODY_PARTS.into_iter().find(|known| *known == part));
    let part = part.ok_or("'part' must be a part of the body.")?;
    app.update(|live| {
        for injury in live.injuries.iter().filter(|injury| injury.part == part) {
            let cleared = live.injuries_cleared.entry(part).or_default();
            if injury.at > *cleared {
                cleared.clone_from(&injury.at);
            }
        }
    });
    Ok(Json(json!({"ok": true})))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(tracker: &InjuryTracker) -> Vec<(&str, u8)> {
        tracker.snapshot().iter().map(|injury| (injury.part, injury.tier)).collect()
    }

    fn events(names: &[&str]) -> Values {
        let event = |(index, name): (usize, &&str)| {
            (format!("events.events.{index}.type"), json!(format!("GAME_EVENT_TYPE_ACTOR_{name}")))
        };
        names.iter().enumerate().map(event).collect()
    }

    #[test]
    fn every_part_and_severity_the_game_has() {
        for (word, tier) in [("Minor", 3), ("Moderate", 2), ("Severe", 1)] {
            for (name, part) in ["Head", "Torso", "Left arm", "Right arm", "Left leg", "Right leg"].iter().zip(BODY_PARTS) {
                let mut tracker = InjuryTracker::default();
                tracker.notification(&format!("{word} Injury Detected - {name} - Tier {tier} Treatment Required : "), Some("t"));
                assert_eq!(parts(&tracker), [(part, tier)]);
            }
        }
    }

    #[test]
    fn the_newest_for_a_part_wins_until_there_is_none() {
        let mut tracker = InjuryTracker::default();
        for (time, text) in [
            ("1", "Minor Injury Detected - Left arm - Tier 3"),
            ("2", "Moderate Injury Detected - Torso - Tier 2"),
            ("3", "Severe Injury Detected - Left arm - Tier 1"),
            ("4", "Minor Injury Detected - Tail - Tier 3"),
            ("5", "Medical Bed: heal injuries"),
        ] {
            tracker.notification(text, Some(time));
        }
        assert_eq!(parts(&tracker), [("left-arm", 1), ("torso", 2)]);
        tracker.notification("No Injury Detected - Torso", None);
        assert_eq!(parts(&tracker), [("left-arm", 1)]);
        tracker.notification("No Injury Detected", None);
        assert!(parts(&tracker).is_empty());
    }

    #[test]
    fn a_medical_bed_treats_the_parts_it_names_for_this_player_only() {
        let surgery = |actor: &str, client: &str, torso: bool, left_arm: bool| {
            format!(
                "<MED BED HEAL> Actor: {actor} (Non-Authoritative CLIENT: {client}) | [CEntityComponentMedBed::HandleComponentEvent:1101] | \
                 -> Perform surgery event Success, med bed name: Bed_Test, vehicle name: @vehicle_Test, head: false torso: {torso} \
                 leftArm: {left_arm} rightArm: false leftLeg: false rightLeg: false [Team_ActorFeatures][Actor]"
            )
        };
        let mut tracker = InjuryTracker::default();
        tracker.notification("Minor Injury Detected - Torso - Tier 3", Some("1"));
        tracker.notification("Minor Injury Detected - Left arm - Tier 3", Some("2"));
        tracker.notification("Severe Injury Detected - Head - Tier 1", Some("3"));
        tracker.surgery(&surgery("Someone", "TestPilot", true, true));
        assert_eq!(parts(&tracker).len(), 3, "another patient");
        tracker.surgery(&surgery("TestPilot", "TestPilot", true, false));
        assert_eq!(parts(&tracker), [("head", 1), ("left-arm", 3)]);
        tracker.surgery(&surgery("TestPilot", "TestPilot", false, true).replace("Success", "Failure"));
        assert_eq!(parts(&tracker), [("head", 1), ("left-arm", 3)]);
        tracker.surgery(&surgery("TestPilot", "TestPilot", false, true));
        assert_eq!(parts(&tracker), [("head", 1)]);
    }

    #[test]
    fn cleared_until_the_part_is_hurt_again() {
        let mut tracker = InjuryTracker::default();
        tracker.notification("Minor Injury Detected - Head", Some("2020-01-01T10:00:05.000Z"));
        let mut cleared = Cleared::from([("head", "2020-01-01T10:00:05.000Z".to_owned())]);
        assert_eq!(view(&tracker.snapshot(), &cleared), json!([]));
        tracker.notification("Minor Injury Detected - Head", Some("2020-01-01T10:00:09.000Z"));
        assert_eq!(view(&tracker.snapshot(), &cleared)[0]["part"], "head");
        cleared = all_cleared();
        assert_eq!(view(&tracker.snapshot(), &cleared), json!([]));
    }

    #[test]
    fn a_death_or_a_respawn_is_a_new_body_once() {
        assert!(new_body(&events(&["SPAWN"]), &events(&["SPAWN", "DEAD"])));
        assert!(new_body(&events(&["DEAD"]), &events(&["DEAD", "RESPAWN"])));
        assert!(!new_body(&events(&["SPAWN", "DEAD"]), &events(&["DEAD"])), "the list only moved up");
        assert!(!new_body(&events(&[]), &events(&["DOWNED", "ENTER_SEAT"])));
    }
}
