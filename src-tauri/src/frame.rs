//! A decoded frame as dotted paths ("vehicle.state.flight.speed"), the way the interface reads it:
//! protobuf's JSON mapping with the .proto names, and fields without presence printed at their default.

use base64::Engine;
use prost_reflect::{DynamicMessage, FieldDescriptor, Kind, MapKey, ReflectMessage, Value as Proto};
use serde_json::{Map, Number, Value};

/// Never among the values, which are shown, logged and sent to the phone: the player's own name. Only their party
/// gets it (`player_name`).
const PRIVATE_PATHS: [&str; 1] = ["actor.state.player_name"];
/// The frame's number and clock: they change every frame and show nothing.
const SKIPPED_PREFIXES: [&str; 1] = ["header."];

pub type Values = Map<String, Value>;

pub fn frame_values(message: &DynamicMessage) -> Values {
    let mut values = Values::new();
    flatten(message, &mut String::new(), &mut values);
    values
}

/// The player's name in the game, when it says it.
pub fn player_name(message: &DynamicMessage) -> Option<String> {
    let actor = message.get_field_by_name("actor")?;
    let state = actor.as_message()?.get_field_by_name("state")?;
    let name = state.as_message()?.get_field_by_name("player_name")?.as_str()?.trim().to_owned();
    (!name.is_empty()).then_some(name)
}

/// The game sends nothing of some vehicles (an Ursa rover: no `vehicle.*` at all), but the seat names them:
/// "RSI_Ursa_Rover_SCItem_Seat_Pilot_1010064051706" → class "RSI_Ursa_Rover", for its name, picture and specs.
/// Only when the game sends no class of its own; a seat outside a vehicle (a bar stool) names no maker. A ship the
/// game does name goes through here too, until its values come: "RSI_Galaxy_Pilot_SeatDashboard" is no "Galaxy Pilot".
pub fn vehicle_from_seat(values: &mut Values) {
    let sent = values.get(CLASS_PATH).and_then(Value::as_str).is_some_and(|class| !class.trim().is_empty());
    if sent {
        return;
    }
    if let Some(class) = values.get(SEAT_PATH).and_then(Value::as_str).and_then(seat_vehicle) {
        values.insert(CLASS_PATH.into(), class.into());
    }
}

/// With the engines off, the game may say 0 of a tank that is not empty (cig-oss/starcitizen-sdk, issue 25): the
/// level is then unknown, not zero, or the app would warn of an empty tank.
pub fn no_false_empty_tank(values: &mut Values) {
    let engines_off = values.get(ENGINES_PATH).and_then(Value::as_bool) == Some(false);
    if engines_off && values.get(HYDROGEN_PATH).and_then(Value::as_f64) == Some(0.0) {
        values.remove(HYDROGEN_PATH);
    }
}

const ENGINES_PATH: &str = "vehicle.state.power.engines";
const HYDROGEN_PATH: &str = "vehicle.state.flight.instruments.hydrogen_fuel";
const CLASS_PATH: &str = "vehicle.state.class_name";
const SEAT_PATH: &str = "actor.state.seat_name";

/// "Co": of "Co_Pilot".
const SEAT_OF: [&str; 7] = ["pilot", "copilot", "co", "driver", "captain", "gunner", "remote"];

fn seat_vehicle(seat: &str) -> Option<String> {
    let seat = seat.trim();
    let lower = seat.to_ascii_lowercase();
    let end = lower.find("_scitem_").or_else(|| lower.find("_seat"))?;
    let named = &seat[..end];
    let (maker, _) = named.split_once('_')?;
    // Whose seat it is may come before the word "Seat".
    let of_someone = named.split('_').skip(2).position(|word| SEAT_OF.iter().any(|one| word.eq_ignore_ascii_case(one)));
    let words = of_someone.map_or(usize::MAX, |place| place + 2);
    let class = named.split('_').take(words).collect::<Vec<_>>().join("_");
    let rest = class.get(maker.len() + 1..)?;
    let maker_fits = (2..=5).contains(&maker.len()) && maker.bytes().all(|byte| byte.is_ascii_uppercase());
    let plain = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'_';
    let rest_fits = !rest.is_empty() && class.len() <= 80 && rest.bytes().all(plain);
    (maker_fits && rest_fits).then_some(class)
}

fn flatten(message: &DynamicMessage, path: &mut String, out: &mut Values) {
    for field in message.descriptor().fields() {
        if field.supports_presence() && !message.has_field(&field) {
            continue;
        }
        step(path, field.name(), |path| add(&message.get_field(&field), &field, path, out));
    }
}

