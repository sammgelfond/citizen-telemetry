//! Top-view ship pictures from FleetYards.net, downloaded once and kept on this PC.
//!
//! The game says a class name such as `DRAK_Marauder_200000304238`; FleetYards lists each model with an
//! `scIdentifier` such as `drak_marauder`. Only public, anonymous requests are sent: the list of models (about
//! once a week) and the picture of a ship the first time it is flown.

use std::{
    collections::HashMap,
    fs, io,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    extract::{Path as Segment, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, de::IgnoredAny};
use serde_json::{Value, json};
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

use crate::{
    cockpit::ship_key,
    packs,
    server::{Body, Failure, Shared, error},
    settings,
};

const MODELS_URL: &str = "https://api.fleetyards.net/v1/models?perPage=all";
const PICTURE_URLS: [&str; 2] = ["https://api.fleetyards.net/", "https://fleetyards.net/"];
const HOUR: f64 = 3600.0;
const LIST_MAX_AGE: f64 = 7.0 * 24.0 * HOUR;
/// A ship missing from a list older than this: a new one, maybe.
const LIST_MAX_AGE_UNKNOWN: f64 = 24.0 * HOUR;
/// A link that fails on a list older than this: FleetYards changed the picture.
const LIST_MAX_AGE_BROKEN: f64 = HOUR;
const RETRY_AFTER: f64 = 600.0;
const MAX_LIST_BYTES: u64 = 40 * 1024 * 1024;
const MAX_PICTURE_BYTES: u64 = 3 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(30);
const USER_AGENT: &str = "CitizenTelemetry";

type Fetch = Box<dyn Fn(&str, u64) -> Option<Vec<u8>> + Send + Sync>;
type Clock = Box<dyn Fn() -> f64 + Send + Sync>;

#[derive(Default)]
struct Known {
    enabled: bool,
    /// When the cache was last cleared: pages add it to a picture's address, so the browser's own copy of an
    /// old picture is not used.
    cleared: i64,
    /// The picture's address of each model, and when the list was read.
    models: HashMap<String, String>,
    listed: f64,
    /// "" (the list) or a model: when it last failed.
    failed: HashMap<String, f64>,
}

pub struct ShipImages {
    folder: PathBuf,
    known: Mutex<Known>,
    /// Held during a download: one at a time.
    downloading: Mutex<()>,
    fetch: Fetch,
    clock: Clock,
}

fn download(agent: &str, url: &str, max: u64) -> Option<Vec<u8>> {
    // Windows' own TLS and certificates.
    let tls = TlsConfig::builder().provider(TlsProvider::NativeTls).root_certs(RootCerts::PlatformVerifier).build();
    let config = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).user_agent(agent).https_only(true).tls_config(tls);
    let mut answer = config.build().new_agent().get(url).call().ok()?;
    answer.body_mut().with_config().limit(max).read_to_vec().ok()
}

/// What is read of FleetYards' list: it is 12 MB, so the rest is never kept in memory.
#[derive(Deserialize)]
struct List {
    items: Vec<Item>,
}

