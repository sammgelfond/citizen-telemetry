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
            GWL_EXSTYLE, GetSystemMetrics, GetWindowLongPtrW, GetWindowRect, HWND_TOPMOST, LWA_ALPHA, SM_CXSCREEN,
            SW_SHOWNOACTIVATE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetLayeredWindowAttributes, SetWindowLongPtrW,
            SetWindowPos, ShowWindow, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
            WS_EX_TRANSPARENT,
        },
    },
};

use crate::{huds::HudWindow, webview_folder};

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
            .incognito(true)
            .build()?;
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
