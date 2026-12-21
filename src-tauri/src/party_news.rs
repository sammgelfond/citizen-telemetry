//! LATEST NEWS: what changed between two cards of a member, in a few words. Made on this PC from the cards, kept with
//! the party and gone with it.

use std::collections::VecDeque;

use serde::Serialize;

use super::{Card, NEAR, now};

const MOST: usize = 40;
/// The same thing about the same member is not said again before this, in ms.
const AGAIN: i64 = 120_000;
/// Back sooner than this, a member was only cut off: "left" goes away.
const SHORT_CUT: i64 = 60_000;
/// Hull and health: said when they fall under one of these.
const LOW: [u8; 2] = [25, 50];

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Party,
    Left,
    Level,
    Shields,
    Seat,
    Place,
    Mission,
    Team,
}

#[derive(Debug, Serialize)]
pub struct Line {
    at: i64,
    /// The member's, or "me".
    id: String,
    /// Kept here: the member may be gone.
    name: String,
    text: String,
    #[serde(skip)]
    kind: Kind,
}

/// The newest first.
#[derive(Debug, Default, Serialize)]
#[serde(transparent)]
pub struct News(VecDeque<Line>);

impl News {
    pub fn add(&mut self, id: &str, name: &str, kind: Kind, text: String) {
        let at = now();
        // In a fight, the shields go up and down all the time.
        let same = |line: &Line| line.id == id && line.kind == kind && (kind == Kind::Shields || line.text == text);
        if self.0.iter().any(|line| same(line) && at - line.at < AGAIN) {
            return;
        }
        self.0.push_front(Line { at, id: id.into(), name: name.into(), text, kind });
        self.0.truncate(MOST);
    }

    pub fn came(&mut self, id: &str, name: &str) {
        match self.0.iter().position(|line| line.id == id && line.kind == Kind::Left) {
            Some(place) if now() - self.0[place].at < SHORT_CUT => {
                self.0.remove(place);
            }
            Some(_) => self.add(id, name, Kind::Party, "is back".into()),
            None => self.add(id, name, Kind::Party, "joined the party".into()),
        }
    }

    pub fn left(&mut self, id: &str, name: &str) {
        self.add(id, name, Kind::Left, "left the party".into());
    }

    /// `mine`: the title of the mission the player shares.
    pub fn compare(&mut self, id: &str, before: &Card, after: &Card, mine: Option<&str>) {
        for (kind, text) in changes(before, after, mine) {
            self.add(id, &after.name, kind, text);
        }
    }
}

/// Only what is on both cards counts: something shared again, or a game that starts, is not news.
fn changes(before: &Card, after: &Card, mine: Option<&str>) -> Vec<(Kind, String)> {
    let mut found = Vec::new();
    for (label, before, after) in [("hull", before.hull, after.hull), ("health", before.health, after.health)] {
        let (Some(before), Some(after)) = (before, after) else { continue };
        if let Some(limit) = LOW.into_iter().find(|limit| before >= *limit && after < *limit) {
            found.push((Kind::Level, format!("{label} under {limit}%")));
        }
    }
    // A worse one, or a new one; not those of a game that starts.
    for hurt in after.injuries.iter().filter(|_| before.health.is_some()) {
        if !before.injuries.iter().any(|old| old.part == hurt.part && old.tier <= hurt.tier) {
            found.push((Kind::Level, format!("hurt: {}, Tier {}", hurt.part.replace('-', " "), hurt.tier)));
        }
    }
    found.extend(shields(before, after).map(|text| (Kind::Shields, text.into())));
    found.extend(seat(before, after).map(|text| (Kind::Seat, text)));
    found.extend(place(before, after).map(|text| (Kind::Place, text)));
    if let Some(mission) = &after.mission {
        let title = &mission.title;
        match &before.mission {
            Some(old) if old.title == *title => {
                if let (Some(done), Some(total)) = (mission.done.filter(|done| *done > old.done.unwrap_or(0)), mission.total) {
                    found.push((Kind::Mission, format!("{title}: {done} / {total}")));
                }
            }
            _ if mine == Some(title) => found.push((Kind::Mission, "tracks the same mission as you".into())),
            // Without a mission before: one just accepted. A bare card is a game that starts.
            _ if before.posture.is_some() || before.mission.is_some() => found.push((Kind::Mission, format!("tracks {title}"))),
            _ => {}
        }
    }
    found
}

