//! The app's windows: the main one, and one per tab opened in its own window.
//!
//! Each comes back where the player left it (`windows.json`, the original app's format) if that spot is still
//! on a screen, and full screen if it was. `HudWindows` has the windows over the game.

use std::{
    cell::Cell,
    collections::{BTreeMap, BTreeSet},
    path::{Path, PathBuf},
    ptr,
    sync::{
        Arc, Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use axum::{Json, Router, extract::State, http::StatusCode, routing::post};
use serde_json::{Value, json};
use tauri::{AppHandle, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, webview::NewWindowResponse};
use tokio::sync::Notify;
use webview2_com::{
    Microsoft::Web::WebView2::Win32::{COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED},
    ProcessFailedEventHandler,
};
use windows_sys::Win32::{
    Foundation::{HWND, RECT},
    Graphics::Gdi::{MONITOR_DEFAULTTONULL, MonitorFromRect},
    UI::Shell::ShellExecuteW,
    UI::WindowsAndMessaging::{
        GWL_STYLE, GetWindowLongPtrW, GetWindowRect, IsIconic, IsZoomed, SWP_NOACTIVATE, SWP_NOSIZE, SWP_NOZORDER,
        SW_SHOWNORMAL, SetForegroundWindow, SetWindowPos, WS_CAPTION,
    },
};

use crate::{
    WEBVIEW_OPTIONS,
    app_log::say,
    server::{Body, Failure, Shared},
    settings, webview_folder,
};

pub const MAIN: &str = "main";
const MIN_SIZE: (i32, i32) = (360, 240);
const MAX_COORDINATE: i32 = 100_000;

/// What a window is, the same every time it opens.
pub struct Kind {
    id: &'static str,
    title: &'static str,
    size: (i32, i32),
    min_size: (i32, i32),
}

const fn tab(id: &'static str, title: &'static str, size: (i32, i32)) -> Kind {
    Kind { id, title, size, min_size: MIN_SIZE }
}

/// The main window, then the tabs in their order on screen.
static KINDS: [Kind; 9] = [
    Kind { id: MAIN, title: "Star Citizen | Flight Telemetry", size: (1440, 920), min_size: (960, 640) },
    tab("dashboard", "Star Citizen | Dashboard", (1280, 860)),
    tab("alerts", "Star Citizen | Alerts & Sounds", (1100, 860)),
    tab("cockpit", "Star Citizen | Cockpit", (900, 640)),
    tab("huds", "Star Citizen | HUDs", (1000, 760)),
    tab("logbook", "Star Citizen | Logbook", (1000, 820)),
    tab("blueprints", "Star Citizen | Blueprints", (1240, 860)),
    tab("trade", "Star Citizen | Trade", (1240, 860)),
    tab("social", "Star Citizen | Social", (1100, 820)),
];

fn kind(id: &str) -> Option<&'static Kind> {
    KINDS.iter().find(|kind| kind.id == id)
}

/// The whole window, title bar and borders included, in the screen's own pixels.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Geometry {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Geometry {
    fn usable(self) -> Option<Self> {
        let place = -MAX_COORDINATE..=MAX_COORDINATE;
        let fits = place.contains(&self.x)
            && place.contains(&self.y)
            && (MIN_SIZE.0..=MAX_COORDINATE).contains(&self.width)
            && (MIN_SIZE.1..=MAX_COORDINATE).contains(&self.height);
        fits.then_some(self)
    }

    fn read(value: &Value) -> Option<Self> {
        let number = |key: &str| value[key].as_i64().and_then(|number| i32::try_from(number).ok());
        Self { x: number("x")?, y: number("y")?, width: number("width")?, height: number("height")? }.usable()
    }

    fn view(self) -> Value {
        json!({"x": self.x, "y": self.y, "width": self.width, "height": self.height})
    }
}