/// One odd model must not hide the others.
#[derive(Deserialize)]
#[serde(untagged)]
enum Item {
    Model(Model),
    Other(IgnoredAny),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Model {
    sc_identifier: Option<String>,
    media: Option<Media>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Media {
    top_view: Option<TopView>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TopView {
    small_url: Option<String>,
    url: Option<String>,
}

/// {model: its small top view} for every model that has one.
fn models(list: &[u8]) -> HashMap<String, String> {
    let items = serde_json::from_slice::<List>(list).map(|list| list.items).unwrap_or_default();
    let model = |item: Item| {
        let Item::Model(item) = item else { return None };
        let top = item.media?.top_view?;
        known_model(&item.sc_identifier?.to_lowercase(), &top.small_url.or(top.url)?)
    };
    items.into_iter().filter_map(model).collect()
}

/// A model as it may be kept: its name is a file's, and its picture comes from FleetYards only.
fn known_model(name: &str, url: &str) -> Option<(String, String)> {
    let plain = |byte: u8| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_';
    let name_fits = (1..=80).contains(&name.len()) && name.bytes().all(plain);
    (name_fits && PICTURE_URLS.iter().any(|start| url.starts_with(start))).then(|| (name.into(), url.into()))
}

/// The model with that name, else its "_pu" twin (FleetYards names some ships after the game's "_PU" entity),
/// else the longest one the name starts with (variants, editions).
fn match_model(key: &str, models: &HashMap<String, String>) -> Option<String> {
    let twin = format!("{key}_pu");
    if let Some((name, _)) = models.get_key_value(key).or_else(|| models.get_key_value(&twin)) {
        return Some(name.clone());
    }
    let starts = |name: &&String| key.strip_prefix(name.as_str()).is_some_and(|rest| rest.starts_with('_'));
    models.keys().filter(starts).max_by_key(|name| name.len()).cloned()
}

impl ShipImages {
    pub fn new(settings_folder: &std::path::Path) -> Self {
        let now = || SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64();
        Self::with(settings_folder.join("ship-images"), Box::new(|url, max| download(USER_AGENT, url, max)), Box::new(now))
    }

    fn with(folder: PathBuf, fetch: Fetch, clock: Clock) -> Self {
        let read = |name: &str| settings::read(&folder.join(name)).ok().flatten().unwrap_or_default();
        let (choices, list) = (read("settings.json"), read("index.json"));
        let kept = list["models"].as_object().into_iter().flatten();
        let known = Known {
            enabled: choices["enabled"] != false,
            cleared: choices["cleared"].as_i64().unwrap_or(0).max(0),
            models: kept.filter_map(|(name, url)| known_model(name, url.as_str()?)).collect(),
            listed: list["fetched"].as_f64().unwrap_or(0.0),
            failed: HashMap::new(),
        };
        Self { folder, known: Mutex::new(known), downloading: Mutex::new(()), fetch, clock }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For the state: (on, when the cache was cleared).
    pub fn status(&self) -> (bool, i64) {
        let known = self.known();
        (known.enabled, known.cleared)
    }

    fn save_choices(&self, known: &Known) -> io::Result<()> {
        let mut choices = json!({"enabled": known.enabled});
        if known.cleared > 0 {
            choices["cleared"] = known.cleared.into();
        }
        settings::write(&self.folder.join("settings.json"), &choices)
    }

    fn set_enabled(&self, enabled: bool) -> io::Result<()> {
        let mut known = self.known();
        known.enabled = enabled;
        self.save_choices(&known)
    }

    /// What CLEAR CACHE removes: the list of models and the pictures.
    fn kept_files(&self) -> Vec<(PathBuf, u64)> {
        let pictures = fs::read_dir(self.folder.join("images")).into_iter().flatten().flatten().map(|entry| entry.path());
        let pictures = pictures.filter(|path| path.extension().is_some_and(|kind| kind == "img" || kind == "tmp"));
        let files = pictures.chain([self.folder.join("index.json")]);
        files.filter_map(|path| Some((fs::metadata(&path).ok().filter(fs::Metadata::is_file)?.len(), path))).map(|(size, path)| (path, size)).collect()
    }

    fn cache(&self) -> Value {
        let files = self.kept_files();
        let pictures = files.iter().filter(|(path, _)| path.extension().is_some_and(|kind| kind == "img"));
        json!({"images": pictures.count(), "bytes": files.iter().map(|(_, size)| size).sum::<u64>()})
    }

    /// Forget the list and every picture: they come back on their own when needed. Returns what was freed.
    fn clear(&self) -> io::Result<Value> {
        let _downloading = self.downloading.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let freed = self.cache();
        for (path, _) in self.kept_files() {
            fs::remove_file(path)?;
        }
        let mut known = self.known();
        let cleared = ((self.clock)() as i64).max(known.cleared + 1);
        *known = Known { enabled: known.enabled, cleared, ..Known::default() };
        self.save_choices(&known)?;
        Ok(freed)
    }

    fn recently_failed(&self, what: &str) -> bool {
        self.known().failed.get(what).is_some_and(|at| (self.clock)() - at < RETRY_AFTER)
    }

    fn fail(&self, what: &str) {
        let now = (self.clock)();
        self.known().failed.insert(what.into(), now);
    }

    fn list_age(&self) -> f64 {
        (self.clock)() - self.known().listed
    }

    /// Read the list again; the old one stays when it cannot be.
    fn refresh_list(&self) {
        let just_read = !self.known().models.is_empty() && self.list_age() < 60.0;
        if just_read || self.recently_failed("") {
            return;
        }
        let list = (self.fetch)(MODELS_URL, MAX_LIST_BYTES);
        let models = list.as_deref().map(models).unwrap_or_default();
        if models.is_empty() {
            return self.fail("");
        }
        let listed = (self.clock)();
        // Not kept: read again next time.
        let _ = settings::write(&self.folder.join("index.json"), &json!({"fetched": listed, "models": models}));
        let mut known = self.known();
        (known.models, known.listed) = (models, listed);
        known.failed.remove("");
    }

    fn model(&self, class: &str) -> Option<String> {
        let key = ship_key(class)?;
        let age = self.list_age();
        if self.known().models.is_empty() || age > LIST_MAX_AGE {
            self.refresh_list();
        }
        let find = || match_model(&key, &self.known().models);
        find().or_else(|| {
            if age > LIST_MAX_AGE_UNKNOWN {
                self.refresh_list();
            }
            find()
        })
    }

    /// The ship's picture and its type, if there is one to show. Waits for the network: not on the server's
    /// own threads.
    fn picture(&self, class: &str) -> Option<(Vec<u8>, &'static str)> {
        if !self.known().enabled {
            return None;
        }
        let picture = |data: Vec<u8>| packs::kind(&data).map(|(_, kind)| (data, kind));
        let path = |model: &str| self.folder.join("images").join(format!("{model}.img"));
        let kept = |model: &str| fs::read(path(model)).ok().and_then(picture);
        let known_already = ship_key(class).and_then(|key| match_model(&key, &self.known().models));
        if let Some(found) = known_already.filter(|_| self.list_age() <= LIST_MAX_AGE).and_then(|model| kept(&model)) {
            return Some(found);
        }
        let _downloading = self.downloading.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let model = self.model(class)?;
        if let Some(found) = kept(&model) {
            return Some(found);
        }
        if self.recently_failed(&model) {
            return None;
        }
        let url = || self.known().models.get(&model).cloned();
        let first = url()?;
        let mut data = (self.fetch)(&first, MAX_PICTURE_BYTES);
        if data.is_none() && self.list_age() > LIST_MAX_AGE_BROKEN {
            // The link may be an old one: try the current list's, once.
            self.refresh_list();
            data = url().filter(|url| *url != first).and_then(|url| (self.fetch)(&url, MAX_PICTURE_BYTES));
        }
        let Some((data, kind)) = data.and_then(picture) else {
            self.fail(&model);
            return None;
        };
        let _ = settings::write_bytes(&path(&model), &data); // shown all the same when it is not kept
        Some((data, kind))
    }
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/ship-image/{name}", get(get_picture))
        .route("/api/ship-images", post(set_enabled))
        .route("/api/ship-images/cache", get(get_cache))
        .route("/api/ship-images/cache/clear", post(clear_cache))
}

pub async fn get_picture(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    match tokio::task::spawn_blocking(move || app.ship_images.picture(&name)).await.ok().flatten() {
        Some((data, kind)) => ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "private, max-age=86400")], data).into_response(),
        None => error(StatusCode::NOT_FOUND, "No image for this ship."),
    }
}

async fn set_enabled(State(app): State<Shared>, Body(body): Body) -> Result<Json<Value>, Failure> {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    app.ship_images.set_enabled(enabled).map_err(|problem| Failure::broken("Could not save the setting", problem))?;
    app.update(|_| ());
    Ok(Json(json!({"enabled": enabled})))
}

async fn get_cache(State(app): State<Shared>) -> Json<Value> {
    Json(app.ship_images.cache())
}

async fn clear_cache(State(app): State<Shared>) -> Result<Json<Value>, Failure> {
    let cleaner = app.clone();
    let cleared = tokio::task::spawn_blocking(move || cleaner.ship_images.clear()).await;
    let freed = cleared.map_err(io::Error::other).flatten().map_err(|problem| Failure::broken("Could not clear the cache", problem))?;
    app.update(|_| ());
    let mut answer = app.ship_images.cache();
    answer["freed"] = freed;
    Ok(Json(answer))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;

    const WEBP: &[u8] = b"RIFF\x10\0\0\0WEBPVP8X\0\0\0\0";
    const MARAUDER: &str = "https://api.fleetyards.net/files/marauder.webp";

    /// A made-up FleetYards.
    struct Site {
        now: f64,
        calls: Vec<String>,
        offline: bool,
        marauder: String,
        picture: &'static [u8],
    }

    fn list(marauder: &str) -> Value {
        let model = |name: &str, url: &str| json!({"scIdentifier": name, "media": {"topView": {"smallUrl": url}}});
        json!({"items": [
            model("DRAK_Marauder", marauder),
            model("aegs_idris_m_pu", "https://api.fleetyards.net/files/idris.webp"),
            model("aegs_vanguard", "https://fleetyards.net/files/vanguard.webp"),
            model("aegs_vanguard_sentinel", "https://fleetyards.net/files/sentinel.webp"),
            model("evil", "https://elsewhere.example/x.webp"),
            model("../evil", MARAUDER),
            {"scIdentifier": "no_picture", "media": {}},
            {"scIdentifier": 3, "media": []},
        ]})
    }

    fn fake() -> (PathBuf, Arc<Mutex<Site>>) {
        let site = Site { now: 1e6, calls: Vec::new(), offline: false, marauder: MARAUDER.into(), picture: WEBP };
        (settings::test_folder(), Arc::new(Mutex::new(site)))
    }

    fn images(folder: &std::path::Path, site: &Arc<Mutex<Site>>) -> ShipImages {
        let (fetched, clock) = (site.clone(), site.clone());
        let fetch = move |url: &str, _: u64| {
            let mut site = fetched.lock().unwrap();
            site.calls.push(url.into());
            let old_link = url.contains("marauder") && url != site.marauder;
            match url {
                _ if site.offline || old_link => None,
                MODELS_URL => Some(list(&site.marauder).to_string().into_bytes()),
                _ => Some(site.picture.to_vec()),
            }
        };
        ShipImages::with(folder.into(), Box::new(fetch), Box::new(move || clock.lock().unwrap().now))
    }

    fn calls(site: &Arc<Mutex<Site>>) -> Vec<String> {
        std::mem::take(&mut site.lock().unwrap().calls)
    }

    #[test]
    fn class_names_lead_to_models() {
        let models = models(list(MARAUDER).to_string().as_bytes());
        assert_eq!(models.len(), 4);
        for (class, model) in [
            ("drak_marauder", Some("drak_marauder")),
            ("aegs_vanguard_sentinel", Some("aegs_vanguard_sentinel")),
            ("aegs_vanguard_sentinel_x", Some("aegs_vanguard_sentinel")),
            ("aegs_vanguard_warden", Some("aegs_vanguard")),
            ("aegs_vanguards", None),
            ("aegs_idris_m", Some("aegs_idris_m_pu")),
            ("aegs_idris_m_pu_ai", Some("aegs_idris_m_pu")),
            ("misc_prospector", None),
        ] {
            assert_eq!(match_model(class, &models).as_deref(), model, "{class}");
        }
    }

    #[test]
    fn downloaded_once_then_kept() {
        let (folder, site) = fake();
        let first = images(&folder, &site);
        assert_eq!(first.picture("DRAK_Marauder_42"), Some((WEBP.to_vec(), "image/webp")));
        assert!(first.picture("DRAK_Marauder_43").is_some());
        assert!(images(&folder, &site).picture("DRAK_Marauder_42").is_some(), "a new run");
        assert_eq!(calls(&site), [MODELS_URL, MARAUDER]);
        assert_eq!(first.picture("../../etc"), None);

        first.set_enabled(false).unwrap();
        assert_eq!(first.picture("DRAK_Marauder_42"), None);
        assert!(!images(&folder, &site).status().0);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn failures_wait_before_another_try() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        site.lock().unwrap().offline = true;
        assert!(images.picture("DRAK_Marauder_42").is_none() && images.picture("DRAK_Marauder_42").is_none());
        assert_eq!(calls(&site), [MODELS_URL]);
        site.lock().unwrap().offline = false;
        site.lock().unwrap().picture = b"<html>";
        site.lock().unwrap().now += RETRY_AFTER + 1.0;
        assert!(images.picture("DRAK_Marauder_42").is_none());
        assert_eq!(images.cache()["images"], 0);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_link_that_changed_is_looked_for_in_the_list_again() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        assert!(images.picture("AEGS_Idris_M_7").is_some());
        let new = format!("{MARAUDER}?marauder");
        site.lock().unwrap().marauder.clone_from(&new);
        calls(&site);
        assert!(images.picture("DRAK_Marauder_42").is_none(), "not on a list just read");
        assert_eq!(calls(&site), [MARAUDER]);
        site.lock().unwrap().now += LIST_MAX_AGE_BROKEN + 1.0;
        assert!(images.picture("DRAK_Marauder_42").is_some());
        assert_eq!(calls(&site), [MARAUDER, MODELS_URL, &new]);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn clearing_forgets_the_pictures_not_the_setting() {
        let (folder, site) = fake();
        let first = images(&folder, &site);
        first.picture("DRAK_Marauder_42");
        let cache = first.cache();
        assert!(cache["images"] == 1 && cache["bytes"].as_u64() > Some(WEBP.len() as u64));
        assert_eq!(first.clear().unwrap(), cache);
        assert_eq!(first.cache(), json!({"images": 0, "bytes": 0}));
        assert_eq!(images(&folder, &site).status(), (true, 1_000_000));
        first.clear().unwrap();
        assert_eq!(first.status(), (true, 1_000_001), "another time, even in the same second");
        calls(&site);
        assert!(first.picture("DRAK_Marauder_42").is_some());
        assert_eq!(calls(&site), [MODELS_URL, MARAUDER]);
        fs::remove_dir_all(folder).unwrap();
    }

    /// By hand only, it uses the network: cargo test the_real_site -- --ignored
    #[test]
    #[ignore = "uses the network"]
    fn the_real_site_answers() {
        let list = download("Mozilla/5.0", MODELS_URL, MAX_LIST_BYTES).expect("the list of models");
        let models = models(&list);
        let picture = download("Mozilla/5.0", &models["drak_cutlass_black"], MAX_PICTURE_BYTES).expect("a picture");
        println!("{} bytes, {} models, a {:?} of {} bytes", list.len(), models.len(), packs::kind(&picture), picture.len());
        assert!(models.len() > 100 && packs::kind(&picture).is_some());
    }
}
