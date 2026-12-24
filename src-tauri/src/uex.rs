//! TRADE: the price lists of uexcorp.space, reported by players. Off by default.
//!
//! Whole public lists are read, the same for everyone: a request never says where the player is, what they fly or
//! who they are. Only once something shows them (`/api/trade`): prices every half hour at most, places every day.

use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde::{Deserialize, de::DeserializeOwned, de::IgnoredAny};
use serde_json::{Value, json};
use tokio::sync::Notify;

use crate::{
    http_get,
    server::{Body, Failure, Shared},
    settings,
};

const API: &str = "https://api.uexcorp.uk/2.0/";
const PRICES_MAX_AGE: i64 = 30 * 60;
const PLACES_MAX_AGE: i64 = 24 * 3600;
const RETRY_AFTER: i64 = 10 * 60;
/// A price nobody has seen again for this long says nothing any more.
const TOO_OLD: i64 = 120 * 24 * 3600;
const MAX_LIST_BYTES: u64 = 16 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(40);
const MAX_NAME: usize = 80;
/// Of the file kept, and of what the interface reads.
const FORMAT: i64 = 2;
/// More SCU than any shop holds: a mistake.
const TOO_MANY: f64 = 1e6;

type Fetch = Box<dyn Fn(&str) -> Option<Vec<u8>> + Send + Sync>;
type Clock = Box<dyn Fn() -> i64 + Send + Sync>;

#[derive(Default)]
struct Known {
    enabled: bool,
    /// The file of last time was looked for.
    opened: bool,
    reading: bool,
    failed: Option<i64>,
    /// The interface reads the lists again when it changes.
    revision: u64,
    /// Places, goods, refineries and ships, then prices: what the interface gets, and when each was read.
    places: Value,
    prices: Value,
}

pub struct Uex {
    path: PathBuf,
    kept: PathBuf,
    known: Mutex<Known>,
    changed: Arc<Notify>,
    fetch: Fetch,
    clock: Clock,
}

fn download(list: &str) -> Option<Vec<u8>> {
    let mut data = Vec::new();
    http_get::get(&format!("{API}{list}"), TIMEOUT, MAX_LIST_BYTES, &mut data).ok().map(|()| data)
}

// --- what is read of UEX's lists --------------------------------------------------------------

#[derive(Deserialize)]
struct Answer<T> {
    data: Vec<Row<T>>,
}

/// One odd row must not hide the others.
#[derive(Deserialize)]
#[serde(untagged)]
enum Row<T> {
    Good(T),
    Odd(IgnoredAny),
}

#[derive(Deserialize)]
struct Terminal {
    id: i64,
    #[serde(rename = "type")]
    kind: String,
    star_system_name: String,
    nickname: Option<String>,
    space_station_name: Option<String>,
    city_name: Option<String>,
    outpost_name: Option<String>,
    poi_name: Option<String>,
    moon_name: Option<String>,
    planet_name: Option<String>,
    orbit_name: Option<String>,
    #[serde(default)]
    is_available_live: i64,
    #[serde(default)]
    is_player_owned: i64,
    #[serde(default)]
    is_medical: i64,
    #[serde(default)]
    is_food: i64,
    #[serde(default)]
    is_shop_fps: i64,
    #[serde(default)]
    is_shop_vehicle: i64,
    #[serde(default)]
    has_freight_elevator: i64,
}

#[derive(Deserialize)]
struct Commodity {
    name: String,
    #[serde(default)]
    is_illegal: i64,
}

#[derive(Deserialize)]
struct Yield {
    id_terminal: i64,
    commodity_name: String,
    value: f64,
}

#[derive(Deserialize)]
struct Vehicle {
    name: String,
    name_full: String,
    scu: Option<f64>,
}

#[derive(Deserialize)]
struct Offer {
    id_terminal: i64,
    vehicle_name: String,
    #[serde(alias = "price_rent", alias = "price_buy")]
    price: f64,
}

#[derive(Deserialize)]
struct Price {
    id_terminal: i64,
    commodity_name: String,
    price_buy: Option<f64>,
    scu_buy: Option<f64>,
    status_buy: Option<i64>,
    price_sell: Option<f64>,
    status_sell: Option<i64>,
    /// The most the shop would hold, as UEX works it out from the next one and the state.
    scu_sell: Option<f64>,
    /// What a player saw in the shop.
    scu_sell_stock: Option<f64>,
    date_modified: i64,
}

