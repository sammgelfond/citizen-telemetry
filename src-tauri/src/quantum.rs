//! What the flown ship's quantum drive burns for each Gm, measured on the player's own jumps.
//!
//! The game does not say which drive a ship has: the one it is sold with (`quantumUse`, game_tables.rs) only counts until
//! a jump was made. A ship's own is kept in `quantum-use.json`, as a share of its tank, by class.

use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use serde_json::{Value, json};

use crate::{app_log::say, cockpit::ship_key, frame::Values, settings};

const SHIP: &str = "vehicle.state.class_name";
const PHASE: &str = "vehicle.state.quantum_travel.state";
const LEFT: &str = "vehicle.state.quantum_travel.remaining_distance_m";
const FUEL: &str = "vehicle.state.flight.instruments.quantum_fuel";
const GM: f64 = 1e9;
/// A shorter jump, in Gm, or a smaller share of the tank says too little.
const LEAST: f64 = 3.0;
const LEAST_BURNT: f64 = 0.002;
/// The jump is over, and the tank has stayed the same for this long.
const SETTLED: Duration = Duration::from_secs(4);

struct Jump {
    /// The tank before it.
    fuel: f64,
    /// In metres: the most and the least that were left.
    far: f64,
    left: f64,
    over: Option<Instant>,
}

#[derive(Default)]
struct Known {
    /// Share of the tank for each Gm, by ship.
    uses: BTreeMap<String, f64>,
    ship: String,
    /// The tank when no jump was being prepared, and as it is now.
    rest: Option<f64>,
    level: f64,
    jump: Option<Jump>,
}

pub struct QuantumUse {
    path: PathBuf,
    known: Mutex<Known>,
}

