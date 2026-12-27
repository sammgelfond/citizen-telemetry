//! LOGBOOK → BLUEPRINTS: which missions give which blueprints, for whom and where, from the game's database; and the
//! blueprints the player wants.
//!
//! A `ContractGenerator` holds handlers (a client, the place their missions are offered in), and those the contracts.
//! A contract names the pools of blueprints it gives; a sub-contract gives its parent's, often in another place. The
//! same title gives other blueprints elsewhere: a mission is never told by its title alone.

use std::{
    collections::{BTreeMap, BTreeSet, HashMap, HashSet},
    path::Path,
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::post,
};
use serde_json::{Value, json};

use crate::{
    dataforge::{DataForge, Instance, Number},
    game_tables::with_gaps,
    p4k::Checked,
    server::{Body, Shared, error, read_error},
    settings,
};

// --- the game's missions --------------------------------------------------------------------------------------

/// The lists of contracts the kinds of handler have.
const CONTRACT_LISTS: [&str; 5] = ["introContracts", "contracts", "legacyContracts", "serviceBeaconContracts", "PVPBountyContract"];
/// Of a list of places without a planet, those named.
const MOST_PLACES: usize = 3;
const MOST_PARENTS: usize = 12;

/// Where missions are offered, by the keys of the names: whole systems, and places in them. Both empty: not said.
#[derive(Clone, Default)]
struct Area {
    systems: Vec<String>,
    places: Vec<String>,
}

/// A standing: the reputation it takes, and the key of its name.
type Rank = (i64, String);

/// The reputation an offer asks for, with one faction and in one of its scopes (its usual standing, hauling…).
#[derive(Clone)]
struct Need {
    with: Option<String>,
    scope: Option<Instance>,
    /// The key of the scope's name; None for the usual standing.
    kind: Option<String>,
    from: Rank,
    /// The highest standing it is offered at; None without a limit.
    to: Option<Rank>,
}

/// One contract, as the player may be offered it.
struct Offer {
    id: String,
    title: Option<String>,
    client: Option<String>,
    /// All of them are needed. The client's own first.
    needs: Vec<Need>,
    area: Area,
    /// Offered only while the game opens it.
    event: bool,
    /// Taken at a guild's terminal, and not shown in the mobiGlas.
    terminal: bool,
    /// The keys of the blueprints' names, and the chance to get one of them, in %.
    pools: Vec<(BTreeSet<String>, u8)>,
}

/// Every offer that gives blueprints.
#[derive(Default)]
pub struct Rewards(Vec<Offer>);

/// What the app keeps: the sources as the page gets them, and which of them each contract is, by its id.
#[derive(Debug, Default, PartialEq)]
pub struct Sources {
    pub list: Vec<Value>,
    pub by_contract: HashMap<String, Vec<usize>>,
}

/// The name of the scope most factions use: not worth saying.
const USUAL_STANDING: &str = "mobiglas_reputation_standing";

/// '@Some_Key' → 'some_key'; None for a key that means "no text".
fn text_key(key: Option<String>) -> Option<String> {
    let key = key?.trim().trim_start_matches('@').to_lowercase();
    (!["", "loc_uninitialized", "loc_empty", "loc_placeholder"].contains(&key.as_str())).then_some(key)
}

fn add_once(list: &mut Vec<String>, key: String) {
    if !list.contains(&key) {
        list.push(key);
    }
}

struct Reader<'a> {
    forge: &'a DataForge<'a>,
    /// The key of the name of what each blueprint makes.
    blueprints: &'a HashMap<Instance, String>,
}