impl Price {
    /// How many SCU the shop still buys, at least. Not for an empty one (state 1): its little stock says nothing of its size.
    fn room(&self) -> Option<f64> {
        let (most, held) = (self.scu_sell?, self.scu_sell_stock?);
        (self.status_sell? >= 2 && held > 0.0 && held <= most && most < TOO_MANY).then_some(most - held)
    }
}

fn rows<T: DeserializeOwned>(list: &[u8]) -> Option<Vec<T>> {
    let answer: Answer<T> = serde_json::from_slice(list).ok()?;
    let rows: Vec<T> = answer.data.into_iter().filter_map(|row| if let Row::Good(row) = row { Some(row) } else { None }).collect();
    (!rows.is_empty()).then_some(rows)
}

fn short(name: &str) -> String {
    name.trim().chars().take(MAX_NAME).collect()
}

/// "Pyro Gateway (Stanton)", "Pyro Gateway (Stanton system)": the system is said beside it.
fn plain(name: &str) -> String {
    short(name.split_once(" (").map_or(name, |(name, _)| name))
}

impl Terminal {
    fn place(&self) -> Option<(String, String, String)> {
        let names = [&self.space_station_name, &self.city_name, &self.outpost_name, &self.poi_name, &self.nickname];
        let first = |names: &[&Option<String>]| names.iter().find_map(|name| name.as_deref().map(plain).filter(|name| !name.is_empty()));
        let around = first(&[&self.moon_name, &self.planet_name, &self.orbit_name]).unwrap_or_default();
        Some((short(&self.star_system_name), first(&names)?, around))
    }

    /// In the order the interface shows them: SERVICES in web/src/trade.ts names them.
    fn services(&self) -> [bool; 9] {
        let kind = |kind: &str| self.kind == kind;
        [
            kind("refinery"),
            kind("fuel"),
            kind("vehicle_rent"),
            kind("vehicle_buy"),
            self.is_medical > 0,
            self.is_shop_fps > 0,
            self.is_shop_vehicle > 0,
            self.is_food > 0,
            self.has_freight_elevator > 0,
        ]
    }
}

/// `at`: the place of each of UEX's terminals. A place has many: they are one for the player.
fn read_places(fetch: &Fetch) -> Option<Value> {
    let mut found: BTreeMap<(String, String), (String, [bool; 9], Vec<i64>)> = BTreeMap::new();
    for terminal in rows::<Terminal>(&fetch("terminals")?)? {
        if terminal.is_available_live == 0 || terminal.is_player_owned > 0 {
            continue;
        }
        let Some((system, name, around)) = terminal.place() else { continue };
        let place = found.entry((system, name)).or_insert_with(|| (around, [false; 9], Vec::new()));
        for (has, also) in place.1.iter_mut().zip(terminal.services()) {
            *has |= also;
        }
        place.2.push(terminal.id);
    }
    let mut at = HashMap::new();
    let mut places = Vec::new();
    for (number, ((system, name), (around, services, terminals))) in found.into_iter().enumerate() {
        at.extend(terminals.into_iter().map(|terminal| (terminal, number)));
        let services: Vec<usize> = services.iter().enumerate().filter(|(_, has)| **has).map(|(service, _)| service).collect();
        places.push(json!([name, system, around, services]));
    }
    let illegal: Vec<String> = rows::<Commodity>(&fetch("commodities")?)?.into_iter().filter(|one| one.is_illegal > 0).map(|one| short(&one.name)).collect();
    let refine = rows::<Yield>(&fetch("refineries_yields")?)?;
    let refine: Vec<Value> = refine.iter().filter_map(|one| Some(json!([at.get(&one.id_terminal)?, short(&one.commodity_name), one.value]))).collect();
    let ships = rows::<Vehicle>(&fetch("vehicles")?)?;
    let ships: Vec<Value> = ships.iter().map(|ship| json!([short(&ship.name), short(&ship.name_full), ship.scu.unwrap_or(0.0)])).collect();
    let offers = |list: &[u8]| -> Option<Vec<Value>> {
        let mut seen = HashSet::new();
        let mut offers = rows::<Offer>(list)?;
        offers.sort_by(|a, b| a.price.total_cmp(&b.price));
        let once = offers.iter().filter(|one| one.price > 0.0).filter_map(|one| {
            let place = at.get(&one.id_terminal)?;
            seen.insert((*place, &one.vehicle_name)).then(|| json!([place, short(&one.vehicle_name), one.price]))
        });
        Some(once.collect())
    };
    let (rent, buy) = (offers(&fetch("vehicles_rentals_prices_all")?)?, offers(&fetch("vehicles_purchases_prices_all")?)?);
    let at: BTreeMap<String, usize> = at.into_iter().map(|(terminal, place)| (terminal.to_string(), place)).collect();
    Some(json!({"places": places, "illegal": illegal, "refine": refine, "ships": ships, "rent": rent, "buy": buy, "at": at}))
}

