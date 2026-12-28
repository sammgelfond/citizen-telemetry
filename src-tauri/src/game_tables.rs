//! What the app reads from the game's database, in English: the mission briefs, the names of ships and items,
//! each ship's own specs, the blueprints there are, and the names of the goods.
//!
//! The database is about 340 MB once decompressed: it is read once for all the tables, on a thread of its
//! own, then kept small in the settings folder until the archive changes. Nothing from the game is ever
//! written to the game's folder.

use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{
        Arc, LazyLock, Mutex, MutexGuard,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread,
};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::StatusCode,
    routing::{get, post},
};
use regex_lite::{Captures, Regex};
use serde_json::{Map, Value, json};
use tokio::sync::Notify;

use crate::{
    crafting::Crafting,
    dataforge::{DataForge, Instance, Number},
    frame::Values,
    game::{self, BRANCHES},
    logbook::ship_class,
    missions::one_line,
    p4k::{self, Checked},
    rewards::{self, Gift, Gifts, Rewards, Sources},
    server::{Failure, Shared},
    settings,
};

/// Bump when the reading or the cleaning of a text changes: what is kept is then made again.
const READER_VERSION: u64 = 9;
const MAX_DESCRIPTION: usize = 4000;
const MAX_NAME: usize = 80;
const MAX_TITLE: usize = 120;
const ENTITY: &str = "EntityClassDefinition";
const MAX_LOADOUT_DEPTH: usize = 6;

#[derive(Clone, Debug, PartialEq)]
pub struct Brief {
    pub title: Option<Box<str>>,
    pub description: Option<Box<str>>,
}

#[derive(Clone, Debug, PartialEq)]
struct Name {
    name: Box<str>,
    /// Only when it is another one.
    short: Option<Box<str>>,
}

/// A blueprint of the game: the item it makes, by its name as Game.log gives it when one is received.
#[derive(Clone, Debug, PartialEq)]
pub struct Blueprint {
    pub name: Box<str>,
    /// What the item is, in a few words ("Armour", "Personal weapon"…); "Other" when unknown.
    pub kind: Box<str>,
    /// A mission can give it (some are given in other ways, or not yet).
    pub missions: bool,
}

/// One branch's tables. A table the reader could not make is empty, and `problem` says why.
#[derive(Debug, Default, PartialEq)]
pub struct Tables {
    /// By contract id.
    pub briefs: HashMap<String, Brief>,
    /// By class, in lower case.
    names: HashMap<String, Name>,
    ships: HashMap<String, Value>,
    /// By name; one entry when several blueprints make items of the same name.
    pub blueprints: Vec<Blueprint>,
    /// The missions that give them.
    pub sources: Sources,
    /// The items missions give beside the money (MG Scrip, Council Scrip…).
    pub gifts: Gifts,
    /// Outposts and cities (true), stations (false), by name in lower case.
    places: HashMap<String, bool>,
    /// What shops buy and sell by the SCU: its name, by the id Game.log gives (`resourceGUID`).
    goods: HashMap<String, Box<str>>,
    /// What each blueprint takes, and where it is mined (crafting.rs), in JSON; empty when it could not be read.
    pub crafting: Box<str>,
    problem: Option<String>,
}

// --- texts ----------------------------------------------------------------------------------------------

/// Keys that mean "no text".
pub fn is_empty_key(key: &str) -> bool {
    ["", "loc_uninitialized", "loc_empty"].iter().any(|empty| key.eq_ignore_ascii_case(empty))
}

/// At most `limit` characters.
fn cut(text: String, limit: usize) -> String {
    if text.chars().count() <= limit {
        return text;
    }
    let short: String = text.chars().take(limit - 1).collect();
    format!("{}…", short.trim_end())
}

/// '~mission(ScripAmount)' → '4' when the contract fixes it; other placeholders stay.
fn fill_values(text: &str, values: &HashMap<String, String>) -> String {
    static TOKEN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)~mission\(([^)|]*)[^)]*\)").expect("a valid pattern"));
    let value = |found: &Captures| values.get(&found[1].trim().to_lowercase()).map_or(&found[0], String::as_str).to_owned();
    TOKEN.replace_all(text, value).into_owned()
}

/// '~mission(TargetName|First)' → '[Target Name]': the game fills these in, nothing says with what.
fn placeholder(found: &Captures) -> String {
    let mut token = String::new();
    for letter in found[1].replace('_', " ").chars() {
        let before = token.chars().next_back();
        if before.is_some_and(|before| before.is_ascii_lowercase()) && (letter.is_ascii_uppercase() || letter.is_ascii_digit()) {
            token.push(' ');
        }
        token.push(letter);
    }
    let mut letters = token.trim().chars();
    let Some(first) = letters.next() else { return "[…]".into() };
    format!("[{}{}]", first.to_uppercase(), letters.as_str())
}

/// A global.ini text made plain: real line breaks, no markup, placeholders named.
fn clean_text(text: &str, limit: usize) -> String {
    static MARKUP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"</?[A-Za-z][A-Za-z0-9_]*>").expect("a valid pattern"));
    static PLACEHOLDER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"~\w+\(([^)|]*)[^)]*\)").expect("a valid pattern"));
    let text = text.replace("\\n", "\n").replace("\\t", " ");
    let text = MARKUP.replace_all(&text, "");
    let text = PLACEHOLDER.replace_all(&text, placeholder);
    let mut lines: Vec<String> = text.split('\n').map(one_line).collect();
    lines.dedup_by(|line, before| line.is_empty() && before.is_empty());
    cut(lines.join("\n").trim().to_owned(), limit)
}

/// A one-line text with "…" for what the game fills in.
pub fn with_gaps(text: &str) -> String {
    static GAP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"~\w+\([^)]*\)").expect("a valid pattern"));
    clean_text(&GAP.replace_all(text, "…").replace("\\n", " "), MAX_TITLE)
}

/// "CO<font size=\"%d\">2</font>" → "CO2".
fn without_tags(text: &str) -> String {
    static TAG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"<[^<>]*>").expect("a valid pattern"));
    TAG.replace_all(text, "").into_owned()
}

/// A one-line name, or None for a placeholder.
fn label(text: &str) -> Option<String> {
    let text = one_line(&text.replace("\\n", " "));
    let shown = !text.is_empty() && !text.starts_with("<=") && !text.to_uppercase().contains("PLACEHOLDER");
    shown.then(|| cut(text, MAX_NAME))
}

/// The wanted texts of global.ini, by key in lower case (the database does not always spell them alike).
fn labels(file: &str, wanted: &HashSet<String>) -> HashMap<String, String> {
    let line = |line: &str| {
        let (key, text) = line.split_once('=')?;
        let key = key.trim_start_matches('\u{feff}').split(',').next()?.trim().to_lowercase();
        wanted.contains(&key).then(|| (key, text.trim().to_owned()))
    };
    file.lines().filter_map(line).collect()
}

// --- mission briefs ---------------------------------------------------------------------------------------

/// What a contract says: the keys of its texts, and the numbers it fixes.
#[derive(Clone, Default)]
struct Contract {
    title: Option<String>,
    description: Option<String>,
    /// By token in lower case; None when the game picks the number.
    numbers: HashMap<String, Option<String>>,
}

/// 12500 → '12,500'.
fn with_commas(value: i64) -> String {
    let digits = value.unsigned_abs().to_string();
    let mut text = String::from(if value < 0 { "-" } else { "" });
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            text.push(',');
        }
        text.push(digit);
    }
    text
}

