//! Phone access: a phone on the home Wi-Fi shows the telemetry and presses the cockpit's buttons.
//!
//! Off until the player turns it on. A phone pairs once, with a 6-digit code that soon expires (or the QR
//! code that carries it), then keeps a random token in a cookie. Only the token's sha256 is on the disk, and
//! the player can remove any phone. The phones have a server of their own, with only the routes below.

use std::{
    io,
    net::{IpAddr, Ipv4Addr, SocketAddr, ToSocketAddrs, UdpSocket},
    path::{Path, PathBuf},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use axum::{
    Extension, Json, Router,
    extract::{ConnectInfo, DefaultBodyLimit, Request, State, connect_info::Connected},
    http::{HeaderMap, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    serve::{IncomingStream, Listener},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::{Notify, oneshot, watch},
    task::JoinHandle,
};

use crate::{
    cockpit, crafting, game_tables, logbook, packs, party, press, runs,
    server::{self, Body, Failure, Shared, error},
    settings, ship_images, uex, worlds,
};

const PORT: u16 = 2950;
const CODE_LIFETIME: Duration = Duration::from_secs(300);
const MAX_CODE_ATTEMPTS: u32 = 5;
const MAX_PHONES: usize = 10;
/// A work build has a name of its own: it answers at the same address as the players' app, and a browser keeps one
/// cookie for each name there. With the same one, pairing with either would unpair the other.
const COOKIE: &str = if settings::FOR_PLAYERS { "ct_phone" } else { "ct_phone_work" };
const COOKIE_MAX_AGE: u32 = 365 * 24 * 3600;
const SETTINGS_VERSION: i64 = 1;
const MAX_BODY: usize = 64 * 1024;
/// How long the requests in progress have to finish when phone access is turned off.
const CLOSING_TIME: Duration = Duration::from_secs(1);

type Answer = Result<Json<Value>, Failure>;

#[derive(Clone)]
struct Paired {
    id: String,
    name: String,
    /// sha256 of its token.
    hash: String,
    /// Seconds since 1970.
    when: f64,
}

struct Code {
    digits: String,
    expires: Instant,
    attempts: u32,
}

#[derive(Default)]
struct Access {
    enabled: bool,
    phones: Vec<Paired>,
    code: Option<Code>,
    listening: bool,
    problem: Option<String>,
    /// The phone behind each open socket.
    sockets: Vec<String>,
}

struct Listening {
    stop: oneshot::Sender<()>,
    task: JoinHandle<()>,
}

pub struct PhoneAccess {
    path: PathBuf,
    access: Mutex<Access>,
    /// The phones let in now: the socket of one that leaves the list closes.
    let_in: watch::Sender<Vec<String>>,
    listening: tokio::sync::Mutex<Option<Listening>>,
    changed: Arc<Notify>,
    address: SocketAddr,
    may_connect: fn(IpAddr) -> bool,
}

/// The paired phone a request comes from. A request without one comes from the PC.
#[derive(Clone, Debug, PartialEq)]
pub struct Phone {
    id: String,
    name: String,
}

pub type FromPhone = Option<Extension<Phone>>;

// --- the home network ---------------------------------------------------------------------------------

/// Only devices on the home network, even if the firewall is opened wider.
fn is_home_device(address: IpAddr) -> bool {
    matches!(address.to_canonical(), IpAddr::V4(ip) if ip.is_private() || ip.is_link_local())
}

/// Home routers almost always use 192.168.x; VPN tunnels are often 10.x.
fn address_rank(address: &Ipv4Addr) -> (u8, String) {
    let rank = match address.octets()[0] {
        192 => 0,
        172 => 1,
        _ => 2,
    };
    (rank, address.to_string())
}

/// This PC's addresses on its networks, the most likely home one first.
fn home_addresses() -> Vec<Ipv4Addr> {
    // An empty name: every address of this PC.
    let mut found: Vec<IpAddr> = ("", 0).to_socket_addrs().into_iter().flatten().map(|address| address.ip()).collect();
    // Nothing is sent: it only asks Windows which network has the default route.
    let route = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))
        .and_then(|probe| probe.connect(("192.0.2.1", 9)).and_then(|()| probe.local_addr()));
    found.extend(route.map(|address| address.ip()));
    let usable = found.into_iter().filter_map(|address| match address {
        IpAddr::V4(ip) => ip.is_private().then_some(ip),
        IpAddr::V6(_) => None,
    });
    let mut addresses: Vec<_> = usable.collect();
    addresses.sort_by_key(address_rank);
    addresses.dedup();
    addresses
}

// --- phones and codes -----------------------------------------------------------------------------------

fn hash(token: &str) -> String {
    Sha256::digest(token).iter().map(|byte| format!("{byte:02x}")).collect()
}

fn new_digits() -> io::Result<String> {
    // Above this, the first codes would come up a little more often.
    const FAIR: u32 = u32::MAX - u32::MAX % 1_000_000;
    loop {
        let number = getrandom::u32().map_err(io::Error::other)?;
        if number < FAIR {
            return Ok(format!("{:06}", number % 1_000_000));
        }
    }
}

