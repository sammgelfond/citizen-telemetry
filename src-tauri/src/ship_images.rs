//! Ship pictures from FleetYards.net, downloaded once and kept on this PC: the top view of a ship flown, the photo of
//! a ship looked at in TRADE or behind a dashboard, and its shape in 3D for a dashboard's hologram.
//!
//! The game says a class name such as `DRAK_Marauder_200000304238`; FleetYards lists each model with an
//! `scIdentifier` such as `drak_marauder`. Only public, anonymous requests are sent: the list of models (about
//! once a week) and the picture of a ship the first time it is shown.
//!
//! A shape is too heavy as it comes: the page makes it light, once (`web/src/ships3d`), and only that is kept.

use std::{
    collections::HashMap,
    fs, io,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path as Segment, Query, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, de::IgnoredAny};
use serde_json::{Value, json};

use crate::{
    cockpit::ship_key,
    http_get, packs,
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
/// FleetYards' heaviest is 13 MB.
const MAX_MODEL_BYTES: u64 = 40 * 1024 * 1024;
/// A light shape: a few numbers, then its points and its triangles (`web/src/ships3d/shape.ts` writes it).
const SHAPE_HEAD: usize = 32;
const SHAPE_VERSION: u32 = 1;
const MAX_SHAPE_POINTS: usize = 500_000;
const MAX_SHAPE_CORNERS: usize = 600_000;
const MAX_SHAPE_BYTES: usize = SHAPE_HEAD + MAX_SHAPE_POINTS * 12 + MAX_SHAPE_CORNERS * 4;
const TIMEOUT: Duration = Duration::from_secs(30);

type Fetch = Box<dyn Fn(&str, u64) -> Option<Vec<u8>> + Send + Sync>;
type Clock = Box<dyn Fn() -> f64 + Send + Sync>;

#[derive(Default)]
struct Known {
    enabled: bool,
    /// When the cache was last cleared: pages add it to a picture's address, so the browser's own copy of an
    /// old picture is not used.
    cleared: i64,
    links: Links,
    /// When the list was read.
    listed: f64,
    /// "" (the list) or a picture's file: when it last failed.
    failed: HashMap<String, f64>,
}

/// The addresses of FleetYards' files, by the ship's class in the game ("drak_cutlass_black").
#[derive(Default)]
struct Links {
    /// Top views.
    models: HashMap<String, String>,
    /// Small photos, by the ship's name in small letters: "cutlass_black".
    photos: HashMap<String, String>,
    /// The same photos, large.
    posters: HashMap<String, String>,
    /// Models in 3D, flying and on their landing gear.
    shapes: HashMap<String, String>,
    landed: HashMap<String, String>,
}

impl Links {
    /// The list, as it is kept; those of a file from elsewhere are left out.
    fn read(list: &Value) -> Self {
        let kept = |what: &str| -> HashMap<String, String> {
            let kept = list[what].as_object().into_iter().flatten();
            kept.filter_map(|(name, url)| known_model(name, url.as_str()?)).collect()
        };
        Self { models: kept("models"), photos: kept("photos"), posters: kept("posters"), shapes: kept("shapes"), landed: kept("landed") }
    }

    fn write(&self, listed: f64) -> Value {
        let Self { models, photos, posters, shapes, landed } = self;
        json!({"fetched": listed, "models": models, "photos": photos, "posters": posters, "shapes": shapes, "landed": landed})
    }
}

pub struct ShipImages {
    folder: PathBuf,
    known: Mutex<Known>,
    /// Held during a download: one at a time.
    downloading: Mutex<()>,
    /// The shape a phone asked for that no page has made yet (class, on its landing gear): the PC's page makes it.
    wished: Mutex<Option<(String, bool)>>,
    fetch: Fetch,
    clock: Clock,
}

fn download(url: &str, max: u64) -> Option<Vec<u8>> {
    let mut data = Vec::new();
    http_get::get(url, TIMEOUT, max, &mut data).ok().map(|()| data)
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
    name: Option<String>,
    sc_identifier: Option<String>,
    media: Option<Media>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Media {
    top_view: Option<Picture>,
    store_image: Option<Picture>,
    holo_lite: Option<Picture>,
    landed_holo_lite: Option<Picture>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Picture {
    small_url: Option<String>,
    large_url: Option<String>,
    url: Option<String>,
}

/// What every model has of its own.
fn models(list: &[u8]) -> Links {
    let items = serde_json::from_slice::<List>(list).map(|list| list.items).unwrap_or_default();
    let mut links = Links::default();
    for item in items {
        let Item::Model(Model { name, sc_identifier, media: Some(media) }) = item else { continue };
        let class = sc_identifier.map(|name| name.to_lowercase());
        let name = name.map(|name| words(&name).join("_"));
        let known = |name: &Option<String>, url: Option<String>| known_model(name.as_deref()?, &url?);
        let small = |picture: Option<Picture>| picture.and_then(|picture| picture.small_url.or(picture.url));
        links.posters.extend(known(&class, media.store_image.as_ref().and_then(|photo| photo.large_url.clone())));
        links.photos.extend(known(&name, small(media.store_image)));
        links.models.extend(known(&class, small(media.top_view)));
        links.shapes.extend(known(&class, media.holo_lite.and_then(|model| model.url)));
        links.landed.extend(known(&class, media.landed_holo_lite.and_then(|model| model.url)));
    }
    links
}

fn words(name: &str) -> Vec<String> {
    name.to_lowercase().split(|letter: char| !letter.is_ascii_alphanumeric()).filter(|word| !word.is_empty()).map(Into::into).collect()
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

/// The ship with that name, else the one with the most of its words: UEX's "C2 Hercules Starlifter" is FleetYards'
/// "C2 Hercules".
fn match_name(name: &str, photos: &HashMap<String, String>) -> Option<String> {
    let wanted = words(name);
    let same = photos.keys().find(|known| known.replace('_', "") == wanted.concat());
    let inside = |known: &&String| known.split('_').all(|word| wanted.iter().any(|one| one == word));
    same.or_else(|| photos.keys().filter(inside).max_by_key(|known| (known.split('_').count(), known.len(), *known))).cloned()
}

/// What a page asks for.
enum Wanted<'a> {
    /// The top view of a class the game names.
    Top(&'a str),
    /// The small photo of a ship, by its name.
    Photo(&'a str),
    /// The large photo of a class the game names.
    Poster(&'a str),
    /// The shape of a class the game names, flying or on its landing gear.
    Shape(&'a str, bool),
}

impl Wanted<'_> {
    fn makes_sense(&self) -> bool {
        match self {
            Self::Top(class) | Self::Poster(class) | Self::Shape(class, _) => ship_key(class).is_some(),
            Self::Photo(name) => name.len() <= 80 && !words(name).is_empty(),
        }
    }

    /// (the name of its file, its address)
    fn find(&self, Links { models, photos, posters, shapes, landed }: &Links) -> Option<(String, String)> {
        // No model has a "-" in its name.
        let of = |class: &str, links: &HashMap<String, String>, file: fn(&str) -> String| {
            let model = match_model(&ship_key(class)?, links)?;
            Some((file(&model), links[&model].clone()))
        };
        match self {
            Self::Top(class) => of(class, models, str::to_owned),
            Self::Photo(name) => match_name(name, photos).map(|ship| (format!("photo-{ship}"), photos[&ship].clone())),
            Self::Poster(class) => of(class, posters, |model| format!("poster-{model}")),
            Self::Shape(class, false) => of(class, shapes, str::to_owned),
            Self::Shape(class, true) => of(class, landed, |model| format!("{model}-landed")),
        }
    }
}

impl ShipImages {
    pub fn new(settings_folder: &std::path::Path) -> Self {
        let now = || SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs_f64();
        Self::with(settings_folder.join("ship-images"), Box::new(download), Box::new(now))
    }

    fn with(folder: PathBuf, fetch: Fetch, clock: Clock) -> Self {
        let read = |name: &str| settings::read(&folder.join(name)).ok().flatten().unwrap_or_default();
        let (choices, list) = (read("settings.json"), read("index.json"));
        let known = Known {
            enabled: choices["enabled"] != false,
            cleared: choices["cleared"].as_i64().unwrap_or(0).max(0),
            links: Links::read(&list),
            // A list kept by 2.10.0 or older has no shapes: read again.
            listed: list["fetched"].as_f64().filter(|_| list["shapes"].is_object()).unwrap_or(0.0),
            failed: HashMap::new(),
        };
        Self { folder, known: Mutex::new(known), downloading: Mutex::new(()), wished: Mutex::new(None), fetch, clock }
    }

    fn known(&self) -> MutexGuard<'_, Known> {
        self.known.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// For the state: (on, when the cache was cleared).
    pub fn status(&self) -> (bool, i64) {
        let known = self.known();
        (known.enabled, known.cleared)
    }

    /// For the state: the shape a phone waits for.
    pub fn wished(&self) -> Value {
        let wished = self.wished.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        wished.as_ref().map_or(Value::Null, |(class, down)| json!({"ship": class, "down": down}))
    }

    /// True when it is another one than before.
    fn wish(&self, class: &str, down: bool) -> bool {
        if !self.known().enabled || !Wanted::Shape(class, down).makes_sense() {
            return false;
        }
        let new = Some((class.to_owned(), down));
        let mut wished = self.wished.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        std::mem::replace(&mut *wished, new.clone()) != new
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

    /// What CLEAR CACHE removes: the list of models, the pictures and the shapes.
    fn kept_files(&self) -> Vec<(PathBuf, u64)> {
        let inside = |folder: &str| fs::read_dir(self.folder.join(folder)).into_iter().flatten().flatten().map(|entry| entry.path());
        let pictures = inside("images").chain(inside("shapes"));
        let pictures = pictures.filter(|path| path.extension().is_some_and(|kind| kind == "img" || kind == "shape" || kind == "tmp"));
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
        let just_read = !self.known().links.models.is_empty() && self.list_age() < 60.0;
        if just_read || self.recently_failed("") {
            return;
        }
        let list = (self.fetch)(MODELS_URL, MAX_LIST_BYTES);
        let links = list.as_deref().map(models).unwrap_or_default();
        if links.models.is_empty() {
            return self.fail("");
        }
        let listed = (self.clock)();
        // Not kept: read again next time.
        let _ = settings::write(&self.folder.join("index.json"), &links.write(listed));
        let mut known = self.known();
        (known.links, known.listed) = (links, listed);
        known.failed.remove("");
    }

    /// Looks in the list, read again when it is old.
    fn look_for(&self, wanted: &Wanted) -> Option<(String, String)> {
        let age = self.list_age();
        if self.known().links.models.is_empty() || age > LIST_MAX_AGE {
            self.refresh_list();
        }
        let find = || wanted.find(&self.known().links);
        find().or_else(|| {
            if age > LIST_MAX_AGE_UNKNOWN {
                self.refresh_list();
            }
            find()
        })
    }

    /// The ship's picture and its type, if there is one to show. Waits for the network: not on the server's
    /// own threads.
    fn picture(&self, wanted: &Wanted) -> Option<(Vec<u8>, &'static str)> {
        if !self.known().enabled || !wanted.makes_sense() {
            return None;
        }
        let picture = |data: Vec<u8>| packs::kind(&data).map(|(_, kind)| (data, kind));
        let path = |file: &str| self.folder.join("images").join(format!("{file}.img"));
        let kept = |file: &str| fs::read(path(file)).ok().and_then(picture);
        let known_already = wanted.find(&self.known().links);
        if let Some(found) = known_already.filter(|_| self.list_age() <= LIST_MAX_AGE).and_then(|(file, _)| kept(&file)) {
            return Some(found);
        }
        let _downloading = self.downloading.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let (file, first) = self.look_for(wanted)?;
        if let Some(found) = kept(&file) {
            return Some(found);
        }
        if self.recently_failed(&file) {
            return None;
        }
        let Some((data, kind)) = self.fetch_file(wanted, &file, &first, MAX_PICTURE_BYTES).and_then(picture) else {
            self.fail(&file);
            return None;
        };
        let _ = settings::write_bytes(&path(&file), &data); // shown all the same when it is not kept
        Some((data, kind))
    }

    /// The file at that address; the link may be an old one: the current list's is then tried, once.
    fn fetch_file(&self, wanted: &Wanted, file: &str, first: &str, max: u64) -> Option<Vec<u8>> {
        let data = (self.fetch)(first, max);
        if data.is_some() || self.list_age() <= LIST_MAX_AGE_BROKEN {
            return data;
        }
        self.refresh_list();
        let now = wanted.find(&self.known().links).filter(|(name, url)| name == file && url != first);
        now.and_then(|(_, url)| (self.fetch)(&url, max))
    }

    fn shape_path(&self, file: &str) -> PathBuf {
        self.folder.join("shapes").join(format!("{file}.shape"))
    }

    /// The light shape of a ship, once a page has made it. Never waits for the network.
    fn shape(&self, class: &str, down: bool) -> Option<Vec<u8>> {
        let wanted = Wanted::Shape(class, down);
        let known = self.known();
        let (file, _) = Some(&known).filter(|known| known.enabled && wanted.makes_sense()).and_then(|known| wanted.find(&known.links))?;
        drop(known);
        fs::read(self.shape_path(&file)).ok().filter(|shape| is_shape(shape))
    }

    /// The model as FleetYards has it, for a page to make its light shape. Waits for the network.
    fn model(&self, class: &str, down: bool) -> Option<Vec<u8>> {
        let wanted = Wanted::Shape(class, down);
        if !self.known().enabled || !wanted.makes_sense() {
            return None;
        }
        let _downloading = self.downloading.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        let (file, first) = self.look_for(&wanted)?;
        let what = format!("{file}.shape");
        if self.recently_failed(&what) {
            return None;
        }
        let model = self.fetch_file(&wanted, &file, &first, MAX_MODEL_BYTES).filter(|data| data.starts_with(b"glTF"));
        if model.is_none() {
            self.fail(&what);
        }
        model
    }

    fn keep_shape(&self, class: &str, down: bool, shape: &[u8]) -> Result<(), Failure> {
        let wanted = Wanted::Shape(class, down);
        if !wanted.makes_sense() || !is_shape(shape) {
            return Err("This ship's shape is not valid.".into());
        }
        let file = wanted.find(&self.known().links).map(|(file, _)| file);
        let file = file.ok_or_else(|| Failure(StatusCode::NOT_FOUND, "No model for this ship.".into()))?;
        settings::write_bytes(&self.shape_path(&file), shape).map_err(|problem| Failure::broken("Could not keep the ship's shape", problem))?;
        let mut wished = self.wished.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        wished.take_if(|(wished, on_gear)| wished == class && *on_gear == down);
        Ok(())
    }
}

/// As `web/src/ships3d/shape.ts` writes it: every length it announces is there, no triangle leaves its points.
fn is_shape(data: &[u8]) -> bool {
    let word = |at: usize| data.get(at..at + 4).map_or(0, |bytes| u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]));
    let (points, corners, wide) = (word(0) as usize, word(4) as usize, word(8) as usize);
    let sizes_fit = (3..=MAX_SHAPE_POINTS).contains(&points) && (3..=MAX_SHAPE_CORNERS).contains(&corners) && corners.is_multiple_of(3);
    if !sizes_fit || !matches!(wide, 2 | 4) || word(28) != SHAPE_VERSION || data.len() != SHAPE_HEAD + points * 12 + corners * wide {
        return false;
    }
    let corner = |bytes: &[u8]| bytes.iter().rev().fold(0, |sum, byte| (sum << 8) | usize::from(*byte));
    data[SHAPE_HEAD + points * 12..].chunks_exact(wide).all(|bytes| corner(bytes) < points)
}

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/ship-image/{name}", get(get_picture))
        .route("/api/ship-photo/{name}", get(get_photo))
        .route("/api/ship-poster/{class}", get(get_poster))
        .route("/api/ship-shape/{class}", get(get_shape).post(keep_shape).layer(DefaultBodyLimit::max(MAX_SHAPE_BYTES)))
        .route("/api/ship-model/{class}", get(get_model))
        .route("/api/ship-images", post(set_enabled))
        .route("/api/ship-images/cache", get(get_cache))
        .route("/api/ship-images/cache/clear", post(clear_cache))
}

pub async fn get_picture(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    answer(tokio::task::spawn_blocking(move || app.ship_images.picture(&Wanted::Top(&name))).await.ok().flatten())
}

pub async fn get_photo(State(app): State<Shared>, Segment(name): Segment<String>) -> Response {
    answer(tokio::task::spawn_blocking(move || app.ship_images.picture(&Wanted::Photo(&name))).await.ok().flatten())
}

/// The same photo, large, for a whole page.
pub async fn get_poster(State(app): State<Shared>, Segment(class): Segment<String>) -> Response {
    answer(tokio::task::spawn_blocking(move || app.ship_images.picture(&Wanted::Poster(&class))).await.ok().flatten())
}

#[derive(Deserialize)]
pub struct Stance {
    /// "down": on its landing gear.
    gear: Option<String>,
}

impl Stance {
    fn down(&self) -> bool {
        self.gear.as_deref() == Some("down")
    }
}

fn answer_bytes(data: Option<Vec<u8>>, keep: &'static str) -> Response {
    match data {
        Some(data) => ([(header::CONTENT_TYPE, "application/octet-stream"), (header::CACHE_CONTROL, keep)], data).into_response(),
        None => error(StatusCode::NOT_FOUND, "No model for this ship."),
    }
}

async fn get_shape(State(app): State<Shared>, Segment(class): Segment<String>, Query(stance): Query<Stance>) -> Response {
    answer_bytes(tokio::task::spawn_blocking(move || app.ship_images.shape(&class, stance.down())).await.ok().flatten(), "private, max-age=86400")
}

/// A phone cannot make it: when nobody has yet, the PC's page is asked to.
pub async fn get_shape_for_phone(State(app): State<Shared>, Segment(class): Segment<String>, Query(stance): Query<Stance>) -> Response {
    let answer = get_shape(State(app.clone()), Segment(class.clone()), Query(Stance { gear: stance.gear.clone() })).await;
    if answer.status() == StatusCode::NOT_FOUND && app.ship_images.wish(&class, stance.down()) {
        app.update(|_| ());
    }
    answer
}

async fn get_model(State(app): State<Shared>, Segment(class): Segment<String>, Query(stance): Query<Stance>) -> Response {
    answer_bytes(tokio::task::spawn_blocking(move || app.ship_images.model(&class, stance.down())).await.ok().flatten(), "no-store")
}

async fn keep_shape(
    State(app): State<Shared>,
    Segment(class): Segment<String>,
    Query(stance): Query<Stance>,
    shape: Bytes,
) -> Result<Json<Value>, Failure> {
    app.ship_images.keep_shape(&class, stance.down(), &shape)?;
    Ok(Json(json!({"kept": true})))
}

fn answer(picture: Option<(Vec<u8>, &'static str)>) -> Response {
    match picture {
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

    const HERCULES: &str = "https://api.fleetyards.net/files/hercules.webp";
    const LARGE: &str = "https://api.fleetyards.net/files/hercules-large.webp";
    const MODEL: &str = "https://api.fleetyards.net/files/hercules.glb";
    const LANDED: &str = "https://api.fleetyards.net/files/hercules-landed.glb";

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
            {"name": "C2 Hercules", "scIdentifier": "crus_starlifter_c2", "media": {
                "storeImage": {"smallUrl": HERCULES, "largeUrl": LARGE}, "holoLite": {"url": MODEL}, "landedHoloLite": {"url": LANDED}}},
            {"name": "Elsewhere", "media": {"storeImage": {"url": "https://elsewhere.example/x.webp"}}},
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
                MODEL => Some(b"glTF and the rest".to_vec()),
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
        let Links { models, photos, posters, shapes, landed } = models(list(MARAUDER).to_string().as_bytes());
        assert_eq!([models.len(), photos.len(), posters.len(), shapes.len(), landed.len()], [4, 1, 1, 1, 1]);
        for (name, ship) in [("C2 Hercules", true), ("C2 Hercules Starlifter", true), ("c2-hercules", true), ("Hercules", false), ("A2 Hercules Starlifter", false)] {
            assert_eq!(match_name(name, &photos).as_deref(), ship.then_some("c2_hercules"), "{name}");
        }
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
        assert_eq!(first.picture(&Wanted::Top("DRAK_Marauder_42")), Some((WEBP.to_vec(), "image/webp")));
        assert!(first.picture(&Wanted::Top("DRAK_Marauder_43")).is_some());
        assert!(images(&folder, &site).picture(&Wanted::Top("DRAK_Marauder_42")).is_some(), "a new run");
        assert_eq!(calls(&site), [MODELS_URL, MARAUDER]);
        assert_eq!(first.picture(&Wanted::Top("../../etc")), None);

        first.set_enabled(false).unwrap();
        assert_eq!(first.picture(&Wanted::Top("DRAK_Marauder_42")), None);
        assert!(!images(&folder, &site).status().0);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_photo_is_asked_by_the_ships_name() {
        let (folder, site) = fake();
        // A list without photos, as 2.5.1 kept it.
        settings::write(&folder.join("index.json"), &json!({"fetched": 1e6, "models": {"drak_marauder": MARAUDER}})).unwrap();
        let images = images(&folder, &site);
        assert!(images.picture(&Wanted::Photo("C2 Hercules Starlifter")).is_some());
        assert!(images.picture(&Wanted::Photo("C2 Hercules")).is_some());
        assert_eq!(calls(&site), [MODELS_URL, HERCULES]);
        assert!(folder.join("images/photo-c2_hercules.img").exists());
        assert!(["", "../..", &"x".repeat(99)].iter().all(|name| images.picture(&Wanted::Photo(name)).is_none()));
        assert_eq!(calls(&site), [""; 0]);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_large_photo_is_another_file() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        assert!(images.picture(&Wanted::Poster("CRUS_Starlifter_C2_12")).is_some());
        assert!(images.picture(&Wanted::Photo("C2 Hercules Starlifter")).is_some());
        assert_eq!(calls(&site), [MODELS_URL, LARGE, HERCULES]);
        assert_eq!(images.cache()["images"], 2);
        fs::remove_dir_all(folder).unwrap();
    }

    /// Three points, one triangle.
    fn small_shape(last: u16) -> Vec<u8> {
        let mut shape = [3u32, 3, 2, 0, 0, 0, 0, SHAPE_VERSION].map(u32::to_le_bytes).concat();
        shape.extend([0; 36]);
        shape.extend([0, 1, last].map(u16::to_le_bytes).concat());
        shape
    }

    #[test]
    fn a_ships_shape_is_made_by_the_page_then_kept() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        let class = "CRUS_Starlifter_C2_12";
        assert_eq!(images.shape(class, false), None);
        assert_eq!(calls(&site), [""; 0], "a phone never downloads");
        assert!(images.model(class, false).unwrap().starts_with(b"glTF"));
        assert_eq!(calls(&site), [MODELS_URL, MODEL]);
        images.keep_shape(class, false, &small_shape(2)).unwrap();
        assert_eq!(images.shape(class, false), Some(small_shape(2)));
        assert_eq!(images.shape(class, true), None, "on its landing gear, it is another one");
        assert!(images.cache()["bytes"].as_u64() > Some(74) && images.cache()["images"] == 0);
        // Not a model: not asked again at once.
        assert!(images.model(class, true).is_none() && images.model(class, true).is_none());
        assert_eq!(calls(&site), [LANDED]);
        assert!(images.model("MISC_Prospector_1", false).is_none() && images.model("../..", false).is_none());

        images.clear().unwrap();
        assert_eq!(images.shape(class, false), None);
        assert!(!folder.join("shapes/crus_starlifter_c2.shape").exists());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_phone_waits_for_the_page_of_the_pc_to_make_a_shape() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        let class = "CRUS_Starlifter_C2_12";
        assert_eq!(images.wished(), Value::Null);
        assert!(images.wish(class, false) && !images.wish(class, false), "asked once");
        assert_eq!(images.wished(), json!({"ship": class, "down": false}));
        assert!(!images.wish("../..", false) && images.wish(class, true) && images.wish(class, false));
        images.model(class, false).unwrap();
        images.keep_shape(class, false, &small_shape(2)).unwrap();
        assert_eq!(images.wished(), Value::Null, "made");
        images.set_enabled(false).unwrap();
        assert!(!images.wish(class, false), "SHIP IMAGES is off");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_shape_that_does_not_hold_together_is_refused() {
        assert!(is_shape(&small_shape(2)));
        assert!(!is_shape(&small_shape(3)), "a point that is not there");
        assert!(!is_shape(&small_shape(2)[..70]) && !is_shape(b"") && !is_shape(&[0xff; 200]));
        let (folder, site) = fake();
        let images = images(&folder, &site);
        assert!(images.keep_shape("CRUS_Starlifter_C2_12", false, b"no").is_err());
        assert!(images.keep_shape("CRUS_Starlifter_C2_12", false, &small_shape(2)).is_err(), "no list yet: no such ship");
        assert!(!folder.exists());
    }

    #[test]
    fn failures_wait_before_another_try() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        site.lock().unwrap().offline = true;
        assert!(images.picture(&Wanted::Top("DRAK_Marauder_42")).is_none() && images.picture(&Wanted::Top("DRAK_Marauder_42")).is_none());
        assert_eq!(calls(&site), [MODELS_URL]);
        site.lock().unwrap().offline = false;
        site.lock().unwrap().picture = b"<html>";
        site.lock().unwrap().now += RETRY_AFTER + 1.0;
        assert!(images.picture(&Wanted::Top("DRAK_Marauder_42")).is_none());
        assert_eq!(images.cache()["images"], 0);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_link_that_changed_is_looked_for_in_the_list_again() {
        let (folder, site) = fake();
        let images = images(&folder, &site);
        assert!(images.picture(&Wanted::Top("AEGS_Idris_M_7")).is_some());
        let new = format!("{MARAUDER}?marauder");
        site.lock().unwrap().marauder.clone_from(&new);
        calls(&site);
        assert!(images.picture(&Wanted::Top("DRAK_Marauder_42")).is_none(), "not on a list just read");
        assert_eq!(calls(&site), [MARAUDER]);
        site.lock().unwrap().now += LIST_MAX_AGE_BROKEN + 1.0;
        assert!(images.picture(&Wanted::Top("DRAK_Marauder_42")).is_some());
        assert_eq!(calls(&site), [MARAUDER, MODELS_URL, &new]);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn clearing_forgets_the_pictures_not_the_setting() {
        let (folder, site) = fake();
        let first = images(&folder, &site);
        first.picture(&Wanted::Top("DRAK_Marauder_42"));
        let cache = first.cache();
        assert!(cache["images"] == 1 && cache["bytes"].as_u64() > Some(WEBP.len() as u64));
        assert_eq!(first.clear().unwrap(), cache);
        assert_eq!(first.cache(), json!({"images": 0, "bytes": 0}));
        assert_eq!(images(&folder, &site).status(), (true, 1_000_000));
        first.clear().unwrap();
        assert_eq!(first.status(), (true, 1_000_001), "another time, even in the same second");
        calls(&site);
        assert!(first.picture(&Wanted::Top("DRAK_Marauder_42")).is_some());
        assert_eq!(calls(&site), [MODELS_URL, MARAUDER]);
        fs::remove_dir_all(folder).unwrap();
    }

    /// By hand only, it uses the network: cargo test the_real_site -- --ignored
    #[test]
    #[ignore = "uses the network"]
    fn the_real_site_answers() {
        let list = download(MODELS_URL, MAX_LIST_BYTES).expect("the list of models");
        let Links { models, photos, .. } = models(&list);
        println!("{} bytes, {} models, {} photos", list.len(), models.len(), photos.len());
        assert!(models.len() > 100 && photos.len() > 100);
        for url in [&models["drak_cutlass_black"], &photos["cutlass_black"]] {
            let picture = download(url, MAX_PICTURE_BYTES).expect("a picture");
            println!("a {:?} of {} bytes", packs::kind(&picture), picture.len());
            assert!(packs::kind(&picture).is_some());
        }
    }
}
