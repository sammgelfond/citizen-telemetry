//! The HUD windows over the game: frameless, always on top, see-through, and the mouse goes through.
//!
//! They never take the focus from the game: created hidden, shown without being activated, out of the
//! taskbar and Alt+Tab. MOVE HUDS turns the mouse back on so the player can drag them.

use std::{
    collections::HashMap,
    sync::{
        Mutex, MutexGuard,
        atomic::{AtomicU64, Ordering},
    },
};

use serde_json::{Value, json};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows_sys::Win32::{
    Foundation::{HWND, POINT, RECT},
    Graphics::Gdi::{MONITOR_DEFAULTTONULL, MonitorFromPoint},
    UI::{
        HiDpi::GetDpiForWindow,
        WindowsAndMessaging::{
            GW_HWNDPREV, GWL_EXSTYLE, GetSystemMetrics, GetWindow, GetWindowLongPtrW, GetWindowRect, HWND_TOPMOST, LWA_ALPHA, SM_CXSCREEN,
            SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetLayeredWindowAttributes, SetWindowLongPtrW,
            SetWindowPos, ShowWindow, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TRANSPARENT,
        },
    },
};

use crate::{WEBVIEW_OPTIONS, huds::HudWindow, webview_folder, windows::reload_after_a_crash};

/// A new HUD opens at the top centre of the main screen.
const TOP_MARGIN: i32 = 32;

struct Open {
    window: WebviewWindow,
    size: (i32, i32),
}

#[derive(Default)]
struct Windows {
    open: HashMap<String, Open>,
    moving: bool,
    off: bool,
}

/// Call it from any thread but the main one, which the windows need to answer.
pub struct HudWindows {
    app: AppHandle,
    /// In each window's label: a HUD hidden then shown at once does not meet its closing window's.
    numbers: AtomicU64,
    base_url: String,
    windows: Mutex<Windows>,
}

fn hwnd(window: &WebviewWindow) -> Option<HWND> {
    window.hwnd().ok().map(|handle| handle.0 as HWND)
}

fn set_styles(hwnd: HWND, click_through: bool) {
    // SAFETY: plain Win32 calls on a window of ours; they fail harmlessly if it is gone.
    unsafe {
        let mut style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        style = (style | WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) & !(WS_EX_APPWINDOW | WS_EX_TRANSPARENT);
        if click_through {
            style |= WS_EX_TRANSPARENT;
        }
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style as isize);
        SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
    }
}

fn rect(hwnd: HWND) -> Option<RECT> {
    let mut rect = RECT { left: 0, top: 0, right: 0, bottom: 0 };
    // SAFETY: `rect` outlives the call.
    (unsafe { GetWindowRect(hwnd, &mut rect) } != 0).then_some(rect)
}

fn move_to(hwnd: HWND, (x, y): (i32, i32)) {
    // SAFETY: see set_styles().
    unsafe { SetWindowPos(hwnd, HWND_TOPMOST, x, y, 0, 0, SWP_NOSIZE | SWP_NOACTIVATE) };
}

/// The page gets exactly this many CSS pixels, on the screen the window is on.
fn set_size(hwnd: HWND, (width, height): (i32, i32)) {
    // SAFETY: see set_styles().
    unsafe {
        let scale = f64::from(GetDpiForWindow(hwnd).max(96)) / 96.0;
        let physical = |value: i32| (f64::from(value) * scale).round() as i32;
        SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, physical(width), physical(height), SWP_NOMOVE | SWP_NOACTIVATE);
    }
}

/// Whether `other` is drawn over `hwnd`.
fn is_under(hwnd: HWND, other: HWND) -> bool {
    let mut above = hwnd;
    // Windows may reorder them meanwhile: never walk forever.
    for _ in 0..2000 {
        // SAFETY: no pointer involved; a window that is gone answers null.
        above = unsafe { GetWindow(above, GW_HWNDPREV) };
        if above.is_null() {
            return false;
        }
        if above == other {
            return true;
        }
    }
    false
}

/// Back over the others, without moving nor taking the focus.
fn raise(hwnd: HWND) {
    // SAFETY: see set_styles().
    unsafe { SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) };
}

fn on_screen((x, y): (i32, i32)) -> bool {
    // SAFETY: no pointer involved.
    !unsafe { MonitorFromPoint(POINT { x: x + 20, y: y + 10 }, MONITOR_DEFAULTTONULL) }.is_null()
}

impl HudWindows {
    pub fn new(app: AppHandle, base_url: String) -> Self {
        Self { app, numbers: AtomicU64::new(0), base_url, windows: Mutex::default() }
    }

    fn windows(&self) -> MutexGuard<'_, Windows> {
        self.windows.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn main_window(&self) -> Option<WebviewWindow> {
        self.app.get_webview_window("main")
    }

    pub fn state(&self) -> Value {
        let windows = self.windows();
        let mut open: Vec<_> = windows.open.keys().collect();
        open.sort();
        json!({"available": true, "open": open, "moving": windows.moving, "off": windows.off})
    }

    /// Each screen's place and size in physical pixels, and its scale.
    pub fn screens(&self) -> Vec<Value> {
        let main = self.app.primary_monitor().ok().flatten().map(|screen| *screen.position());
        let screens = self.app.available_monitors().unwrap_or_default();
        let view = screens.iter().map(|screen| {
            let (place, size) = (screen.position(), screen.size());
            json!({
                "x": place.x, "y": place.y, "width": size.width, "height": size.height,
                "scale": screen.scale_factor(), "primary": main == Some(*place),
            })
        });
        view.collect()
    }