fn step(path: &mut String, name: &str, then: impl FnOnce(&mut String)) {
    let length = path.len();
    if length > 0 {
        path.push('.');
    }
    path.push_str(name);
    then(path);
    path.truncate(length);
}

fn add(value: &Proto, field: &FieldDescriptor, path: &mut String, out: &mut Values) {
    match value {
        Proto::List(items) => {
            for (index, item) in items.iter().enumerate() {
                step(path, &index.to_string(), |path| add(item, field, path, out));
            }
        }
        Proto::Map(items) => {
            let Kind::Message(entry) = field.kind() else { return };
            let item_field = entry.map_entry_value_field();
            for (key, item) in items {
                step(path, &key_text(key), |path| add(item, &item_field, path, out));
            }
        }
        // Timestamps, durations… have a JSON form of their own.
        Proto::Message(inner) if inner.descriptor().full_name().starts_with("google.protobuf.") => {
            if let Ok(json) = serde_json::to_value(inner) {
                insert(path, json, out);
            }
        }
        Proto::Message(inner) => flatten(inner, path, out),
        scalar => insert(path, scalar_json(scalar, field), out),
    }
}

pub fn is_kept(path: &str) -> bool {
    !PRIVATE_PATHS.contains(&path) && !SKIPPED_PREFIXES.iter().any(|prefix| path.starts_with(prefix))
}

fn insert(path: &str, value: Value, out: &mut Values) {
    if is_kept(path) {
        out.insert(path.to_owned(), value);
    }
}

fn key_text(key: &MapKey) -> String {
    match key {
        MapKey::Bool(key) => key.to_string(),
        MapKey::I32(key) => key.to_string(),
        MapKey::I64(key) => key.to_string(),
        MapKey::U32(key) => key.to_string(),
        MapKey::U64(key) => key.to_string(),
        MapKey::String(key) => key.clone(),
    }
}

fn float(value: f64) -> Value {
    match Number::from_f64(value) {
        Some(number) => Value::Number(number),
        None if value.is_nan() => "NaN".into(),
        None if value > 0.0 => "Infinity".into(),
        None => "-Infinity".into(),
    }
}