/// "Mozilla/5.0 (Linux; Android 15; Pixel 9) …" → "Android 15 - Pixel 9".
fn phone_name(user_agent: &str) -> String {
    let detail = user_agent.split_once('(').and_then(|(_, rest)| rest.split_once(')')).map_or(user_agent, |(detail, _)| detail);
    let parts: Vec<_> = detail.split(';').map(str::trim).filter(|part| !part.is_empty()).collect();
    let android = parts.iter().find(|part| part.starts_with("Android"));
    let name = match (android, parts.last()) {
        (Some(android), Some(model)) if model != android => format!("{android} - {model}"),
        _ => android.or(parts.first()).map_or_else(String::new, |part| (*part).to_owned()),
    };
    let plain = |letter: &char| letter.is_ascii_alphanumeric() || " ._()-".contains(*letter);
    let name: String = name.chars().filter(plain).take(40).collect();
    if name.is_empty() { "Phone".into() } else { name }
}

fn saved_phone(phone: &Value) -> Option<Paired> {
    let short = |text: &str| text.chars().take(40).collect::<String>();
    let hash = phone["hash"].as_str()?;
    let is_hash = hash.len() == 64 && hash.bytes().all(|byte| matches!(byte, b'0'..=b'9' | b'a'..=b'f'));
    is_hash.then_some(Paired {
        id: short(phone["id"].as_str()?),
        name: short(phone["name"].as_str().unwrap_or("Phone")),
        hash: hash.into(),
        when: phone["paired"].as_f64().unwrap_or(0.0),
    })
}

impl Access {
    /// Off, with no phone, when the file is missing or damaged.
    fn load(path: &Path) -> Self {
        let data = settings::read(path).ok().flatten().unwrap_or_default();
        let phones = data["devices"].as_array().into_iter().flatten().take(MAX_PHONES).filter_map(saved_phone).collect();
        Self { enabled: data["enabled"] == true, phones, ..Self::default() }
    }

    fn let_in(&self) -> Vec<String> {
        self.phones.iter().filter(|_| self.enabled).map(|phone| phone.id.clone()).collect()
    }

    /// The code that works now.
    fn code(&mut self) -> Option<&mut Code> {
        self.code.as_mut().filter(|code| Instant::now() < code.expires)
    }
}

impl PhoneAccess {
    pub fn load(folder: &Path, changed: Arc<Notify>) -> Self {
        let path = folder.join("phone-access.json");
        let access = Access::load(&path);
        Self {
            path,
            let_in: watch::Sender::new(access.let_in()),
            access: Mutex::new(access),
            listening: tokio::sync::Mutex::default(),
            changed,
            address: (Ipv4Addr::UNSPECIFIED, PORT).into(),
            may_connect: is_home_device,
        }
    }

    fn access(&self) -> MutexGuard<'_, Access> {
        self.access.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn save(&self, access: &Access) -> Result<(), Failure> {
        let phones: Vec<_> = access
            .phones
            .iter()
            .map(|phone| json!({"id": phone.id, "name": phone.name, "hash": phone.hash, "paired": phone.when}))
            .collect();
        let saved = json!({"version": SETTINGS_VERSION, "enabled": access.enabled, "devices": phones});
        settings::write(&self.path, &saved).map_err(|problem| Failure::broken("Could not save phone access", problem))
    }

    /// Turning it off holds until the app closes, even when it cannot be saved.
    fn set_enabled(&self, enabled: bool) -> Result<(), Failure> {
        let mut access = self.access();
        let before = std::mem::replace(&mut access.enabled, enabled);
        if !enabled {
            access.code = None;
        }
        let saved = self.save(&access);
        if enabled && saved.is_err() {
            access.enabled = before;
        }
        self.let_in.send_replace(access.let_in());
        saved
    }

    /// A phone removed stays out until the app closes, even when it cannot be saved.
    fn remove(&self, id: &str) -> Result<(), Failure> {
        let mut access = self.access();
        let before = access.phones.len();
        access.phones.retain(|phone| phone.id != id);
        if access.phones.len() == before {
            return Err(Failure(StatusCode::NOT_FOUND, "This phone is not paired.".into()));
        }
        self.let_in.send_replace(access.let_in());
        self.save(&access)
    }

    /// A new code; the one before stops working.
    fn new_code(&self) -> Result<(), Failure> {
        let mut access = self.access();
        if !access.enabled {
            return Err(Failure(StatusCode::CONFLICT, "Turn phone access on first.".into()));
        }
        let digits = new_digits().map_err(|problem| Failure::broken("Could not make a code", problem))?;
        access.code = Some(Code { digits, expires: Instant::now() + CODE_LIFETIME, attempts: 0 });
        Ok(())
    }

