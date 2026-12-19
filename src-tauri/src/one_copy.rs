//! One copy of the app at a time for each settings folder: two would overwrite each other's settings. A second
//! start shows the window of the first, then ends.

use std::{io, path::Path, ptr, time::Duration};

use sha2::{Digest, Sha256};
use windows_sys::Win32::{
    Foundation::{ERROR_ACCESS_DENIED, HANDLE, WAIT_ABANDONED_0, WAIT_OBJECT_0},
    System::Threading::{
        CreateEventW, CreateMutexW, INFINITE, ResetEvent, SetEvent, WaitForMultipleObjects, WaitForSingleObject,
    },
    UI::WindowsAndMessaging::AllowSetForegroundWindow,
};

/// The first copy may still be opening its window, or closing.
const ASKS: u32 = 40;
const ASK_EVERY: Duration = Duration::from_millis(500);
/// ASFW_ANY
const ANY_PROCESS: u32 = u32::MAX;

pub enum Start {
    /// The only copy, until this process ends.
    First(FirstCopy),
    /// Another copy runs and showed its window.
    Shown,
    /// Another copy runs, but did not answer.
    Silent,
}

/// Its handles stay open until the process ends: Windows then lets go of them, after a crash too.
pub struct FirstCopy {
    /// "Show your window", and the answer. None when Windows could not make them.
    events: Option<(isize, isize)>,
}

impl FirstCopy {
    /// Answers the later starts, for ever. `show` says whether there is a window to show.
    pub fn answer(&self, show: impl Fn() -> bool) {
        let Some((ask, shown)) = self.events else { return };
        // SAFETY: the events are never closed.
        unsafe {
            while WaitForSingleObject(ask as HANDLE, INFINITE) == WAIT_OBJECT_0 {
                if show() {
                    SetEvent(shown as HANDLE);
                }
            }
        }
    }
}

/// To call on the main thread, before anything is written: Windows ties the mutex to the thread that takes it.
pub fn start(settings: &Path) -> Start {
    take(settings, ASKS)
}

fn take(settings: &Path, asks: u32) -> Start {
    let folder = settings.to_string_lossy().to_lowercase();
    let id: String = Sha256::digest(folder.as_bytes()).iter().take(16).map(|byte| format!("{byte:02x}")).collect();
    let name = |part: &str| format!("Local\\CitizenTelemetry-{id}-{part}\0").encode_utf16().collect::<Vec<u16>>();
    // SAFETY: the names end with a zero and outlive the calls; the handles are never closed.
    unsafe {
        let mutex = CreateMutexW(ptr::null(), 0, name("app").as_ptr());
        if mutex.is_null() {
            // Refused: the other copy runs as administrator. Any other problem must not keep the app from starting.
            let refused = io::Error::last_os_error().raw_os_error() == Some(ERROR_ACCESS_DENIED as i32);
            return if refused { Start::Silent } else { Start::First(FirstCopy { events: None }) };
        }
        let event = |part| CreateEventW(ptr::null(), 0, 0, name(part).as_ptr());
        let (ask, shown) = (event("show"), event("shown"));
        let events = (!ask.is_null() && !shown.is_null()).then_some((ask as isize, shown as isize));
        // Abandoned: the copy before ended without letting go, which is how every copy ends.
        let first = |result| matches!(result, WAIT_OBJECT_0 | WAIT_ABANDONED_0);
        if first(WaitForSingleObject(mutex, 0)) {
            return Start::First(FirstCopy { events });
        }
        if events.is_none() {
            return Start::Silent;
        }
        // The player just started this process: it may hand over the right to come to the front.
        AllowSetForegroundWindow(ANY_PROCESS);
        ResetEvent(shown);
        for _ in 0..asks {
            SetEvent(ask);
            match WaitForMultipleObjects(2, [mutex, shown].as_ptr(), 0, ASK_EVERY.as_millis() as u32) {
                // It was closing: this one takes its place.
                result if first(result) => return Start::First(FirstCopy { events }),
                result if result == WAIT_OBJECT_0 + 1 => return Start::Shown,
                _ => {}
            }
        }
        Start::Silent
    }
}

#[cfg(test)]
mod tests {
    use std::{path::PathBuf, sync::mpsc, thread};

    use super::*;

    /// A copy of the app on a thread of its own; it "closes" when the sender is dropped.
    fn copy(folder: &Path) -> (FirstCopy, mpsc::Sender<()>, thread::JoinHandle<()>) {
        let (folder, (tell, told), (close, closed)) = (folder.to_owned(), mpsc::channel(), mpsc::channel::<()>());
        let running = thread::spawn(move || {
            let Start::First(first) = take(&folder, 1) else { panic!("not the first") };
            tell.send(first).unwrap();
            let _ = closed.recv();
        });
        (told.recv().unwrap(), close, running)
    }

    fn folder() -> PathBuf {
        PathBuf::from(format!("C:\\made-up\\{}", uuid::Uuid::new_v4()))
    }

    #[test]
    fn a_second_start_shows_the_first() {
        let folder = folder();
        let (first, _close, _running) = copy(&folder);
        assert!(matches!(take(&folder, 1), Start::Silent)); // no window yet
        let (tell, told) = mpsc::channel();
        thread::spawn(move || first.answer(|| tell.send(()).is_ok()));
        let same = PathBuf::from(folder.to_string_lossy().to_uppercase());
        assert!(matches!(take(&same, 10), Start::Shown));
        assert!(told.try_recv().is_ok());
    }

    #[test]
    fn a_start_while_the_first_closes_takes_its_place() {
        let folder = folder();
        let (first, close, running) = copy(&folder);
        thread::spawn(move || first.answer(|| false)); // its window is gone
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(700));
            drop(close);
            running.join().unwrap();
        });
        assert!(matches!(take(&folder, 20), Start::First(_)));
    }

    #[test]
    fn other_settings_are_another_app() {
        let _first = copy(&folder());
        assert!(matches!(take(&folder(), 1), Start::First(_)));
    }
}
