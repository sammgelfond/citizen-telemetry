//! The key that hides and shows every HUD, even while the game has the focus (`hud-hotkey.json`).
//!
//! The app only listens (Windows' RegisterHotKey, on a thread of its own): it sends no key. While it runs,
//! Windows keeps that key from every other program, the game included.

use std::{
    path::{Path, PathBuf},
    ptr,
    sync::{Mutex, MutexGuard, OnceLock, mpsc},
    thread,
    time::Duration,
};

use serde_json::{Value, json};
use windows_sys::Win32::{
    System::Threading::GetCurrentThreadId,
    UI::{
        Input::KeyboardAndMouse::{
            MAPVK_VSC_TO_VK_EX, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, MapVirtualKeyW, RegisterHotKey,
            UnregisterHotKey,
        },
        WindowsAndMessaging::{GetMessageW, MSG, PM_NOREMOVE, PeekMessageW, PostThreadMessageW, WM_APP, WM_HOTKEY},
    },
};

use crate::{
    controls::{scan_code, validate_key},
    server::Failure,
    settings,
};

/// The only key allowed without Ctrl, Shift or Alt: any other would stop working in the game.
const ALONE_OK: &str = "ScrollLock";
const NEEDS_MODIFIER: &str = "Add Ctrl, Shift or Alt: a key alone would stop working in Star Citizen while the app runs.";
const NOT_LISTENING: &str = "The HUD key could not be listened to.";
const TAKEN: &str = "Windows refused this key: another program uses it. Pick another one.";
const REBIND: u32 = WM_APP + 1;
const HOTKEY_ID: i32 = 0x4854;
const ANSWER_WITHIN: Duration = Duration::from_secs(2);

fn validate(key: &Value) -> Result<Value, String> {
    let key = validate_key(key)?;
    let alone = ["ctrl", "shift", "alt"].iter().all(|name| key[name] != true);
    if !key.is_null() && alone && key["code"] != ALONE_OK {
        return Err(NEEDS_MODIFIER.into());
    }
    Ok(key)
}

/// The saved key; null when there is none, or none that can be used.
fn load(path: &Path) -> Value {
    let saved = settings::read(path).ok().flatten().unwrap_or_default();
    validate(&saved["key"]).unwrap_or_default()
}

/// RegisterHotKey's modifiers and virtual key. Windows does not tell left from right: either side works.
fn parts(key: &Value, to_virtual: impl Fn(u32) -> u32) -> Option<(u32, u32)> {
    let (scan, extended) = scan_code(key["code"].as_str()?)?;
    let modifiers = [("ctrl", MOD_CONTROL), ("shift", MOD_SHIFT), ("alt", MOD_ALT)];
    let held = modifiers.iter().filter(|(name, _)| key[name] == true).fold(MOD_NOREPEAT, |held, (_, flag)| held | flag);
    let virtual_key = to_virtual(u32::from(scan) | if extended { 0xE000 } else { 0 });
    (virtual_key != 0).then_some((held, virtual_key))
}

/// On the thread that listens: the key belongs to it.
fn register(key: &Value) -> Option<&'static str> {
    // SAFETY: no pointer but the null window.
    unsafe {
        UnregisterHotKey(ptr::null_mut(), HOTKEY_ID);
        if key.is_null() {
            return None;
        }
        let parts = parts(key, |scan| MapVirtualKeyW(scan, MAPVK_VSC_TO_VK_EX));
        let taken = parts.is_none_or(|(held, key)| RegisterHotKey(ptr::null_mut(), HOTKEY_ID, held, key) == 0);
        taken.then_some(TAKEN)
    }
}

/// A key to listen to instead, and where to say why it could not be.
type Request = (Value, mpsc::Sender<Option<&'static str>>);

struct Listener {
    thread: u32,
    requests: mpsc::Sender<Request>,
}

impl Listener {
    fn start(on_press: impl Fn() + Send + 'static) -> Option<Self> {
        let (requests, inbox) = mpsc::channel::<Request>();
        let (ready, started) = mpsc::channel();
        thread::spawn(move || {
            // SAFETY: `message` outlives the loop; all zeros is a valid MSG.
            unsafe {
                let mut message: MSG = std::mem::zeroed();
                // Gives this thread its message queue before anyone posts to it.
                PeekMessageW(&mut message, ptr::null_mut(), 0, 0, PM_NOREMOVE);
                let _ = ready.send(GetCurrentThreadId());
                while GetMessageW(&mut message, ptr::null_mut(), 0, 0) > 0 {
                    if message.message == REBIND {
                        for (key, answer) in inbox.try_iter() {
                            let _ = answer.send(register(&key));
                        }
                    } else if message.message == WM_HOTKEY && message.wParam == HOTKEY_ID as usize {
                        on_press();
                    }
                }
            }
        });
        Some(Self { thread: started.recv_timeout(ANSWER_WITHIN).ok()?, requests })
    }

    /// Listen to this key instead (null: to none); why it could not, or None.
    fn listen(&self, key: &Value) -> Option<&'static str> {
        let (answer, answered) = mpsc::channel();
        if self.requests.send((key.clone(), answer)).is_err() {
            return Some(NOT_LISTENING);
        }
        // SAFETY: no pointer involved.
        unsafe { PostThreadMessageW(self.thread, REBIND, 0, 0) };
        answered.recv_timeout(ANSWER_WITHIN).unwrap_or(Some(NOT_LISTENING))
    }
}

