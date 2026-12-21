//! The game's archive, `Data.p4k`, read only: a zip64 file whose entries are compressed with zstd. The game's
//! database is one of them (see `game_tables.rs`). Two others give the game's default keys: `defaultProfile.xml` (in the game's binary XML) and `global.ini`
//! (the names shown in Options → Keybindings).
//!
//! The result is kept in the settings folder, keyed on the archive's size and date: the archive is read
//! again only after a patch.

use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::Mutex,
    time::UNIX_EPOCH,
};

use serde_json::{Value, json};

use crate::settings;

const PROFILE: &str = "Data\\Libs\\Config\\defaultProfile.xml";
const NAMES: &str = "Data\\Localization\\english\\global.ini";
/// Bump when the reading changes: what is kept is then made again.
const READER_VERSION: u64 = 1;
const MAX_ENTRY: u64 = 64 * 1024 * 1024;
const DATABASE: &str = "Data\\Game2.dcb";
const MAX_DATABASE: u64 = 1024 * 1024 * 1024;
const STORED: u16 = 0;
const ZSTD: u16 = 100;
/// Action maps for developers, spectators or tools: never shown.
const HIDDEN_MAPS: [&str; 8] = [
    "debug", "spectator", "flycam", "view_director_mode", "character_customizer", "RemoteRigidEntityController",
    "server_renderer", "ui_textfield",
];
/// A long press fires after its threshold: the key is held that long, plus this.
const LONG_PRESS_MARGIN_MS: f64 = 250.0;

pub type Checked<T> = Result<T, String>;

pub fn u16_at(data: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(data.get(at..at.checked_add(2)?)?.try_into().ok()?))
}

pub fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(data.get(at..at.checked_add(4)?)?.try_into().ok()?))
}

fn u64_at(data: &[u8], at: usize) -> Option<u64> {
    Some(u64::from_le_bytes(data.get(at..at.checked_add(8)?)?.try_into().ok()?))
}

// --- the archive ----------------------------------------------------------------------------------------------

#[derive(Clone, Debug)]
struct Entry {
    name: String,
    method: u16,
    packed: u64,
    size: u64,
    offset: u64,
}

fn read_problem(problem: io::Error) -> String {
    format!("Could not read Data.p4k: {problem}")
}

/// How many entries the archive has, and where their list starts.
fn list_place(file: &mut File) -> Checked<(u64, u64)> {
    let size = file.seek(SeekFrom::End(0)).map_err(read_problem)?;
    let start = size.saturating_sub(65_557 + 20); // the end record, the longest comment, the zip64 locator
    file.seek(SeekFrom::Start(start)).map_err(read_problem)?;
    let mut tail = Vec::new();
    file.read_to_end(&mut tail).map_err(read_problem)?;
    let end = memchr::memmem::rfind(&tail, b"PK\x05\x06").ok_or("Data.p4k has no end record.")?;
    let short = || "Data.p4k has no end record.".to_owned();
    let count = u16_at(&tail, end + 10).ok_or_else(short)?;
    let offset = u32_at(&tail, end + 16).ok_or_else(short)?;
    let locator = end.checked_sub(20).filter(|at| tail[*at..].starts_with(b"PK\x06\x07"));
    let Some(locator) = locator else { return Ok((count.into(), offset.into())) };
    let broken = || "Data.p4k has a broken zip64 end record.".to_owned();
    let mut record = [0; 56];
    file.seek(SeekFrom::Start(u64_at(&tail, locator + 8).ok_or_else(broken)?)).map_err(read_problem)?;
    file.read_exact(&mut record).map_err(|_| broken())?;
    if !record.starts_with(b"PK\x06\x06") {
        return Err(broken());
    }
    u64_at(&record, 32).zip(u64_at(&record, 48)).ok_or_else(broken)
}