impl Reader<'_> {
    fn on(&self, at: Instance, name: &str) -> Checked<bool> {
        Ok(self.forge.flag(at, name)? == Some(true))
    }

    fn unreleased(&self, at: Instance) -> Checked<bool> {
        Ok(self.on(at, "notForRelease")? || self.on(at, "workInProgress")?)
    }

    fn event(&self, at: Instance) -> Checked<bool> {
        Ok(!self.forge.list(at, "required_active_scenarios")?.is_empty())
    }

    /// The key a contract's overrides give for "Title" or "Contractor".
    fn override_of(&self, overrides: Option<Instance>, wanted: &str) -> Checked<Option<String>> {
        let Some(overrides) = overrides else { return Ok(None) };
        let mut found = None;
        for item in self.forge.list(overrides, "stringParamOverrides")? {
            if self.forge.text(item, "param")?.as_deref() == Some(wanted) {
                found = text_key(self.forge.text(item, "value")?).or(found);
            }
        }
        Ok(found)
    }

    fn name_of(&self, from: Option<Instance>, field: &str) -> Checked<Option<String>> {
        Ok(text_key(from.map_or(Ok(None), |from| self.forge.text(from, field))?))
    }

    fn place_type(&self, place: Instance) -> Checked<String> {
        let kind = self.forge.one(place, "type")?.map_or(Ok(None), |kind| self.forge.text(kind, "name"))?;
        Ok(kind.unwrap_or_default())
    }

    fn is_system(&self, place: Instance) -> Checked<bool> {
        Ok(matches!(self.place_type(place)?.as_str(), "Star" | "SolarSystem"))
    }

    /// A place, with the system it is in.
    fn add_place(&self, area: &mut Area, place: Instance) -> Checked<()> {
        let Some(name) = self.name_of(Some(place), "name")? else { return Ok(()) };
        add_once(&mut area.places, name);
        let mut at = place;
        for _ in 0..MOST_PARENTS {
            let Some(parent) = self.forge.one(at, "parent")? else { break };
            at = parent;
        }
        if self.is_system(at)?
            && let Some(system) = self.name_of(Some(at), "name")?
        {
            add_once(&mut area.systems, system);
        }
        Ok(())
    }

    /// A list of places, said in a few words: its systems when it holds whole ones, else its planets.
    fn add_locality(&self, area: &mut Area, locality: Instance) -> Checked<()> {
        let (mut systems, mut planets, mut others) = (Vec::new(), Vec::new(), Vec::new());
        for place in self.forge.list(locality, "availableLocations")? {
            match self.place_type(place)?.as_str() {
                "Star" | "SolarSystem" => systems.push(place),
                "Planet" => planets.push(place),
                _ => others.push(place),
            }
        }
        for system in &systems {
            if let Some(name) = self.name_of(Some(*system), "name")? {
                add_once(&mut area.systems, name);
            }
        }
        if systems.is_empty() {
            others.truncate(MOST_PLACES);
            for place in if planets.is_empty() { others } else { planets } {
                self.add_place(area, place)?;
            }
        }
        Ok(())
    }

    /// The places among the conditions of an offer; None without one.
    fn area(&self, conditions: &[Instance]) -> Checked<Option<Area>> {
        let mut area = Area::default();
        for condition in conditions {
            match self.forge.class_name(condition.class) {
                "ContractPrerequisite_Locality" => {
                    if let Some(locality) = self.forge.one(*condition, "localityAvailable")? {
                        self.add_locality(&mut area, locality)?;
                    }
                }
                "ContractPrerequisite_Location" => match self.forge.one(*condition, "locationAvailable")? {
                    Some(place) if self.is_system(place)? => {
                        if let Some(name) = self.name_of(Some(place), "name")? {
                            add_once(&mut area.systems, name);
                        }
                    }
                    Some(place) => self.add_place(&mut area, place)?,
                    None => {}
                },
                _ => {}
            }
        }
        Ok((!area.systems.is_empty() || !area.places.is_empty()).then_some(area))
    }

    fn rank(&self, standing: Option<Instance>) -> Checked<Option<Rank>> {
        let Some(name) = self.name_of(standing, "displayName")? else { return Ok(None) };
        let least = standing.map_or(Ok(None), |standing| self.forge.number(standing, "minReputation"))?;
        Ok(Some((least.map_or(0, |number| number.real() as i64), name)))
    }

    /// What `from` asks for in its `minStanding` and `maxStanding`; None when it asks for nothing.
    fn need(&self, from: Instance, with: Option<Instance>, scope: Option<Instance>) -> Checked<Option<Need>> {
        let Some(least) = self.rank(self.forge.one(from, "minStanding")?)? else { return Ok(None) };
        let ladder = scope.map_or(Ok(None), |scope| self.forge.one(scope, "standingMap"))?;
        let mut top = 0;
        for standing in ladder.map_or(Ok(Vec::new()), |ladder| self.forge.list(ladder, "standings"))? {
            top = top.max(self.rank(Some(standing))?.map_or(0, |(least, _)| least));
        }
        // The highest standing there is, is no limit; one under the lowest asked is a slip of the game's.
        let most = self.rank(self.forge.one(from, "maxStanding")?)?.filter(|most| (least.0..top).contains(&most.0));
        Ok(Some(Need {
            with: self.name_of(with, "displayName")?,
            scope,
            kind: self.name_of(scope, "displayName")?.filter(|kind| kind != USUAL_STANDING),
            from: least,
            to: most,
        }))
    }

    /// Adds the reputation asked among an offer's conditions. Those that keep out the friends of another faction
    /// (`exclude`) are left aside: the files do not say from which reputation.
    fn add_needs(&self, needs: &mut Vec<Need>, conditions: &[Instance]) -> Checked<()> {
        for condition in conditions {
            if self.forge.class_name(condition.class) != "ContractPrerequisite_Reputation" || self.on(*condition, "exclude")? {
                continue;
            }
            let (with, scope) = (self.forge.one(*condition, "factionReputation")?, self.forge.one(*condition, "scope")?);
            let Some(need) = self.need(*condition, with, scope)? else { continue };
            if let Some(known) = needs.iter_mut().find(|known| known.with == need.with && known.scope == need.scope) {
                if need.from.0 > known.from.0 {
                    known.from = need.from;
                }
                known.to = [known.to.take(), need.to].into_iter().flatten().min();
            } else if need.from.0 > 0 || need.to.is_some() {
                needs.push(need);
            }
        }
        Ok(())
    }

    fn pools(&self, contract: Instance) -> Checked<Vec<(BTreeSet<String>, u8)>> {
        let mut pools = Vec::new();
        let Some(results) = self.forge.one(contract, "contractResults")? else { return Ok(pools) };
        for result in self.forge.list(results, "contractResults")? {
            if self.forge.class_name(result.class) != "BlueprintRewards" {
                continue;
            }
            let Some(pool) = self.forge.one(result, "blueprintPool")? else { continue };
            let mut names = BTreeSet::new();
            for reward in self.forge.list(pool, "blueprintRewards")? {
                names.extend(self.forge.one(reward, "blueprintRecord")?.and_then(|record| self.blueprints.get(&record).cloned()));
            }
            let chance = self.forge.number(result, "chance")?.map_or(1.0, Number::real).clamp(0.0, 1.0);
            if !names.is_empty() && chance > 0.0 {
                pools.push((names, (chance * 100.0).round().max(1.0) as u8));
            }
        }
        Ok(pools)
    }

    fn handler(&self, handler: Instance, event: bool, found: &mut Vec<Offer>) -> Checked<()> {
        if self.unreleased(handler)? {
            return Ok(());
        }
        let forge = self.forge;
        let event = event || self.event(handler)?;
        let shared = forge.one(handler, "contractParams")?;
        let (faction, scope) = (forge.one(handler, "factionReputation")?, forge.one(handler, "reputationScope")?);
        let client = self.name_of(faction, "displayName")?;
        let availability = forge.one(handler, "defaultAvailability")?;
        let conditions = availability.map_or(Ok(Vec::new()), |common| forge.list(common, "prerequisites"))?;
        let terminal = match availability {
            Some(common) => self.on(common, "hideInMobiGlas")? && forge.text(common, "missionBoardAvailability")?.as_deref() == Some("Career"),
            None => false,
        };
        let common = self.area(&conditions)?.unwrap_or_default();
        for contract in CONTRACT_LISTS.into_iter().map(|list| forge.list(handler, list)).collect::<Checked<Vec<_>>>()?.concat() {
            let pools = self.pools(contract)?;
            if pools.is_empty() || self.unreleased(contract)? {
                continue;
            }
            let own = forge.one(contract, "paramOverrides")?;
            let said = |name| Ok::<_, String>(self.override_of(own, name)?.or(self.override_of(shared, name)?));
            let title = said("Title")?;
            let client = client.clone().map_or_else(|| said("Contractor"), |client| Ok(Some(client)))?;
            let mut needs: Vec<_> = self.need(contract, faction, scope)?.into_iter().collect();
            let more = forge.list(contract, "additionalPrerequisites")?;
            self.add_needs(&mut needs, &conditions)?;
            self.add_needs(&mut needs, &more)?;
            let area = self.area(&more)?.unwrap_or_else(|| common.clone());
            let event = event || self.event(contract)?;
            let mut offer = |id, title, area, needs| {
                let (client, pools) = (client.clone(), pools.clone());
                found.push(Offer { id, title, client, needs, area, event, terminal, pools });
            };
            for sub in forge.list(contract, "subContracts")? {
                if let Some(id) = forge.guid(sub, "id")? {
                    let more = forge.list(sub, "additionalPrerequisites")?;
                    let own = self.area(&more)?;
                    let mut needs = needs.clone();
                    self.add_needs(&mut needs, &more)?;
                    let title = self.override_of(Some(sub), "Title")?.or_else(|| title.clone());
                    offer(id, title, own.unwrap_or_else(|| area.clone()), needs);
                }
            }
            if let Some(id) = forge.guid(contract, "id")? {
                offer(id, title.clone(), area.clone(), needs.clone());
            }
        }
        Ok(())
    }
}

