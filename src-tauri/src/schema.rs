//! How to call the telemetry stream and decode its frames: with the schema built into StarCitizen.exe
//! (a field CIG adds then arrives without a new version of the app), else with the app's own.

use std::{collections::BTreeSet, fs::File, path::PathBuf};

use memchr::memmem;
use prost::Message;
use prost_reflect::{DescriptorPool, Kind, MessageDescriptor};
use prost_types::FileDescriptorProto;

use crate::frame::is_kept;

const SERVICE: &str = "sc.game.telemetry.v1.GameTelemetryService";
const METHOD: &str = "TelemetryStream";
const FILE_NAMES: [&str; 2] = ["sc/game/telemetry/v1/types.proto", "sc/game/telemetry/v1/api.proto"];
const BUNDLED: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/telemetry.bin"));

#[derive(Clone)]
pub struct StreamSchema {
    /// The gRPC method, "/package.Service/Method".
    pub path: String,
    /// The frame's type.
    pub message: MessageDescriptor,
    /// "game" (read from StarCitizen.exe) or "app" (the bundled .proto).
    pub source: &'static str,
}

fn schema_in(pool: &DescriptorPool, source: &'static str) -> Option<StreamSchema> {
    let service = pool.get_service_by_name(SERVICE)?;
    let method = service.methods().find(|method| method.name() == METHOD)?;
    method.is_server_streaming().then(|| StreamSchema {
        path: format!("/{SERVICE}/{METHOD}"),
        message: method.output(),
        source,
    })
}

/// The schema built into the app.
pub fn app_schema() -> StreamSchema {
    let pool = DescriptorPool::decode(BUNDLED).expect("the bundled schema is valid");
    schema_in(&pool, "app").expect("the bundled schema has the stream")
}

fn varint(data: &[u8], index: &mut usize) -> Option<u64> {
    let mut result = 0;
    for shift in (0..64).step_by(7) {
        let byte = *data.get(*index)?;
        *index += 1;
        result |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(result);
        }
    }
    None
}

/// The FileDescriptorProto that starts `data`: walk its top-level fields to find where it ends.
fn message_at(data: &[u8]) -> &[u8] {
    let mut end = 0;
    loop {
        let mut index = end;
        let Some(key) = varint(data, &mut index) else { break };
        if !(1..=20).contains(&(key >> 3)) {
            break;
        }
        let length = match key & 7 {
            0 => varint(data, &mut index).map(|_| 0),
            2 => varint(data, &mut index).and_then(|length| usize::try_from(length).ok()),
            _ => None,
        };
        match length.and_then(|length| index.checked_add(length)) {
            Some(after) if after <= data.len() => end = after,
            _ => break,
        }
    }
    &data[..end]
}

fn find_descriptors(data: &[u8]) -> Vec<FileDescriptorProto> {
    let find = |name: &str| {
        let needle = [&[0x0a, name.len() as u8], name.as_bytes()].concat();
        memmem::find_iter(data, &needle).find_map(|position| {
            let file = FileDescriptorProto::decode(message_at(&data[position..])).ok()?;
            (file.name() == name && !(file.message_type.is_empty() && file.service.is_empty())).then_some(file)
        })
    };
    FILE_NAMES.into_iter().filter_map(find).collect()
}

fn schema_from(mut files: Vec<FileDescriptorProto>) -> Option<StreamSchema> {
    // What the game's files import besides each other: protobuf's own types.
    let known = DescriptorPool::global();
    let mut index = 0;
    while index < files.len() {
        for name in files[index].dependency.clone() {
            if !files.iter().any(|file| file.name() == name) {
                files.push(known.get_file_by_name(&name)?.file_descriptor_proto().clone());
            }
        }
        index += 1;
    }
    let mut pool = DescriptorPool::new();
    pool.add_file_descriptor_protos(files).ok()?;
    schema_in(&pool, "game")
}

/// The game's schema from the first branch that has it, else the app's. Takes a moment.
pub fn load(branches: &[PathBuf]) -> StreamSchema {
    let from_game = branches.iter().find_map(|branch| {
        let file = File::open(branch.join("Bin64/StarCitizen.exe")).ok()?;
        // SAFETY: a read-only view, dropped before returning.
        let data = unsafe { memmap2::Mmap::map(&file) }.ok()?;
        schema_from(find_descriptors(&data))
    });
    from_game.unwrap_or_else(app_schema)
}

fn walk(message: &MessageDescriptor, prefix: &str, above: &mut Vec<String>, paths: &mut BTreeSet<String>) {
    for field in message.fields() {
        let repeated = if field.is_list() || field.is_map() { ".*" } else { "" };
        let path = format!("{prefix}{}{repeated}", field.name());
        match field.kind() {
            Kind::Message(inner) if above.iter().any(|name| name == inner.full_name()) => {}
            Kind::Message(inner) => {
                above.push(inner.full_name().to_owned());
                walk(&inner, &format!("{path}."), above, paths);
                above.pop();
            }
            _ => {
                paths.insert(path);
            }
        }
    }
}

/// Every value a frame can hold; a repeated field is a "*" step, where frames carry 0, 1, 2…
fn field_paths(message: &MessageDescriptor) -> BTreeSet<String> {
    let mut paths = BTreeSet::new();
    walk(message, "", &mut vec![message.full_name().to_owned()], &mut paths);
    paths
}

/// The values the game sends that the app's own schema does not know; none for the app's.
pub fn new_fields(schema: &StreamSchema) -> Vec<String> {
    if schema.source != "game" {
        return Vec::new();
    }
    let known = field_paths(&app_schema().message);
    field_paths(&schema.message).into_iter().filter(|path| !known.contains(path) && is_kept(path)).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use prost_types::{FieldDescriptorProto, FileDescriptorSet, field_descriptor_proto::Type};

    /// A made-up executable: the app's schema dressed as the game's, with one more value.
    fn fake_exe(change: impl Fn(&mut FileDescriptorProto)) -> Vec<u8> {
        let mut set = FileDescriptorSet::decode(BUNDLED).unwrap();
        let mut file = set.file.pop().unwrap();
        file.name = Some(FILE_NAMES[0].into());
        let state = file.message_type.iter_mut().find(|message| message.name() == "VehicleState").unwrap();
        state.field.push(FieldDescriptorProto {
            name: Some("new_reading".into()),
            number: Some(900),
            r#type: Some(Type::Float.into()),
            ..Default::default()
        });
        change(&mut file);
        // The name alone first: a false match the reader must step over.
        [b"MZ\0\0junk\x0a\x20".as_slice(), FILE_NAMES[0].as_bytes(), &[0xff; 9], &file.encode_to_vec(), &[0; 64]].concat()
    }

    #[test]
    fn the_game_schema_is_read_from_its_executable() {
        let schema = schema_from(find_descriptors(&fake_exe(|_| {}))).unwrap();
        assert_eq!(schema.source, "game");
        assert_eq!(schema.path, "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream");
        assert_eq!(new_fields(&schema), ["vehicle.state.new_reading"]);
    }

    #[test]
    fn without_the_service_the_app_schema_is_used() {
        assert!(schema_from(find_descriptors(&fake_exe(|file| file.service.clear()))).is_none());
        assert!(schema_from(find_descriptors(b"nothing here")).is_none());
        assert_eq!(load(&["nowhere".into()]).source, "app");
        assert!(new_fields(&app_schema()).is_empty());
    }
}