fn scalar_json(value: &Proto, field: &FieldDescriptor) -> Value {
    match value {
        Proto::Bool(value) => (*value).into(),
        Proto::I32(value) => (*value).into(),
        Proto::U32(value) => (*value).into(),
        Proto::I64(value) => value.to_string().into(),
        Proto::U64(value) => value.to_string().into(),
        // The shortest text that gives this f32 back: 0.1, not 0.10000000149011612.
        Proto::F32(value) => float(value.to_string().parse().unwrap_or(f64::from(*value))),
        Proto::F64(value) => float(*value),
        Proto::String(value) => value.as_str().into(),
        Proto::Bytes(value) => base64::engine::general_purpose::STANDARD.encode(value).into(),
        Proto::EnumNumber(number) => match field.kind() {
            Kind::Enum(kind) => kind.get_value(*number).map_or((*number).into(), |value| value.name().into()),
            _ => (*number).into(),
        },
        Proto::Message(_) | Proto::List(_) | Proto::Map(_) => Value::Null,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// frame.bin: made-up values; frame.json: what the Python app's frame_values() makes of it.
    #[test]
    fn same_values_as_the_python_app() {
        let bytes: &[u8] = include_bytes!("../tests/data/frame.bin");
        let message = DynamicMessage::decode(crate::schema::app_schema().message, bytes).unwrap();
        let expected: Values = serde_json::from_str(include_str!("../tests/data/frame.json")).unwrap();
        let found = frame_values(&message);
        assert!(expected.len() > 100);
        let missing: Vec<_> = expected.keys().filter(|path| !found.contains_key(*path)).collect();
        let extra: Vec<_> = found.keys().filter(|path| !expected.contains_key(*path)).collect();
        assert!(missing.is_empty() && extra.is_empty(), "missing {missing:?}, extra {extra:?}");
        for (path, value) in &expected {
            let same = match (value.as_f64(), found[path].as_f64()) {
                (Some(a), Some(b)) => a == b,
                _ => *value == found[path],
            };
            assert!(same, "{path}: Python {value}, Rust {}", found[path]);
        }
    }

    #[test]
    fn the_player_name_and_the_header_are_dropped() {
        let mut out = Values::new();
        insert("actor.state.player_name", "x".into(), &mut out);
        insert("header.frame", 1.into(), &mut out);
        insert("actor.state.location", 1.into(), &mut out);
        assert_eq!(out.keys().collect::<Vec<_>>(), ["actor.state.location"]);
    }

    #[test]
    fn the_player_name_is_read_apart() {
        let read = |json: &str| {
            let mut json = serde_json::Deserializer::from_str(json);
            let message = DynamicMessage::deserialize(crate::schema::app_schema().message, &mut json).unwrap();
            assert!(frame_values(&message).values().all(|value| value != "Kestrel"));
            player_name(&message)
        };
        assert_eq!(read(r#"{"actor": {"state": {"playerName": " Kestrel ", "seatName": "x"}}}"#).as_deref(), Some("Kestrel"));
        assert_eq!(read(r#"{"actor": {"state": {"seatName": "x"}}}"#), None);
        assert_eq!(read("{}"), None);
    }

    fn after_seat(values: Value) -> Values {
        let mut values = values.as_object().unwrap().clone();
        vehicle_from_seat(&mut values);
        values
    }

    #[test]
    fn a_vehicle_the_game_does_not_name_is_found_from_its_seat() {
        let found = after_seat(serde_json::json!({"actor.state.seat_name": "TEST_Rover_Six_SCItem_Seat_Pilot_200000305711"}));
        assert_eq!(found[CLASS_PATH], "TEST_Rover_Six");
        let found = after_seat(serde_json::json!({"actor.state.seat_name": "TEST_Buggy_Seat_Driver"}));
        assert_eq!(found[CLASS_PATH], "TEST_Buggy");
        let found = after_seat(serde_json::json!({"actor.state.seat_name": "TEST_Rover_SCItem_Seat", CLASS_PATH: ""}));
        assert_eq!(found[CLASS_PATH], "TEST_Rover");
    }

    /// The ways the game writes a seat's name, as seen in Game.log.
    #[test]
    fn whose_seat_it_is_is_not_in_the_vehicles_name() {
        for (seat, class) in [
            ("TEST_Hauler_Pilot_SeatDashboard_200000001041", "TEST_Hauler"),
            ("TEST_Hauler_CoPilot_SeatDashboard", "TEST_Hauler"),
            ("TEST_Hauler_Captain_SeatDashboard", "TEST_Hauler"),
            ("TEST_Hauler_Gunner_Front_SeatDashboard_Right", "TEST_Hauler"),
            ("TEST_Hauler_Mk5_Gunner_Right_SeatDashboard", "TEST_Hauler_Mk5"),
            ("TEST_Hauler_GS_Copilot_Left_SCItem_SeatDashboard", "TEST_Hauler_GS"),
            ("TEST_Hauler_SCItem_SeatDashboard_Co_Pilot", "TEST_Hauler"),
            ("TEST_Buggy_Driver_SeatAccess", "TEST_Buggy"),
            ("TEST_Pilot_Seat", "TEST_Pilot"),
        ] {
            assert_eq!(after_seat(serde_json::json!({"actor.state.seat_name": seat}))[CLASS_PATH], class, "{seat}");
        }
    }

    #[test]
    fn the_class_the_game_sends_stays_and_other_seats_name_nothing() {
        let sent = serde_json::json!({"actor.state.seat_name": "TEST_Rover_SCItem_Seat_Pilot", CLASS_PATH: "TEST_Hauler_12"});
        assert_eq!(after_seat(sent)[CLASS_PATH], "TEST_Hauler_12");
        for seat in ["Bar_Stool_Seat_01", "Seat_Generic", "test_rover_SCItem_Seat", "TEST__SCItem_Seat", "TEST_Rover", "TEST_Ro-ver_Seat", ""] {
            let found = after_seat(serde_json::json!({"actor.state.seat_name": seat}));
            assert!(!found.contains_key(CLASS_PATH), "{seat}");
        }
        assert!(!after_seat(serde_json::json!({})).contains_key(CLASS_PATH));
    }

    #[test]
    fn a_tank_at_zero_with_the_engines_off_is_unknown() {
        let level = |values: Value| {
            let mut values = values.as_object().unwrap().clone();
            no_false_empty_tank(&mut values);
            values.get(HYDROGEN_PATH).cloned()
        };
        assert_eq!(level(serde_json::json!({ENGINES_PATH: false, HYDROGEN_PATH: 0.0})), None);
        assert_eq!(level(serde_json::json!({ENGINES_PATH: true, HYDROGEN_PATH: 0.0})), Some(0.0.into()), "really empty");
        assert_eq!(level(serde_json::json!({ENGINES_PATH: false, HYDROGEN_PATH: 0.04})), Some(0.04.into()), "really low");
        assert_eq!(level(serde_json::json!({HYDROGEN_PATH: 0.0})), Some(0.0.into()), "nothing said of the engines");
    }
}
