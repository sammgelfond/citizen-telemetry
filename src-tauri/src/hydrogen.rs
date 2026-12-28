//! What the flown ship burns of its hydrogen with this player at the controls: the share of the tank for each minute of
//! flight, over about their last hour in it.
//!
//! Before that, the interface counts with the ship's engines at full thrust (`hydrogenUse`, game_tables.rs). Kept in
//! `hydrogen-use.json`, by class: `[share burnt, seconds]`.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use crate::{app_log::say, cockpit::ship_key, frame::Values, settings};

const SHIP: &str = "vehicle.state.class_name";
const ROLE: &str = "actor.state.crew_role";
const PHASE: &str = "vehicle.state.quantum_travel.state";
const SPEED: &str = "vehicle.state.flight.instruments.speed";
const FUEL: &str = "vehicle.state.flight.instruments.hydrogen_fuel";
/// Seconds of flight before it says something, and those it remembers.
const LEAST: f64 = 300.0;
const MOST: f64 = 3600.0;
/// m/s: slower, without burning, the ship is parked.
const FLYING: f64 = 5.0;
/// Without a value for longer, what happened meanwhile is unknown.
const GAP: Duration = Duration::from_secs(2);
/// A tank does not lose more at once: it is another ship of the same class.
const LEAP: f64 = 0.01;
const SAVE_EVERY: f64 = 60.0;

#[derive(Clone, Copy, Default)]
struct Use {
    burnt: f64,
    seconds: f64,
}

#[derive(Default)]
struct Known {
    ships: BTreeMap<String, Use>,
    /// The ship flown, its tank, and when it was read.
    last: Option<(String, f64, Instant)>,
    unsaved: f64,
}

pub struct HydrogenUse {
    path: PathBuf,
    known: Mutex<Known>,
}