/// The number of a property with one option and no variation; the game picks among several, or around the
/// value, only when the mission starts.
fn fixed_number(forge: &DataForge, property: Instance) -> Checked<Option<String>> {
    let value = forge.one(property, "value")?.filter(|value| forge.class_name(value.class) == "MissionPropertyValue_Integer");
    let Some(value) = value else { return Ok(None) };
    let [option] = forge.list(value, "options")?[..] else { return Ok(None) };
    let varies = forge.number(option, "variation")?.is_some_and(|variation| variation.real() != 0.0);
    Ok(match forge.number(option, "value")? {
        Some(Number::Whole(number)) if !varies => Some(with_commas(number)),
        _ => None,
    })
}

impl Contract {
    /// A sub-contract keeps what its parent says unless it says it too.
    fn add(&mut self, forge: &DataForge, from: Instance) -> Checked<()> {
        for item in forge.list(from, "stringParamOverrides")? {
            let (Some(param), Some(key)) = (forge.text(item, "param")?, forge.text(item, "value")?) else { continue };
            let key = key.trim_start_matches('@');
            match param.as_str() {
                _ if is_empty_key(key) => {}
                "Title" => self.title = Some(key.to_lowercase()),
                "Description" => self.description = Some(key.to_lowercase()),
                _ => {}
            }
        }
        for property in forge.list(from, "propertyOverrides")? {
            let token = forge.text(property, "extendedTextToken")?.unwrap_or_default().trim().to_lowercase();
            if !token.is_empty() {
                self.numbers.insert(token, fixed_number(forge, property)?);
            }
        }
        Ok(())
    }

    fn brief(&self, labels: &HashMap<String, String>) -> Option<Brief> {
        let numbers = self.numbers.iter().filter_map(|(token, number)| Some((token.clone(), number.clone()?))).collect();
        let text = |key: &Option<String>| {
            let text = clean_text(&fill_values(labels.get(key.as_ref()?)?, &numbers), MAX_DESCRIPTION);
            (!text.is_empty()).then(|| text.into())
        };
        let brief = Brief { title: text(&self.title), description: text(&self.description) };
        (brief.title.is_some() || brief.description.is_some()).then_some(brief)
    }
}

/// Every contract and sub-contract, by id.
fn contracts(forge: &DataForge) -> Checked<HashMap<String, Contract>> {
    let mut found = HashMap::new();
    for class in forge.classes().filter(|class| forge.is_contract(*class)) {
        for at in forge.instances(class) {
            let mut contract = Contract::default();
            if let Some(own) = forge.one(at, "paramOverrides")? {
                contract.add(forge, own)?;
            }
            for sub in forge.list(at, "subContracts")? {
                if let Some(id) = forge.guid(sub, "id")? {
                    let mut contract = contract.clone();
                    contract.add(forge, sub)?;
                    found.insert(id, contract);
                }
            }
            if let Some(id) = forge.guid(at, "id")? {
                found.insert(id, contract);
            }
        }
    }
    Ok(found)
}

// --- names and specs -----------------------------------------------------------------------------------------

/// The entity classes of the database (ships, items…).
struct Entities<'a> {
    forge: &'a DataForge<'a>,
    class: u32,
    /// By class name, in lower case.
    all: HashMap<String, Instance>,
}

/// A name's key and its short name's.
type NameKeys = (String, Option<String>);

impl<'a> Entities<'a> {
    fn new(forge: &'a DataForge<'a>) -> Checked<Self> {
        let class = forge.class(ENTITY).ok_or("The game database has no item classes.")?;
        let name = |record: &str| Some(record.strip_prefix(ENTITY)?.strip_prefix('.')?.to_lowercase());
        let all = forge.records().filter(|(_, at)| at.class == class).filter_map(|(record, at)| Some((name(record)?, at)));
        Ok(Self { forge, class, all: all.collect() })
    }

    /// What `read` finds in each entity, by class name.
    fn each<T>(&self, read: fn(&Self, Instance) -> Checked<Option<T>>) -> Checked<HashMap<String, T>> {
        let found = self.all.iter().map(|(class, at)| Ok(read(self, *at)?.map(|found| (class.clone(), found))));
        found.filter_map(Result::transpose).collect()
    }

    /// The first component of that class.
    fn component(&self, entity: Instance, class: &str) -> Checked<Option<Instance>> {
        let components = self.forge.list(entity, "Components")?;
        Ok(components.into_iter().find(|component| self.forge.class_name(component.class) == class))
    }

    /// A class reached from another through its fields; None on any gap.
    fn follow(&self, from: Option<Instance>, path: &[&str]) -> Checked<Option<Instance>> {
        path.iter().try_fold(from, |at, name| at.map_or(Ok(None), |at| self.forge.one(at, name)))
    }

    fn number(&self, from: Option<Instance>, name: &str) -> Checked<Option<f64>> {
        let number = from.map_or(Ok(None), |from| self.forge.number(from, name))?;
        Ok(number.map(Number::real).filter(|number| number.is_finite()))
    }

    fn text(&self, from: Option<Instance>, name: &str) -> Checked<Option<String>> {
        from.map_or(Ok(None), |from| self.forge.text(from, name))
    }

    fn name_keys(&self, entity: Instance) -> Checked<Option<NameKeys>> {
        let attachable = self.component(entity, "SAttachableComponentParams")?;
        let localization = self.follow(attachable, &["AttachDef", "Localization"])?;
        let key = |name| {
            let key = self.text(localization, name)?.unwrap_or_default();
            let key = key.trim().trim_start_matches('@').to_lowercase();
            Ok::<_, String>(Some(key).filter(|key| !is_empty_key(key) && key != "loc_placeholder"))
        };
        key("Name")?.map(|name| Ok((name, key("ShortName")?))).transpose()
    }

    /// The entities a default loadout puts on the ship, nested ones too.
    fn loadout(&self, loadout: Option<Instance>, depth: usize, items: &mut Vec<Instance>) -> Checked<()> {
        let manual = |loadout: &Instance| self.forge.class_name(loadout.class) == "SItemPortLoadoutManualParams";
        let Some(loadout) = loadout.filter(manual).filter(|_| depth <= MAX_LOADOUT_DEPTH) else { return Ok(()) };
        for entry in self.forge.list(loadout, "entries")? {
            let name = self.forge.text(entry, "entityClassName")?.unwrap_or_default();
            items.extend(if name.is_empty() {
                self.forge.one(entry, "entityClassReference")?.filter(|item| item.class == self.class)
            } else {
                self.all.get(&name.to_lowercase()).copied()
            });
            self.loadout(self.forge.one(entry, "loadout")?, depth + 1, items)?;
        }
        Ok(())
    }

    /// A tank's capacity, in SCU.
    fn capacity(&self, item: Instance) -> Checked<f64> {
        let unit = self.follow(self.component(item, "ResourceContainer")?, &["capacity"])?;
        let (field, scale) = match unit.map_or("", |unit| self.forge.class_name(unit.class)) {
            "SStandardCargoUnit" => ("standardCargoUnits", 1.0),
            "SCentiCargoUnit" => ("centiSCU", 0.01),
            "SMicroCargoUnit" => ("microSCU", 1e-6),
            _ => return Ok(0.0),
        };
        Ok(self.number(unit, field)?.unwrap_or(0.0) * scale)
    }