/// The entries with these names (case ignored), in the order asked. The list is read piece by piece: it
/// has about a million entries.
fn find_entries<const N: usize>(file: &mut File, names: [&str; N]) -> Checked<[Option<Entry>; N]> {
    let (count, start) = list_place(file)?;
    file.seek(SeekFrom::Start(start)).map_err(read_problem)?;
    let mut input = BufReader::with_capacity(1024 * 1024, file);
    let mut found = [const { None }; N];
    let mut header = [0; 46];
    let mut rest = Vec::new();
    for _ in 0..count {
        let broken = || "Data.p4k has a broken file list.".to_owned();
        input.read_exact(&mut header).map_err(|_| broken())?;
        if !header.starts_with(b"PK\x01\x02") {
            return Err(broken());
        }
        let length = |at| usize::from(u16_at(&header, at).unwrap_or(0));
        let (name, extra) = (length(28), length(30));
        rest.resize(name + extra + length(32), 0);
        input.read_exact(&mut rest).map_err(|_| broken())?;
        let asked = names.iter().position(|asked| asked.as_bytes().eq_ignore_ascii_case(&rest[..name]));
        if let Some(index) = asked {
            found[index] = Some(entry(names[index], &header, &rest[name..name + extra]).ok_or_else(broken)?);
            if found.iter().all(Option::is_some) {
                break;
            }
        }
    }
    Ok(found)
}

/// Sizes and place, from the zip64 field when they do not fit in the header.
fn entry(name: &str, header: &[u8], mut extra: &[u8]) -> Option<Entry> {
    let mut large = [].as_slice();
    while let (Some(kind), Some(length)) = (u16_at(extra, 0), u16_at(extra, 2)) {
        let end = (4 + usize::from(length)).min(extra.len());
        if kind == 1 {
            large = &extra[4..end];
            break;
        }
        extra = &extra[end..];
    }
    let mut at = 0;
    let mut number = |place| {
        let small = u32_at(header, place)?;
        if small != u32::MAX {
            return Some(small.into());
        }
        at += 8;
        u64_at(large, at - 8)
    };
    let (size, packed, offset) = (number(24)?, number(20)?, number(42)?);
    Some(Entry { name: name.into(), method: u16_at(header, 10)?, packed, size, offset })
}

fn read_entry(file: &mut File, entry: &Entry, max: u64) -> Checked<Vec<u8>> {
    let name = &entry.name;
    if entry.size > max || entry.packed > max {
        return Err(format!("{name} is too large."));
    }
    let broken = |_| format!("{name}: broken entry.");
    let mut header = [0; 30];
    file.seek(SeekFrom::Start(entry.offset)).map_err(read_problem)?;
    file.read_exact(&mut header).map_err(broken)?;
    if !header.starts_with(b"PK\x03\x04") {
        return Err(format!("{name}: broken entry."));
    }
    let skipped = u16_at(&header, 26).unwrap_or(0) as i64 + u16_at(&header, 28).unwrap_or(0) as i64;
    file.seek(SeekFrom::Current(skipped)).map_err(read_problem)?;
    let mut left = BufReader::with_capacity(256 * 1024, file.take(entry.packed));
    let mut plain = Vec::with_capacity(entry.size as usize);
    if entry.method == STORED {
        left.read_to_end(&mut plain).map_err(broken)?;
        return if plain.len() as u64 == entry.packed { Ok(plain) } else { Err(format!("{name}: broken entry.")) };
    }
    if entry.method != ZSTD || !left.fill_buf().map_err(broken)?.starts_with(b"\x28\xb5\x2f\xfd") {
        return Err(format!("{name} is encrypted or in an unknown format."));
    }
    while !left.fill_buf().map_err(broken)?.is_empty() {
        let problem = |problem: &dyn std::fmt::Display| format!("{name} could not be decompressed: {problem}");
        let frame = ruzstd::decoding::StreamingDecoder::new(&mut left).map_err(|error| problem(&error))?;
        let room = max + 1 - plain.len() as u64;
        frame.take(room).read_to_end(&mut plain).map_err(|error| problem(&error))?;
        if plain.len() as u64 > max {
            return Err(format!("{name} is too large."));
        }
    }
    Ok(plain)
}