/// "Orange Lvl. Contract: Protect ~mission(Objects)" → "Orange Lvl. Contract: Protect …"; None when the game makes
/// the whole title.
fn title(text: &str) -> Option<String> {
    let text = with_gaps(text);
    text.chars().any(char::is_alphanumeric).then_some(text)
}

/// "Pyro System" and "Pyro" are one.
fn system(text: String) -> String {
    text.strip_suffix(" System").map(str::to_owned).unwrap_or(text)
}

impl Rewards {
    pub fn read<'a>(forge: &'a DataForge<'a>, blueprints: &'a HashMap<Instance, String>) -> Checked<Self> {
        let reader = Reader { forge, blueprints };
        let mut found = Vec::new();
        for (_, generator) in forge.records().filter(|(_, at)| forge.class_name(at.class) == "ContractGenerator") {
            let event = reader.event(generator)?;
            for handler in forge.list(generator, "generators")? {
                reader.handler(handler, event, &mut found)?;
            }
        }
        Ok(Self(found))
    }

    /// Every text it needs, the blueprints' names aside.
    pub fn keys(&self) -> impl Iterator<Item = &String> {
        self.0.iter().flat_map(|offer| {
            let one = [&offer.title, &offer.client].into_iter().flatten().chain(offer.needs.iter().flat_map(|need| {
                [&need.with, &need.kind].into_iter().flatten().chain([&need.from.1]).chain(need.to.iter().map(|(_, name)| name))
            }));
            one.chain(&offer.area.systems).chain(&offer.area.places)
        })
    }

    /// The offers of one client that give the same blueprints, together, with the places they are the same in. `raw` gives a text of the game,
    /// `name` one made plain, for a key.
    pub fn sources(&self, raw: impl Fn(&str) -> Option<String>, name: impl Fn(&str) -> Option<String>) -> Sources {
        /// Client, systems, places, event, terminal: where a mission is offered, and for whom.
        type Where = (Option<String>, Vec<String>, Vec<String>, bool, bool);
        /// The reputation, the standing, with whom, in which scope, the highest standing.
        type Asked = (i64, Option<String>, Option<String>, Option<String>, Option<String>);
        type Names = BTreeSet<String>;
        let names = |keys: &[String]| keys.iter().filter_map(|key| name(key)).collect::<Vec<_>>();
        let mut groups: BTreeMap<(Where, Names, u8), BTreeMap<(i64, String, Vec<Asked>), Vec<&str>>> = BTreeMap::new();
        // By client and title, then by place: the ranks and the blueprints of each contract.
        let mut titles: HashMap<(Option<String>, String), Vec<(Where, Vec<Asked>, Vec<Names>)>> = HashMap::new();
        for offer in &self.0 {
            let mut systems = Vec::new();
            for found in names(&offer.area.systems) {
                add_once(&mut systems, system(found));
            }
            let place: Where = (offer.client.as_deref().and_then(&name), systems, names(&offer.area.places), offer.event, offer.terminal);
            let title = offer.title.as_deref().and_then(&raw).as_deref().and_then(title).unwrap_or_default();
            let said = |key: &Option<String>| key.as_deref().and_then(&name);
            let asked = |need: &Need| (need.from.0, name(&need.from.1), said(&need.with), said(&need.kind), need.to.as_ref().and_then(|(_, key)| name(key)));
            let needs: Vec<Asked> = offer.needs.iter().map(asked).collect();
            let reputation = needs.first().map_or(0, |need| need.0);
            let pools = offer.pools.iter().map(|(keys, chance)| (keys.iter().filter_map(|key| name(key)).collect::<Names>(), *chance));
            let pools: Vec<_> = pools.filter(|(names, _)| !names.is_empty()).collect();
            if pools.is_empty() {
                continue;
            }
            if !title.is_empty() {
                let gives = pools.iter().map(|(names, _)| names.clone()).collect();
                titles.entry((place.0.clone(), title.clone())).or_default().push((place.clone(), needs.clone(), gives));
            }
            for (names, chance) in pools {
                let missions = groups.entry((place.clone(), names, chance)).or_default();
                missions.entry((reputation, title.clone(), needs.clone())).or_default().push(&offer.id);
            }
        }
        let mut made = Sources::default();
        // What is alike in several places is said once.
        let mut alike: HashMap<String, usize> = HashMap::new();
        for ((place, names, chance), missions) in groups {
            let views: Vec<_> = missions
                .iter()
                .map(|((_, title, needs), _)| {
                    let same = titles.get(&(place.0.clone(), title.clone())).map(Vec::as_slice).unwrap_or_default();
                    let gives_too = |other: &Where| same.iter().any(|(at, _, gives)| at == other && gives.contains(&names));
                    json!({
                        "title": (!title.is_empty()).then_some(title),
                        "needs": needs.iter().map(|(from, rank, with, kind, to)| json!({"with": with, "kind": kind, "rank": rank, "from": from, "to": to})).collect::<Vec<_>>(),
                        "elsewhere": same.iter().any(|(at, _, _)| *at != place && !gives_too(at)),
                        "varies": same.iter().any(|(at, asked, gives)| *at == place && asked == needs && !gives.contains(&names)),
                    })
                })
                .collect();
            let (client, systems, places, event, terminal) = place;
            let mut source = json!({"client": client, "event": event, "terminal": terminal, "chance": chance, "blueprints": names, "missions": views});
            let number = *alike.entry(source.to_string()).or_insert_with(|| {
                source["areas"] = json!([]);
                made.list.push(source);
                made.list.len() - 1
            });
            if let Some(areas) = made.list[number]["areas"].as_array_mut() {
                areas.push(json!({"systems": systems, "places": places}));
            }
            for id in missions.values().flatten() {
                let known = made.by_contract.entry((*id).to_owned()).or_default();
                if !known.contains(&number) {
                    known.push(number);
                }
            }
        }
        made
    }
}