    /// What an engine burns at full thrust, in SCU for each second (checked on a real flight, 2026-12-28).
    fn burn(&self, item: Instance) -> Checked<f64> {
        let engine = self.component(item, "SCItemThrusterParams")?;
        let rate = self.follow(engine, &["fuelBurnRatePer10KNewtonRN"])?;
        for (field, scale) in [("standardResourceUnits", 1.0), ("centiResourceUnits", 0.01), ("milliResourceUnits", 1e-3), ("microResourceUnits", 1e-6)] {
            if let (Some(thrust), Some(rate)) = (self.number(engine, "thrustCapacity")?, self.number(rate, field)?) {
                return Ok((thrust / 10_000.0 * rate * scale).max(0.0));
            }
        }
        Ok(0.0)
    }

    /// The specs of a vehicle's hull: the parts a player can swap are left out, the game does not say which
    /// ones they have. So is the cargo: some ships keep grids outside their default loadout. `quantumUse` is the one
    /// exception: what the drive the ship is sold with burns, in SCU for each Gm, until a jump says better (quantum.rs).
    /// `hydrogenUse`: what its main engines burn at full thrust, in SCU for each minute (they are part of the hull).
    fn specs(&self, entity: Instance) -> Checked<Option<Specs>> {
        let vehicle = self.component(entity, "VehicleComponentParams")?;
        if vehicle.is_none() {
            return Ok(None);
        }
        let mut shown = Map::new();
        if let Some(crew) = self.number(vehicle, "crewSize")?.filter(|crew| *crew > 0.0) {
            shown.insert("crew".into(), json!(crew as i64));
        }
        let key = |name| Ok::<_, String>(self.text(vehicle, name)?.unwrap_or_default().trim().trim_start_matches('@').to_lowercase());
        let (career, role) = (key("vehicleCareer")?, key("vehicleRole")?);
        // Largest first: which side is the length depends on how the ship's model is turned.
        let size = self.follow(vehicle, &["maxBoundingBoxSize"])?;
        let mut sides = Vec::new();
        for axis in ["x", "y", "z"] {
            sides.extend(self.number(size, axis)?.filter(|side| *side > 0.0).map(|side| rounded(side, 1)));
        }
        if sides.len() == 3 {
            sides.sort_by(|a, b| b.total_cmp(a));
            shown.insert("size".into(), json!(sides));
        }
        let mut items = Vec::new();
        let default = self.component(entity, "SEntityComponentDefaultLoadoutParams")?;
        self.loadout(self.follow(default, &["loadout"])?, 0, &mut items)?;
        let (mut hydrogen, mut quantum, mut burn) = (0.0, 0.0, 0.0);
        for item in items {
            let definition = self.follow(self.component(item, "SAttachableComponentParams")?, &["AttachDef"])?;
            match self.text(definition, "Type")?.as_deref() {
                Some("FuelTank") => hydrogen += self.capacity(item)?,
                Some("MainThruster") => burn += self.burn(item)?,
                Some("QuantumFuelTank") => quantum += self.capacity(item)?,
                Some("QuantumDrive") if !shown.contains_key("quantumUse") => {
                    let drive = self.component(item, "SCItemQuantumDriveParams")?;
                    if let Some(needed) = self.number(drive, "quantumFuelRequirement")?.filter(|needed| *needed > 0.0) {
                        shown.insert("quantumUse".into(), json!(rounded(needed, 6)));
                    }
                }
                Some("FlightController") if !shown.contains_key("scm") => {
                    let flight = self.component(item, "IFCSParams")?;
                    for (name, key) in [("scmSpeed", "scm"), ("boostSpeedForward", "boost"), ("maxSpeed", "max")] {
                        if let Some(speed) = self.number(flight, name)?.filter(|speed| *speed > 0.0) {
                            shown.insert(key.into(), json!(speed.round_ties_even() as i64));
                        }
                    }
                }
                _ => {}
            }
        }
        for (key, amount) in [("hydrogen", hydrogen), ("quantum", quantum)] {
            if amount > 0.0 {
                shown.insert(key.into(), json!(rounded(amount, 2)));
            }
        }
        if burn > 0.0 {
            shown.insert("hydrogenUse".into(), json!(rounded(burn * 60.0, 6)));
        }
        Ok(Some(Specs { shown, career, role }))
    }
}

// --- blueprints ---------------------------------------------------------------------------------------------

/// A blueprint as the database says it: the key of its item's name, the item's type, given by a mission.
pub struct BlueprintKeys {
    pub record: Instance,
    pub name: String,
    pub kind: String,
    pub size: Option<i64>,
    missions: bool,
}

impl Entities<'_> {
    /// Every blueprint that makes an item, and whether one of the missions' reward pools holds it.
    fn blueprints(&self) -> Checked<Vec<BlueprintKeys>> {
        let forge = self.forge;
        let mut given = HashSet::new();
        for (_, pool) in forge.records().filter(|(_, at)| forge.class_name(at.class) == "BlueprintPoolRecord") {
            for reward in forge.list(pool, "blueprintRewards")? {
                given.extend(forge.one(reward, "blueprintRecord")?);
            }
        }
        let mut found = Vec::new();
        for (_, record) in forge.records().filter(|(_, at)| forge.class_name(at.class) == "CraftingBlueprintRecord") {
            let blueprint = forge.one(record, "blueprint")?;
            let Some(item) = self.follow(blueprint, &["processSpecificData", "entityClass"])?.filter(|item| item.class == self.class) else {
                continue; // dismantling, repairs: no item made
            };
            let Some((name, _)) = self.name_keys(item)? else { continue };
            let definition = self.follow(self.component(item, "SAttachableComponentParams")?, &["AttachDef"])?;
            let kind = self.text(definition, "Type")?.unwrap_or_default();
            let size = self.number(definition, "Size")?.map(|size| size as i64);
            found.push(BlueprintKeys { record, name, kind, size, missions: given.contains(&record) });
        }
        Ok(found)
    }
}

/// The places of the game's star map that are on a surface (true) or are stations (false), by their name's key. Not the
/// hidden ones: the clinic of a station is one of them, and passes for an outpost.
fn places(forge: &DataForge) -> Checked<Vec<(String, bool)>> {
    let mut found = Vec::new();
    for (_, place) in forge.records().filter(|(_, at)| forge.class_name(at.class) == "StarMapObject") {
        let Some(kind) = forge.one(place, "type")? else { continue };
        let ground = forge.flag(kind, "onParentSurface")? == Some(true);
        let made = forge.text(kind, "name")?.is_some_and(|name| name.starts_with("Manmade"));
        let station = made && matches!(forge.text(place, "navIcon")?.as_deref(), Some("Station" | "LandingZone"));
        if !(ground || station) || forge.flag(place, "hideInStarmap")? == Some(true) {
            continue;
        }
        let key = forge.text(place, "name")?.unwrap_or_default().trim().trim_start_matches('@').to_lowercase();
        if !is_empty_key(&key) {
            found.push((key, ground));
        }
    }
    Ok(found)
}

/// The key of each of the goods' names, by its id.
fn goods(forge: &DataForge) -> Checked<HashMap<String, String>> {
    let key = |at| Ok::<_, String>(forge.text(at, "displayName")?.unwrap_or_default().trim().trim_start_matches('@').to_lowercase());
    let found = forge.records_of("ResourceType").map(|(id, at)| Ok((id, key(at)?)));
    found.filter(|found| !found.as_ref().is_ok_and(|(_, key)| is_empty_key(key))).collect()
}