    /// The new phone's token for the right code. A code works once, and a few wrong tries end it.
    fn pair(&self, digits: &str, user_agent: &str) -> Result<String, Failure> {
        let wrong = || Failure(StatusCode::FORBIDDEN, "Wrong or expired code. Show a new code on the PC and try again.".into());
        let mut access = self.access();
        if !access.enabled {
            return Err(wrong());
        }
        let code = access.code().ok_or_else(wrong)?;
        if digits.trim() != code.digits {
            code.attempts += 1;
            if code.attempts >= MAX_CODE_ATTEMPTS {
                access.code = None;
            }
            return Err(wrong());
        }
        access.code = None;
        let mut random = [0; 32];
        getrandom::fill(&mut random).map_err(|problem| Failure::broken("Could not pair the phone", problem))?;
        let token = URL_SAFE_NO_PAD.encode(random);
        let mut id = uuid::Uuid::new_v4().simple().to_string();
        id.truncate(12);
        let when = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |time| time.as_secs_f64());
        let before = access.phones.clone();
        access.phones.push(Paired { id, name: phone_name(user_agent), hash: hash(&token), when });
        let extra = access.phones.len().saturating_sub(MAX_PHONES);
        access.phones.drain(..extra);
        if let Err(problem) = self.save(&access) {
            access.phones = before;
            return Err(problem);
        }
        self.let_in.send_replace(access.let_in());
        Ok(token)
    }

    /// The phone these headers come from, when it is let in. Hashes are compared, so the time it takes says
    /// nothing about a token.
    fn phone(&self, headers: &HeaderMap) -> Option<Phone> {
        let cookies = headers.get_all(header::COOKIE).into_iter().filter_map(|value| value.to_str().ok());
        let mut cookies = cookies.flat_map(|value| value.split(';')).filter_map(|cookie| cookie.trim().split_once('='));
        let token = hash(cookies.find(|(name, _)| *name == COOKIE)?.1);
        let access = self.access();
        let found = access.phones.iter().filter(|_| access.enabled).find(|phone| phone.hash == token)?;
        Some(Phone { id: found.id.clone(), name: found.name.clone() })
    }

    /// For every window: never the code itself.
    pub fn state(&self) -> Value {
        let mut access = self.access();
        let mut connected = access.sockets.clone();
        connected.sort();
        connected.dedup();
        json!({
            "enabled": access.enabled,
            "listening": access.listening,
            "phones": connected.len(),
            "paired": access.phones.len(),
            "pairing": access.code().is_some(),
            "error": access.problem,
        })
    }

    /// For the PHONE panel on the PC.
    async fn info(&self) -> Json<Value> {
        let addresses = tokio::task::spawn_blocking(home_addresses).await.unwrap_or_default();
        let mut access = self.access();
        let phones: Vec<_> =
            access.phones.iter().map(|phone| json!({"id": phone.id, "name": phone.name, "paired": phone.when})).collect();
        let pairing = access.code().map(|code| {
            json!({"code": code.digits, "expiresIn": code.expires.saturating_duration_since(Instant::now()).as_secs()})
        });
        Json(json!({
            "enabled": access.enabled,
            "listening": access.listening,
            "port": self.address.port(),
            "addresses": addresses,
            "devices": phones,
            "pairing": pairing,
            "error": access.problem,
        }))
    }

    /// Runs a phone's socket until it ends, or until the phone is no longer let in.
    pub async fn with_socket(&self, phone: &Phone, socket: impl Future<Output = ()>) {
        struct Open<'a>(&'a PhoneAccess, &'a str);
        impl Drop for Open<'_> {
            fn drop(&mut self) {
                let mut access = self.0.access();
                if let Some(place) = access.sockets.iter().position(|id| id == self.1) {
                    access.sockets.swap_remove(place);
                }
                self.0.changed.notify_one();
            }
        }
        self.access().sockets.push(phone.id.clone());
        let _open = Open(self, &phone.id);
        self.changed.notify_one();
        let mut let_in = self.let_in.subscribe();
        tokio::select! {
            _ = let_in.wait_for(|phones| !phones.contains(&phone.id)) => {}
            () = socket => {}
        }
    }
}

// --- the phones' server ---------------------------------------------------------------------------------

/// Both ends of a connection.
#[derive(Clone, Copy)]
struct Ends {
    phone: IpAddr,
    here: Option<IpAddr>,
}

/// Whatever is sent leaves at once, instead of waiting for the phone to have the rest (Nagle's algorithm).
struct AtOnce(TcpListener);

impl Listener for AtOnce {
    type Io = TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (TcpStream, SocketAddr) {
        let (stream, address) = Listener::accept(&mut self.0).await;
        let _ = stream.set_nodelay(true);
        (stream, address)
    }

    fn local_addr(&self) -> io::Result<SocketAddr> {
        self.0.local_addr()
    }
}

impl Connected<IncomingStream<'_, AtOnce>> for Ends {
    fn connect_info(stream: IncomingStream<'_, AtOnce>) -> Self {
        Self { phone: stream.remote_addr().ip(), here: stream.io().local_addr().ok().map(|address| address.ip()) }
    }
}

/// Everything a phone may reach: the telemetry, what it shows, the cockpit's buttons and the LOGBOOK's notes. No settings.
fn router(app: Shared) -> Router {
    Router::new()
        .route("/ws", get(server::websocket))
        .route("/api/grid", get(server::get_grid))
        .route("/api/dashboards", get(crate::dashboards::get_dashboards))
        // A dashboard may wear a theme the player made: its colours.
        .route("/api/themes", get(crate::themes::list))
        .route("/api/controls", get(cockpit::get_controls))
        .route("/api/controls/press", post(press::press))
        .route("/api/ship-image/{name}", get(ship_images::get_picture))
        .route("/api/ship-photo/{name}", get(ship_images::get_photo))
        .route("/api/ship-poster/{class}", get(ship_images::get_poster))
        .route("/api/ship-shape/{class}", get(ship_images::get_shape_for_phone))
        .route("/api/cockpit-images/{name}", get(packs::get_picture))
        .route("/api/logbook", get(logbook::get_logbook))
        .route("/api/logbook/note", post(logbook::set_note))
        .route("/api/blueprints", get(game_tables::get_blueprints))
        .route("/api/crafting", get(crafting::get_crafting))
        .route("/api/trade", get(uex::get_lists))
        .route("/api/runs", get(runs::get_runs))
        // For the MAP card: the party as dots without names, and the planets' pictures. The rest of SOCIAL stays on the PC.
        .route("/api/social/dots", get(party::get_dots))
        .route("/api/social/world/{name}", get(worlds::get_world))
        .route_layer(middleware::from_fn_with_state(app.clone(), paired_only))
        // What follows is open to a phone not paired yet.
        .route("/api/remote/whoami", get(who_am_i))
        .route("/api/remote/pair", post(pair))
        .fallback(server::file)
        .layer(middleware::from_fn_with_state(app.clone(), guard))
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .with_state(app)
}