impl Sources {
    pub fn to_json(&self) -> Value {
        json!({"list": self.list, "byContract": self.by_contract})
    }

    pub fn from_json(data: &Value) -> Option<Self> {
        let numbers = |found: &Value| Some(found.as_array()?.iter().filter_map(|number| Some(number.as_u64()? as usize)).collect());
        Some(Self {
            list: data["list"].as_array()?.clone(),
            by_contract: data["byContract"].as_object()?.iter().filter_map(|(id, found)| Some((id.clone(), numbers(found)?))).collect(),
        })
    }

    /// What a contract gives, by its id: one entry for each set it gives one of.
    fn given_by(&self, contract: &str, received: &Received) -> Vec<Value> {
        let sources = self.by_contract.get(contract).into_iter().flatten().filter_map(|number| self.list.get(*number));
        let blueprint = |name: &Value| json!({"name": name, "received": name.as_str().is_some_and(|name| received.contains_key(&blueprint_key(name))), "wanted": false});
        sources
            .map(|source| {
                let blueprints: Vec<_> = source["blueprints"].as_array().into_iter().flatten().map(blueprint).collect();
                json!({"client": source["client"], "chance": source["chance"], "blueprints": blueprints})
            })
            .collect()
    }
}

// --- the items ----------------------------------------------------------------------------------------------------