/// The item types of the database ("Char_Armor_Torso", "WeaponPersonal"…), as a player says them.
pub fn blueprint_kind(kind: &str) -> &'static str {
    KINDS.iter().find(|(prefix, _)| kind.starts_with(prefix)).map_or("Other", |(_, shown)| shown)
}

/// First match wins: the longer prefixes first.
const KINDS: &[(&str, &str)] = &[
    ("Char_Armor_Undersuit", "Undersuit"),
    ("Char_Armor_Backpack", "Backpack"),
    ("Char_Armor", "Armor"),
    ("Char_Clothing", "Clothing"),
    ("WeaponPersonal", "Personal weapon"),
    ("WeaponAttachment", "Weapon attachment"),
    ("WeaponGun", "Ship weapon"),
    ("WeaponMining", "Mining"),
    ("MiningModifier", "Mining"),
    ("Gadget", "Mining"),
    ("SalvageHead", "Salvage"),
    ("SalvageModifier", "Salvage"),
    ("TractorBeam", "Salvage"),
    ("PowerPlant", "Ship component"),
    ("Cooler", "Ship component"),
    ("Shield", "Ship component"),
    ("Radar", "Ship component"),
    ("QuantumDrive", "Ship component"),
];

/// A ship's specs; the career and the role still name a text.
struct Specs {
    shown: Map<String, Value>,
    career: String,
    role: String,
}

fn rounded(value: f64, decimals: usize) -> f64 {
    format!("{value:.decimals$}").parse().unwrap_or(value)
}

/// A table that could not be read is empty.
fn or_empty<T>(table: Checked<HashMap<String, T>>, problems: &mut Vec<String>) -> HashMap<String, T> {
    table.unwrap_or_else(|problem| {
        problems.push(problem);
        HashMap::new()
    })
}

// --- the tables ---------------------------------------------------------------------------------------------

impl Tables {
    fn read(database: &[u8], texts: &str) -> Checked<Self> {
        let forge = DataForge::read(database)?;
        // Each table on its own: a patch may break one and not the others.
        let entities = Entities::new(&forge);
        let mut problems = Vec::new();
        let contracts = or_empty(contracts(&forge), &mut problems);
        let names = or_empty(entities.as_ref().map_err(String::clone).and_then(|all| all.each(Entities::name_keys)), &mut problems);
        let ships = or_empty(entities.as_ref().map_err(String::clone).and_then(|all| all.each(Entities::specs)), &mut problems);
        let blueprints = match entities.as_ref().map_err(String::clone).and_then(Entities::blueprints) {
            Ok(found) => found,
            Err(problem) => {
                problems.push(problem);
                Vec::new()
            }
        };
        let makes = blueprints.iter().map(|blueprint| (blueprint.record, blueprint.name.clone())).collect();
        let rewards = Rewards::read(&forge, &makes).unwrap_or_else(|problem| {
            problems.push(problem);
            Rewards::default()
        });
        let places = places(&forge).unwrap_or_else(|problem| {
            problems.push(problem);
            Vec::new()
        });
        let goods = or_empty(goods(&forge), &mut problems);
        let gifts = entities.as_ref().map_err(String::clone).and_then(|all| rewards::read_gifts(&forge, |item| Ok(all.name_keys(item)?.map(|(name, _)| name))));
        let gifts = or_empty(gifts, &mut problems);
        let crafting = entities.as_ref().map_err(String::clone).and_then(|all| {
            Crafting::read(&forge, &blueprints, &|item| Ok(all.name_keys(item)?.map(|(name, _)| name)))
        });
        let crafting = crafting.unwrap_or_else(|problem| {
            problems.push(problem);
            Crafting::default()
        });
        problems.dedup();

        let mut wanted: HashSet<String> = HashSet::new();
        wanted.extend(contracts.values().flat_map(|contract| [contract.title.clone(), contract.description.clone()]).flatten());
        wanted.extend(names.values().flat_map(|(name, short)| [Some(name.clone()), short.clone()]).flatten());
        wanted.extend(ships.values().flat_map(|ship| [ship.career.clone(), ship.role.clone()]));
        wanted.extend(blueprints.iter().map(|blueprint| blueprint.name.clone()));
        wanted.extend(places.iter().map(|(key, _)| key.clone()));
        wanted.extend(rewards.keys().cloned());
        wanted.extend(gifts.values().flatten().map(|gift| gift.name.clone()));
        wanted.extend(goods.values().cloned());
        wanted.extend(crafting.keys().cloned());
        wanted.remove("");
        let labels = labels(texts, &wanted);
        let text = |key: &str| labels.get(key).and_then(|text| label(text));
        let name = |(class, (name, short)): (String, NameKeys)| {
            let name = text(&name)?;
            let short = short.and_then(|short| text(&short)).filter(|short| *short != name);
            Some((class, Name { name: name.into(), short: short.map(Into::into) }))
        };
        let ship = |(class, mut ship): (String, Specs)| {
            for (key, value) in [("career", text(&ship.career)), ("role", text(&ship.role))] {
                ship.shown.extend(value.map(|value| (key.to_owned(), value.into())));
            }
            (!ship.shown.is_empty()).then_some((class, ship.shown.into()))
        };
        let mut made: Vec<Blueprint> = Vec::new();
        for found in &blueprints {
            let Some(name) = text(&found.name) else { continue };
            match made.iter_mut().find(|known| *known.name == *name) {
                Some(known) => known.missions |= found.missions,
                None => made.push(Blueprint { name: name.into(), kind: blueprint_kind(&found.kind).into(), missions: found.missions }),
            }
        }
        made.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        let gift = |gift: Gift<String>| Some(Gift { name: text(&gift.name)?.into(), amount: gift.amount, owner_only: gift.owner_only });
        let gifts = gifts.into_iter().map(|(id, found)| (id, found.into_iter().filter_map(gift).collect::<Vec<_>>()));
        // A name for both says nothing.
        let mut kinds: HashMap<String, Option<bool>> = HashMap::new();
        for (key, ground) in &places {
            let Some(name) = text(key) else { continue };
            kinds.entry(name.to_lowercase()).and_modify(|known| *known = known.filter(|known| known == ground)).or_insert(Some(*ground));
        }
        Ok(Self {
            places: kinds.into_iter().filter_map(|(name, ground)| Some((name, ground?))).collect(),
            blueprints: made,
            sources: rewards.sources(|key| labels.get(key).cloned(), text),
            gifts: gifts.filter(|(_, found)| !found.is_empty()).collect(),
            crafting: crafting.to_json(|key| label(&without_tags(labels.get(key)?))).into(),
            briefs: contracts.iter().filter_map(|(id, contract)| Some((id.clone(), contract.brief(&labels)?))).collect(),
            goods: goods.into_iter().filter_map(|(id, key)| Some((id, label(&without_tags(labels.get(&key)?))?.into()))).collect(),
            names: names.into_iter().filter_map(name).collect(),
            ships: ships.into_iter().filter_map(ship).collect(),
            problem: (!problems.is_empty()).then(|| problems.join(" ")),
        })
    }