// --- the game's binary XML --------------------------------------------------------------------------------------

#[derive(Default)]
struct Node {
    tag: String,
    attributes: Vec<(String, String)>,
    children: Vec<usize>,
}

impl Node {
    fn get(&self, name: &str) -> Option<&str> {
        self.attributes.iter().find(|(key, _)| key == name).map(|(_, value)| value.as_str())
    }
}

/// The whole tree; the first node is the root.
struct Tree(Vec<Node>);

impl Tree {
    fn read(data: &[u8]) -> Checked<Self> {
        let magic = data.strip_prefix(b"CryXmlB\0").ok_or("Unknown XML format.")?;
        let nodes = Self::nodes(data, magic).filter(|nodes| !nodes.is_empty());
        nodes.map(Self).ok_or_else(|| "Broken binary XML.".into())
    }

    fn nodes(data: &[u8], header: &[u8]) -> Option<Vec<Node>> {
        let number = |index: usize| u32_at(header, index * 4).map(|value| value as usize);
        let (nodes_at, node_count) = (number(1)?, number(2)?);
        let (attributes_at, attribute_count) = (number(3)?, number(4)?);
        let (children_at, child_count) = (number(5)?, number(6)?);
        let texts = data.get(number(7)?..)?.get(..number(8)?)?;
        let text = |at: u32| {
            let rest = texts.get(at as usize..)?;
            Some(String::from_utf8_lossy(&rest[..memchr::memchr(0, rest)?]).into_owned())
        };
        let mut nodes = Vec::new();
        for index in 0..node_count {
            let node = data.get(nodes_at.checked_add(index * 28)?..)?.get(..28)?;
            let (attributes, children) = (usize::from(u16_at(node, 8)?), usize::from(u16_at(node, 10)?));
            let (first_attribute, first_child) = (u32_at(node, 16)? as usize, u32_at(node, 20)? as usize);
            if first_attribute + attributes > attribute_count || first_child + children > child_count {
                return None;
            }
            let attribute = |index: usize| {
                let at = attributes_at + index * 8;
                Some((text(u32_at(data, at)?)?, text(u32_at(data, at + 4)?)?))
            };
            let child = |index: usize| {
                Some(u32_at(data, children_at + index * 4)? as usize).filter(|child| *child < node_count)
            };
            nodes.push(Node {
                tag: text(u32_at(node, 0)?)?,
                attributes: (first_attribute..first_attribute + attributes).map(attribute).collect::<Option<_>>()?,
                children: (first_child..first_child + children).map(child).collect::<Option<_>>()?,
            });
        }
        Some(nodes)
    }

    /// The nodes under this one with that tag, in the document's order.
    fn under(&self, from: usize, tag: &str) -> Vec<usize> {
        let mut found = Vec::new();
        let mut seen = vec![false; self.0.len()]; // a broken file may have loops
        let mut waiting = vec![from];
        while let Some(index) = waiting.pop() {
            if std::mem::replace(&mut seen[index], true) {
                continue;
            }
            if index != from && self.0[index].tag == tag {
                found.push(index);
            }
            waiting.extend(self.0[index].children.iter().rev());
        }
        found
    }
}

// --- the default keys ----------------------------------------------------------------------------------------------

struct DefaultKey {
    action: String,
    map: String,
    group: String,
    label: String,
    keyboard: String,
    hold_ms: Option<i64>,
    double_tap: bool,
}