/// One open window. All but `geometry` wait for the main thread: never call them while holding a lock the
/// main thread takes.
pub trait Window: Clone {
    /// On its spot, then visible, then full screen: leaving full screen goes back to that spot.
    fn show(&self, place: Option<Geometry>, fullscreen: bool);
    fn bring_to_front(&self);
    fn set_fullscreen(&self, on: bool) -> Result<(), String>;
    fn close(&self);
    /// Where it is, unless minimised, maximised or full screen.
    fn geometry(&self) -> Option<Geometry>;
}

pub trait Backend {
    type Window: Window;
    /// Creates it, not visible yet.
    fn create(&self, label: &str, kind: &Kind, url: &str) -> Result<Self::Window, String>;
    fn on_screen(&self, place: Geometry) -> bool;
}

struct Open<W> {
    /// Its own for each opening: late news of a closed window never reaches the one opened after it.
    label: String,
    window: W,
    fullscreen: bool,
}

struct Registry<W> {
    open: BTreeMap<&'static str, Open<W>>,
    places: BTreeMap<&'static str, Geometry>,
    /// Full screen now, or when last closed.
    saved_fullscreen: BTreeSet<&'static str>,
}

#[derive(Debug, PartialEq)]
pub enum Problem {
    NotOpen,
    Broken(String),
}

pub struct Windows<B: Backend> {
    backend: B,
    base_url: String,
    path: PathBuf,
    changed: Arc<Notify>,
    numbers: AtomicU64,
    /// One opening or full screen change at a time. The windows' events never take it.
    acting: Mutex<()>,
    /// The windows' events take it, on the main thread: never held while a window is asked something.
    registry: Mutex<Registry<B::Window>>,
}

pub type AppWindows = Windows<TauriBackend>;

type Answer = Result<Json<Value>, Failure>;

fn read(path: &Path) -> (BTreeMap<&'static str, Geometry>, BTreeSet<&'static str>) {
    let data = settings::read(path).ok().flatten().unwrap_or_default();
    let places = KINDS.iter().filter_map(|kind| Some((kind.id, Geometry::read(&data["windows"][kind.id])?)));
    let listed = data["fullscreen"].as_array().into_iter().flatten();
    (places.collect(), listed.filter_map(|id| Some(kind(id.as_str()?)?.id)).collect())
}

impl<B: Backend> Windows<B> {
    pub fn new(backend: B, base_url: String, path: PathBuf, changed: Arc<Notify>) -> Self {
        let (places, saved_fullscreen) = read(&path);
        let registry = Mutex::new(Registry { open: BTreeMap::new(), places, saved_fullscreen });
        Self { backend, base_url, path, changed, numbers: AtomicU64::new(0), acting: Mutex::default(), registry }
    }