    fn to_json(&self, source: &Value, version: Option<String>) -> Value {
        let briefs = self.briefs.iter().map(|(id, brief)| (id.clone(), json!([brief.title, brief.description])));
        let names = self.names.iter().map(|(class, name)| (class.clone(), json!([name.name, name.short])));
        let gifts = self.gifts.iter().map(|(id, found)| (id.clone(), found.iter().map(|gift| json!([gift.name, gift.amount, gift.owner_only])).collect()));
        json!({
            "source": source,
            "version": version,
            "missions": briefs.collect::<Map<_, _>>(),
            "names": names.collect::<Map<_, _>>(),
            "specs": self.ships,
            "blueprints": self.blueprints.iter().map(|blueprint| json!([blueprint.name, blueprint.kind, blueprint.missions])).collect::<Vec<_>>(),
            "sources": self.sources.to_json(),
            "gifts": gifts.collect::<Map<_, _>>(),
            "places": self.places,
            "goods": self.goods,
            "crafting": self.crafting,
            "problem": self.problem,
        })
    }

    fn from_json(mut data: Value) -> Option<Self> {
        let mut table = |name: &str| match data[name].take() {
            Value::Object(table) => Some(table),
            _ => None,
        };
        let text = |value: &Value| value.as_str().map(Box::from);
        Some(Self {
            briefs: table("missions")?
                .into_iter()
                .map(|(id, brief)| (id, Brief { title: text(&brief[0]), description: text(&brief[1]) }))
                .collect(),
            names: table("names")?
                .into_iter()
                .filter_map(|(class, name)| Some((class, Name { name: text(&name[0])?, short: text(&name[1]) })))
                .collect(),
            ships: table("specs")?.into_iter().collect(),
            blueprints: data["blueprints"]
                .as_array()?
                .iter()
                .filter_map(|item| Some(Blueprint { name: text(&item[0])?, kind: text(&item[1])?, missions: item[2].as_bool()? }))
                .collect(),
            sources: Sources::from_json(&data["sources"])?,
            gifts: data["gifts"]
                .as_object()?
                .iter()
                .map(|(id, found)| {
                    let gift = |gift: &Value| Some(Gift { name: text(&gift[0])?, amount: gift[1].as_u64()?.try_into().ok()?, owner_only: gift[2].as_bool()? });
                    (id.clone(), found.as_array().into_iter().flatten().filter_map(gift).collect())
                })
                .collect(),
            crafting: text(&data["crafting"])?,
            goods: data["goods"].as_object()?.iter().filter_map(|(id, name)| Some((id.clone(), text(name)?))).collect(),
            places: data["places"].as_object()?.iter().filter_map(|(name, ground)| Some((name.clone(), ground.as_bool()?))).collect(),
            problem: data["problem"].as_str().map(str::to_owned),
        })
    }

    /// "ground" or "station", for a place as telemetry names it. None when the game does not say.
    pub fn place_kind(&self, name: &str) -> Option<&'static str> {
        self.places.get(&name.trim().to_lowercase()).map(|ground| if *ground { "ground" } else { "station" })
    }

    /// The name of what a shop bought or sold, by its id in Game.log.
    pub fn goods_name(&self, id: &str) -> Option<&str> {
        self.goods.get(&id.to_lowercase()).map(|name| &**name)
    }

    /// The game's name for a class as telemetry sends it, instance number or not: {name, short}.
    pub fn name(&self, class: &str) -> Option<Value> {
        let found = find(&self.names, class)?;
        let mut view = json!({"name": found.name});
        if let Some(short) = &found.short {
            view["short"] = json!(short);
        }
        Some(view)
    }

    /// {class: {name, short}} for the ship and the weapons on screen.
    pub fn names_on_screen(&self, values: &Values) -> Value {
        classes_on_screen(values).filter_map(|class| Some((class.to_owned(), self.name(class)?))).collect::<Map<_, _>>().into()
    }

    /// The flown ship's own specs, with the class they are for.
    pub fn specs_on_screen(&self, values: &Values) -> Value {
        let Some(class) = values.get("vehicle.state.class_name").and_then(Value::as_str) else { return Value::Null };
        find(&self.ships, class).map_or(Value::Null, |specs| {
            let mut specs = specs.clone();
            specs["ship"] = class.into();
            specs
        })
    }
}

/// The classes telemetry names now: the ship's and the weapons'.
pub fn classes_on_screen(values: &Values) -> impl Iterator<Item = &str> {
    let named = |path: &str| {
        matches!(path, "vehicle.state.class_name" | "vehicle.state.name") || (path.starts_with("weapons.weapons.") && path.ends_with(".name"))
    };
    let classes = values.iter().filter(move |(path, _)| named(path)).filter_map(|(_, value)| value.as_str());
    classes.filter(|class| !class.is_empty())
}

/// "TEST_Blaster_S3_200000305711" → the entry of "test_blaster_s3".
fn find<'a, T>(table: &'a HashMap<String, T>, class: &str) -> Option<&'a T> {
    let class = class.trim().to_lowercase();
    let mut key = class.as_str();
    loop {
        if let Some(found) = table.get(key) {
            return Some(found);
        }
        let shorter = ship_class(key);
        if shorter == key {
            return None;
        }
        key = shorter;
    }
}

/// A made-up game folder with a test case's archive: its root, to be removed, and its LIVE branch.
#[cfg(test)]
pub fn made_up_branch(case: &Value) -> (PathBuf, PathBuf) {
    use base64::{Engine, prelude::BASE64_STANDARD};
    let root = settings::test_folder();
    let branch = root.join("LIVE");
    std::fs::create_dir_all(&branch).unwrap();
    std::fs::write(branch.join("Data.p4k"), BASE64_STANDARD.decode(case["archive"].as_str().unwrap()).unwrap()).unwrap();
    (root, branch)
}

/// The tables of an installed game, for the tests that read one.
#[cfg(test)]
pub fn read_now(branch: &Path) -> Tables {
    let (database, texts) = p4k::read_database(branch).unwrap();
    let tables = Tables::read(&database, &texts).unwrap();
    assert_eq!(tables.problem, None);
    tables
}

/// None for a table that could not be read.
fn shown_count(count: usize, problem: bool) -> Option<usize> {
    (count > 0 || !problem).then_some(count)
}

fn kept_path(settings_folder: &Path, branch: &Path) -> PathBuf {
    let name = branch.file_name().unwrap_or_default().to_string_lossy();
    settings_folder.join("game-data").join(format!("game-tables-{name}.json"))
}

/// A branch's tables, from what is kept or (always, when `again`) from its archive. Empty without one.
fn load(branch: &Path, settings_folder: &Path, again: bool) -> Checked<Tables> {
    /// One at a time: each reading holds the whole database.
    static READING: Mutex<()> = Mutex::new(());
    let _reading = READING.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let Some(source) = p4k::source(branch, READER_VERSION) else { return Ok(Tables::default()) };
    let kept = kept_path(settings_folder, branch);
    if !again
        && let Ok(Some(data)) = settings::read(&kept)
        && data["source"] == source
        && let Some(tables) = Tables::from_json(data)
    {
        return Ok(tables);
    }
    let (database, texts) = p4k::read_database(branch)?;
    let tables = Tables::read(&database, &texts)?;
    drop((database, texts));
    let data = tables.to_json(&source, p4k::version(branch)).to_string();
    if let Err(problem) = settings::write_bytes(&kept, data.as_bytes()) {
        crate::app_log::say!("The game's texts are not kept: {problem}"); // read again next time
    }
    Ok(tables)
}