/// Home devices only, asking for the address they are connected to (DNS rebinding), from our own pages.
async fn guard(State(app): State<Shared>, ConnectInfo(ends): ConnectInfo<Ends>, request: Request, next: Next) -> Response {
    if !(app.phone.may_connect)(ends.phone) {
        return error(StatusCode::FORBIDDEN, "Only devices on your home network can connect.");
    }
    let host = server::host_name(request.headers()).and_then(|host| host.parse::<IpAddr>().ok());
    if host.is_none() || host != ends.here {
        return error(StatusCode::MISDIRECTED_REQUEST, "Unknown host.");
    }
    match server::foreign(request.method(), request.headers()) {
        Some((status, text)) => error(status, text),
        None => next.run(request).await,
    }
}

async fn paired_only(State(app): State<Shared>, mut request: Request, next: Next) -> Response {
    let Some(phone) = app.phone.phone(request.headers()) else {
        return error(StatusCode::UNAUTHORIZED, "This phone is not paired.");
    };
    request.extensions_mut().insert(phone);
    next.run(request).await
}

async fn who_am_i(State(app): State<Shared>, headers: HeaderMap) -> Json<Value> {
    let phone = app.phone.phone(&headers);
    let device = phone.as_ref().map(|phone| json!({"id": phone.id, "name": phone.name}));
    Json(json!({"remote": true, "paired": phone.is_some(), "device": device}))
}

async fn pair(State(app): State<Shared>, headers: HeaderMap, Body(body): Body) -> Result<Response, Failure> {
    let user_agent = headers.get(header::USER_AGENT).and_then(|agent| agent.to_str().ok()).unwrap_or_default();
    let token = app.phone.pair(body["code"].as_str().unwrap_or_default(), user_agent);
    app.update(|_| ()); // the code is used up, or may be
    let cookie = format!("{COOKIE}={}; HttpOnly; Max-Age={COOKIE_MAX_AGE}; Path=/; SameSite=Strict", token?);
    Ok(([(header::SET_COOKIE, cookie)], Json(json!({"paired": true}))).into_response())
}

/// Listens when phone access is on. A port already taken is shown in the PHONE panel.
pub async fn start(app: &Shared) {
    let mut listening = app.phone.listening.lock().await;
    if app.phone.access().enabled {
        open(app, &mut listening).await;
    }
}

async fn open(app: &Shared, listening: &mut Option<Listening>) {
    if listening.is_some() {
        return;
    }
    let address = app.phone.address;
    let problem = match TcpListener::bind(address).await {
        Ok(listener) => {
            let (stop, stopped) = oneshot::channel::<()>();
            let service = router(app.clone()).into_make_service_with_connect_info::<Ends>();
            let stopped = async {
                let _ = stopped.await;
            };
            let task = tokio::spawn(async move {
                let _ = axum::serve(AtOnce(listener), service).with_graceful_shutdown(stopped).await;
            });
            *listening = Some(Listening { stop, task });
            None
        }
        Err(problem) => Some(format!("Port {} is not available: {problem}", address.port())),
    };
    let mut access = app.phone.access();
    access.listening = problem.is_none();
    access.problem = problem;
}

/// The sockets are closed by then: nobody is let in.
async fn close(app: &Shared, listening: &mut Option<Listening>) {
    if let Some(Listening { stop, mut task }) = listening.take() {
        let _ = stop.send(());
        if tokio::time::timeout(CLOSING_TIME, &mut task).await.is_err() {
            task.abort();
        }
    }
    let mut access = app.phone.access();
    access.listening = false;
    access.problem = None;
}

// --- on the PC --------------------------------------------------------------------------------------------

pub fn pc_routes() -> Router<Shared> {
    Router::new()
        .route("/api/remote/whoami", get(async || Json(json!({"remote": false, "paired": true}))))
        .route("/api/remote", get(get_info))
        .route("/api/remote/enable", post(enable))
        .route("/api/remote/code", post(show_code))
        .route("/api/remote/revoke", post(revoke))
}

async fn get_info(State(app): State<Shared>) -> Json<Value> {
    app.phone.info().await
}

async fn enable(State(app): State<Shared>, Body(body): Body) -> Answer {
    let enabled = body["enabled"].as_bool().ok_or("'enabled' must be true or false.")?;
    let mut listening = app.phone.listening.lock().await;
    let saved = app.phone.set_enabled(enabled);
    if !enabled {
        close(&app, &mut listening).await;
    } else if saved.is_ok() {
        open(&app, &mut listening).await;
    }
    app.update(|_| ());
    saved?;
    Ok(app.phone.info().await)
}

async fn show_code(State(app): State<Shared>) -> Answer {
    app.phone.new_code()?;
    app.update(|_| ());
    Ok(app.phone.info().await)
}

async fn revoke(State(app): State<Shared>, Body(body): Body) -> Answer {
    let removed = app.phone.remove(body["id"].as_str().ok_or("Device identifier is missing.")?);
    app.update(|_| ());
    removed?;
    Ok(app.phone.info().await)
}