    fn registry(&self) -> MutexGuard<'_, Registry<B::Window>> {
        self.registry.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn acting(&self) -> MutexGuard<'_, ()> {
        self.acting.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn listed(&self, wanted: impl Fn(&Open<B::Window>) -> bool) -> Vec<&'static str> {
        let registry = self.registry();
        KINDS.iter().map(|kind| kind.id).filter(|id| registry.open.get(id).is_some_and(&wanted)).collect()
    }

    pub fn open_tabs(&self) -> Vec<&'static str> {
        let mut open = self.listed(|_| true);
        open.retain(|id| *id != MAIN);
        open
    }

    pub fn fullscreen(&self) -> Vec<&'static str> {
        self.listed(|open| open.fullscreen)
    }

    pub fn open_main(&self) -> Result<(), String> {
        self.open(&KINDS[0])
    }

    /// The app was started again. False when the main window is closed.
    pub fn show_main(&self) -> bool {
        let _one = self.acting();
        let main = self.registry().open.get(MAIN).map(|open| open.window.clone());
        main.inspect(|window| window.bring_to_front()).is_some()
    }

    /// Open a window, or bring it to the front when it is open already.
    fn open(&self, kind: &'static Kind) -> Result<(), String> {
        let _one = self.acting();
        let existing = self.registry().open.get(kind.id).map(|open| open.window.clone());
        if let Some(window) = existing {
            window.bring_to_front();
            return Ok(());
        }
        let (label, url) = if kind.id == MAIN {
            (MAIN.to_owned(), self.base_url.clone())
        } else {
            let number = self.numbers.fetch_add(1, Ordering::Relaxed);
            (format!("{}-{number}", kind.id), format!("{}?window={id}#{id}", self.base_url, id = kind.id))
        };
        let window = self.backend.create(&label, kind, &url)?;
        let (place, fullscreen) = {
            let mut registry = self.registry();
            let fullscreen = registry.saved_fullscreen.contains(kind.id);
            registry.open.insert(kind.id, Open { label, window: window.clone(), fullscreen });
            (registry.places.get(kind.id).copied(), fullscreen)
        };
        window.show(place.filter(|place| self.backend.on_screen(*place)), fullscreen);
        self.changed.notify_one();
        Ok(())
    }

    fn set_fullscreen(&self, id: &'static str, on: bool) -> Result<(), Problem> {
        let _one = self.acting();
        let window = {
            let mut registry = self.registry();
            let open = registry.open.get_mut(id).ok_or(Problem::NotOpen)?;
            if open.fullscreen == on {
                return Ok(());
            }
            // Marked before the change: the moves it causes must not become the saved position.
            open.fullscreen = true;
            open.window.clone()
        };
        let result = window.set_fullscreen(on);
        {
            let mut registry = self.registry();
            // Closed meanwhile: it opens again as it was.
            if let Some(open) = registry.open.get_mut(id) {
                open.fullscreen = on == result.is_ok();
                if result.is_ok() {
                    if on {
                        registry.saved_fullscreen.insert(id);
                    } else {
                        registry.saved_fullscreen.remove(id);
                    }
                    self.save(&registry);
                }
            }
        }
        self.changed.notify_one();
        result.map_err(Problem::Broken)
    }

    fn close(&self, id: &str) {
        let _one = self.acting();
        // Forgotten first: opened again at once, the tab gets a new window, not the one that is closing.
        let window = self.registry().open.get(id).map(|open| (open.label.clone(), open.window.clone()));
        if let Some((label, window)) = window {
            self.closed(&label);
            window.close();
        }
    }

    /// The main window closed: keep every position, then close the others.
    pub fn close_all(&self) {
        let open = {
            let mut registry = self.registry();
            self.save(&registry);
            std::mem::take(&mut registry.open)
        };
        open.iter().filter(|(id, _)| **id != MAIN).for_each(|(_, open)| open.window.close());
    }

    /// A window moved or changed size. On the main thread.
    pub fn moved(&self, label: &str) {
        let mut registry = self.registry();
        let found = registry.open.iter().find(|(_, open)| open.label == label && !open.fullscreen);
        let place = found.and_then(|(id, open)| Some((*id, open.window.geometry()?.usable()?)));
        if let Some((id, place)) = place {
            registry.places.insert(id, place);
        }
    }

    /// A tab's window closed, by its cross (on the main thread) or by the app.
    pub fn closed(&self, label: &str) {
        let mut registry = self.registry();
        let count = registry.open.len();
        registry.open.retain(|_, open| open.label != label);
        if registry.open.len() != count {
            self.save(&registry);
            self.changed.notify_one();
        }
    }

    fn save(&self, registry: &Registry<B::Window>) {
        let places: serde_json::Map<_, _> =
            registry.places.iter().map(|(id, place)| ((*id).to_owned(), place.view())).collect();
        let mut data = json!({"version": 1, "windows": places});
        let ids = KINDS.iter().map(|kind| kind.id);
        let fullscreen: Vec<_> = ids.filter(|id| registry.saved_fullscreen.contains(id)).collect();
        if !fullscreen.is_empty() {
            data["fullscreen"] = json!(fullscreen);
        }
        // Losing a position is not worth an error message.
        let _ = settings::write(&self.path, &data);
    }
}