/// Every keyboard action of the profile, in its order; `group` and `label` still name a text.
fn default_keys(tree: &Tree) -> Vec<DefaultKey> {
    // How an action is pressed: for how long at least (seconds), and how many times.
    let modes: HashMap<&str, (f64, i64)> = tree
        .under(0, "ActivationMode")
        .into_iter()
        .filter_map(|index| {
            let mode = &tree.0[index];
            let threshold = mode.get("pressTriggerThreshold").unwrap_or("-1").trim().parse().ok()?;
            Some((mode.get("name").unwrap_or_default(), (threshold, mode.get("multiTap").unwrap_or("1").trim().parse().ok()?)))
        })
        .collect();
    let mut keys = Vec::new();
    for map_index in tree.under(0, "actionmap") {
        let map = &tree.0[map_index];
        let map_name = map.get("name").unwrap_or_default();
        if HIDDEN_MAPS.contains(&map_name) {
            continue;
        }
        let text_name = |node: &Node| node.get("UILabel").unwrap_or_default().trim_start_matches('@').to_owned();
        for action in tree.under(map_index, "action").into_iter().map(|index| &tree.0[index]) {
            let child = action.children.iter().map(|index| &tree.0[*index]).find(|node| node.tag == "keyboard");
            let keyboard = child.and_then(|child| child.get("input")).or(action.get("keyboard"));
            let mode = child.and_then(|child| child.get("activationMode")).or(action.get("activationMode"));
            let (Some(name), Some(keyboard)) = (action.get("name").filter(|name| !name.is_empty()), keyboard) else { continue };
            let (threshold, taps) = mode.and_then(|mode| modes.get(mode)).copied().unwrap_or((-1.0, 1));
            let hold = (threshold * 1000.0 + LONG_PRESS_MARGIN_MS).clamp(50.0, 3000.0).round_ties_even() as i64;
            keys.push(DefaultKey {
                action: name.into(),
                map: map_name.into(),
                group: text_name(map),
                label: text_name(action),
                keyboard: keyboard.trim().into(),
                hold_ms: (threshold > 0.0).then_some(hold),
                double_tap: taps > 1,
            });
        }
    }
    keys
}

/// The texts of global.ini ("name=text" or "name,P=text") that are asked for.
fn texts<'a>(file: &'a str, asked: impl Fn(&str) -> bool) -> HashMap<&'a str, &'a str> {
    let line = |line: &'a str| {
        let (name, text) = line.split_once('=')?;
        let name = name.trim_start_matches('\u{feff}').split(',').next()?.trim();
        asked(name).then_some((name, text.trim()))
    };
    file.lines().filter_map(line).collect()
}

fn read_default_keys(archive: &Path) -> Checked<Vec<Value>> {
    let mut file = File::open(archive).map_err(read_problem)?;
    let [profile, names] = find_entries(&mut file, [PROFILE, NAMES])?;
    let profile = read_entry(&mut file, &profile.ok_or("Data.p4k has no defaultProfile.xml.")?, MAX_ENTRY)?;
    let keys = default_keys(&Tree::read(&profile)?);
    // Names are a comfort: the keys still work without them.
    let names = names.and_then(|entry| read_entry(&mut file, &entry, MAX_ENTRY).ok()).unwrap_or_default();
    let names = String::from_utf8_lossy(&names);
    let asked: std::collections::HashSet<&str> = keys.iter().flat_map(|key| [&*key.group, &*key.label]).collect();
    let texts = texts(&names, |name| !name.is_empty() && asked.contains(name));
    let text = |name: &str| texts.get(name).filter(|text| !text.is_empty());
    let view = |key: &DefaultKey| {
        json!({
            "action": key.action,
            "map": key.map,
            "keyboard": key.keyboard,
            "press": if key.hold_ms.is_some() { "hold" } else { "tap" },
            "holdMs": key.hold_ms,
            "doubleTap": key.double_tap,
            "group": text(&key.group),
            "label": text(&key.label),
        })
    };
    Ok(keys.iter().map(view).collect())
}

/// The game's version, from the branch's build_manifest.id.
pub fn version(branch: &Path) -> Option<String> {
    let data = settings::read(&branch.join("build_manifest.id")).ok()??;
    data["Data"]["Version"].as_str().filter(|version| !version.is_empty()).map(str::to_owned)
}