/// Hands out each branch's tables without ever waiting: the first ask starts reading them.
pub struct GameTables {
    folder: PathBuf,
    /// None while they are read.
    tables: Mutex<HashMap<PathBuf, Option<Arc<Tables>>>>,
    /// Counts the tables read.
    pub revision: AtomicU64,
    changed: Arc<Notify>,
    reloading: AtomicBool,
}

impl GameTables {
    pub fn new(folder: PathBuf, changed: Arc<Notify>) -> Arc<Self> {
        Arc::new(Self { folder, tables: Mutex::default(), revision: AtomicU64::new(0), changed, reloading: AtomicBool::new(false) })
    }

    fn tables(&self) -> MutexGuard<'_, HashMap<PathBuf, Option<Arc<Tables>>>> {
        self.tables.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    #[cfg(test)]
    pub fn asked(&self) -> bool {
        !self.tables().is_empty()
    }

    /// The player says they have other blueprints: what the missions give is worked out again.
    pub fn changed_for_missions(&self) {
        self.revision.fetch_add(1, Ordering::Release);
    }

    fn set(&self, branch: &Path, tables: Tables) {
        self.tables().insert(branch.into(), Some(Arc::new(tables)));
        self.revision.fetch_add(1, Ordering::Release);
        self.changed.notify_one();
    }

    pub fn get(self: &Arc<Self>, branch: &Path) -> Option<Arc<Tables>> {
        let mut tables = self.tables();
        if let Some(found) = tables.get(branch) {
            return found.clone();
        }
        tables.insert(branch.into(), None);
        let (reader, branch) = (self.clone(), branch.to_owned());
        thread::spawn(move || {
            // Files a patch changed must never stop the app: no names, then.
            let read = std::panic::catch_unwind(|| load(&branch, &reader.folder, false));
            let tables = read.unwrap_or_else(|_| Err("The game's files could not be read.".into()));
            reader.set(&branch, tables.unwrap_or_else(|problem| {
                crate::app_log::say!("{}: {problem}", branch.display());
                Tables::default()
            }));
        });
        None
    }

    /// RELOAD GAME DATA: read every branch's default keys and tables again, whatever is kept.
    fn reload(&self) -> Vec<Value> {
        let mut seen = HashSet::new();
        let folders = game::folders(&self.folder);
        let branches = folders.iter().flat_map(|folder| BRANCHES.map(|branch| (branch, folder.join(branch))));
        let branches = branches.filter(|(name, branch)| branch.join("Data.p4k").is_file() && seen.insert(*name));
        branches
            .map(|(name, branch)| {
                let keys = p4k::load_default_keys(&branch, &self.folder, true);
                let keys = keys.map(|keys| keys.and_then(|data| data["actions"].as_array().map(Vec::len)).unwrap_or(0));
                let tables = load(&branch, &self.folder, true);
                let count = |table: fn(&Tables) -> usize| tables.as_ref().ok().and_then(|tables| shown_count(table(tables), tables.problem.is_some()));
                let problems = [keys.as_ref().err(), tables.as_ref().map_or_else(Some, |tables| tables.problem.as_ref())];
                let problems: Vec<_> = problems.into_iter().flatten().map(String::as_str).collect();
                let result = json!({
                    "branch": name,
                    "version": p4k::version(&branch),
                    "keys": keys.as_ref().ok(),
                    "missions": count(|tables| tables.briefs.len()),
                    "names": count(|tables| tables.names.len()),
                    "specs": count(|tables| tables.ships.len()),
                    "error": if problems.is_empty() { None } else { Some(problems.join(" ")) },
                });
                if let Ok(tables) = tables {
                    self.set(&branch, tables);
                }
                result
            })
            .collect()
    }

    /// What is kept of each branch.
    pub fn summary(&self) -> Vec<Value> {
        let read = |path: &Path| settings::read(path).ok().flatten().unwrap_or_default();
        let branches = BRANCHES.into_iter().filter_map(|branch| {
            let keys = read(&p4k::kept_path(&self.folder, Path::new(branch)));
            let tables = read(&kept_path(&self.folder, Path::new(branch)));
            let count = |name: &str| shown_count(tables[name].as_object()?.len(), tables["problem"].is_string());
            let version = [&tables, &keys].into_iter().find_map(|data| data["version"].as_str());
            (keys["actions"].is_array() || tables["missions"].is_object()).then(|| {
                json!({
                    "branch": branch,
                    "version": version,
                    "keys": keys["actions"].as_array().map(Vec::len),
                    "missions": count("missions"),
                    "names": count("names"),
                    "specs": count("specs"),
                })
            })
        });
        branches.collect()
    }
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/game-data", get(get_summary))
        .route("/api/game-data/reload", post(reload))
        .route("/api/blueprints", get(get_blueprints))
}

/// The blueprints of a branch's game: the one asked for, else the one followed, else LIVE, else the first one there.
/// `sources`: the missions that give them. `reading` while its database is read: ask again a moment later.
pub async fn get_blueprints(State(app): State<Shared>, Query(asked): Query<HashMap<String, String>>) -> Json<Value> {
    let (installed, chosen) = chosen(&app, &asked);
    let tables = chosen.as_ref().map(|(_, branch)| app.tables.get(branch));
    let blueprints = tables.as_ref().and_then(Option::as_ref).map_or_else(Vec::new, |tables| {
        tables.blueprints.iter().map(|blueprint| json!({"name": blueprint.name, "kind": blueprint.kind, "missions": blueprint.missions})).collect()
    });
    let sources = tables.as_ref().and_then(Option::as_ref).map_or_else(Vec::new, |tables| tables.sources.list.clone());
    Json(json!({
        "branches": installed,
        "branch": chosen.as_ref().map(|(name, _)| name),
        "version": chosen.and_then(|(_, branch)| p4k::version(&branch)),
        "reading": matches!(tables, Some(None)),
        "blueprints": blueprints,
        "sources": sources,
        "imported": app.imported_blueprints(),
    }))
}