/// One row for a thing at a place: the one seen last.
fn read_prices(fetch: &Fetch, at: &Value, now: i64) -> Option<Value> {
    let read = |list: &str| -> Option<Vec<(u64, Price)>> {
        let mut last: HashMap<(u64, String), Price> = HashMap::new();
        for price in rows::<Price>(&fetch(list)?)? {
            let Some(place) = at[price.id_terminal.to_string()].as_u64() else { continue };
            let key = (place, price.commodity_name.clone());
            let newer = last.get(&key).is_none_or(|known| known.date_modified < price.date_modified);
            if newer && now - price.date_modified < TOO_OLD {
                last.insert(key, price);
            }
        }
        let mut rows: Vec<_> = last.into_iter().map(|((place, _), price)| (place, price)).collect();
        rows.sort_by(|(a, one), (b, other)| (a, &one.commodity_name).cmp(&(b, &other.commodity_name)));
        Some(rows)
    };
    let goods: Vec<Value> = read("commodities_prices_all")?
        .iter()
        .map(|(place, p)| (place, p, p.price_buy.unwrap_or(0.0), p.price_sell.unwrap_or(0.0)))
        .filter(|(_, _, buy, sell)| *buy > 0.0 || *sell > 0.0)
        .map(|(place, p, buy, sell)| {
            let level = |status: Option<i64>| status.unwrap_or(0).clamp(0, 7);
            json!([place, short(&p.commodity_name), buy, p.scu_buy.unwrap_or(0.0), level(p.status_buy), sell, level(p.status_sell), p.date_modified, p.room()])
        })
        .collect();
    let fuel: Vec<Value> = read("fuel_prices_all")?
        .iter()
        .filter_map(|(place, p)| {
            let kind = if p.commodity_name.starts_with("Quantum") { "quantum" } else { "hydrogen" };
            p.price_buy.filter(|price| *price > 0.0).map(|price| json!([place, kind, price, p.date_modified]))
        })
        .collect();
    (!goods.is_empty()).then(|| json!({"goods": goods, "fuel": fuel}))
}

// --- the lists --------------------------------------------------------------------------------