// --- links to web pages ---------------------------------------------------------------------------------------

/// The sites the interface links to: nothing else is ever opened.
fn may_open(url: &Url) -> bool {
    url.scheme() == "https" && matches!(url.host_str(), Some("github.com" | "ko-fi.com" | "scmdb.net" | "uexcorp.space" | "www.elgato.com" | "sammgelfond.github.io"))
}

/// A link of the page (`target="_blank"`), in the player's browser.
fn open_link(url: &Url) {
    if !may_open(url) {
        return say!("A link was not opened: its site is not one of the app's.");
    }
    open_in_browser(url.as_str());
}

/// An address already checked.
pub fn open_in_browser(url: &str) {
    // With a made-up game, nothing leaves the app: see CLAUDE.md.
    if std::env::var_os("CT_GAME_FOLDER").is_some() {
        return say!("Link: {url}");
    }
    let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, address) = (wide("open"), wide(url));
    // On its own thread: a browser may take a while to start, and the window must not wait.
    thread::spawn(move || {
        // SAFETY: both texts end with a zero and outlive the call.
        let result = unsafe {
            ShellExecuteW(ptr::null_mut(), verb.as_ptr(), address.as_ptr(), ptr::null(), ptr::null(), SW_SHOWNORMAL)
        };
        if result as usize <= 32 {
            say!("Windows could not open a link (error {}).", result as usize);
        }
    });
}

// --- the real windows -----------------------------------------------------------------------------------------

/// Never `set_focus()`, nor a window built full screen: to take the focus, the window library (tao) may then
/// press Alt, and this app sends no key the player did not press.
pub struct TauriBackend(pub AppHandle);

#[derive(Clone)]
pub struct TauriWindow {
    window: WebviewWindow,
    /// The HWND, as a number so that it can go from one thread to another.
    handle: isize,
}

/// The windows share one page process (`WEBVIEW_OPTIONS`): when it dies, each of them loads its page again. Not twice in
/// a row: a page that keeps failing is left as it is.
pub fn reload_after_a_crash(window: &WebviewWindow) {
    const NOT_AGAIN_FOR: Duration = Duration::from_secs(30);
    let label = window.label().to_owned();
    let watched = window.with_webview(move |webview| {
        let last = Cell::new(None::<Instant>);
        let failed = ProcessFailedEventHandler::create(Box::new(move |view, event| {
            let (Some(view), Some(event)) = (view, event) else { return Ok(()) };
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            // SAFETY: WebView2 lends both for the call, on the windows' own thread; `kind` outlives it.
            unsafe { event.ProcessFailedKind(&mut kind)? };
            if kind != COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                return Ok(());
            }
            if last.replace(Some(Instant::now())).is_some_and(|last| last.elapsed() < NOT_AGAIN_FOR) {
                say!("The page of the window {label} stopped again: left as it is.");
                return Ok(());
            }
            say!("The page of the window {label} stopped: loaded again.");
            // SAFETY: as above.
            unsafe { view.Reload() }
        }));
        let mut token = 0;
        // SAFETY: on the windows' own thread, where Tauri runs this; WebView2 keeps the handler.
        let added = unsafe { webview.controller().CoreWebView2().and_then(|view| view.add_ProcessFailed(&failed, &mut token)) };
        if let Err(error) = added {
            say!("A window's page is not watched: {error}");
        }
    });
    if let Err(error) = watched {
        say!("A window's page is not watched: {error}");
    }
}

impl TauriWindow {
    fn hwnd(&self) -> HWND {
        self.handle as HWND
    }
}

impl Backend for TauriBackend {
    type Window = TauriWindow;