/// The branches installed, and the one to show: asked for, else followed, else LIVE, else the first one.
pub fn chosen(app: &Shared, asked: &HashMap<String, String>) -> (Vec<&'static str>, Option<(&'static str, PathBuf)>) {
    let folders = game::folders(&app.folder);
    let installed: Vec<(&'static str, PathBuf)> = BRANCHES
        .into_iter()
        .filter_map(|name| Some((name, folders.iter().map(|folder| folder.join(name)).find(|branch| branch.join("Data.p4k").is_file())?)))
        .collect();
    let followed = app.followed_branch();
    let wanted = asked.get("branch").map(String::as_str);
    let chosen = installed
        .iter()
        .find(|(name, _)| Some(*name) == wanted)
        .or_else(|| installed.iter().find(|(_, branch)| Some(branch) == followed.as_ref()))
        .or_else(|| installed.iter().find(|(name, _)| *name == "LIVE"))
        .or(installed.first())
        .cloned();
    (installed.into_iter().map(|(name, _)| name).collect(), chosen)
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> T + Send + 'static) -> Result<T, Failure> {
    tokio::task::spawn_blocking(work).await.map_err(|problem| Failure::broken("Could not read the game data", problem))
}

async fn get_summary(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    let branches = blocking(move || app.tables.summary()).await?;
    Ok(Json(json!({"branches": branches})))
}

async fn reload(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    if app.tables.reloading.swap(true, Ordering::Relaxed) {
        return Err(Failure(StatusCode::CONFLICT, "Already reading the game data.".into()));
    }
    let tables = app.tables.clone();
    let branches = blocking(move || tables.reload()).await;
    app.tables.reloading.store(false, Ordering::Relaxed);
    let branches = branches?;
    if branches.is_empty() {
        return Err(Failure(StatusCode::NOT_FOUND, "Star Citizen was not found.".into()));
    }
    Ok(Json(json!({"branches": branches})))
}

#[cfg(test)]
mod tests {
    use std::fs;

    use base64::{Engine, prelude::BASE64_STANDARD};

    use super::*;

    /// Made by tools/game_tables_cases.py: the Python app's answers on made-up archives.
    fn cases() -> Value {
        serde_json::from_str(include_str!("../tests/data/game_tables.json")).unwrap()
    }

    fn branch(root: &Path, case: &Value) -> PathBuf {
        let branch = root.join("LIVE");
        fs::create_dir_all(&branch).unwrap();
        fs::write(branch.join("Data.p4k"), BASE64_STANDARD.decode(case["archive"].as_str().unwrap()).unwrap()).unwrap();
        fs::write(branch.join("build_manifest.id"), r#"{"Data": {"Version": "9.9.1.2"}}"#).unwrap();
        branch
    }

    /// As the Python app says it.
    fn view(tables: &Tables) -> Value {
        let brief = |brief: &Brief| {
            let mut view = Map::new();
            view.extend(brief.title.as_deref().map(|text| ("title".to_owned(), text.into())));
            view.extend(brief.description.as_deref().map(|text| ("description".to_owned(), text.into())));
            Value::Object(view)
        };
        json!({
            "missions": tables.briefs.iter().map(|(id, found)| (id.clone(), brief(found))).collect::<Map<_, _>>(),
            "names": tables.names.keys().map(|class| (class.clone(), tables.name(class).unwrap())).collect::<Map<_, _>>(),
            "specs": tables.ships,
        })
    }

    #[test]
    fn the_tables_are_the_python_apps() {
        for case in cases()["archives"].as_array().unwrap() {
            let root = settings::test_folder();
            let branch = branch(&root, case);
            let tables = load(&branch, &root, false).unwrap();
            assert_eq!(view(&tables), case["tables"], "{}", case["name"]);
            assert_eq!(tables.problem.is_some(), case["problem"] == true, "{}: {:?}", case["name"], tables.problem);

            // Kept: the same without the archive's content, until the archive changes.
            let archive = branch.join("Data.p4k");
            let time = fs::metadata(&archive).unwrap().modified().unwrap();
            fs::write(&archive, vec![0; fs::metadata(&archive).unwrap().len() as usize]).unwrap();
            let file = fs::File::options().write(true).open(&archive).unwrap();
            file.set_modified(time).unwrap();
            assert_eq!(load(&branch, &root, false).unwrap(), tables);
            assert!(load(&branch, &root, true).is_err());
            file.set_modified(time + std::time::Duration::from_secs(9)).unwrap();
            assert!(load(&branch, &root, false).is_err(), "read again after a patch");
            fs::remove_dir_all(root).unwrap();
        }
    }

    /// Made by tools/blueprints_cases.py: a made-up database, and what must be read in it.
    #[test]
    fn the_blueprints_are_read_by_name_with_the_missions_that_give_them() {
        let case: Value = serde_json::from_str(include_str!("../tests/data/blueprints.json")).unwrap();
        let root = settings::test_folder();
        let tables = load(&branch(&root, &case), &root, false).unwrap();
        let view = |tables: &Tables| tables.blueprints.iter().map(|found| json!([found.name, found.kind, found.missions])).collect::<Vec<_>>();
        assert_eq!(json!(view(&tables)), case["blueprints"]);
        assert_eq!(json!(tables.sources.list), case["sources"]);
        assert_eq!(json!(tables.sources.by_contract), case["byContract"]);
        let gifts = |found: &Vec<Gift>| found.iter().map(|gift| json!([gift.name, gift.amount, gift.owner_only])).collect::<Vec<_>>();
        assert_eq!(json!(tables.gifts.iter().map(|(id, found)| (id.clone(), gifts(found))).collect::<HashMap<_, _>>()), case["gifts"]);
        assert_eq!(tables.problem, None);
        assert_eq!(load(&root.join("LIVE"), &root, false).unwrap(), tables, "kept as it is");
        fs::remove_dir_all(root).unwrap();
        assert_eq!(["Char_Armor_Legs", "Char_Armor_Backpack", "Gadget", "Cooler", "", "Misc"].map(blueprint_kind), ["Armor", "Backpack", "Mining", "Ship component", "Other", "Other"]);
    }

    /// Made by tools/goods_cases.py: a made-up database, and what must be read in it.
    #[test]
    fn the_goods_have_a_name_and_the_ships_a_drive() {
        let case: Value = serde_json::from_str(include_str!("../tests/data/goods.json")).unwrap();
        let root = settings::test_folder();
        let tables = load(&branch(&root, &case), &root, false).unwrap();
        assert_eq!((json!(tables.goods), json!(tables.ships)), (case["goods"].clone(), case["specs"].clone()));
        assert_eq!(tables.problem, None);
        let id = case["goods"].as_object().unwrap().keys().next().unwrap();
        assert_eq!(tables.goods_name(&id.to_uppercase()), case["goods"][id].as_str());
        assert_eq!(load(&root.join("LIVE"), &root, false).unwrap(), tables, "kept as it is");
        fs::remove_dir_all(root).unwrap();
    }

    /// `CT_REAL_GAME=<…/LIVE> cargo test the_real_goods -- --ignored`
    #[test]
    #[ignore = "reads the installed game"]
    fn the_real_goods_and_drives_are_read() {
        let Some(branch) = std::env::var_os("CT_REAL_GAME").map(PathBuf::from) else { return };
        let (database, texts) = p4k::read_database(&branch).unwrap();
        let tables = Tables::read(&database, &texts).unwrap();
        assert_eq!(tables.problem, None);
        let known: HashSet<&str> = tables.goods.values().map(|name| &**name).collect();
        for name in ["Titanium", "Quantainium (Raw)", "Agricium", "Processed Food", "Scrap", "Recycled Material Composite"] {
            assert!(known.contains(name), "{name}");
        }
        let range = |ship: &str| tables.ships[ship]["quantum"].as_f64().unwrap() / tables.ships[ship]["quantumUse"].as_f64().unwrap();
        assert!((55.0..70.0).contains(&range("aegs_avenger_titan")) && (380.0..460.0).contains(&range("drak_cutlass_black")));
        let (tank, drive) = tables.ships.values().fold((0, 0), |(tank, drive), ship| (tank + usize::from(ship["quantum"].is_number()), drive + usize::from(ship["quantumUse"].is_number())));
        let hours = |ship: &str| tables.ships[ship]["hydrogen"].as_f64().unwrap() / tables.ships[ship]["hydrogenUse"].as_f64().unwrap() / 60.0;
        assert!((1.9..2.2).contains(&hours("orig_m60")), "measured in flight on 2026-12-28");
        let (fuel, engines) = tables.ships.values().filter(|ship| ship["hydrogen"].is_number()).fold((0, 0), |(fuel, engines), ship| (fuel + 1, engines + usize::from(ship["hydrogenUse"].is_number())));
        println!("{fuel} ships with a hydrogen tank, {engines} with engines; hours at full thrust: {:?}", tables.ships.iter().filter(|(_, ship)| ship["hydrogenUse"].is_number() && ship["hydrogen"].is_number()).map(|(name, _)| format!("{name} {:.1}", hours(name))).collect::<Vec<_>>());
        println!("{} goods, {tank} ships with a quantum tank, {drive} with a drive", tables.goods.len());
        println!("sold on 2026-12-23: {:?}", tables.goods_name("db838bfc-b5a5-4ac3-bb09-ca4c3eb7f06e"));
        assert!(tables.goods.len() > 150 && drive * 10 > tank * 9);
    }

    #[test]
    fn places_are_on_the_ground_or_stations() {
        let tables = Tables { places: [("made-up outpost".into(), true), ("made-up station".into(), false)].into(), ..Tables::default() };
        let kept = Tables::from_json(tables.to_json(&json!(1), None)).unwrap();
        assert_eq!(kept, tables);
        assert_eq!(["Made-up Outpost", " Made-up Station", "Made-up Moon"].map(|name| kept.place_kind(name)), [Some("ground"), Some("station"), None]);
    }

    /// `CT_REAL_GAME=<…/LIVE> cargo test the_real_places -- --ignored`
    #[test]
    #[ignore = "reads the installed game"]
    fn the_real_places_are_told_apart() {
        let Some(branch) = std::env::var_os("CT_REAL_GAME").map(PathBuf::from) else { return };
        let (database, texts) = p4k::read_database(&branch).unwrap();
        let tables = Tables::read(&database, &texts).unwrap();
        assert_eq!(tables.problem, None);
        for place in ["Lorville", "Shubin Mining Facility SAL-2", "Area18"] {
            assert_eq!(tables.place_kind(place), Some("ground"), "{place}");
        }
        for place in ["People's Service Station Delta", "Checkmate", "Everus Harbor", "HUR-L1 Green Glade Station", "Grim HEX", "Levski"] {
            assert_eq!(tables.place_kind(place), Some("station"), "{place}");
        }
        for place in ["Daymar", "Hurston", "Everus Harbor Clinic"] {
            assert_eq!(tables.place_kind(place), None, "{place}");
        }
        assert!(tables.places.len() > 300, "{}", tables.places.len());
    }

    /// `CT_REAL_GAME=<…/LIVE> cargo test the_real_missions -- --ignored`
    #[test]
    #[ignore = "reads the installed game"]
    fn the_real_missions_give_blueprints() {
        let Some(branch) = std::env::var_os("CT_REAL_GAME").map(PathBuf::from) else { return };
        let (database, texts) = p4k::read_database(&branch).unwrap();
        let tables = Tables::read(&database, &texts).unwrap();
        assert_eq!(tables.problem, None);
        let list = &tables.sources.list;
        let named = |source: &Value| source["blueprints"].as_array().unwrap().iter().filter_map(Value::as_str).map(str::to_owned).collect::<Vec<_>>();
        let given: HashSet<String> = list.iter().flat_map(named).collect();
        let known: HashSet<&str> = tables.blueprints.iter().filter(|found| found.missions).map(|found| &*found.name).collect();
        assert!(given.iter().all(|name| known.contains(name.as_str())));
        assert!(given.len() > 500 && tables.sources.by_contract.len() > 500, "{} {}", given.len(), tables.sources.by_contract.len());
        println!("{} blueprints, {} sources, {} contracts, {} bytes", given.len(), list.len(), tables.sources.by_contract.len(), json!(list).to_string().len());
        let scrip = |name: &str| tables.gifts.values().flatten().filter(|gift| &*gift.name == name).count();
        let owners = tables.gifts.values().flatten().filter(|gift| gift.owner_only && gift.name.ends_with(" Scrip")).count();
        println!("{} contracts give items: MG Scrip {}, Council Scrip {}, {owners} of them for the owner only", tables.gifts.len(), scrip("MG Scrip"), scrip("Council Scrip"));
        assert!(scrip("MG Scrip") > 50 && scrip("Council Scrip") > 50);
        // The same mission gives something else in each region of Pyro.
        let orders: Vec<_> = list.iter().filter(|source| source["missions"].as_array().unwrap().iter().any(|mission| mission["title"] == "Kill Order")).collect();
        assert!(orders.len() >= 4 && orders.iter().all(|source| source["client"] == "Headhunters" && source["areas"][0]["systems"] == json!(["Pyro"])));
        if let Ok(path) = std::env::var("CT_SOURCES") {
            fs::write(path, json!({"blueprints": tables.blueprints.iter().map(|found| json!([found.name, found.kind, found.missions])).collect::<Vec<_>>(), "sources": list}).to_string()).unwrap();
        }
    }

    #[test]
    fn texts_are_made_plain_like_the_python_app() {
        for case in cases()["texts"].as_array().unwrap() {
            let text = case["text"].as_str().unwrap();
            assert_eq!(clean_text(text, 60), case["clean"], "{text:?}");
            assert_eq!(json!(label(text)), case["label"], "{text:?}");
        }
        assert_eq!([0, 7, 1500, -12500, 1_234_567].map(with_commas), ["0", "7", "1,500", "-12,500", "1,234,567"]);
    }

    #[test]
    fn the_first_ask_never_waits() {
        let root = settings::test_folder();
        let cases = cases();
        let branch = branch(&root, &cases["archives"][0]);
        let changed = Arc::<Notify>::default();
        let tables = GameTables::new(root.clone(), changed);
        assert!(tables.get(&branch).is_none());
        while tables.revision.load(Ordering::Acquire) == 0 {
            thread::sleep(std::time::Duration::from_millis(5));
        }
        assert!(!tables.get(&branch).unwrap().briefs.is_empty());
        let summary = &tables.summary()[0];
        assert_eq!((&summary["branch"], &summary["version"], &summary["missions"]), (&json!("LIVE"), &json!("9.9.1.2"), &json!(2)));
        assert_eq!(load(&root.join("PTU"), &root, false), Ok(Tables::default()), "no archive");
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn only_what_is_on_screen_is_named() {
        let name = |name: &str, short: Option<&str>| Name { name: name.into(), short: short.map(Box::from) };
        let tables = Tables {
            names: [("test_blaster_s3", name("Sparkler S3", Some("Sparkler"))), ("test_hauler", name("Hauler", None))].map(|(key, name)| (key.to_owned(), name)).into(),
            ships: [("test_hauler".to_owned(), json!({"crew": 3}))].into(),
            ..Tables::default()
        };
        let values = json!({
            "vehicle.state.class_name": "TEST_Hauler_12",
            "weapons.weapons.0.name": "TEST_Blaster_S3_200000305711",
            "weapons.weapons.1.name": "TEST_Unknown_S1_7",
            "weapons.weapons.0.is_powered": true,
            "actor.state.seat_name": "TEST_Blaster_S3",
        });
        let values = values.as_object().unwrap();
        let names = json!({"TEST_Hauler_12": {"name": "Hauler"}, "TEST_Blaster_S3_200000305711": {"name": "Sparkler S3", "short": "Sparkler"}});
        assert_eq!(tables.names_on_screen(values), names);
        assert_eq!(tables.specs_on_screen(values), json!({"ship": "TEST_Hauler_12", "crew": 3}));
        assert_eq!(tables.specs_on_screen(&Values::new()), Value::Null);
        assert_eq!(tables.name("200000305711"), None);
    }
}