/// Shot down only: they are off in NAV, charge from nothing after it, and all fall together when the ship is turned off.
fn shields(before: &Card, after: &Card) -> Option<&'static str> {
    if before.mode != after.mode || after.mode.as_deref() == Some("NAV") || before.shields? == 0 {
        return None;
    }
    let hit = before.faces.contains(&Some(0)) || after.hull < before.hull;
    if after.shields? == 0 {
        return hit.then_some("shields down");
    }
    let fell = before.faces.iter().zip(&after.faces).any(|(before, after)| before.is_some_and(|level| level > 0) && *after == Some(0));
    fell.then_some("a shield is down")
}

fn seat(before: &Card, after: &Card) -> Option<String> {
    let class = |card: &Card| card.ship.as_ref().map(|ship| ship.class.clone());
    if let Some(ship) = &after.ship {
        let known = before.posture.is_some() || before.ship.is_some();
        let verb = if after.role.as_deref() == Some("pilot") { "flies" } else { "is aboard" };
        return (known && class(before) != class(after)).then(|| format!("{verb} the {}", ship.name));
    }
    if before.posture.is_none() || before.posture == after.posture {
        return None;
    }
    // Not "left the ship": they may be walking in it.
    match after.posture.as_deref()? {
        "foot" => Some("is on foot".into()),
        "eva" => Some("is outside, in space".into()),
        _ => None,
    }
}

fn place(before: &Card, after: &Card) -> Option<String> {
    let flying = |card: &Card| card.jump.as_ref().is_some_and(|jump| jump.phase == "traveling");
    if flying(after) {
        // What they fly past is not where they go.
        let to = after.jump.as_ref()?.to.as_deref().map(|to| format!(" to {to}")).unwrap_or_default();
        return (!flying(before) && !before.place.is_empty()).then(|| format!("jumps{to}"));
    }
    let (old, new) = (before.place.last()?, after.place.last()?);
    if old == new || old.strip_prefix(NEAR) == Some(new) {
        return None;
    }
    if let Some(near) = new.strip_prefix(NEAR) {
        return Some(format!("arrived near {near}"));
    }
    Some(if before.place.starts_with(&after.place) { format!("left {old}") } else { format!("arrived at {new}") })
}

#[cfg(test)]
mod tests {
    use serde_json::{Value, json};

    use super::*;

    /// What a change of these fields says, from a pilot in a fight near Yela.
    fn said(change: Value) -> Vec<String> {
        let before = json!({
            "name": "Old Tom", "ship": {"class": "TEST_Hauler", "name": "Hauler"}, "posture": "seated", "role": "pilot", "mode": "SCM",
            "shields": 60, "faces": [40, 62, 78, 60], "hull": 91, "health": 71, "place": ["Stanton", "Crusader", "Yela"],
            "mission": {"title": "Made-up Patrol", "done": 1, "total": 3},
        });
        let mut after = before.clone();
        for (key, value) in change.as_object().unwrap() {
            after[key] = value.clone();
        }
        after.as_object_mut().unwrap().retain(|_, value| !value.is_null());
        let read = |card| serde_json::from_value::<Card>(card).unwrap();
        changes(&read(before), &read(after), Some("Made-up Rescue")).into_iter().map(|(_, text)| text).collect()
    }