/// An item a contract gives once done, beside the money: "MG Scrip", 4.
#[derive(Clone, Debug, PartialEq)]
pub struct Gift<Name = Box<str>> {
    pub name: Name,
    pub amount: u32,
    /// Only for the player who took the contract, not for those they shared it with.
    pub owner_only: bool,
}

/// By contract id. With the keys of the names while the database is read.
pub type Gifts<Name = Box<str>> = HashMap<String, Vec<Gift<Name>>>;

/// What every contract gives, a sub-contract as its parent. A set the game draws among several is left out: it is not
/// known which one the player gets.
pub fn read_gifts(forge: &DataForge, name_key: impl Fn(Instance) -> Checked<Option<String>>) -> Checked<Gifts<String>> {
    let mut found = Gifts::new();
    for class in forge.classes().filter(|class| forge.is_contract(*class)) {
        for contract in forge.instances(class) {
            let Some(results) = forge.one(contract, "contractResults")? else { continue };
            let mut gifts: Vec<Gift<String>> = Vec::new();
            for result in forge.list(results, "contractResults")? {
                let (items, amount) = match forge.class_name(result.class) {
                    "ContractResult_Item" => (vec![result], "amount"),
                    "ContractResult_ItemsWeighting" => match forge.list(result, "itemAwardStructure")?[..] {
                        [only] => (forge.list(only, "awards")?, "amountToAward"),
                        _ => continue,
                    },
                    _ => continue,
                };
                let owner_only = forge.flag(result, "awardOnlyToMissionOwner")? == Some(true);
                for item in items {
                    let amount = forge.number(item, amount)?.map_or(0, |amount| amount.real() as u32);
                    let Some(name) = forge.one(item, "entityClass")?.map_or(Ok(None), &name_key)?.filter(|_| amount > 0) else { continue };
                    match gifts.iter_mut().find(|known| known.name == name && known.owner_only == owner_only) {
                        Some(known) => known.amount = known.amount.saturating_add(amount),
                        None => gifts.push(Gift { name, amount, owner_only }),
                    }
                }
            }
            if gifts.is_empty() {
                continue;
            }
            for sub in forge.list(contract, "subContracts")? {
                found.extend(forge.guid(sub, "id")?.map(|id| (id, gifts.clone())));
            }
            found.extend(forge.guid(contract, "id")?.map(|id| (id, gifts)));
        }
    }
    Ok(found)
}

