//! LOGBOOK → BLUEPRINTS → TO CRAFT: what each blueprint takes and where that is mined, from the game's database; the
//! player's list of things to craft; and the blueprints they say they have, from a file of scmdb.net.
//!
//! A recipe is a choice of parts ("Frame", "Wiring"…), each a choice of materials, with what their quality changes. A
//! place's rocks are a list of deposits with their odds, by the way they are mined.

use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    path::Path,
};

use axum::{
    Json, Router,
    extract::{Query, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde_json::{Value, json};

use crate::{
    dataforge::{DataForge, Instance, Number},
    game_tables::{self, BlueprintKeys},
    p4k::Checked,
    rewards::{Received, blueprint_key, known_name},
    server::{Body, Shared, error, read_error},
    settings,
};

// --- the game's recipes -------------------------------------------------------------------------------------

/// One material of a recipe: the key of its name, how much, and the lowest quality accepted.
struct Material {
    name: Option<String>,
    amount: f64,
    /// In SCU, else in pieces.
    scu: bool,
    least: i64,
}

/// What a material's quality changes: from one quality to another, the factor (or the number added) goes from one
/// value to another.
struct Effect {
    stat: Option<String>,
    adds: bool,
    ranges: Vec<[f64; 4]>,
}

struct Part {
    name: Option<String>,
    /// One of them is enough.
    materials: Vec<Material>,
    effects: Vec<Effect>,
}

struct Recipe {
    name: String,
    detail: Option<&'static str>,
    size: Option<i64>,
    seconds: f64,
    /// Everyone has it.
    given: bool,
    /// How many of the parts are enough, when not all are needed.
    pick: Option<usize>,
    parts: Vec<Part>,
}

/// The items worth more words than their kind, by the start of their type.
const DETAILS: [(&str, &str); 5] =
    [("PowerPlant", "Power plant"), ("Cooler", "Cooler"), ("Shield", "Shield"), ("Radar", "Radar"), ("QuantumDrive", "Quantum drive")];
const SIZED: [&str; 2] = ["Ship weapon", "Ship component"];

fn key(text: Option<String>) -> Option<String> {
    let key = text?.trim().trim_start_matches('@').to_lowercase();
    (!game_tables::is_empty_key(&key) && key != "loc_placeholder").then_some(key)
}

struct Reader<'r, 'a> {
    forge: &'r DataForge<'a>,
    /// The key of an item's name.
    item: &'r dyn Fn(Instance) -> Checked<Option<String>>,
}

impl Reader<'_, '_> {
    fn real(&self, at: Instance, name: &str) -> Checked<f64> {
        Ok(self.forge.number(at, name)?.map_or(0.0, Number::real))
    }

    fn whole(&self, at: Instance, name: &str) -> Checked<i64> {
        Ok(self.real(at, name)? as i64)
    }

    fn is(&self, at: Instance, class: &str) -> bool {
        self.forge.class_name(at.class) == class
    }

    fn name_of(&self, at: Option<Instance>, field: &str) -> Checked<Option<String>> {
        Ok(key(at.map_or(Ok(None), |at| self.forge.text(at, field))?))
    }

    fn seconds(&self, time: Option<Instance>) -> Checked<f64> {
        let Some(time) = time else { return Ok(0.0) };
        let units = [("days", 86400.0), ("hours", 3600.0), ("minutes", 60.0), ("seconds", 1.0)];
        units.into_iter().try_fold(0.0, |sum, (unit, long)| Ok(sum + self.real(time, unit)? * long))
    }

    fn effects(&self, cost: Instance) -> Checked<Vec<Effect>> {
        let mut found = Vec::new();
        for context in self.forge.list(cost, "context")? {
            let Some(list) = self.forge.one(context, "gameplayPropertyModifiers")? else { continue };
            for change in self.forge.list(list, "gameplayPropertyModifiers")? {
                let stat = self.name_of(self.forge.one(change, "gameplayPropertyRecord")?, "propertyName")?;
                let (mut adds, mut ranges) = (false, Vec::new());
                for range in self.forge.list(change, "valueRanges")? {
                    adds = self.forge.class_name(range.class).ends_with("Additive");
                    let (start, end) = if adds { ("additiveModifierAtStart", "additiveModifierAtEnd") } else { ("modifierAtStart", "modifierAtEnd") };
                    ranges.push([self.real(range, "startQuality")?, self.real(range, "endQuality")?, self.real(range, start)?, self.real(range, end)?]);
                }
                // Some have no range: they change nothing.
                if !ranges.is_empty() {
                    found.push(Effect { stat, adds, ranges });
                }
            }
        }
        Ok(found)
    }

    fn material(&self, cost: Instance) -> Checked<Option<Material>> {
        let least = self.whole(cost, "minQuality")?;
        if self.is(cost, "CraftingCost_Resource") {
            let name = self.name_of(self.forge.one(cost, "resource")?, "displayName")?;
            let unit = self.forge.one(cost, "quantity")?;
            let amount = match unit.map(|unit| (unit, self.forge.class_name(unit.class))) {
                Some((unit, "SStandardCargoUnit")) => self.real(unit, "standardCargoUnits")?,
                Some((unit, "SCentiCargoUnit")) => self.real(unit, "centiSCU")? / 100.0,
                Some((unit, "SMicroCargoUnit")) => self.real(unit, "microSCU")? / 1e6,
                _ => 0.0,
            };
            return Ok(Some(Material { name, amount, scu: true, least }));
        }
        if !self.is(cost, "CraftingCost_Item") {
            return Ok(None);
        }
        let name = self.forge.one(cost, "entityClass")?.map_or(Ok(None), |item| (self.item)(item))?;
        Ok(Some(Material { name, amount: self.real(cost, "quantity")?, scu: false, least }))
    }

    /// How many of a choice are asked for, and the choice.
    fn choice(&self, select: Instance) -> Checked<(usize, Vec<Instance>)> {
        let options = self.forge.list(select, "options")?;
        let count = usize::try_from(self.whole(select, "count")?).unwrap_or(0);
        Ok((if count == 0 { options.len() } else { count.min(options.len()) }, options))
    }

    /// One part, or several when all of its materials are needed.
    fn part(&self, cost: Instance, parts: &mut Vec<Part>) -> Checked<()> {
        if !self.is(cost, "CraftingCost_Select") {
            if let Some(material) = self.material(cost)? {
                parts.push(Part { name: None, materials: vec![material], effects: self.effects(cost)? });
            }
            return Ok(());
        }
        let name = self.name_of(self.forge.one(cost, "nameInfo")?, "displayName")?;
        let (count, options) = self.choice(cost)?;
        let mut effects = self.effects(cost)?;
        let mut materials = Vec::new();
        for option in &options {
            if let Some(material) = self.material(*option)? {
                effects.extend(self.effects(*option)?);
                materials.push(material);
            }
        }
        if count < options.len() || materials.len() < 2 {
            if !materials.is_empty() {
                parts.push(Part { name, materials, effects });
            }
            return Ok(());
        }
        for material in materials {
            parts.push(Part { name: name.clone(), materials: vec![material], effects: std::mem::take(&mut effects) });
        }
        Ok(())
    }

    fn recipe(&self, made: &BlueprintKeys, given: bool) -> Checked<Option<Recipe>> {
        let tiers = self.forge.one(made.record, "blueprint")?.map_or(Ok(Vec::new()), |blueprint| self.forge.list(blueprint, "tiers"))?;
        let Some(tier) = tiers.first() else { return Ok(None) };
        let recipe = self.forge.one(*tier, "recipe")?;
        let Some(costs) = recipe.map_or(Ok(None), |recipe| self.forge.one(recipe, "costs"))? else { return Ok(None) };
        let Some(cost) = self.forge.one(costs, "mandatoryCost")? else { return Ok(None) };
        let (mut parts, mut pick) = (Vec::new(), None);
        if self.is(cost, "CraftingCost_Select") {
            let (count, options) = self.choice(cost)?;
            for option in &options {
                self.part(*option, &mut parts)?;
            }
            pick = (count < options.len()).then_some(count);
        } else {
            self.part(cost, &mut parts)?;
        }
        let detail = DETAILS.iter().find(|(start, _)| made.kind.starts_with(start)).map(|(_, words)| *words);
        let size = made.size.filter(|_| SIZED.contains(&game_tables::blueprint_kind(&made.kind)));
        let seconds = self.seconds(self.forge.one(costs, "craftTime")?)?;
        Ok((!parts.is_empty()).then(|| Recipe { name: made.name.clone(), detail, size, seconds, given, pick, parts }))
    }

    /// The blueprints everyone has.
    fn given(&self) -> Checked<HashSet<Instance>> {
        let mut found = HashSet::new();
        for (_, params) in self.forge.records().filter(|(_, at)| self.is(*at, "CraftingGlobalParams")) {
            if let Some(selection) = self.forge.one(params, "defaultBlueprintSelection")? {
                found.extend(self.forge.list(selection, "blueprintRecords")?);
            }
        }
        Ok(found)
    }
}

// --- the game's rocks ---------------------------------------------------------------------------------------

const PROVIDER: &str = "HarvestableProviderPreset.HPP_";
const HOW: [(&str, &str); 3] = [("SpaceShip_Mineables", "ship"), ("GroundVehicle_Mineables", "vehicle"), ("FPS_Mineables", "hand")];
const SYSTEMS: [&str; 3] = ["Stanton", "Pyro", "Nyx"];
/// Belts without a name in the game's texts.
const BELTS: [(&str, &str, &str); 4] = [
    ("AaronHalo", "Aaron Halo", "Stanton"),
    ("Pyro_AkiroCluster", "Akiro Cluster", "Pyro"),
    ("Nyx_KeegerBelt", "Keeger Belt", "Nyx"),
    ("Nyx_GlaciemRing", "Glaciem Ring", "Nyx"),
];
/// Lists of rocks used at Lagrange points: the database does not say at which.
const LAGRANGE: &str = "Lagrange_";
/// A deposit holds a little of other materials: under this most, in %, they are traces.
const MAIN_FROM: f64 = 20.0;

/// What is mined in one place.
struct Place {
    /// The key of its name, or the name itself.
    name: Result<String, &'static str>,
    belt: bool,
    system: &'static str,
    /// By the key of the material and the way it is mined: the share of the deposits that are mostly made of it, in %.
    rocks: BTreeMap<(String, &'static str), f64>,
}

#[derive(Default)]
struct Rocks {
    places: Vec<Place>,
    /// The keys of the materials.
    lagrange: BTreeSet<String>,
}

impl Reader<'_, '_> {
    /// The key of each material in a deposit, and the most there can be of it, in %.
    fn deposit(&self, entity: Instance) -> Checked<BTreeMap<String, f64>> {
        let mut found = BTreeMap::new();
        for component in self.forge.list(entity, "Components")?.into_iter().filter(|component| self.is(*component, "MineableParams")) {
            let Some(composition) = self.forge.one(component, "composition")? else { continue };
            for part in self.forge.list(composition, "compositionArray")? {
                let element = self.forge.one(part, "mineableElement")?;
                let Some(raw) = element.map_or(Ok(None), |element| self.forge.one(element, "resourceType"))? else { continue };
                // A recipe takes the refined one.
                let material = self.forge.one(raw, "refinedVersion")?.unwrap_or(raw);
                if let Some(name) = self.name_of(Some(material), "displayName")? {
                    let most = found.entry(name).or_insert(0.0_f64);
                    *most = most.max(self.real(part, "maxPercentage")?);
                }
            }
        }
        Ok(found)
    }

    fn rocks_of(&self, provider: Instance) -> Checked<BTreeMap<(String, &'static str), f64>> {
        let mut found = BTreeMap::new();
        for group in self.forge.list(provider, "harvestableGroups")? {
            let name = self.forge.text(group, "groupName")?.unwrap_or_default();
            let Some((_, how)) = HOW.into_iter().find(|(known, _)| *known == name) else { continue };
            let mut deposits = Vec::new();
            for one in self.forge.list(group, "harvestables")? {
                deposits.push((one, self.real(one, "relativeProbability")?));
            }
            let all: f64 = deposits.iter().map(|(_, odds)| odds).sum();
            for (one, odds) in deposits {
                let entity = match self.forge.one(one, "harvestableEntityClass")? {
                    Some(entity) => Some(entity),
                    None => self.forge.one(one, "harvestable")?.map_or(Ok(None), |preset| self.forge.one(preset, "entityClass"))?,
                };
                for (material, most) in entity.map_or(Ok(BTreeMap::new()), |entity| self.deposit(entity))? {
                    let share = found.entry((material, how)).or_insert(0.0);
                    if most >= MAIN_FROM && all > 0.0 {
                        *share += odds / all * 100.0;
                    }
                }
            }
        }
        Ok(found)
    }

    fn rocks(&self) -> Checked<Rocks> {
        let star_map: HashMap<&str, Instance> =
            self.forge.records().filter_map(|(name, at)| Some((name.strip_prefix("StarMapObject.")?, at))).collect();
        let mut found = Rocks::default();
        for (record, provider) in self.forge.records() {
            let Some(id) = record.strip_prefix(PROVIDER) else { continue };
            if id.starts_with(LAGRANGE) {
                found.lagrange.extend(self.rocks_of(provider)?.into_keys().map(|(material, _)| material));
                continue;
            }
            let (name, belt, system) = if let Some((_, name, system)) = BELTS.iter().find(|(known, ..)| *known == id) {
                (Err(*name), false, *system)
            } else {
                // "Stanton2c" is a body of the star map, "Stanton2c_Belt" the ring around it.
                let (body, belt) = id.strip_suffix("_Belt").map_or((id, false), |body| (body, true));
                let system = SYSTEMS.into_iter().find(|system| body.strip_prefix(system).is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_digit())));
                let (Some(system), Some(at)) = (system, star_map.get(body)) else { continue };
                let Some(name) = self.name_of(Some(*at), "name")? else { continue };
                (Ok(name), belt, system)
            };
            let rocks = self.rocks_of(provider)?;
            if !rocks.is_empty() {
                found.places.push(Place { name, belt, system, rocks });
            }
        }
        Ok(found)
    }
}

// --- both, as the page gets them -------------------------------------------------------------------------------

#[derive(Default)]
pub struct Crafting {
    recipes: Vec<Recipe>,
    rocks: Rocks,
}

fn rounded(value: f64, decimals: i32) -> f64 {
    let scale = 10_f64.powi(decimals);
    (value * scale).round() / scale
}

impl Crafting {
    pub fn read(forge: &DataForge, blueprints: &[BlueprintKeys], item: &dyn Fn(Instance) -> Checked<Option<String>>) -> Checked<Self> {
        let reader = Reader { forge, item };
        let given = reader.given()?;
        let recipes = blueprints.iter().filter_map(|made| reader.recipe(made, given.contains(&made.record)).transpose());
        Ok(Self { recipes: recipes.collect::<Checked<_>>()?, rocks: reader.rocks()? })
    }

    /// The keys of every name it shows.
    pub fn keys(&self) -> impl Iterator<Item = &String> {
        let parts = self.recipes.iter().flat_map(|recipe| &recipe.parts);
        let named = parts.flat_map(|part| {
            let materials = part.materials.iter().filter_map(|material| material.name.as_ref());
            part.name.iter().chain(materials).chain(part.effects.iter().filter_map(|effect| effect.stat.as_ref()))
        });
        let places = self.rocks.places.iter().flat_map(|place| place.name.as_ref().ok().into_iter().chain(place.rocks.keys().map(|(material, _)| material)));
        named.chain(places).chain(&self.rocks.lagrange)
    }

    /// {recipes, places, lagrange}, in JSON: kept as a text, as only a page that asks reads it.
    pub fn to_json(&self, text: impl Fn(&str) -> Option<String>) -> String {
        let text = |key: &Option<String>| key.as_ref().and_then(|key| text(key));
        let material = |one: &Material| json!({"name": text(&one.name), "amount": rounded(one.amount, 4), "scu": one.scu, "least": one.least});
        let effect = |one: &Effect| {
            let ranges: Vec<_> = one.ranges.iter().map(|range| range.map(|value| rounded(value, 4))).collect();
            Some(json!({"stat": text(&one.stat)?, "adds": one.adds, "ranges": ranges}))
        };
        let part = |one: &Part| {
            json!({
                "name": text(&one.name),
                "materials": one.materials.iter().map(material).collect::<Vec<_>>(),
                "effects": one.effects.iter().filter_map(effect).collect::<Vec<_>>(),
            })
        };
        // Blueprints of the same name: once when they take the same, else the first one, which says so.
        let mut recipes: BTreeMap<String, Value> = BTreeMap::new();
        for recipe in &self.recipes {
            let Some(name) = text(&Some(recipe.name.clone())) else { continue };
            let made = json!({
                "name": name, "detail": recipe.detail, "size": recipe.size, "seconds": rounded(recipe.seconds, 1), "given": recipe.given,
                "pick": recipe.pick, "parts": recipe.parts.iter().map(part).collect::<Vec<_>>(), "twins": false,
            });
            match recipes.get_mut(&blueprint_key(&name)) {
                None => drop(recipes.insert(blueprint_key(&name), made)),
                Some(known) => {
                    known["given"] = (known["given"] == true || recipe.given).into();
                    if known["parts"] != made["parts"] {
                        known["twins"] = true.into();
                    }
                }
            }
        }
        let places = self.rocks.places.iter().filter_map(|place| {
            let name = match &place.name {
                Ok(key) => text(&Some(key.clone()))?,
                Err(name) => (*name).to_owned(),
            };
            let rocks = place.rocks.iter().filter_map(|((material, how), share)| Some(json!([text(&Some(material.clone()))?, how, rounded(*share, 1)])));
            Some(json!({"name": if place.belt { format!("{name}'s belt") } else { name }, "system": place.system, "rocks": rocks.collect::<Vec<_>>()}))
        });
        json!({
            "recipes": recipes.values().collect::<Vec<_>>(),
            "places": places.collect::<Vec<_>>(),
            "lagrange": self.rocks.lagrange.iter().filter_map(|material| text(&Some(material.clone()))).collect::<Vec<_>>(),
        })
        .to_string()
    }
}

// --- the player's own -------------------------------------------------------------------------------------------

const LIST: &str = "craft-list.json";
const IMPORTED: &str = "imported-blueprints.json";
const MOST_CRAFTED: usize = 50;
const MOST_MATERIALS: usize = 200;
pub const MOST_IMPORTED: usize = 5000;
/// SCMDB tells what the player has on LIVE.
const IMPORT_BRANCH: &str = "LIVE";

/// What the player wants to craft, and the materials they already have.
#[derive(Clone, Default)]
pub struct CraftList {
    pub craft: Vec<String>,
    pub have: Vec<String>,
}

impl CraftList {
    fn to_json(&self) -> Value {
        json!({"craft": self.craft, "have": self.have})
    }
}

/// Each once, whatever its capitals.
pub fn names(list: &Value, most: usize) -> Vec<String> {
    let mut seen = HashSet::new();
    let known = list.as_array().into_iter().flatten().filter_map(known_name).filter(|name| seen.insert(blueprint_key(name)));
    known.take(most).map(str::to_owned).collect()
}

pub fn load_list(folder: &Path) -> CraftList {
    let saved = settings::read(&folder.join(LIST)).ok().flatten().unwrap_or_default();
    CraftList { craft: names(&saved["craft"], MOST_CRAFTED), have: names(&saved["have"], MOST_MATERIALS) }
}

pub fn load_imported(folder: &Path) -> Vec<String> {
    let saved = settings::read(&folder.join(IMPORTED)).ok().flatten().unwrap_or_default();
    names(&saved["blueprints"], MOST_IMPORTED)
}

/// Adds the imported ones to those the logs say were received on that branch, without a date.
pub fn add_imported(received: &mut Received, branch: &str, imported: &[String]) {
    if branch == IMPORT_BRANCH {
        for name in imported {
            received.entry(blueprint_key(name)).or_default();
        }
    }
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/crafting", get(get_crafting))
        .route("/api/blueprints/craft", post(set_craft))
        .route("/api/blueprints/imported", post(import))
}

/// The recipes and the rocks of a branch, as `/api/blueprints` picks it, and the player's list.
pub async fn get_crafting(State(app): State<Shared>, Query(asked): Query<HashMap<String, String>>) -> Response {
    let (_, chosen) = game_tables::chosen(&app, &asked);
    let tables = chosen.as_ref().map(|(_, branch)| app.tables.get(branch));
    let reading = matches!(tables, Some(None));
    let found = tables.flatten();
    let crafting = found.as_ref().map_or("", |tables| &*tables.crafting);
    let body = answer(chosen.map(|(name, _)| name), reading, &app.craft_list(), crafting);
    ([(header::CONTENT_TYPE, "application/json")], body).into_response()
}

/// The page's data: the game's part is JSON already, and sent as it was kept.
fn answer(branch: Option<&str>, reading: bool, list: &CraftList, crafting: &str) -> String {
    let crafting = if crafting.is_empty() { "null" } else { crafting };
    format!("{{\"branch\":{},\"reading\":{reading},\"list\":{},\"crafting\":{crafting}}}", json!(branch), list.to_json())
}

/// {name, on}: a blueprint to craft; {material, on}: a material the player has. One at a time, as for WANTED.
async fn set_craft(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Response {
    let (name, material) = (known_name(&body["name"]), known_name(&body["material"]));
    let (Some(on), true) = (body["on"].as_bool(), name.is_some() != material.is_some()) else {
        return error(StatusCode::BAD_REQUEST, "'name' or 'material' must be a name, and 'on' true or false.");
    };
    let saved = app.update(|live| {
        let mut list = live.preferences.craft_list.clone();
        let (names, most) = if name.is_some() { (&mut list.craft, MOST_CRAFTED) } else { (&mut list.have, MOST_MATERIALS) };
        let changed = name.or(material).unwrap_or_default();
        names.retain(|known| blueprint_key(known) != blueprint_key(changed));
        if on {
            if names.len() >= most {
                return Err(error(StatusCode::CONFLICT, format!("At most {most} on the list.")));
            }
            names.push(changed.to_owned());
        }
        let data = list.to_json();
        settings::write(&app.folder.join(LIST), &data).map_err(|problem| read_error(format!("Could not save the list: {problem}")))?;
        live.preferences.craft_list = list;
        Ok(data)
    });
    if saved.is_ok() {
        app.bump("crafting", &headers);
    }
    saved.map_or_else(|problem| problem, |data| Json(data).into_response())
}

/// {names}: added to those the player has; {clear: true}: every imported one is forgotten.
async fn import(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Response {
    let added = names(&body["names"], MOST_IMPORTED);
    let clear = body["clear"] == true;
    if clear != added.is_empty() {
        return error(StatusCode::BAD_REQUEST, "'names' must be a list of blueprints, or 'clear' true.");
    }
    let changed = change_imported(&app, &headers, |known| if clear { Vec::new() } else { names(&json!([known, &added].concat()), MOST_IMPORTED) });
    match changed {
        Ok(all) => Json(json!({"blueprints": all})).into_response(),
        Err(problem) => read_error(format!("Could not save the blueprints: {problem}")),
    }
}

/// Keeps another list of the blueprints of scmdb.net, and tells the windows.
pub fn change_imported(app: &Shared, headers: &HeaderMap, change: impl FnOnce(&[String]) -> Vec<String>) -> std::io::Result<Vec<String>> {
    let all = app.update(|live| {
        let all = change(&live.preferences.imported);
        if all != live.preferences.imported {
            settings::write(&app.folder.join(IMPORTED), &json!({"blueprints": all}))?;
            live.preferences.imported.clone_from(&all);
        }
        std::io::Result::Ok(all)
    })?;
    // The missions under way say which blueprints the player has.
    app.tables.changed_for_missions();
    app.bump("crafting", headers);
    Ok(all)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// `CT_REAL_GAME=<…/LIVE> cargo test the_real_recipes -- --ignored`
    #[test]
    #[ignore = "reads the installed game"]
    fn the_real_recipes_and_rocks_are_read() {
        let Some(branch) = std::env::var_os("CT_REAL_GAME").map(std::path::PathBuf::from) else { return };
        let data: Value = serde_json::from_str(&game_tables::read_now(&branch).crafting).unwrap();
        if let Ok(path) = std::env::var("CT_CRAFTING") {
            std::fs::write(path, data.to_string()).unwrap();
        }
        let list = |name: &str| data[name].as_array().unwrap();
        let recipes: HashMap<_, _> = list("recipes").iter().map(|recipe| (recipe["name"].as_str().unwrap(), recipe)).collect();
        let yeager = recipes["Yeager"];
        assert_eq!((&yeager["seconds"], &yeager["detail"], &yeager["size"], &yeager["given"]), (&json!(1230.0), &json!("Quantum drive"), &json!(2), &json!(false)));
        assert_eq!(yeager["parts"][0]["materials"], json!([{"name": "Borase", "amount": 1.24, "scu": true, "least": 1}]));
        assert!(recipes.len() > 1500 && list("places").len() > 25 && list("lagrange").len() > 10);
        assert!(list("recipes").iter().any(|recipe| recipe["given"] == true));
        println!("{} recipes, {} places, {} bytes", recipes.len(), list("places").len(), data.to_string().len());
    }

    /// Made by tools/crafting_cases.py: a made-up database, and what must be read in it.
    #[test]
    fn the_recipes_and_the_rocks_are_read_by_name() {
        let case: Value = serde_json::from_str(include_str!("../tests/data/crafting.json")).unwrap();
        let (root, branch) = game_tables::made_up_branch(&case);
        let data: Value = serde_json::from_str(&game_tables::read_now(&branch).crafting).unwrap();
        assert_eq!(data["recipes"], case["recipes"]);
        let sorted = |list: &Value, by: &str| {
            let mut list = list.as_array().unwrap().clone();
            list.sort_by_key(|one| one[by].to_string());
            list.iter_mut().for_each(|one| one["rocks"].as_array_mut().unwrap().sort_by_key(Value::to_string));
            list
        };
        assert_eq!(sorted(&data["places"], "name"), sorted(&case["places"], "name"));
        assert_eq!(data["lagrange"].as_array().unwrap().iter().map(Value::to_string).collect::<BTreeSet<_>>(), case["lagrange"].as_array().unwrap().iter().map(Value::to_string).collect());
        std::fs::remove_dir_all(root).unwrap();
    }

    fn made_up_app() -> Shared {
        crate::server::app(String::new(), settings::test_folder(), crate::keys::Sender::new())
    }

    #[tokio::test]
    async fn the_list_is_kept_one_by_one() {
        let app = made_up_app();
        let set = async |body: Value| set_craft(State(app.clone()), HeaderMap::new(), Body(body)).await.status().as_u16();
        for (what, name, on) in [("name", "Test Legs", true), ("name", "Test Drive", true), ("name", "test  LEGS", false), ("material", "Tin", true), ("material", "tin", true)] {
            assert_eq!(set(json!({what: name, "on": on})).await, 200);
        }
        let kept = load_list(&app.folder);
        assert_eq!((kept.craft, kept.have), (vec!["Test Drive".to_owned()], vec!["tin".to_owned()]));
        for body in [json!({"on": true}), json!({"name": "A", "material": "B", "on": true}), json!({"name": "A"}), json!({"name": " ", "on": true}), json!([])] {
            assert_eq!(set(body.clone()).await, 400, "{body}");
        }
        for number in 1..MOST_CRAFTED {
            assert_eq!(set(json!({"name": format!("Test {number}"), "on": true})).await, 200);
        }
        assert_eq!(set(json!({"name": "One too many", "on": true})).await, 409);
        // A file changed by hand never stops the app.
        settings::write(&app.folder.join(LIST), &json!({"craft": ["Test Legs", 4, "", "test legs"], "have": 3})).unwrap();
        assert_eq!((load_list(&app.folder).craft, load_list(&app.folder).have), (vec!["Test Legs".to_owned()], Vec::new()));
        std::fs::remove_dir_all(&app.folder).unwrap();
    }

    #[tokio::test]
    async fn an_import_only_adds_until_it_is_forgotten() {
        let app = made_up_app();
        let send = async |body: Value| import(State(app.clone()), HeaderMap::new(), Body(body)).await.status().as_u16();
        let before = app.tables.revision.load(std::sync::atomic::Ordering::Relaxed);
        assert_eq!(send(json!({"names": ["Test Legs", "Test Drive", 7]})).await, 200);
        assert_eq!(send(json!({"names": ["TEST LEGS", "Test Gun"]})).await, 200);
        assert_eq!(load_imported(&app.folder), ["Test Legs", "Test Drive", "Test Gun"]);
        assert!(app.tables.revision.load(std::sync::atomic::Ordering::Relaxed) > before);

        // The date of one the logs know stays; SCMDB says nothing of another branch.
        let mut received: Received = [("test gun".to_owned(), "2030".to_owned())].into();
        add_imported(&mut received, "PTU", &app.imported_blueprints());
        assert_eq!(received.len(), 1);
        add_imported(&mut received, "LIVE", &app.imported_blueprints());
        assert_eq!((received.len(), &*received["test gun"], &*received["test legs"]), (3, "2030", ""));

        for body in [json!({}), json!({"names": []}), json!({"names": [" "]}), json!({"names": ["A"], "clear": true}), json!([])] {
            assert_eq!(send(body.clone()).await, 400, "{body}");
        }
        assert_eq!(load_imported(&app.folder).len(), 3);
        assert_eq!(send(json!({"clear": true})).await, 200);
        assert!(load_imported(&app.folder).is_empty() && app.imported_blueprints().is_empty());
        std::fs::remove_dir_all(&app.folder).unwrap();
    }

    /// Not asked through the route: it looks for the game, and the player's own must stay out of the tests.
    #[test]
    fn without_the_game_the_page_still_gets_the_list() {
        let list = CraftList { craft: vec!["Test Legs".to_owned()], have: Vec::new() };
        let read = |text: String| serde_json::from_str::<Value>(&text).unwrap();
        let kept = json!({"craft": ["Test Legs"], "have": []});
        assert_eq!(read(answer(None, false, &list, "")), json!({"branch": null, "reading": false, "list": kept, "crafting": null}));
        assert_eq!(read(answer(Some("LIVE"), true, &list, "{}")), json!({"branch": "LIVE", "reading": true, "list": kept, "crafting": {}}));
    }
}
