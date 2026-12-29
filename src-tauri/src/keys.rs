//! Key presses sent to the Star Citizen window, the way a keyboard would: bring the game to the front,
//! press the key the player bound, let it go. Hardware scan codes, so the keyboard layout does not matter.

use std::{
    fmt,
    sync::{
        Arc, Mutex, TryLockError,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

use serde_json::Value;
use windows_sys::Win32::{
    Foundation::HWND,
    UI::{
        Input::KeyboardAndMouse::{
            INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, SendInput,
        },
        WindowsAndMessaging::{
            FindWindowExW, GetForegroundWindow, GetWindowTextW, IsIconic, SW_RESTORE, SetForegroundWindow, ShowWindow,
        },
    },
};

use crate::{
    controls::{DOUBLE_TAP_GAP_MS, MAX_HOLD_MS, MIN_HOLD_MS, TAP_MS, scan_code},
    game,
};

/// Time for the game to take the keyboard again once it is in front.
const FOCUS_SETTLE: Duration = Duration::from_millis(150);
const FOCUS_TIMEOUT: Duration = Duration::from_millis(500);
const MODIFIER_GAP: Duration = Duration::from_millis(20);

/// Why no key reached the game.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Problem {
    Busy,
    NoGame,
    /// Focus is never taken from what the player uses, unless the press came from a click on this PC.
    NotInFront,
    NoFocus,
    Blocked,
    BadKey,
}

impl fmt::Display for Problem {
    fn fmt(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
        formatter.write_str(match self {
            Self::Busy => "Another key press is still running.",
            Self::NoGame => "Star Citizen window not found. Is the game running?",
            Self::NotInFront => "Star Citizen is not the active window, so no key was sent.",
            Self::NoFocus => "Could not bring Star Citizen to the front, so no key was sent.",
            Self::Blocked => {
                "Windows blocked the key press. If Star Citizen runs as administrator, run this app the same way."
            }
            Self::BadKey => "Unsupported key.",
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Focus {
    Already,
    Switched,
    Failed,
}

/// The keyboard and the game's window: Windows' own, or a fake one that sends nothing.
pub trait Keyboard: Send + Sync {
    fn find_game(&self) -> Option<isize>;
    fn is_in_front(&self, window: isize) -> bool;
    fn focus(&self, window: isize) -> Focus;
    /// One key down or up; false when Windows refused it.
    fn send(&self, scan: u16, extended: bool, up: bool) -> bool;
}

pub struct Sender {
    keyboard: Box<dyn Keyboard>,
    /// One press at a time: a second click never mixes with a running one.
    pressing: Mutex<()>,
    /// Presses made at the same moment, first come first served (`press.rs` waits here, for a short while).
    pub turn: Arc<tokio::sync::Mutex<()>>,
    closing: AtomicBool,
}

impl Sender {
    /// With a test game folder (`CT_GAME_FOLDER`), keys are only printed: never sent.
    pub fn new() -> Self {
        if game::is_test() { Self::with(Box::new(Printed)) } else { Self::with(Box::new(Windows)) }
    }

    pub fn with(keyboard: Box<dyn Keyboard>) -> Self {
        Self { keyboard, pressing: Mutex::new(()), turn: Arc::default(), closing: AtomicBool::new(false) }
    }

    pub fn find_game(&self) -> Option<isize> {
        self.keyboard.find_game()
    }

    pub fn game_is_open(&self) -> bool {
        self.find_game().is_some()
    }

    /// Presses a saved key in the game, for a tap, the two quick taps of a `doubleTap` key, or `hold_ms`. `only_in_front`: not if the player uses
    /// another window. Blocks until the key is up again.
    pub fn press(&self, key: &Value, hold_ms: Option<i64>, only_in_front: bool) -> Result<(), Problem> {
        let _pressing = match self.pressing.try_lock() {
            Ok(guard) => guard,
            Err(TryLockError::Poisoned(poisoned)) => poisoned.into_inner(),
            Err(TryLockError::WouldBlock) => return Err(Problem::Busy),
        };
        if self.closing.load(Ordering::Relaxed) {
            return Err(Problem::Busy);
        }
        let events = key_events(key).ok_or(Problem::BadKey)?;
        let window = self.keyboard.find_game().ok_or(Problem::NoGame)?;
        if only_in_front {
            if !self.keyboard.is_in_front(window) {
                return Err(Problem::NotInFront);
            }
        } else {
            match self.keyboard.focus(window) {
                Focus::Already => {}
                Focus::Switched => thread::sleep(FOCUS_SETTLE),
                Focus::Failed => return Err(Problem::NoFocus),
            }
        }
        let mut down = Vec::new();
        let mut result = Ok(());
        for &(scan, extended) in &events {
            if !down.is_empty() {
                thread::sleep(MODIFIER_GAP);
            }
            if !self.keyboard.send(scan, extended, false) {
                result = Err(Problem::Blocked);
                break;
            }
            down.push((scan, extended));
        }
        if result.is_ok() {
            self.hold(Duration::from_millis(hold_ms.map_or(TAP_MS, |ms| ms.clamp(MIN_HOLD_MS, MAX_HOLD_MS)) as u64));
            if key["doubleTap"] == true && hold_ms.is_none() {
                result = self.tap_again(&mut down);
            }
        }
        // Whatever went down goes up again, even after a failure.
        for (scan, extended) in down.into_iter().rev() {
            self.keyboard.send(scan, extended, true);
            thread::sleep(MODIFIER_GAP);
        }
        result
    }

    /// The second tap of a double tap: the modifiers stay down, as under a player's fingers.
    fn tap_again(&self, down: &mut Vec<(u16, bool)>) -> Result<(), Problem> {
        let Some(&(scan, extended)) = down.last() else { return Ok(()) };
        self.keyboard.send(scan, extended, true);
        down.pop();
        self.hold(Duration::from_millis(DOUBLE_TAP_GAP_MS as u64));
        if self.closing.load(Ordering::Relaxed) {
            return Ok(());
        }
        if !self.keyboard.send(scan, extended, false) {
            return Err(Problem::Blocked);
        }
        down.push((scan, extended));
        self.hold(Duration::from_millis(TAP_MS as u64));
        Ok(())
    }

    /// Cut short when the app closes.
    fn hold(&self, time: Duration) {
        let end = Instant::now() + time;
        while !self.closing.load(Ordering::Relaxed) {
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return;
            }
            thread::sleep(left.min(Duration::from_millis(20)));
        }
    }

    /// The app closes: no new press, and a key still down goes up first. Blocks for a moment.
    pub fn close(&self) {
        self.closing.store(true, Ordering::Relaxed);
        drop(self.pressing.lock());
    }
}

/// What goes down, in order: the modifiers, then the key.
fn key_events(key: &Value) -> Option<Vec<(u16, bool)>> {
    let mut events = Vec::new();
    // The right-hand Ctrl and Alt are "extended" keys; the right-hand Shift has a code of its own.
    for (name, right_name, left, right) in [
        ("ctrl", "rightCtrl", (0x1D, false), (0x1D, true)),
        ("shift", "rightShift", (0x2A, false), (0x36, false)),
        ("alt", "rightAlt", (0x38, false), (0x38, true)),
    ] {
        if key[name] == true {
            events.push(if key[right_name] == true { right } else { left });
        }
    }
    events.push(scan_code(key["code"].as_str()?)?);
    Some(events)
}

// --- Windows ------------------------------------------------------------------------------------------------

struct Windows;

fn in_front(window: HWND) -> bool {
    // SAFETY: plain Win32 calls; a window that is gone only answers no.
    unsafe { GetForegroundWindow() == window && IsIconic(window) == 0 }
}

impl Keyboard for Windows {
    fn find_game(&self) -> Option<isize> {
        let class: Vec<u16> = "CryENGINE\0".encode_utf16().collect();
        let mut window: HWND = std::ptr::null_mut();
        loop {
            let mut title = [0u16; 256];
            // SAFETY: `class` ends with a zero and `title` is as long as said.
            let length = unsafe {
                window = FindWindowExW(std::ptr::null_mut(), window, class.as_ptr(), std::ptr::null());
                if window.is_null() {
                    return None;
                }
                GetWindowTextW(window, title.as_mut_ptr(), title.len() as i32)
            };
            if String::from_utf16_lossy(&title[..length.max(0) as usize]).starts_with("Star Citizen") {
                return Some(window as isize);
            }
        }
    }

    fn is_in_front(&self, window: isize) -> bool {
        in_front(window as HWND)
    }

    fn focus(&self, window: isize) -> Focus {
        let window = window as HWND;
        if in_front(window) {
            return Focus::Already;
        }
        // SAFETY: plain Win32 calls; they fail harmlessly if the window is gone.
        unsafe {
            if IsIconic(window) != 0 {
                ShowWindow(window, SW_RESTORE);
            }
            SetForegroundWindow(window);
        }
        let end = Instant::now() + FOCUS_TIMEOUT;
        while Instant::now() < end {
            thread::sleep(Duration::from_millis(10));
            if in_front(window) {
                return Focus::Switched;
            }
        }
        Focus::Failed
    }

    fn send(&self, scan: u16, extended: bool, up: bool) -> bool {
        let mut flags = KEYEVENTF_SCANCODE;
        if extended {
            flags |= KEYEVENTF_EXTENDEDKEY;
        }
        if up {
            flags |= KEYEVENTF_KEYUP;
        }
        let key = KEYBDINPUT { wVk: 0, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 };
        let input = INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: key } };
        // SAFETY: one INPUT, with its size.
        unsafe { SendInput(1, &input, size_of::<INPUT>() as i32) == 1 }
    }
}

// --- tests and tools --------------------------------------------------------------------------------------------

/// A game always in front, whose keys are only printed.
struct Printed;

impl Keyboard for Printed {
    fn find_game(&self) -> Option<isize> {
        Some(1)
    }

    fn is_in_front(&self, _: isize) -> bool {
        true
    }

    fn focus(&self, _: isize) -> Focus {
        Focus::Already
    }

    fn send(&self, scan: u16, extended: bool, up: bool) -> bool {
        println!("test key {scan:#04x}{} {}", if extended { " extended" } else { "" }, if up { "up" } else { "down" });
        true
    }
}

#[cfg(test)]
pub mod tests {
    use std::sync::Arc;

    use serde_json::json;

    use super::*;

    /// A made-up game window: records the keys, sends nothing.
    pub struct Fake {
        pub events: Mutex<Vec<(u16, bool, bool)>>,
        pub focused: Mutex<u32>,
        pub in_front: AtomicBool,
        pub focus: Focus,
        pub running: bool,
        pub refused: Option<u16>,
    }

    impl Default for Fake {
        fn default() -> Self {
            Self {
                events: Mutex::default(),
                focused: Mutex::default(),
                in_front: AtomicBool::new(true),
                focus: Focus::Already,
                running: true,
                refused: None,
            }
        }
    }

    impl Fake {
        /// The scan codes that went down, in order.
        pub fn downs(&self) -> Vec<u16> {
            self.events.lock().unwrap().iter().filter(|event| !event.2).map(|event| event.0).collect()
        }
    }

    impl Keyboard for Arc<Fake> {
        fn find_game(&self) -> Option<isize> {
            self.running.then_some(42)
        }

        fn is_in_front(&self, _: isize) -> bool {
            self.in_front.load(Ordering::Relaxed)
        }

        fn focus(&self, _: isize) -> Focus {
            *self.focused.lock().unwrap() += 1;
            self.focus
        }

        fn send(&self, scan: u16, extended: bool, up: bool) -> bool {
            self.events.lock().unwrap().push((scan, extended, up));
            up || self.refused != Some(scan)
        }
    }

    fn sender(fake: Fake) -> (Arc<Fake>, Sender) {
        let fake = Arc::new(fake);
        (fake.clone(), Sender::with(Box::new(fake)))
    }

    #[test]
    fn modifiers_go_down_first_and_up_last() {
        let (fake, sender) = sender(Fake::default());
        let key = json!({"code": "KeyN", "ctrl": true, "shift": false, "alt": true, "rightAlt": true});
        sender.press(&key, None, false).unwrap();
        let expected = [(0x1D, false, false), (0x38, true, false), (0x31, false, false), (0x31, false, true), (0x38, true, true), (0x1D, false, true)];
        assert_eq!(*fake.events.lock().unwrap(), expected);
    }

    #[test]
    fn a_double_tap_is_two_quick_taps_under_the_same_modifiers() {
        let (fake, sender) = sender(Fake::default());
        let key = json!({"code": "KeyN", "alt": true, "doubleTap": true});
        let start = Instant::now();
        sender.press(&key, None, false).unwrap();
        assert!(start.elapsed() < Duration::from_millis(500), "quick enough for the game");
        let (down, up) = ((0x31, false, false), (0x31, false, true));
        assert_eq!(*fake.events.lock().unwrap(), [(0x38, false, false), down, up, down, up, (0x38, false, true)]);
        fake.events.lock().unwrap().clear();
        sender.press(&json!({"code": "KeyN", "doubleTap": true}), Some(50), false).unwrap();
        assert_eq!(*fake.events.lock().unwrap(), [down, up], "a long press is one press");
    }

    #[test]
    fn nothing_is_sent_without_the_game_in_front() {
        let key = json!({"code": "KeyN"});
        for (fake, only_in_front, problem) in [
            (Fake { running: false, ..Fake::default() }, false, Problem::NoGame),
            (Fake { focus: Focus::Failed, ..Fake::default() }, false, Problem::NoFocus),
            (Fake { in_front: false.into(), ..Fake::default() }, true, Problem::NotInFront),
        ] {
            let (fake, sender) = sender(fake);
            assert_eq!(sender.press(&key, None, only_in_front), Err(problem));
            assert!(fake.events.lock().unwrap().is_empty());
            assert!(!only_in_front || *fake.focused.lock().unwrap() == 0, "focus is not taken");
        }
        assert_eq!(sender(Fake::default()).1.press(&json!({"code": "Nope"}), None, false), Err(Problem::BadKey));
    }

    #[test]
    fn what_went_down_goes_up_when_windows_refuses_the_key() {
        let (fake, sender) = sender(Fake { refused: Some(0x31), ..Fake::default() });
        assert_eq!(sender.press(&json!({"code": "KeyN", "shift": true}), None, false), Err(Problem::Blocked));
        assert_eq!(*fake.events.lock().unwrap(), [(0x2A, false, false), (0x31, false, false), (0x2A, false, true)]);
    }

    #[test]
    fn closing_releases_a_held_key_and_one_press_runs_at_a_time() {
        let (fake, sender) = sender(Fake::default());
        let key = json!({"code": "KeyN"});
        thread::scope(|scope| {
            let held = scope.spawn(|| sender.press(&key, Some(3000), false));
            while fake.downs().is_empty() {
                thread::yield_now();
            }
            assert_eq!(sender.press(&key, None, false), Err(Problem::Busy));
            let start = Instant::now();
            sender.close();
            assert!(start.elapsed() < Duration::from_secs(1));
            assert_eq!(*fake.events.lock().unwrap(), [(0x31, false, false), (0x31, false, true)]);
            held.join().unwrap().unwrap();
        });
        assert_eq!(sender.press(&key, None, false), Err(Problem::Busy), "nothing after closing");
    }
}