impl QuantumUse {
    pub fn load(folder: &Path) -> Self {
        let path = folder.join("quantum-use.json");
        let saved = settings::read(&path).ok().flatten().unwrap_or_default();
        let ships = saved["ships"].as_object().into_iter().flatten();
        let uses = ships.filter_map(|(ship, share)| Some((ship.clone(), share.as_f64().filter(|share| *share > 0.0 && *share <= 1.0)?))).collect();
        Self { path, known: Mutex::new(Known { uses, ..Known::default() }) }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Each frame of the telemetry.
    pub fn follow(&self, values: &Values, now: Instant) {
        let number = |path: &str| values.get(path).and_then(Value::as_f64).filter(|number| *number >= 0.0);
        let Some(ship) = values.get(SHIP).and_then(Value::as_str).and_then(ship_key) else { return };
        let Some(level) = number(FUEL).map(|level| if level > 1.0 { level / 100.0 } else { level }) else { return };
        let mut known = self.known();
        if known.ship != ship {
            *known = Known { uses: std::mem::take(&mut known.uses), ship, level, ..Known::default() };
        }
        let phase = values.get(PHASE).and_then(Value::as_str).unwrap_or_default();
        let still = known.level == level;
        known.level = level;
        if phase == "QUANTUM_TRAVEL_STATE_TRAVELING" {
            if known.jump.as_ref().is_some_and(|jump| jump.over.is_some()) {
                self.finish(&mut known); // straight on to the next one
            }
            let Some(left) = number(LEFT) else { return };
            let fuel = known.rest.unwrap_or(level);
            let jump = known.jump.get_or_insert(Jump { fuel, far: left, left, over: None });
            (jump.far, jump.left) = (jump.far.max(left), jump.left.min(left));
            return;
        }
        if let Some(jump) = &mut known.jump {
            let over = *jump.over.get_or_insert(now);
            if !still {
                jump.over = Some(now);
            } else if now.duration_since(over) >= SETTLED {
                self.finish(&mut known);
            }
        }
        if known.jump.is_none() && phase != "QUANTUM_TRAVEL_STATE_ALIGNING" {
            known.rest = Some(level);
        }
    }

    fn finish(&self, known: &mut Known) {
        let Some(jump) = known.jump.take() else { return };
        let (gm, burnt) = ((jump.far - jump.left) / GM, jump.fuel - known.level);
        known.rest = Some(known.level);
        if gm < LEAST || burnt < LEAST_BURNT {
            return;
        }
        known.uses.insert(known.ship.clone(), burnt / gm);
        if let Err(problem) = settings::write(&self.path, &json!({"ships": known.uses})) {
            say!("What the quantum drive burns could not be saved: {problem}");
        }
    }

    /// The share of the flown ship's tank for each Gm; null before its first jump.
    pub fn state(&self, values: &Values) -> Value {
        let ship = values.get(SHIP).and_then(Value::as_str);
        let share = ship.and_then(ship_key).and_then(|ship| self.known().uses.get(&ship).copied());
        share.map_or(Value::Null, |share| json!({"ship": ship, "perGm": share}))
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    struct Flight {
        quantum: QuantumUse,
        folder: PathBuf,
        now: Instant,
        ship: &'static str,
    }

    impl Flight {
        /// A second of a flight: the phase, the tank and the Gm left.
        fn second(&mut self, phase: &str, fuel: f64, left: Option<f64>) {
            self.now += Duration::from_secs(1);
            let mut values = json!({SHIP: self.ship, FUEL: fuel, PHASE: format!("QUANTUM_TRAVEL_STATE_{phase}")});
            values[LEFT] = left.map_or(Value::Null, |left| json!(left * GM));
            self.quantum.follow(values.as_object().unwrap(), self.now);
        }

        fn use_of(&self, ship: &str) -> Option<f64> {
            self.quantum.state(json!({SHIP: ship}).as_object().unwrap())["perGm"].as_f64().map(|share| (share * 1e6).round() / 1e6)
        }
    }

    fn flight(ship: &'static str) -> Flight {
        let folder = settings::test_folder();
        Flight { quantum: QuantumUse::load(&folder), folder, now: Instant::now(), ship }
    }

    #[test]
    fn a_jump_says_what_the_drive_burns() {
        let mut flight = flight("TEST_Runner_12");
        flight.second("UNSPECIFIED", 0.9, None);
        flight.second("ALIGNING", 0.89, None); // already burning a little
        for step in 0..=10 {
            flight.second("TRAVELING", 0.89 - 0.029 * f64::from(step), Some(20.0 - 2.0 * f64::from(step)));
        }
        flight.second("COOLDOWN", 0.59, Some(0.0)); // the last drop comes after the jump
        for _ in 0..3 {
            flight.second("COOLDOWN", 0.59, None);
        }
        assert_eq!(flight.use_of("TEST_Runner_12"), None, "the tank may still move");
        flight.second("UNSPECIFIED", 0.59, None);
        flight.second("UNSPECIFIED", 0.59, None);
        // 31 % of the tank for 20 Gm.
        assert_eq!(flight.use_of("TEST_Runner_99"), Some(0.0155));
        assert_eq!(flight.use_of("TEST_Hauler_1"), None);
        assert_eq!(QuantumUse::load(&flight.folder).known().uses.len(), 1, "kept");
        fs::remove_dir_all(flight.folder).unwrap();
    }

    #[test]
    fn a_short_jump_a_full_tank_or_another_ship_says_nothing() {
        let mut flight = flight("TEST_Runner_12");
        let mut jump = |fuel: [f64; 2], far: f64, then: &'static str| {
            flight.ship = "TEST_Runner_12";
            flight.second("UNSPECIFIED", fuel[0], None);
            flight.second("TRAVELING", fuel[0], Some(far));
            flight.second("TRAVELING", fuel[1], Some(0.0));
            flight.ship = then;
            for _ in 0..7 {
                flight.second("UNSPECIFIED", fuel[1], None);
            }
            flight.use_of("TEST_Runner_12")
        };
        assert_eq!(jump([0.9, 0.88], 2.0, "TEST_Runner_12"), None, "too short");
        assert_eq!(jump([0.5, 1.0], 20.0, "TEST_Runner_12"), None, "filled");
        assert_eq!(jump([0.9, 0.6], 20.0, "TEST_Hauler_3"), None, "another ship");
        assert_eq!(jump([0.9, 0.6], 20.0, "TEST_Runner_12"), Some(0.015));
        assert_eq!(jump([0.6, 0.5], 20.0, "TEST_Runner_12"), Some(0.005), "the last jump counts: another drive");
        fs::remove_dir_all(&flight.folder).unwrap();
    }
}