impl Uex {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let now = || SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
        Self::with(folder, changed, Box::new(download), Box::new(now))
    }

    fn with(folder: &Path, changed: Arc<Notify>, fetch: Fetch, clock: Clock) -> Self {
        let path = folder.join("uex.json");
        let enabled = settings::read(&path).ok().flatten().is_some_and(|saved| saved["enabled"] == true);
        Self { path, kept: folder.join("uex-prices.json"), known: Mutex::new(Known { enabled, ..Known::default() }), changed, fetch, clock }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For the windows.
    pub fn state(&self) -> Value {
        let known = self.known();
        json!({"enabled": known.enabled, "reading": known.reading, "failed": known.failed.is_some(), "revision": known.revision})
    }

    /// What is known now; `due` when it is time to read the lists again: the caller then does (`refresh`).
    fn lists(&self) -> (Value, bool) {
        let now = (self.clock)();
        let mut known = self.known();
        if !known.enabled {
            return (json!({"enabled": false}), false);
        }
        if !known.opened {
            known.opened = true;
            // Lists of another version, or a damaged file: read again.
            let saved = settings::read(&self.kept).ok().flatten().filter(|saved| saved["format"] == FORMAT).unwrap_or_default();
            if saved["places"]["at"].is_object() && saved["prices"]["goods"].is_array() {
                (known.places, known.prices) = (saved["places"].clone(), saved["prices"].clone());
            }
        }
        let due = !known.reading && known.failed.is_none_or(|at| now - at >= RETRY_AFTER) && (old(&known.places, PLACES_MAX_AGE, now) || old(&known.prices, PRICES_MAX_AGE, now));
        known.reading |= due;
        let mut places = known.places.clone();
        if let Some(places) = places.as_object_mut() {
            places.remove("at");
        }
        (json!({"enabled": true, "revision": known.revision, "places": places, "prices": known.prices}), due)
    }

    /// Reads what is due. Waits for the network: not on the server's own threads.
    fn refresh(&self) {
        let now = (self.clock)();
        let (mut places, mut prices) = {
            let known = self.known();
            (known.places.clone(), known.prices.clone())
        };
        let mut failed = false;
        if old(&places, PLACES_MAX_AGE, now) {
            match read_places(&self.fetch) {
                Some(mut read) => {
                    read["read"] = now.into();
                    // The prices name places by their number in this list.
                    (places, prices) = (read, Value::Null);
                }
                None => failed = true,
            }
        }
        if places.is_object() && old(&prices, PRICES_MAX_AGE, now) {
            match read_prices(&self.fetch, &places["at"], now) {
                Some(mut read) => {
                    read["read"] = now.into();
                    prices = read;
                }
                None => failed = true,
            }
        }
        let mut known = self.known();
        known.reading = false;
        // Turned off meanwhile: nothing is kept.
        if known.enabled {
            known.failed = failed.then_some(now);
            // Old prices with their own places are better than new places without prices.
            if prices.is_object() && (known.places != places || known.prices != prices) {
                let _ = settings::write_bytes(&self.kept, json!({"format": FORMAT, "places": places, "prices": prices}).to_string().as_bytes());
                (known.places, known.prices) = (places, prices);
                known.revision += 1;
            }
        }
        drop(known);
        self.changed.notify_one();
    }

    fn enable(&self, enabled: bool) -> std::io::Result<()> {
        let saved = settings::write(&self.path, &json!({"enabled": enabled}));
        // Off holds until the app closes, even when it cannot be saved.
        if !enabled || saved.is_ok() {
            let mut known = self.known();
            let (reading, revision) = (known.reading, known.revision + 1);
            *known = Known { enabled, reading, revision, ..Known::default() };
        }
        self.changed.notify_one();
        saved
    }
}

fn old(list: &Value, max_age: i64, now: i64) -> bool {
    // A clock put back must not keep the lists for ever.
    list["read"].as_i64().is_none_or(|read| !(0..max_age).contains(&(now - read)))
}

pub fn routes() -> Router<Shared> {
    Router::new().route("/api/trade", get(get_lists)).route("/api/trade/enable", post(enable))
}

/// The lists as they are, at once; newer ones are read meanwhile, and the state's `revision` says when they are there.
pub async fn get_lists(State(app): State<Shared>) -> Json<Value> {
    let (lists, due) = app.uex.lists();
    if due {
        app.update(|_| ());
        tokio::task::spawn_blocking(move || app.uex.refresh());
    }
    Json(lists)
}