    /// Open the shown HUDs, close the others, follow size changes.
    pub fn sync(&self, wanted: &[HudWindow]) -> Result<(), String> {
        let mut windows = self.windows();
        windows.open.retain(|id, open| {
            let keep = wanted.iter().any(|hud| hud.id == *id);
            if !keep {
                let _ = open.window.destroy();
            }
            keep
        });
        for hud in wanted {
            if let Some(open) = windows.open.get_mut(&hud.id) {
                if open.size != hud.size {
                    open.size = hud.size;
                    if let Some(hwnd) = hwnd(&open.window) {
                        set_size(hwnd, hud.size);
                    }
                }
                continue;
            }
            let window = self.open(hud, !windows.moving).map_err(|error| format!("Could not open the HUD: {error}"))?;
            windows.open.insert(hud.id.clone(), Open { window, size: hud.size });
        }
        Ok(())
    }

    fn open(&self, hud: &HudWindow, click_through: bool) -> Result<WebviewWindow, Box<dyn std::error::Error>> {
        let url = format!("{}?hud={}", self.base_url, hud.id).parse()?;
        let label = format!("hud-{}-{}", hud.id, self.numbers.fetch_add(1, Ordering::Relaxed));
        let window = WebviewWindowBuilder::new(&self.app, label, WebviewUrl::External(url))
            .title(format!("Star Citizen | HUD {}", hud.id))
            .inner_size(f64::from(hud.size.0), f64::from(hud.size.1))
            .decorations(false)
            .shadow(false)
            .transparent(true)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .focusable(false)
            .visible(false) // shown below, without taking the focus
            // Same as the main window's, so that they share one browser process.
            .data_directory(webview_folder())
            .additional_browser_args(WEBVIEW_OPTIONS)
            .incognito(true)
            .build()?;
        reload_after_a_crash(&window);
        let hwnd = hwnd(&window).ok_or("no window")?;
        set_styles(hwnd, click_through);
        let place = hud.place.filter(|place| on_screen(*place));
        if let Some(place) = place {
            move_to(hwnd, place); // first: the size follows the scale of the screen it is on
        }
        set_size(hwnd, hud.size);
        if place.is_none() {
            let width = rect(hwnd).map_or(0, |rect| rect.right - rect.left);
            // SAFETY: no pointer involved.
            let screen = unsafe { GetSystemMetrics(SM_CXSCREEN) };
            move_to(hwnd, (((screen - width) / 2).max(0), TOP_MARGIN));
        }
        // SAFETY: see set_styles().
        unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
        Ok(window)
    }

    /// The game may come over the HUDs when it takes the front again (Alt+Tab, a loading): put them back.
    /// Only the HUDs under the game move, so that another overlay is not fought with.
    pub fn keep_over(&self, find_game: impl FnOnce() -> Option<isize>) {
        let windows = self.windows();
        if windows.open.is_empty() {
            return;
        }
        let Some(game) = find_game() else { return };
        for hwnd in windows.open.values().filter_map(|open| hwnd(&open.window)) {
            if is_under(hwnd, game as HWND) {
                raise(hwnd);
            }
        }
    }

    /// Every HUD hidden for now, or shown again. Not saved: they are on at each start.
    pub fn set_off(&self, off: bool) {
        self.windows().off = off;
    }

    /// The HUD key.
    pub fn toggle_off(&self) {
        let mut windows = self.windows();
        windows.off = !windows.off;
    }

    /// MOVE HUDS on or off; turning it off returns where each HUD was left.
    pub fn set_moving(&self, on: bool) -> Vec<(String, (i32, i32))> {
        let mut windows = self.windows();
        let ended = std::mem::replace(&mut windows.moving, on) && !on;
        let mut places = Vec::new();
        for (id, open) in &windows.open {
            let Some(hwnd) = hwnd(&open.window) else { continue };
            set_styles(hwnd, !on);
            if let Some(rect) = rect(hwnd).filter(|_| ended) {
                places.push((id.clone(), (rect.left, rect.top)));
            }
        }
        places
    }

    /// The mouse button went down on a HUD during MOVE HUDS: Windows drags the window from here.
    pub fn drag(&self, id: &str) {
        let windows = self.windows();
        if let Some(open) = windows.open.get(id).filter(|_| windows.moving) {
            let _ = open.window.start_dragging();
        }
    }

    pub fn resize(&self, id: &str, size: (i32, i32)) {
        if let Some(open) = self.windows().open.get_mut(id) {
            open.size = size;
            if let Some(hwnd) = hwnd(&open.window) {
                set_size(hwnd, size);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use std::ptr;

    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DestroyWindow, WS_EX_TOPMOST, WS_POPUP,
    };

    use super::*;

    /// Never shown: the order of windows is kept for hidden ones too.
    fn hidden_window(style: u32) -> HWND {
        let class: Vec<u16> = "STATIC\0".encode_utf16().collect();
        // SAFETY: `class` ends with a zero; no other pointer.
        let window = unsafe {
            CreateWindowExW(
                style | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, class.as_ptr(), ptr::null(), WS_POPUP, 0, 0, 10, 10,
                ptr::null_mut(), ptr::null_mut(), ptr::null_mut(), ptr::null(),
            )
        };
        assert!(!window.is_null());
        window
    }

    #[test]
    fn a_hud_under_the_game_comes_back_over_it() {
        for game_style in [0, WS_EX_TOPMOST] {
            let (hud, game) = (hidden_window(WS_EX_TOPMOST), hidden_window(game_style));
            raise(game); // the game took the front, as a full screen window may
            assert!(is_under(hud, game));
            raise(hud);
            assert!(!is_under(hud, game));
            assert!(is_under(game, hud));
            // SAFETY: windows of this test, on its thread.
            unsafe {
                DestroyWindow(hud);
                DestroyWindow(game);
            }
        }
    }
}