    #[test]
    fn what_changed_is_said_in_a_few_words() {
        for (change, expected) in [
            (json!({"hull": 88, "health": 60, "food": 10}), ""),
            (json!({"hull": 49}), "hull under 50%"),
            (json!({"hull": 12, "health": 50}), "hull under 25%"),
            (json!({"injuries": [{"part": "left-arm", "tier": 1}]}), "hurt: left arm, Tier 1"),
            (json!({"faces": [0, 62, 78, 60], "shields": 50}), "a shield is down"),
            (json!({"faces": [0, 0, 0, 0], "shields": 0}), ""),
            (json!({"faces": [0, 0, 0, 0], "shields": 0, "hull": 80}), "shields down"),
            (json!({"faces": [0, 0, 0, 0], "shields": 0, "hull": 80, "mode": "NAV"}), ""),
            (json!({"posture": "foot", "ship": null, "role": null}), "is on foot"),
            (json!({"posture": "eva", "ship": null}), "is outside, in space"),
            (json!({"ship": {"class": "TEST_Other", "name": "Other"}}), "flies the Other"),
            (json!({"ship": {"class": "TEST_Other", "name": "Other"}, "role": "gunner"}), "is aboard the Other"),
            (json!({"place": ["Stanton", "Crusader"]}), "left Yela"),
            (json!({"place": ["Stanton", "Crusader", "Yela", "Grim HEX"]}), "arrived at Grim HEX"),
            (json!({"place": ["Stanton", "Near Made-up Point"]}), "arrived near Made-up Point"),
            (json!({"place": ["Stanton"], "jump": {"phase": "aligning", "to": "Hurston", "eta": null}}), "left Yela"),
            (json!({"place": ["Stanton"], "jump": {"phase": "traveling", "to": "Hurston", "eta": 9}}), "jumps to Hurston"),
            (json!({"mission": {"title": "Made-up Patrol", "done": 2, "total": 3}}), "Made-up Patrol: 2 / 3"),
            (json!({"mission": {"title": "Made-up Rescue", "done": 0, "total": 1}}), "tracks the same mission as you"),
            (json!({"mission": {"title": "Made-up Delivery", "done": null, "total": null}}), "tracks Made-up Delivery"),
            // Turned off in WHAT I SHARE, or the game closed.
            (json!({"place": null, "mission": null, "hull": null, "shields": null, "faces": null, "posture": null, "ship": null}), ""),
        ] {
            assert_eq!(said(change.clone()).join(" · "), expected, "{change}");
        }
        let (bare, full) = (Card { name: "A".into(), ..Card::default() }, json!({"name": "A", "posture": "seated", "hull": 9, "place": ["Stanton"], "ship": {"class": "T", "name": "T"}, "mission": {"title": "M", "done": 1, "total": 2}}));
        assert_eq!(changes(&bare, &serde_json::from_value(full).unwrap(), None), [], "a game that starts");
    }

    #[test]
    fn the_same_thing_is_not_said_twice_and_a_short_cut_is_forgotten() {
        let texts = |news: &News| news.0.iter().map(|line| line.text.clone()).collect::<Vec<_>>().join(" · ");
        let mut news = News::default();
        news.came("a", "Nova_77");
        for text in ["a shield is down", "shields down"] {
            news.add("a", "Nova_77", Kind::Shields, text.into());
        }
        news.add("a", "Nova_77", Kind::Place, "left Yela".into());
        news.add("a", "Nova_77", Kind::Place, "left Yela".into());
        news.add("b", "Moth", Kind::Place, "left Yela".into());
        assert_eq!(texts(&news), "left Yela · left Yela · a shield is down · joined the party");
        news.left("a", "Nova_77");
        news.came("a", "Nova_77");
        assert_eq!(texts(&news), "left Yela · left Yela · a shield is down · joined the party");
        news.left("a", "Nova_77");
        news.0[0].at -= SHORT_CUT;
        news.came("a", "Nova_77");
        assert!(texts(&news).starts_with("is back · left the party · "));
        for number in 0..100 {
            news.add("a", "Nova_77", Kind::Place, format!("arrived at {number}"));
        }
        assert_eq!((news.0.len(), news.0[0].text.as_str()), (MOST, "arrived at 99"));
    }
}