async fn enable(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    app.uex.enable(enabled).map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    Ok(Json(app.uex.state()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A made-up UEX.
    #[derive(Default)]
    struct Site {
        now: i64,
        calls: Vec<String>,
        offline: bool,
        iron: f64,
    }

    fn terminal(id: i64, kind: &str, station: &str, more: Value) -> Value {
        let mut terminal = json!({"id": id, "type": kind, "star_system_name": "Stanton", "space_station_name": station, "planet_name": "Hurston", "is_available_live": 1, "has_freight_elevator": 1});
        terminal.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        terminal
    }

    fn price(terminal: i64, name: &str, buy: f64, sell: f64, when: i64) -> Value {
        json!({"id_terminal": terminal, "commodity_name": name, "price_buy": buy, "scu_buy": 40, "status_buy": 6, "price_sell": sell, "status_sell": 9, "date_modified": when})
    }

    fn answer(site: &Site, list: &str) -> Value {
        let data = match list {
            "terminals" => json!([
                terminal(1, "commodity", "Test Harbor", json!({})),
                terminal(2, "refinery", "Test Harbor", json!({"is_medical": 1})),
                terminal(3, "commodity", "Test Gateway (Stanton)", json!({"planet_name": null, "orbit_name": "Test Gateway (Stanton system)"})),
                terminal(4, "commodity", "Closed", json!({"is_available_live": 0})),
                terminal(5, "commodity", "Somebody's", json!({"is_player_owned": 1})),
                {"id": "odd"},
            ]),
            "commodities" => json!([{"name": "Iron"}, {"name": "Bad Stuff", "is_illegal": 1}]),
            "refineries_yields" => json!([{"id_terminal": 2, "commodity_name": "Iron (Ore)", "value": -3}, {"id_terminal": 4, "commodity_name": "Iron (Ore)", "value": 9}]),
            "vehicles" => json!([{"name": "Hauler", "name_full": "Test Hauler", "scu": 46}, {"name": "Racer", "name_full": "Test Racer", "scu": null}]),
            "vehicles_rentals_prices_all" => json!([{"id_terminal": 1, "vehicle_name": "Hauler", "price_rent": 900}, {"id_terminal": 2, "vehicle_name": "Hauler", "price_rent": 800}]),
            "vehicles_purchases_prices_all" => json!([{"id_terminal": 3, "vehicle_name": "Hauler", "price_buy": 5000}]),
            "commodities_prices_all" => json!([
                price(1, "Iron", site.iron, 0.0, 900),
                price(2, "Iron", 1.0, 0.0, 100),
                price(3, "Iron", 0.0, 30.0, 950),
                price(3, "Nothing", 0.0, 0.0, 950),
                price(3, "Forgotten", 0.0, 30.0, 950 - TOO_OLD),
                price(77, "Iron", 5.0, 0.0, 950),
            ]),
            "fuel_prices_all" => json!([{"id_terminal": 1, "commodity_name": "Quantum Fuel", "price_buy": 7, "date_modified": 900}, {"id_terminal": 3, "commodity_name": "Hydrogen Fuel", "price_buy": 3, "date_modified": 900}]),
            _ => panic!("{list}"),
        };
        json!({"status": "ok", "data": data})
    }

    fn uex(folder: &Path, site: &Arc<Mutex<Site>>) -> Uex {
        let (web, clock) = (site.clone(), site.clone());
        let fetch = move |list: &str| {
            let mut site = web.lock().unwrap();
            site.calls.push(list.into());
            (!site.offline).then(|| answer(&site, list).to_string().into_bytes())
        };
        Uex::with(folder, Arc::default(), Box::new(fetch), Box::new(move || clock.lock().unwrap().now))
    }

    fn site() -> Arc<Mutex<Site>> {
        Arc::new(Mutex::new(Site { now: 1000, iron: 20.0, ..Site::default() }))
    }

    /// `CT_UEX_LISTS`: a file to write the lists in, to look at the page with them.
    #[test]
    #[ignore = "uses the network"]
    fn the_real_site_answers() {
        let folder = settings::test_folder();
        let uex = Uex::load(&folder, Arc::default());
        uex.enable(true).unwrap();
        uex.lists();
        uex.refresh();
        let (lists, due) = uex.lists();
        let count = |part: &str, list: &str| lists[part][list].as_array().map_or(0, Vec::len);
        println!("{} places, {} prices, {} of fuel, {} bytes", count("places", "places"), count("prices", "goods"), count("prices", "fuel"), lists.to_string().len());
        assert!(!due && count("places", "places") > 50 && count("prices", "goods") > 500 && count("prices", "fuel") > 10);
        if let Some(path) = std::env::var_os("CT_UEX_LISTS") {
            std::fs::write(path, lists.to_string()).unwrap();
        }
        std::fs::remove_dir_all(folder).unwrap();
    }

    /// As the route does.
    fn show(uex: &Uex) -> Value {
        if uex.lists().1 {
            uex.refresh();
        }
        uex.lists().0
    }

    #[test]
    fn nothing_is_asked_until_it_is_on() {
        let (folder, site) = (settings::test_folder(), site());
        let uex = uex(&folder, &site);
        assert_eq!(show(&uex), json!({"enabled": false}));
        assert!(site.lock().unwrap().calls.is_empty());
        uex.enable(true).unwrap();
        assert!(site.lock().unwrap().calls.is_empty(), "nor before something shows it");
        show(&uex);
        assert_eq!(site.lock().unwrap().calls.len(), 8);
        uex.enable(false).unwrap();
        assert_eq!(show(&uex), json!({"enabled": false}));
        assert_eq!(site.lock().unwrap().calls.len(), 8);
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn the_lists_are_made_small() {
        let (folder, site) = (settings::test_folder(), site());
        let uex = uex(&folder, &site);
        uex.enable(true).unwrap();
        let lists = show(&uex);
        let places = &lists["places"];
        assert_eq!(places["places"], json!([["Test Gateway", "Stanton", "Test Gateway", [8]], ["Test Harbor", "Stanton", "Hurston", [0, 4, 8]]]));
        assert_eq!((&places["illegal"], &places["refine"]), (&json!(["Bad Stuff"]), &json!([[1, "Iron (Ore)", -3.0]])));
        assert_eq!(places["ships"], json!([["Hauler", "Test Hauler", 46.0], ["Racer", "Test Racer", 0.0]]));
        assert_eq!((&places["rent"], &places["buy"]), (&json!([[1, "Hauler", 800.0]]), &json!([[0, "Hauler", 5000.0]])));
        assert_eq!(places.get("at"), None);
        assert_eq!(lists["prices"]["goods"], json!([[0, "Iron", 0.0, 40.0, 6, 30.0, 7, 950, null], [1, "Iron", 20.0, 40.0, 6, 0.0, 7, 900, null]]));
        assert_eq!(lists["prices"]["fuel"], json!([[0, "hydrogen", 3.0, 900], [1, "quantum", 7.0, 900]]));
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn what_a_shop_still_buys() {
        let room = |status: i64, most: f64, held: f64| {
            let mut row = price(1, "Iron", 0.0, 30.0, 900);
            row.as_object_mut().unwrap().extend(json!({"status_sell": status, "scu_sell": most, "scu_sell_stock": held}).as_object().unwrap().clone());
            serde_json::from_value::<Price>(row).unwrap().room()
        };
        assert_eq!(room(4, 1404.0, 802.0), Some(602.0));
        assert_eq!(room(7, 1050.0, 1050.0), Some(0.0));
        assert_eq!(room(1, 7.0, 1.0), None, "empty: it may be a big one");
        assert_eq!(room(3, 0.0, 90.0), None, "not known");
        assert_eq!(room(3, 19_045_700.0, 8_162_430.0), None, "a mistake");
    }

    #[test]
    fn prices_are_read_every_half_hour_at_most() {
        let (folder, site) = (settings::test_folder(), site());
        let first = uex(&folder, &site);
        first.enable(true).unwrap();
        show(&first);
        let calls = |after: i64| {
            let mut site = site.lock().unwrap();
            site.now += after;
            std::mem::take(&mut site.calls)
        };
        calls(PRICES_MAX_AGE - 1);
        show(&first);
        // The next start has them too.
        let next = uex(&folder, &site);
        assert_eq!(show(&next)["prices"]["goods"].as_array().unwrap().len(), 2);
        assert_eq!(calls(1), [""; 0]);
        site.lock().unwrap().iron = 25.0;
        assert_eq!(show(&next)["prices"]["goods"][1][2], 25.0);
        assert_eq!(calls(PLACES_MAX_AGE), ["commodities_prices_all", "fuel_prices_all"]);
        show(&next);
        assert_eq!(calls(0).len(), 8);
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn the_last_prices_stay_when_uex_does_not_answer() {
        let (folder, site) = (settings::test_folder(), site());
        let uex = uex(&folder, &site);
        uex.enable(true).unwrap();
        show(&uex);
        *site.lock().unwrap() = Site { now: 1000 + PLACES_MAX_AGE, offline: true, ..Site::default() };
        assert_eq!(show(&uex)["prices"]["goods"].as_array().unwrap().len(), 2);
        assert_eq!((&uex.state()["failed"], &uex.state()["reading"]), (&json!(true), &json!(false)));
        let asked = site.lock().unwrap().calls.len();
        show(&uex);
        assert_eq!(site.lock().unwrap().calls.len(), asked, "not again at once");
        let mut back = site.lock().unwrap();
        (back.now, back.offline, back.iron) = (back.now + RETRY_AFTER, false, 21.0);
        drop(back);
        assert_eq!(show(&uex)["prices"]["goods"][1][2], 21.0);
        assert_eq!(uex.state()["failed"], false);
        let _ = std::fs::remove_dir_all(folder);
    }

    #[test]
    fn turned_off_during_a_download_nothing_is_kept() {
        let (folder, site) = (settings::test_folder(), site());
        let uex = uex(&folder, &site);
        uex.enable(true).unwrap();
        assert!(uex.lists().1 && !uex.lists().1, "one download at a time");
        uex.enable(false).unwrap();
        uex.refresh();
        assert!(!uex.kept.exists());
        assert_eq!(uex.state()["reading"], false);
        let _ = std::fs::remove_dir_all(folder);
    }
}