#[cfg(test)]
mod tests {
    use std::{fs, sync::atomic::Ordering};

    use futures_util::{SinkExt, StreamExt};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpStream,
    };
    use tokio_tungstenite::tungstenite::{Error, Message, client::IntoClientRequest};

    use super::*;
    use crate::keys::{Sender, tests::Fake};

    const PIXEL: &str = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit";

    fn access() -> (PathBuf, PhoneAccess) {
        let folder = settings::test_folder();
        let access = PhoneAccess::load(&folder, Arc::default());
        access.set_enabled(true).unwrap();
        (folder, access)
    }

    fn digits(access: &PhoneAccess) -> String {
        access.new_code().unwrap();
        access.access().code.as_ref().unwrap().digits.clone()
    }

    fn with_cookie(token: &str) -> HeaderMap {
        // Beside the one the other build left on the phone.
        let other = if settings::FOR_PLAYERS { "ct_phone_work" } else { "ct_phone" };
        HeaderMap::from_iter([(header::COOKIE, format!("{other}=1; {COOKIE}={token}").parse().unwrap())])
    }

    #[test]
    fn a_code_pairs_once_and_the_token_is_not_on_the_disk() {
        let (folder, access) = access();
        let code = digits(&access);
        assert!(code.len() == 6 && code.bytes().all(|byte| byte.is_ascii_digit()));
        let token = access.pair(&format!(" {code} "), PIXEL).unwrap();
        assert_eq!(access.phone(&with_cookie(&token)).unwrap().name, "Android 15 - Pixel 9");
        assert!(access.pair(&code, "").is_err(), "used once");
        assert!(!fs::read_to_string(folder.join("phone-access.json")).unwrap().contains(&token));
        assert!(PhoneAccess::load(&folder, Arc::default()).phone(&with_cookie(&token)).is_some(), "kept for next time");
        assert_eq!(access.phone(&with_cookie("made-up")), None);
        assert_eq!(access.phone(&with_cookie("")), None);
        assert_eq!(access.phone(&HeaderMap::new()), None);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_code_ends_after_a_while_or_a_few_wrong_tries() {
        let (folder, access) = access();
        let code = digits(&access);
        access.access().code.as_mut().unwrap().expires = Instant::now();
        assert!(access.pair(&code, "").is_err());
        assert_eq!(access.state()["pairing"], false);

        let code = digits(&access);
        assert_eq!(access.state()["pairing"], true);
        for _ in 0..MAX_CODE_ATTEMPTS {
            assert!(access.pair("nope", "").is_err());
        }
        assert!(access.pair(&code, "").is_err(), "ended by the wrong tries");

        let code = digits(&access);
        access.set_enabled(false).unwrap();
        access.set_enabled(true).unwrap();
        assert!(access.pair(&code, "").is_err(), "ended by turning it off");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn phones_are_refused_once_removed_or_while_it_is_off() {
        let (folder, access) = access();
        let token = access.pair(&digits(&access), "").unwrap();
        access.set_enabled(false).unwrap();
        assert_eq!(access.phone(&with_cookie(&token)), None);
        assert!(access.new_code().is_err());
        access.set_enabled(true).unwrap();
        let phone = access.phone(&with_cookie(&token)).unwrap();
        access.remove(&phone.id).unwrap();
        assert_eq!(access.phone(&with_cookie(&token)), None);
        assert_eq!(access.remove(&phone.id).unwrap_err().0, StatusCode::NOT_FOUND);

        let tokens: Vec<_> = (0..=MAX_PHONES).map(|_| access.pair(&digits(&access), "").unwrap()).collect();
        assert_eq!(access.access().phones.len(), MAX_PHONES);
        assert_eq!(access.phone(&with_cookie(&tokens[0])), None, "the oldest one leaves");
        assert!(access.phone(&with_cookie(&tokens[1])).is_some());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn off_and_removed_hold_even_when_they_cannot_be_saved() {
        let (folder, access) = access();
        let token = access.pair(&digits(&access), "").unwrap();
        let id = access.phone(&with_cookie(&token)).unwrap().id;
        fs::remove_dir_all(&folder).unwrap();
        fs::write(&folder, "a file where the folder was").unwrap();
        assert!(access.pair(&digits(&access), "").is_err());
        assert_eq!(access.access().phones.len(), 1);
        assert!(access.remove(&id).is_err());
        assert_eq!(access.phone(&with_cookie(&token)), None);
        assert!(access.set_enabled(false).is_err());
        assert!(!access.access().enabled);
        assert!(access.set_enabled(true).is_err());
        assert!(!access.access().enabled);
        fs::remove_file(folder).unwrap();
    }

    #[test]
    fn the_python_apps_file_is_read_and_a_damaged_one_lets_nobody_in() {
        let folder = settings::test_folder();
        let phone = |hash: String| json!({"id": "0123456789ab", "name": "Phone", "hash": hash, "paired": 1766000000.5});
        let saved = json!({"version": 1, "enabled": true, "devices": [phone(hash("made-up token")), phone("A".repeat(64)), 3]});
        settings::write(&folder.join("phone-access.json"), &saved).unwrap();
        let access = PhoneAccess::load(&folder, Arc::default());
        assert_eq!(access.access().phones.len(), 1);
        assert_eq!(access.phone(&with_cookie("made-up token")).unwrap().id, "0123456789ab");
        fs::write(folder.join("phone-access.json"), "{\"enabled\": true,").unwrap();
        assert_eq!(PhoneAccess::load(&folder, Arc::default()).state()["enabled"], false);
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn only_the_home_network_connects() {
        for address in ["192.168.1.40", "10.0.0.5", "172.20.1.1", "169.254.3.4", "::ffff:192.168.1.40"] {
            assert!(is_home_device(address.parse().unwrap()), "{address}");
        }
        for address in ["8.8.8.8", "127.0.0.1", "172.32.0.1", "0.0.0.0", "::1", "2001:db8::1", "fe80::1"] {
            assert!(!is_home_device(address.parse().unwrap()), "{address}");
        }
        let mut addresses = ["10.6.0.2", "172.16.0.4", "192.168.1.31"].map(|address| address.parse().unwrap());
        addresses.sort_by_key(address_rank);
        assert_eq!(addresses.map(|address: Ipv4Addr| address.to_string()), ["192.168.1.31", "172.16.0.4", "10.6.0.2"]);
        assert!(home_addresses().iter().all(Ipv4Addr::is_private));
    }

    #[test]
    fn phones_are_named_by_their_browser() {
        assert_eq!(phone_name(""), "Phone");
        assert_eq!(phone_name("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "iPhone");
        assert_eq!(phone_name("Mozilla/5.0 (Linux; Android 15)"), "Android 15");
        assert_eq!(phone_name("<b>(no end"), "b(no end");
    }

    // --- both servers, on the loopback only ---

    struct Home {
        app: Shared,
        keyboard: Arc<Fake>,
        pc: SocketAddr,
        phone: SocketAddr,
        cookie: String,
    }

    struct Reply {
        status: u16,
        head: String,
        body: Value,
    }

    async fn request(to: SocketAddr, method: &str, path: &str, headers: &str, body: &Value) -> Reply {
        let host = if headers.contains("Host:") { String::new() } else { format!("Host: {to}\r\n") };
        let body = if method == "POST" { body.to_string() } else { String::new() };
        let length = body.len();
        let text = format!(
            "{method} {path} HTTP/1.1\r\n{host}{headers}Connection: close\r\nContent-Type: application/json\r\nContent-Length: {length}\r\n\r\n{body}"
        );
        let mut stream = TcpStream::connect(to).await.unwrap();
        stream.write_all(text.as_bytes()).await.unwrap();
        let mut answer = Vec::new();
        stream.read_to_end(&mut answer).await.unwrap();
        let answer = String::from_utf8_lossy(&answer);
        let (head, body) = answer.split_once("\r\n\r\n").unwrap();
        Reply {
            status: head.split(' ').nth(1).unwrap().parse().unwrap(),
            head: head.into(),
            body: serde_json::from_str(body).unwrap_or_default(),
        }
    }

    impl Home {
        /// Phone access on, no phone paired. The test is the phone, at 127.0.0.1.
        async fn new() -> Self {
            let keyboard = Arc::new(Fake::default());
            let keys = Sender::with(Box::new(keyboard.clone()));
            let mut app = server::app("127.0.0.1:1".into(), settings::test_folder(), keys);
            let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
            let access = &mut Arc::get_mut(&mut app).unwrap().phone;
            access.address = free;
            access.may_connect = |address| address.is_loopback();
            let buttons = json!([
                {"id": "gear", "label": "GEAR", "key": {"code": "KeyN"}},
                {"id": "takeoff", "label": "T", "press": "sequence", "steps": [{"key": {"code": "KeyU"}, "delayMs": 0}]},
            ]);
            let panels = json!({"panels": [{"id": "p", "title": "P", "buttons": buttons}]});
            let saved = json!({"version": 2, "default": panels, "ships": {"drak_marauder": panels}});
            settings::write(&app.folder.join("controls.json"), &saved).unwrap();
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let pc = listener.local_addr().unwrap();
            let routes = server::router(app.clone());
            tokio::spawn(async move { axum::serve(listener, routes).await });
            let home = Self { app, keyboard, pc, phone: free, cookie: String::new() };
            let info = home.pc("/api/remote/enable", json!({"enabled": true})).await;
            assert_eq!((info.status, &info.body["listening"]), (200, &json!(true)), "{}", info.body);
            home
        }

        async fn paired() -> Self {
            let mut home = Self::new().await;
            let code = home.pc("/api/remote/code", json!({})).await.body["pairing"]["code"].clone();
            let reply = request(home.phone, "POST", "/api/remote/pair", "", &json!({"code": code})).await;
            assert_eq!((reply.status, reply.body), (200, json!({"paired": true})));
            let cookie = reply.head.lines().find_map(|line| line.strip_prefix("set-cookie: ")).unwrap();
            assert!(cookie.contains("; HttpOnly;") && cookie.ends_with("; SameSite=Strict"));
            home.cookie = format!("Cookie: {}\r\n", cookie.split(';').next().unwrap());
            home
        }

        async fn pc(&self, path: &str, body: Value) -> Reply {
            request(self.pc, "POST", path, "", &body).await
        }

        async fn get(&self, path: &str) -> Reply {
            request(self.phone, "GET", path, &self.cookie, &Value::Null).await
        }

        async fn post(&self, path: &str, body: Value) -> Reply {
            request(self.phone, "POST", path, &self.cookie, &body).await
        }

        async fn socket(&self) -> Result<impl StreamExt<Item = Result<Message, Error>> + SinkExt<Message> + Unpin, Error> {
            let mut request = format!("ws://{}/ws", self.phone).into_client_request()?;
            if let Some(cookie) = self.cookie.trim().strip_prefix("Cookie: ") {
                request.headers_mut().insert(header::COOKIE, cookie.parse().unwrap());
            }
            Ok(tokio_tungstenite::connect_async(request).await?.0)
        }

        fn connected(&self) -> Value {
            self.app.phone.state()["phones"].clone()
        }

        async fn nobody_connected(&self) {
            let wait = async {
                while self.connected() != 0 {
                    tokio::time::sleep(Duration::from_millis(5)).await;
                }
            };
            tokio::time::timeout(Duration::from_secs(5), wait).await.expect("the socket is forgotten");
        }
    }

    impl Drop for Home {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.app.folder);
        }
    }

    /// The next message that is not a ping, or None once closed.
    async fn next(socket: &mut (impl StreamExt<Item = Result<Message, Error>> + Unpin)) -> Option<Value> {
        let wait = async {
            loop {
                match socket.next().await {
                    Some(Ok(Message::Text(text))) => return serde_json::from_str(&text).ok(),
                    Some(Ok(Message::Close(_)) | Err(_)) | None => return None,
                    Some(Ok(_)) => {}
                }
            }
        };
        tokio::time::timeout(Duration::from_secs(5), wait).await.expect("a message, or the end")
    }

    #[tokio::test]
    async fn a_phone_not_paired_only_gets_the_page() {
        let home = Home::new().await;
        for path in ["/api/controls", "/api/grid", "/api/logbook", "/ws"] {
            assert_eq!(home.get(path).await.status, 401, "{path}");
        }
        assert!(matches!(home.socket().await, Err(Error::Http(answer)) if answer.status() == 401));
        assert_eq!(home.post("/api/controls/press", json!({"buttonId": "gear"})).await.status, 401);
        assert!(home.keyboard.downs().is_empty());
        assert_eq!(home.get("/api/remote/whoami").await.body, json!({"remote": true, "paired": false, "device": null}));
        let page = home.get("/").await;
        assert_eq!(page.status, 200);
        assert!(page.head.contains("cache-control: no-cache"), "a kept page would miss an update");
        home.pc("/api/remote/code", json!({})).await;
        let wrong = home.post("/api/remote/pair", json!({"code": "abc"})).await;
        assert_eq!(wrong.status, 403);
        assert!(!wrong.head.contains("set-cookie"));
    }

    #[tokio::test]
    async fn a_paired_phone_presses_only_with_the_game_in_front() {
        let home = Home::paired().await;
        let press = async |id: &str| home.post("/api/controls/press", json!({"buttonId": id})).await;
        assert_eq!(press("gear").await.status, 200);
        assert_eq!(press("takeoff").await.status, 200);
        assert_eq!(home.keyboard.downs().len(), 2);
        home.keyboard.in_front.store(false, Ordering::Relaxed);
        assert_eq!(press("gear").await.status, 409);
        assert_eq!(press("takeoff").await.status, 409);
        assert_eq!(home.keyboard.downs().len(), 2, "nothing typed elsewhere");
        assert_eq!(*home.keyboard.focused.lock().unwrap(), 0, "the game is never brought forward");
        // The PC's editor picks a profile; a phone gets the one in use.
        assert_eq!(home.get("/api/controls?profile=drak_marauder").await.body["profile"], "default");
        let pc = request(home.pc, "GET", "/api/controls?profile=drak_marauder", "", &Value::Null).await;
        assert_eq!(pc.body["profile"], "drak_marauder");
    }

    /// Every route of the sources is tried: a new one is closed to phones unless it is listed here.
    #[tokio::test]
    async fn a_phone_reaches_nothing_else() {
        const OPEN: [(&str, &str); 21] = [
            ("GET", "/ws"),
            ("GET", "/api/grid"),
            ("GET", "/api/dashboards"),
            ("GET", "/api/themes"),
            ("GET", "/api/controls"),
            ("POST", "/api/controls/press"),
            ("GET", "/api/ship-image/{name}"),
            ("GET", "/api/ship-photo/{name}"),
            ("GET", "/api/ship-poster/{class}"),
            ("GET", "/api/ship-shape/{class}"),
            ("GET", "/api/cockpit-images/{name}"),
            ("GET", "/api/logbook"),
            ("POST", "/api/logbook/note"),
            ("GET", "/api/blueprints"),
            ("GET", "/api/crafting"),
            ("GET", "/api/social/dots"),
            ("GET", "/api/social/world/{name}"),
            ("GET", "/api/trade"),
            ("GET", "/api/runs"),
            ("GET", "/api/remote/whoami"),
            ("POST", "/api/remote/pair"),
        ];
        // On SCMDB's ports (scmdb.rs, scmdb_sync.rs), the Stream Deck's (stream_deck.rs), the stream card's (stream_card.rs) or the window's
        // (account.rs) only: here they are unknown addresses, which show the interface.
        const OTHER_PORT: [&str; 11] =
            ["/scmdb/{token}", "/account/back", "/ping", "/state", "/events", "/deck", "/card", "/card/events", "/summary", "/summary/session", "/assets/{name}"];
        let home = Home::paired().await;
        let mut routes = Vec::new();
        for source in fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src")).unwrap() {
            let text = fs::read_to_string(source.unwrap().path()).unwrap();
            let found = text.split(".route(\"").skip(1).filter_map(|rest| rest.split_once('"'));
            routes.extend(found.map(|(path, _)| path.to_owned()).filter(|path| path.starts_with('/')));
        }
        assert!(routes.len() > 60 && OPEN.iter().all(|(_, path)| routes.iter().any(|route| route == path)));
        for path in &routes {
            for method in ["GET", "POST"] {
                if !OPEN.contains(&(method, path)) {
                    let reply = request(home.phone, method, path, &home.cookie, &json!({})).await;
                    let interface = OTHER_PORT.contains(&path.as_str()) && reply.head.contains("content-type: text/html");
                    assert!(interface || matches!(reply.status, 404 | 405), "{method} {path}: {}", reply.status);
                }
            }
        }
        assert_eq!(home.get("/api/grid?view=foot").await.status, 200);
        assert_eq!(home.get("/api/logbook").await.status, 200);
        let note = json!({"id": "LIVE/nothing", "text": "Made up"});
        let paired = request(home.phone, "POST", "/api/logbook/note", &home.cookie, &note).await;
        assert_eq!((paired.status, &paired.body["error"]), (404, &json!("No such session.")));
        assert_eq!(request(home.phone, "POST", "/api/logbook/note", "", &note).await.status, 401);
        let dots = home.get("/api/social/dots").await;
        assert_eq!((dots.status, &dots.body["party"]), (200, &Value::Null));
    }

    #[tokio::test]
    async fn a_removed_phone_is_disconnected() {
        let home = Home::paired().await;
        let mut socket = home.socket().await.unwrap();
        let state = next(&mut socket).await.unwrap();
        assert_eq!((&state["type"], &state["phoneAccess"]["phones"]), (&json!("state"), &json!(1)));
        let _ = socket.send(Message::text(r#"{"command": "connect", "address": "203.0.113.5:1"}"#)).await;
        assert_eq!(next(&mut socket).await.unwrap()["message"], "Not available from the phone.");

        let info = request(home.pc, "GET", "/api/remote", "", &Value::Null).await.body;
        assert_eq!(info["pairing"], Value::Null);
        let reply = home.pc("/api/remote/revoke", json!({"id": info["devices"][0]["id"]})).await;
        assert_eq!((reply.status, &reply.body["devices"]), (200, &json!([])));
        assert_eq!(next(&mut socket).await, None);
        home.nobody_connected().await;
        assert_eq!(home.get("/api/controls").await.status, 401);
    }

    #[tokio::test]
    async fn a_phone_that_leaves_is_no_longer_counted() {
        let home = Home::paired().await;
        let mut sockets = [home.socket().await.unwrap(), home.socket().await.unwrap()];
        for socket in &mut sockets {
            next(socket).await.unwrap();
        }
        assert_eq!(home.connected(), 1, "two pages, one phone");
        drop(sockets);
        home.nobody_connected().await;
    }

    #[tokio::test]
    async fn turning_it_off_closes_everything() {
        let home = Home::paired().await;
        let mut socket = home.socket().await.unwrap();
        next(&mut socket).await.unwrap();
        // A connection left open and idle must not hold the port.
        let _idle = TcpStream::connect(home.phone).await.unwrap();
        let info = home.pc("/api/remote/enable", json!({"enabled": false})).await.body;
        assert_eq!((&info["enabled"], &info["listening"]), (&json!(false), &json!(false)));
        assert_eq!(next(&mut socket).await, None);
        assert!(TcpStream::connect(home.phone).await.is_err());
        assert_eq!(home.pc("/api/remote/code", json!({})).await.status, 409);

        let taken = TcpListener::bind(home.phone).await.unwrap();
        let info = home.pc("/api/remote/enable", json!({"enabled": true})).await.body;
        assert_eq!((&info["enabled"], &info["listening"]), (&json!(true), &json!(false)));
        assert!(info["error"].as_str().unwrap().contains("is not available"), "{info}");
        drop(taken);
        let info = home.pc("/api/remote/enable", json!({"enabled": true})).await.body;
        assert_eq!((&info["listening"], &info["error"]), (&json!(true), &Value::Null));
        assert_eq!(home.get("/api/controls").await.status, 200, "still paired");
    }

    #[tokio::test]
    async fn other_hosts_sites_and_networks_are_refused() {
        let mut home = Home::paired().await;
        let paired = home.cookie.clone();
        for (headers, status) in [
            ("Host: evil.example:2950\r\n", 421),
            ("Host: 192.168.1.9:2950\r\n", 421),
            ("Host: localhost\r\n", 421),
            ("Origin: http://evil.example\r\n", 403),
        ] {
            home.cookie = format!("{paired}{headers}");
            assert_eq!(home.get("/api/controls").await.status, status, "{headers}");
            assert_eq!(home.post("/api/controls/press", json!({"buttonId": "gear"})).await.status, status, "{headers}");
        }
        assert!(home.keyboard.downs().is_empty());

        // As in real use: 127.0.0.1 is not a device of the home network.
        let mut app = server::app(String::new(), settings::test_folder(), Sender::new());
        Arc::get_mut(&mut app).unwrap().phone.address = "127.0.0.1:0".parse().unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let service = router(app).into_make_service_with_connect_info::<Ends>();
        tokio::spawn(async move { axum::serve(AtOnce(listener), service).await });
        assert_eq!(request(address, "GET", "/", "", &Value::Null).await.status, 403);
    }
}