    fn create(&self, label: &str, kind: &Kind, url: &str) -> Result<TauriWindow, String> {
        let url = WebviewUrl::External(url.parse().map_err(|_| "bad address")?);
        let window = WebviewWindowBuilder::new(&self.0, label, url)
            .title(kind.title)
            .inner_size(kind.size.0.into(), kind.size.1.into())
            .min_inner_size(kind.min_size.0.into(), kind.min_size.1.into())
            .center()
            .visible(false)
            // Tauri's own file drop would take the page's drag and drop (the editors) away.
            .disable_drag_drop_handler()
            // Every window's, so that they share one browser process.
            .data_directory(webview_folder())
            .additional_browser_args(WEBVIEW_OPTIONS)
            .on_new_window(|url, _| {
                open_link(&url);
                NewWindowResponse::Deny
            })
            .incognito(true)
            .build()
            .map_err(|error| error.to_string())?;
        reload_after_a_crash(&window);
        let handle = window.hwnd().map_err(|error| error.to_string())?.0 as isize;
        Ok(TauriWindow { window, handle })
    }

    fn on_screen(&self, place: Geometry) -> bool {
        // The title bar must be on a screen, or the window cannot be grabbed.
        let Geometry { x, y, width, .. } = place;
        let bar = RECT { left: x + 40, top: y, right: x + (width - 40).max(41), bottom: y + 30 };
        // SAFETY: `bar` outlives the call.
        !unsafe { MonitorFromRect(&bar, MONITOR_DEFAULTTONULL) }.is_null()
    }
}

impl Window for TauriWindow {
    fn show(&self, place: Option<Geometry>, fullscreen: bool) {
        if let Some(Geometry { x, y, width, height }) = place {
            let flags = SWP_NOZORDER | SWP_NOACTIVATE;
            // SAFETY: plain Win32 calls on a window of ours; they fail harmlessly if it is gone.
            unsafe {
                // Moved first: reaching a screen with another scale changes the size.
                SetWindowPos(self.hwnd(), ptr::null_mut(), x, y, 0, 0, flags | SWP_NOSIZE);
                SetWindowPos(self.hwnd(), ptr::null_mut(), x, y, width, height, flags);
            }
        }
        let _ = self.window.show();
        if fullscreen {
            let _ = self.window.set_fullscreen(true);
        }
    }

    fn bring_to_front(&self) {
        let _ = self.window.unminimize();
        let _ = self.window.show();
        // SAFETY: see show(). The player just clicked in this app: Windows allows it.
        unsafe { SetForegroundWindow(self.hwnd()) };
    }

    fn set_fullscreen(&self, on: bool) -> Result<(), String> {
        let changed = self.window.set_fullscreen(on);
        // The question waits for the change, and for the moves it causes.
        changed.and_then(|()| self.window.is_fullscreen()).map(|_| ()).map_err(|error| error.to_string())
    }

    fn close(&self) {
        let _ = self.window.destroy();
    }

    fn geometry(&self) -> Option<Geometry> {
        let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        // SAFETY: see show(); `rect` outlives the call.
        unsafe {
            let hwnd = self.hwnd();
            // No title bar: full screen.
            let bare = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32 & WS_CAPTION != WS_CAPTION;
            if IsZoomed(hwnd) != 0 || IsIconic(hwnd) != 0 || bare || GetWindowRect(hwnd, &mut rect) == 0 {
                return None;
            }
        }
        Some(Geometry { x: rect.left, y: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top })
    }
}

// --- routes ------------------------------------------------------------------------------------------------------

pub fn routes() -> Router<Shared> {
    Router::new()
        .route("/api/windows/open", post(open_tab))
        .route("/api/windows/close", post(close_tab))
        .route("/api/windows/fullscreen", post(set_fullscreen))
}

fn tab_of(body: &Value) -> Result<&'static Kind, Failure> {
    let tab = body["tab"].as_str().and_then(kind).filter(|kind| kind.id != MAIN);
    tab.ok_or_else(|| "Unknown tab.".into())
}

fn refused(problem: &str) -> Failure {
    Failure(StatusCode::CONFLICT, problem.into())
}