impl HydrogenUse {
    pub fn load(folder: &Path) -> Self {
        let path = folder.join("hydrogen-use.json");
        let saved = settings::read(&path).ok().flatten().unwrap_or_default();
        let number = |value: &Value, most: f64| value.as_f64().filter(|number| (0.0..=most).contains(number));
        let ships = saved["ships"].as_object().into_iter().flatten();
        let ships = ships.filter_map(|(ship, kept)| Some((ship.clone(), Use { burnt: number(&kept[0], MOST)?, seconds: number(&kept[1], MOST)? })));
        Self { path, known: Mutex::new(Known { ships: ships.collect(), ..Known::default() }) }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Each frame of the telemetry.
    pub fn follow(&self, values: &Values, now: Instant) {
        let text = |path: &str| values.get(path).and_then(Value::as_str).unwrap_or_default();
        let number = |path: &str| values.get(path).and_then(Value::as_f64);
        let mut known = self.known();
        let before = known.last.take();
        // A gunner gets false zeros. A quantum jump is not a flight.
        let piloted = text(ROLE) == "ACTOR_CREW_ROLE_PILOT" && text(PHASE) != "QUANTUM_TRAVEL_STATE_TRAVELING";
        let level = number(FUEL).map(|level| if level > 1.0 { level / 100.0 } else { level }).filter(|level| *level > 0.0);
        let (true, Some(ship), Some(level)) = (piloted, ship_key(text(SHIP)), level) else { return };
        known.last = Some((ship.clone(), level, now));
        let Some((_, tank, at)) = before.filter(|(last, ..)| *last == ship) else { return };
        let (burnt, passed) = (tank - level, now.duration_since(at));
        let flying = burnt > 0.0 || number(SPEED).is_some_and(|speed| speed > FLYING);
        if !flying || !(0.0..=LEAP).contains(&burnt) || passed > GAP {
            return;
        }
        let mine = known.ships.entry(ship).or_default();
        mine.burnt += burnt;
        mine.seconds += passed.as_secs_f64();
        if mine.seconds > MOST {
            mine.burnt *= MOST / mine.seconds;
            mine.seconds = MOST;
        }
        known.unsaved += passed.as_secs_f64();
        if known.unsaved >= SAVE_EVERY {
            known.unsaved = 0.0;
            let ships: BTreeMap<_, _> = known.ships.iter().map(|(ship, kept)| (ship, [kept.burnt, kept.seconds])).collect();
            if let Err(problem) = settings::write(&self.path, &json!({"ships": ships})) {
                say!("What the ship burns could not be saved: {problem}");
            }
        }
    }

    /// The share of the flown ship's tank for each minute; null before enough of a flight.
    pub fn state(&self, values: &Values) -> Value {
        let ship = values.get(SHIP).and_then(Value::as_str);
        let kept = ship.and_then(ship_key).and_then(|ship| self.known().ships.get(&ship).copied());
        let known = kept.filter(|kept| kept.seconds >= LEAST && kept.burnt > 0.0);
        known.map_or(Value::Null, |kept| json!({"ship": ship, "perMinute": kept.burnt / kept.seconds * 60.0}))
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    struct Flight {
        hydrogen: HydrogenUse,
        folder: PathBuf,
        now: Instant,
        tank: f64,
    }

    impl Flight {
        /// Seconds of flight, each burning that much.
        fn fly(&mut self, seconds: u32, burn: f64, speed: f64, more: &Value) {
            for _ in 0..seconds {
                self.now += Duration::from_secs(1);
                self.tank -= burn;
                let mut values = json!({SHIP: "TEST_Runner_12", ROLE: "ACTOR_CREW_ROLE_PILOT", FUEL: self.tank, SPEED: speed});
                values.as_object_mut().unwrap().extend(more.as_object().cloned().unwrap_or_default());
                self.hydrogen.follow(values.as_object().unwrap(), self.now);
            }
        }

        /// In thousandths of the tank.
        fn per_minute(&self) -> Option<f64> {
            let state = self.hydrogen.state(json!({SHIP: "TEST_Runner_99"}).as_object().unwrap());
            state["perMinute"].as_f64().map(|share| (share * 1e4).round() / 10.0)
        }
    }

    fn flight() -> Flight {
        let folder = settings::test_folder();
        Flight { hydrogen: HydrogenUse::load(&folder), folder, now: Instant::now(), tank: 1.0 }
    }

    #[test]
    fn a_flight_says_what_the_ship_burns() {
        let mut flight = flight();
        flight.fly(200, 1e-4, 200.0, &Value::Null);
        assert_eq!(flight.per_minute(), None, "too soon");
        flight.fly(200, 0.0, 200.0, &Value::Null); // on its way without burning: still a flight
        assert_eq!(flight.per_minute(), Some(3.0));
        flight.fly(900, 0.0, 0.0, &Value::Null); // parked
        assert_eq!(flight.per_minute(), Some(3.0));
        assert!(HydrogenUse::load(&flight.folder).known().ships["test_runner"].seconds >= 300.0, "kept");
        fs::remove_dir_all(flight.folder).unwrap();
    }

    #[test]
    fn what_is_not_the_players_flight_does_not_count() {
        let mut flight = flight();
        flight.fly(400, 1e-4, 200.0, &Value::Null);
        flight.fly(300, 0.0, 200.0, &json!({ROLE: "ACTOR_CREW_ROLE_GUNNER"}));
        flight.fly(300, 0.0, 9e6, &json!({PHASE: "QUANTUM_TRAVEL_STATE_TRAVELING"}));
        flight.fly(300, 0.0, 200.0, &json!({FUEL: 0.0}));
        flight.tank = 1.0; // filled
        flight.fly(1, 0.0, 200.0, &Value::Null);
        flight.tank = 0.4; // another ship of the same class
        flight.fly(1, 0.0, 200.0, &Value::Null);
        flight.now += Duration::from_secs(60);
        flight.fly(1, 5e-3, 200.0, &Value::Null);
        assert_eq!(flight.per_minute(), Some(6.0));
        fs::remove_dir_all(flight.folder).unwrap();
    }

    #[test]
    fn the_last_hour_counts() {
        let mut flight = flight();
        flight.fly(3600, 2e-4, 200.0, &Value::Null);
        flight.tank = 1.0;
        flight.fly(7200, 5e-5, 200.0, &Value::Null);
        assert!(flight.per_minute().is_some_and(|share| (3.0..4.5).contains(&share)), "{:?}", flight.per_minute());
        fs::remove_dir_all(flight.folder).unwrap();
    }
}