/// The game's database and its English texts.
pub fn read_database(branch: &Path) -> Checked<(Vec<u8>, String)> {
    let mut file = File::open(branch.join("Data.p4k")).map_err(read_problem)?;
    let [database, texts] = find_entries(&mut file, [DATABASE, NAMES])?;
    let (database, texts) = database.zip(texts).ok_or("Data.p4k has no game database.")?;
    let texts = read_entry(&mut file, &texts, MAX_ENTRY)?;
    Ok((read_entry(&mut file, &database, MAX_DATABASE)?, String::from_utf8_lossy(&texts).into_owned()))
}

/// These files of a branch's archive. None for one that is not there, or cannot be read.
pub fn read_files<const N: usize>(branch: &Path, names: [&str; N], max: u64) -> Checked<[Option<Vec<u8>>; N]> {
    let mut file = File::open(branch.join("Data.p4k")).map_err(read_problem)?;
    let entries = find_entries(&mut file, names)?;
    Ok(entries.map(|entry| read_entry(&mut file, &entry?, max).ok()))
}

/// Says whether what was read from a branch's archive is still good. None without an archive.
pub fn source(branch: &Path, reader_version: u64) -> Option<Value> {
    let details = fs::metadata(branch.join("Data.p4k")).ok()?;
    let modified = details.modified().ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok());
    let modified = modified.and_then(|time| u64::try_from(time.as_nanos()).ok());
    Some(json!({"extractor": reader_version, "size": details.len(), "modified": modified}))
}

/// Where a branch's default keys are kept.
pub fn kept_path(settings_folder: &Path, branch: &Path) -> PathBuf {
    let name = branch.file_name().unwrap_or_default().to_string_lossy();
    settings_folder.join("game-data").join(format!("default-keybinds-{name}.json"))
}

/// {version, actions}: the default keys of a branch (LIVE…), read from the archive even if they are kept when
/// `again`. None when it has no Data.p4k.
pub fn load_default_keys(branch: &Path, settings_folder: &Path, again: bool) -> Checked<Option<Value>> {
    /// Several windows may ask at once: the archive is read only once.
    static READING: Mutex<()> = Mutex::new(());
    let archive = branch.join("Data.p4k");
    let Some(source) = source(branch, READER_VERSION) else { return Ok(None) };
    let kept = kept_path(settings_folder, branch);
    let _reading = READING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if !again
        && let Ok(Some(data)) = settings::read(&kept)
        && data["source"] == source
        && data["actions"].is_array()
    {
        return Ok(Some(data));
    }
    let data = json!({"source": source, "version": version(branch), "actions": read_default_keys(&archive)?});
    if let Err(problem) = settings::write(&kept, &data) {
        crate::app_log::say!("The game's default keys are not kept: {problem}"); // read again next time
    }
    Ok(Some(data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broken_files_are_refused_without_a_crash() {
        for data in [b"".as_slice(), b"nonsense", b"CryXmlB\0", &[b"CryXmlB\0".as_slice(), &[0xff; 40]].concat(), &[b"CryXmlB\0".as_slice(), &[0; 40]].concat()] {
            assert!(Tree::read(data).is_err(), "{data:?}");
        }
        let folder = settings::test_folder();
        fs::create_dir_all(&folder).unwrap();
        for data in [b"".as_slice(), &b"not a zip at all".repeat(10), b"PK\x05\x06", &[b"PK\x05\x06".as_slice(), &[1; 18]].concat()] {
            fs::write(folder.join("Data.p4k"), data).unwrap();
            assert!(load_default_keys(&folder, &folder.join("settings"), false).is_err(), "{data:?}");
        }
        assert_eq!(load_default_keys(&folder.join("nowhere"), &folder, false), Ok(None));
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_loop_in_a_broken_tree_ends() {
        let node = |children| Node { tag: "a".into(), children, ..Node::default() };
        assert_eq!(Tree(vec![node(vec![1]), node(vec![0, 1])]).under(0, "a"), [1]);
    }
}
