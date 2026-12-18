//! A decoded frame as dotted paths ("vehicle.state.flight.speed"), the way the interface reads it:
//! protobuf's JSON mapping with the .proto names, and fields without presence printed at their default.

use base64::Engine;
use prost_reflect::{DynamicMessage, FieldDescriptor, Kind, MapKey, ReflectMessage, Value as Proto};
use serde_json::{Map, Number, Value};

/// Never kept, shown, logged or sent to the phone: the player's own name.
const PRIVATE_PATHS: [&str; 1] = ["actor.state.player_name"];
/// The frame's number and clock: they change every frame and show nothing.
const SKIPPED_PREFIXES: [&str; 1] = ["header."];

pub type Values = Map<String, Value>;

pub fn frame_values(message: &DynamicMessage) -> Values {
    let mut values = Values::new();
    flatten(message, &mut String::new(), &mut values);
    values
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
}