/// The windows wait for the main thread: not on the server's threads.
async fn aside<T: Send + 'static>(what: &str, work: impl FnOnce() -> T + Send + 'static) -> Result<T, Failure> {
    tokio::task::spawn_blocking(work).await.map_err(|_| Failure::broken(what, "the window did not answer"))
}

async fn open_tab(State(app): State<Shared>, Body(body): Body) -> Answer {
    const WHAT: &str = "Could not open the window";
    let tab = tab_of(&body)?;
    if app.windows().is_none() {
        return Err(refused("Separate windows are only available in the desktop app."));
    }
    let worker = app.clone();
    let opened = aside(WHAT, move || worker.windows().map_or(Ok(()), |windows| windows.open(tab))).await?;
    opened.map_err(|problem| Failure::broken(WHAT, problem))?;
    Ok(Json(json!({"detached": app.windows().map(Windows::open_tabs)})))
}

async fn close_tab(State(app): State<Shared>, Body(body): Body) -> Answer {
    let tab = tab_of(&body)?;
    aside("Could not close the window", move || app.windows().map(|windows| windows.close(tab.id))).await?;
    Ok(Json(json!({"closed": tab.id})))
}

/// `{window: "main" or a tab, on}`: the real Windows full screen (F11 in the page).
async fn set_fullscreen(State(app): State<Shared>, Body(body): Body) -> Answer {
    const WHAT: &str = "Could not change full screen";
    let window = body["window"].as_str().and_then(kind).ok_or("Unknown window.")?.id;
    let on = body["on"].as_bool().ok_or("'on' must be true or false.")?;
    if app.windows().is_none() {
        return Err(refused("Full screen is only available in the desktop app."));
    }
    let worker = app.clone();
    let done = aside(WHAT, move || worker.windows().map_or(Ok(()), |windows| windows.set_fullscreen(window, on)));
    done.await?.map_err(|problem| match problem {
        Problem::NotOpen => refused("This window is not open."),
        Problem::Broken(why) => Failure::broken(WHAT, why),
    })?;
    Ok(Json(json!({"fullscreen": app.windows().map(Windows::fullscreen)})))
}

#[cfg(test)]
mod tests {
    use std::{fs, rc::Rc};

    use super::*;

    const RECT: Geometry = Geometry { x: 2000, y: 100, width: 900, height: 640 };

    #[derive(Default)]
    struct Log {
        created: Vec<[String; 3]>,
        shown: Vec<(Option<Geometry>, bool)>,
        fronted: usize,
        toggles: Vec<bool>,
        closed: Vec<String>,
        geometry: Option<Geometry>,
        refuse: bool,
    }

    struct Fake {
        log: Rc<Mutex<Log>>,
        on_screen: bool,
    }

    #[derive(Clone)]
    struct FakeWindow(Rc<Mutex<Log>>, String);

    impl Backend for Fake {
        type Window = FakeWindow;

        fn create(&self, label: &str, kind: &Kind, url: &str) -> Result<FakeWindow, String> {
            self.log.lock().unwrap().created.push([label, kind.title, url].map(str::to_owned));
            Ok(FakeWindow(self.log.clone(), label.into()))
        }

        fn on_screen(&self, _: Geometry) -> bool {
            self.on_screen
        }
    }

    impl Window for FakeWindow {
        fn show(&self, place: Option<Geometry>, fullscreen: bool) {
            self.0.lock().unwrap().shown.push((place, fullscreen));
        }

        fn bring_to_front(&self) {
            self.0.lock().unwrap().fronted += 1;
        }

        fn set_fullscreen(&self, on: bool) -> Result<(), String> {
            let mut log = self.0.lock().unwrap();
            log.toggles.push(on);
            if log.refuse { Err("no".into()) } else { Ok(()) }
        }

        fn close(&self) {
            self.0.lock().unwrap().closed.push(self.1.clone());
        }

        fn geometry(&self) -> Option<Geometry> {
            self.0.lock().unwrap().geometry
        }
    }

    struct Desk {
        path: PathBuf,
        log: Rc<Mutex<Log>>,
    }