struct Chosen {
    key: Value,
    problem: Option<&'static str>,
}

pub struct HudKey {
    path: PathBuf,
    chosen: Mutex<Chosen>,
    /// Some(None): its thread did not start.
    listener: OnceLock<Option<Listener>>,
    /// One change at a time: the file, the key listened to and the state agree.
    changing: Mutex<()>,
}

impl HudKey {
    /// The saved key, not listened to yet.
    pub fn load(folder: &Path) -> Self {
        let path = folder.join("hud-hotkey.json");
        let chosen = Mutex::new(Chosen { key: load(&path), problem: None });
        Self { path, chosen, listener: OnceLock::new(), changing: Mutex::default() }
    }

    fn chosen(&self) -> MutexGuard<'_, Chosen> {
        self.chosen.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn use_key(&self, key: Value) {
        let problem = match self.listener.get() {
            Some(Some(listener)) => listener.listen(&key),
            Some(None) => Some(NOT_LISTENING),
            None => None,
        };
        *self.chosen() = Chosen { key, problem };
    }

    pub fn start(&self, on_press: impl Fn() + Send + 'static) {
        let _one = self.changing.lock();
        self.listener.get_or_init(|| Listener::start(on_press));
        let key = self.chosen().key.clone();
        self.use_key(key);
    }

    /// Checks, saves and listens to the player's new key (null: none).
    pub fn change(&self, key: &Value) -> Result<(), Failure> {
        let key = validate(key)?;
        let _one = self.changing.lock();
        settings::write(&self.path, &json!({"version": 1, "key": key}))
            .map_err(|problem| Failure::broken("Could not save the HUD key", problem))?;
        self.use_key(key);
        Ok(())
    }

    /// The key, and why it does not work.
    pub fn state(&self) -> (Value, Option<&'static str>) {
        let chosen = self.chosen();
        (chosen.key.clone(), chosen.problem)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn a_key_becomes_windows_own_numbers() {
        let key = json!({"code": "KeyH", "ctrl": true, "shift": true, "alt": false});
        assert_eq!(parts(&key, |scan| scan + 1000), Some((MOD_NOREPEAT | MOD_CONTROL | MOD_SHIFT, 0x23 + 1000)));
        let arrow = json!({"code": "ArrowUp", "ctrl": false, "shift": false, "alt": true});
        assert_eq!(parts(&arrow, |scan| scan), Some((MOD_NOREPEAT | MOD_ALT, 0xE048)));
        assert_eq!(parts(&arrow, |_| 0), None);
    }

    #[test]
    fn the_key_is_kept_and_a_key_alone_refused() {
        let folder = settings::test_folder();
        let reloaded = || HudKey::load(&folder).state().0;
        assert_eq!(reloaded(), Value::Null);
        let hud_key = HudKey::load(&folder);
        hud_key.change(&json!({"code": "F9", "label": "F9", "ctrl": true})).ok().unwrap();
        assert_eq!(reloaded(), hud_key.state().0);
        assert_eq!(reloaded()["code"], "F9");
        for (bad, why) in [
            (json!({"code": "KeyF", "label": "F"}), NEEDS_MODIFIER),
            (json!({"code": "NotAKey"}), "Button key is not supported."),
            (json!("F9"), "Button key is invalid."),
        ] {
            assert_eq!(hud_key.change(&bad).err().unwrap().1, why);
        }
        assert_eq!(reloaded()["code"], "F9");
        hud_key.change(&json!({"code": "ScrollLock", "label": "Scroll Lock"})).ok().unwrap();
        assert_eq!(reloaded()["code"], "ScrollLock");
        hud_key.change(&Value::Null).ok().unwrap();
        assert_eq!(reloaded(), Value::Null);
        // Saved by the original app's 1.0.0, which allowed it.
        let alone = json!({"version": 1, "key": {"code": "KeyF", "label": "F"}});
        settings::write(&folder.join("hud-hotkey.json"), &alone).unwrap();
        assert_eq!(reloaded(), Value::Null);
        fs::remove_dir_all(folder).unwrap();
    }
}