/// Adds `gives` to each completed mission that gave the player items.
pub fn add_gifts(missions: &mut Value, gifts: &Gifts) {
    for mission in missions["missions"].as_array_mut().into_iter().flatten().filter(|mission| mission["state"] == "completed") {
        let Some(found) = mission["definitionId"].as_str().and_then(|id| gifts.get(id)) else { continue };
        let given = found.iter().filter(|gift| !(gift.owner_only && mission["shared"] == true));
        let given: Vec<_> = given.map(|gift| json!({"name": gift.name, "amount": gift.amount})).collect();
        if !given.is_empty() {
            mission["gives"] = given.into();
        }
    }
}

// --- the missions under way -------------------------------------------------------------------------------------

/// The keys of the blueprints the player has, and when each was first received.
pub type Received = HashMap<String, String>;
/// Of the blueprints of the session, those in the state.
const LAST_RECEIVED: usize = 5;

/// Two spellings of one name are the same blueprint. Keep in step with blueprintKey() in web/src/blueprints.ts.
pub fn blueprint_key(name: &str) -> String {
    let plain = name.replace(['\u{201c}', '\u{201d}', '\u{201e}', '\u{2033}'], "\"").replace(['\u{2018}', '\u{2019}'], "'");
    plain.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// Adds `rewards` to each active mission whose contract the log names: what it can give, an empty list for nothing.
/// Without the game's missions, none has any: not known.
pub fn add_to_missions(missions: &mut Value, sources: &Sources, received: &Received) {
    if sources.by_contract.is_empty() {
        return;
    }
    for mission in missions["missions"].as_array_mut().into_iter().flatten().filter(|mission| mission["state"] == "active") {
        if let Some(contract) = mission["definitionId"].as_str() {
            mission["rewards"] = sources.given_by(contract, received).into();
        }
    }
}

/// Adds the session's last blueprints, as the log said them, to the missions: `wanted` when the player was waiting for
/// it, and got it for the first time. `wantedLeft`: how many they are still waiting for.
pub fn add_received(missions: &mut Value, blueprints: &[Value], received: &Received, wanted: &[String]) {
    let wanted: HashSet<_> = wanted.iter().map(|name| blueprint_key(name)).collect();
    let last = blueprints[blueprints.len().saturating_sub(LAST_RECEIVED)..].iter().map(|blueprint| {
        let key = blueprint_key(blueprint["name"].as_str().unwrap_or_default());
        let first = received.get(&key).is_some_and(|at| blueprint["at"] == at.as_str());
        json!({"name": blueprint["name"], "at": blueprint["at"], "mission": blueprint["mission"], "wanted": first && wanted.contains(&key)})
    });
    missions["received"] = last.collect();
    missions["wantedLeft"] = wanted.iter().filter(|key| !received.contains_key(*key)).count().into();
}

/// Says which of those `rewards` the player wants and has not received.
pub fn mark_wanted(missions: &mut Value, wanted: &[String]) {
    let wanted: HashSet<_> = wanted.iter().map(|name| blueprint_key(name)).collect();
    let missions = missions["missions"].as_array_mut().into_iter().flatten();
    let rewards = missions.filter_map(|mission| mission.get_mut("rewards")?.as_array_mut()).flatten();
    for blueprint in rewards.filter_map(|reward| reward.get_mut("blueprints")?.as_array_mut()).flatten() {
        let on = blueprint["received"] != true && blueprint["name"].as_str().is_some_and(|name| wanted.contains(&blueprint_key(name)));
        blueprint["wanted"] = on.into();
    }
}

// --- WANTED -----------------------------------------------------------------------------------------------------

const WANTED: &str = "wanted-blueprints.json";
const MOST_WANTED: usize = 200;
const LONGEST_NAME: usize = 120;

pub fn known_name(name: &Value) -> Option<&str> {
    name.as_str().map(str::trim).filter(|name| !name.is_empty() && name.chars().count() <= LONGEST_NAME)
}

/// The names of the blueprints the player wants, the last one added at the end.
pub fn load_wanted(folder: &Path) -> Vec<String> {
    let saved = settings::read(&folder.join(WANTED)).ok().flatten().unwrap_or_default();
    let mut wanted = Vec::new();
    for name in saved["wanted"].as_array().into_iter().flatten().filter_map(known_name).take(MOST_WANTED) {
        add_once(&mut wanted, name.to_owned());
    }
    wanted
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/blueprints/wanted", post(set_wanted))
}

/// {name, wanted}: one blueprint, so that two windows never undo each other's choice.
async fn set_wanted(State(app): State<Shared>, Body(body): Body) -> Response {
    let (Some(name), Some(on)) = (known_name(&body["name"]), body["wanted"].as_bool()) else {
        return error(StatusCode::BAD_REQUEST, "'name' must be a blueprint and 'wanted' true or false.");
    };
    let saved = app.update(|live| {
        let mut wanted = live.preferences.wanted.clone();
        wanted.retain(|known| known != name);
        if on {
            if wanted.len() >= MOST_WANTED {
                return Err(error(StatusCode::CONFLICT, format!("At most {MOST_WANTED} wanted blueprints.")));
            }
            wanted.push(name.to_owned());
        }
        let data = json!({"wanted": wanted});
        settings::write(&app.folder.join(WANTED), &data).map_err(|problem| read_error(format!("Could not save the setting: {problem}")))?;
        mark_wanted(&mut live.missions, &wanted);
        live.preferences.wanted = wanted;
        Ok(data)
    });
    saved.map_or_else(|problem| problem, |data| Json(data).into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn titles_show_what_the_game_fills_in_as_a_gap() {
        assert_eq!(title("Protect ~mission(Objects) and\\nEscort <EM4>~mission(Name|Last)</EM4>").as_deref(), Some("Protect … and Escort …"));
        assert_eq!(title("~mission(Contractor|Title)"), None);
        assert_eq!(["Pyro System", "Pyro"].map(|name| system(name.into())), ["Pyro", "Pyro"]);
    }

    #[test]
    fn a_mission_under_way_says_what_it_can_give() {
        let sources = Sources {
            list: vec![
                json!({"client": "Testers", "chance": 100, "blueprints": ["Test Legs", "Test \"Fang\" Rifle"], "areas": []}),
                json!({"client": "Testers", "chance": 50, "blueprints": ["Test Cooler"], "areas": []}),
            ],
            by_contract: [("both".to_owned(), vec![0, 1]), ("lost".to_owned(), vec![7])].into(),
        };
        let mission = |state: &str, contract: Option<&str>| json!({"state": state, "definitionId": contract});
        let log = json!({"missions": [
            mission("active", Some("both")), mission("active", Some("other")), mission("active", Some("lost")),
            mission("active", None), mission("completed", Some("both")),
        ]});
        let mut missions = log.clone();
        add_to_missions(&mut missions, &sources, &[("test cooler".to_owned(), "2030".to_owned())].into());
        mark_wanted(&mut missions, &["test  \u{201c}FANG\u{201d} rifle".into(), "Test Cooler".into()]);
        assert_eq!(missions["missions"][0]["rewards"], json!([
            {"client": "Testers", "chance": 100, "blueprints": [
                {"name": "Test Legs", "received": false, "wanted": false}, {"name": "Test \"Fang\" Rifle", "received": false, "wanted": true},
            ]},
            {"client": "Testers", "chance": 50, "blueprints": [{"name": "Test Cooler", "received": true, "wanted": false}]},
        ]));
        assert_eq!((&missions["missions"][1]["rewards"], &missions["missions"][2]["rewards"]), (&json!([]), &json!([])));
        assert!(missions["missions"][3].get("rewards").is_none() && missions["missions"][4].get("rewards").is_none());
        mark_wanted(&mut missions, &[]);
        assert!(!missions.to_string().contains("\"wanted\":true"));

        let mut unread = log.clone();
        add_to_missions(&mut unread, &Sources::default(), &Received::new());
        assert_eq!(unread, log);
    }

    #[test]
    fn a_completed_mission_says_the_items_it_gave() {
        let gift = |name: &str, amount, owner_only| Gift { name: name.into(), amount, owner_only };
        let gifts = [("both".to_owned(), vec![gift("Test Scrip", 4, false), gift("Test Hat", 1, true)]), ("mine".to_owned(), vec![gift("Test Hat", 1, true)])].into();
        let mission = |state: &str, contract: &str, shared: bool| json!({"state": state, "definitionId": contract, "shared": shared});
        let mut missions = json!({"missions": [
            mission("completed", "both", false), mission("completed", "both", true), mission("completed", "mine", true),
            mission("failed", "both", false), mission("active", "both", false), mission("completed", "other", false),
        ]});
        add_gifts(&mut missions, &gifts);
        let given: Vec<_> = missions["missions"].as_array().unwrap().iter().map(|mission| mission["gives"].clone()).collect();
        let scrip = json!({"name": "Test Scrip", "amount": 4});
        assert_eq!(given, [json!([scrip, {"name": "Test Hat", "amount": 1}]), json!([scrip]), Value::Null, Value::Null, Value::Null, Value::Null]);
    }

    #[test]
    fn a_wanted_blueprint_is_received_once() {
        let blueprint = |name: &str, at: &str| json!({"name": name, "at": at, "mission": "Test Run"});
        let session = [blueprint("Old", "1"), blueprint("Legs", "2"), blueprint("Arms", "3"), blueprint("Legs", "4"), blueprint("Rifle", "5"), blueprint("Helmet", "6")];
        let received = [("old", "1"), ("legs", "2"), ("arms", "3"), ("rifle", "0"), ("helmet", "6")];
        let received = received.map(|(key, at)| (key.to_owned(), at.to_owned())).into();
        let mut missions = json!({"missions": []});
        add_received(&mut missions, &session, &received, &["LEGS", "Rifle", "Cooler", "cooler"].map(str::to_owned));
        let told: Vec<_> = missions["received"].as_array().unwrap().iter().map(|one| (one["name"].as_str().unwrap(), one["wanted"] == true)).collect();
        assert_eq!(told, [("Legs", true), ("Arms", false), ("Legs", false), ("Rifle", false), ("Helmet", false)]);
        assert_eq!((&missions["received"][0]["mission"], &missions["wantedLeft"]), (&json!("Test Run"), &json!(1)));
    }

    #[tokio::test]
    async fn the_wanted_blueprints_are_kept_one_by_one() {
        let app = crate::server::app(String::new(), settings::test_folder(), crate::keys::Sender::new());
        let want = async |body: Value| set_wanted(State(app.clone()), Body(body)).await.status().as_u16();
        for (name, on) in [("Test Legs", true), ("Test Rifle", true), ("Test Legs", true), ("Test Cooler", true), ("Test Cooler", false)] {
            assert_eq!(want(json!({"name": name, "wanted": on})).await, 200);
        }
        assert_eq!(load_wanted(&app.folder), ["Test Rifle", "Test Legs"]);

        for body in [json!({"name": " ", "wanted": true}), json!({"name": "x".repeat(121), "wanted": true}), json!({"name": "Test Legs"}), json!([])] {
            assert_eq!(want(body.clone()).await, 400, "{body}");
        }
        for number in 2..MOST_WANTED {
            assert_eq!(want(json!({"name": format!("Test {number}"), "wanted": true})).await, 200);
        }
        assert_eq!(want(json!({"name": "One too many", "wanted": true})).await, 409);
        assert_eq!(load_wanted(&app.folder).len(), MOST_WANTED);

        // A file changed by hand never stops the app.
        settings::write(&app.folder.join(WANTED), &json!({"wanted": ["Test Legs", 4, "", "Test Legs"]})).unwrap();
        assert_eq!(load_wanted(&app.folder), ["Test Legs"]);
        settings::write(&app.folder.join(WANTED), &json!({"wanted": 4})).unwrap();
        assert!(load_wanted(&app.folder).is_empty());
        let _ = std::fs::remove_dir_all(&app.folder);
    }
}