    impl Desk {
        fn new() -> Self {
            Self { path: settings::test_folder().join("windows.json"), log: Rc::default() }
        }

        fn start(&self, on_screen: bool) -> Windows<Fake> {
            let backend = Fake { log: self.log.clone(), on_screen };
            Windows::new(backend, "http://127.0.0.1:1234/".into(), self.path.clone(), Arc::default())
        }

        fn log(&self) -> MutexGuard<'_, Log> {
            self.log.lock().unwrap()
        }

        fn last_shown(&self) -> (Option<Geometry>, bool) {
            *self.log().shown.last().unwrap()
        }

        fn write(&self, data: Value) {
            settings::write(&self.path, &data).unwrap();
        }

        fn file(&self) -> Value {
            settings::read(&self.path).unwrap().unwrap()
        }

        fn place(&self, windows: &Windows<Fake>, label: &str, place: Geometry) {
            self.log().geometry = Some(place);
            windows.moved(label);
        }
    }

    impl Drop for Desk {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(self.path.parent().unwrap());
        }
    }

    fn cockpit() -> &'static Kind {
        kind("cockpit").unwrap()
    }

    #[test]
    fn only_the_apps_own_sites_open_in_the_browser() {
        let may = |url: &str| may_open(&url.parse().unwrap());
        assert!(may("https://github.com/sammgelfond/citizen-telemetry-voices"));
        assert!(may("https://ko-fi.com/sammgelfond"));
        for url in ["http://github.com/", "https://github.com.example.org/", "file:///C:/Windows/notepad.exe", "ms-settings:"] {
            assert!(!may(url), "{url}");
        }
    }

    #[test]
    fn every_link_of_the_interface_opens() {
        let mut links = Vec::new();
        for source in fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../web/src")).unwrap() {
            let path = source.unwrap().path();
            if path.extension().is_some_and(|kind| kind == "svelte" || kind == "ts") {
                let text = fs::read_to_string(path).unwrap();
                let found = text.split("https://").skip(1).filter_map(|rest| rest.split(['"', '`', '\'', '<', ' ', ')', '$']).next());
                links.extend(found.map(|rest| format!("https://{rest}")));
            }
        }
        assert!(links.len() > 6, "{links:?}");
        for link in links {
            assert!(may_open(&link.parse().unwrap()), "{link}");
        }
    }

    #[test]
    fn opening_twice_brings_the_window_to_the_front() {
        let desk = Desk::new();
        let windows = desk.start(true);
        windows.open(cockpit()).unwrap();
        windows.open(cockpit()).unwrap();
        let expected = ["cockpit-0", "Star Citizen | Cockpit", "http://127.0.0.1:1234/?window=cockpit#cockpit"];
        assert_eq!(desk.log().created, [expected]);
        assert_eq!(desk.log().fronted, 1);
        assert_eq!(windows.open_tabs(), ["cockpit"]);
    }

    #[test]
    fn a_closed_window_opens_again_where_it_was() {
        let desk = Desk::new();
        let windows = desk.start(true);
        windows.open(cockpit()).unwrap();
        desk.place(&windows, "cockpit-0", RECT);
        windows.closed("cockpit-0");
        assert!(windows.open_tabs().is_empty());
        assert_eq!(desk.file(), json!({"version": 1, "windows": {"cockpit": RECT.view()}}));
        windows.open(cockpit()).unwrap();
        windows.closed("cockpit-0"); // late news of the first one
        assert_eq!(windows.open_tabs(), ["cockpit"]);
        windows.close("cockpit");
        assert!(windows.open_tabs().is_empty());
        windows.open(cockpit()).unwrap(); // at once, before Windows says the other is gone
        assert_eq!(desk.log().closed, ["cockpit-1"]);
        assert_eq!(desk.log().created.len(), 3);

        desk.start(true).open(cockpit()).unwrap();
        assert_eq!(desk.last_shown(), (Some(RECT), false));
        desk.start(false).open(cockpit()).unwrap(); // that screen is gone
        assert_eq!(desk.last_shown(), (None, false));
    }

    #[test]
    fn closing_the_main_window_saves_then_closes_the_others() {
        let desk = Desk::new();
        let windows = desk.start(true);
        windows.open_main().unwrap();
        windows.open(cockpit()).unwrap();
        windows.open(kind("alerts").unwrap()).unwrap();
        assert_eq!(desk.log().created[0], ["main", "Star Citizen | Flight Telemetry", "http://127.0.0.1:1234/"]);
        assert_eq!(windows.open_tabs(), ["alerts", "cockpit"]);
        desk.place(&windows, "main", RECT);
        assert!(windows.show_main());
        windows.closed("main");
        assert!(!windows.show_main());
        assert_eq!(desk.log().fronted, 1);
        windows.close_all();
        assert_eq!(desk.log().closed, ["alerts-1", "cockpit-0"]);
        assert!(windows.open_tabs().is_empty());
        assert_eq!(desk.file()["windows"], json!({"main": RECT.view()}));
        desk.start(true).open_main().unwrap();
        assert_eq!(desk.last_shown(), (Some(RECT), false));
    }

    #[test]
    fn full_screen_changes_once_and_is_remembered() {
        let desk = Desk::new();
        let windows = desk.start(true);
        windows.open_main().unwrap();
        windows.open(cockpit()).unwrap();
        windows.set_fullscreen("cockpit", true).unwrap();
        windows.set_fullscreen("cockpit", true).unwrap();
        assert_eq!(desk.log().toggles, [true]);
        assert_eq!(windows.fullscreen(), ["cockpit"]);
        assert_eq!(desk.file()["fullscreen"], json!(["cockpit"]));

        windows.closed("cockpit-0");
        assert!(windows.fullscreen().is_empty());
        windows.open(cockpit()).unwrap();
        assert_eq!(desk.last_shown(), (None, true));
        assert_eq!(windows.fullscreen(), ["cockpit"]);
        windows.set_fullscreen("cockpit", false).unwrap();
        assert_eq!(desk.file().get("fullscreen"), None);

        windows.set_fullscreen("main", true).unwrap();
        desk.place(&windows, "main", Geometry { x: 0, y: 0, width: 1920, height: 1080 });
        windows.close_all();
        assert_eq!(desk.file(), json!({"version": 1, "windows": {}, "fullscreen": ["main"]}));
        let again = desk.start(true);
        again.open_main().unwrap();
        assert_eq!(again.fullscreen(), ["main"]);
        assert_eq!(again.set_fullscreen("alerts", true), Err(Problem::NotOpen));
        desk.log().refuse = true;
        assert_eq!(again.set_fullscreen("main", false), Err(Problem::Broken("no".into())));
        assert_eq!(again.fullscreen(), ["main"]);
    }

    #[test]
    fn old_and_damaged_files_are_read_as_far_as_possible() {
        let desk = Desk::new();
        desk.write(json!({"version": 1, "windows": {"cockpit": RECT.view(), "nope": RECT.view()}}));
        assert_eq!(read(&desk.path), ([("cockpit", RECT)].into(), BTreeSet::new()));
        desk.write(json!({"version": 1, "windows": {}, "fullscreen": ["main", "nope", 3]}));
        assert_eq!(read(&desk.path), (BTreeMap::new(), ["main"].into()));
        desk.write(json!({"version": 1, "windows": [], "fullscreen": "main"}));
        assert_eq!(read(&desk.path), (BTreeMap::new(), BTreeSet::new()));
        let bad = [("width", json!(10)), ("x", json!(true)), ("y", json!(1_000_000_000)), ("height", json!(640.5))];
        for (key, value) in bad {
            let mut rect = RECT.view();
            rect[key] = value;
            assert_eq!(Geometry::read(&rect), None, "{key}");
        }
        assert_eq!(Geometry::read(&Value::Null), None);
    }
}
