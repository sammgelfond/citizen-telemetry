//! The clipboard's text, read only when the player presses a button that says so.

use std::{ptr, slice};

use windows_sys::Win32::System::{
    DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard},
    Memory::{GlobalLock, GlobalSize, GlobalUnlock},
};

const CF_UNICODETEXT: u32 = 13;

/// None when there is no text, or more than `most` characters: then it is not looked at.
pub fn short_text(most: usize) -> Option<String> {
    // SAFETY: the memory belongs to the clipboard, which stays open, and locked, while it is copied. Its size bounds the read.
    unsafe {
        if OpenClipboard(ptr::null_mut()) == 0 {
            return None;
        }
        let handle = GetClipboardData(CF_UNICODETEXT);
        let locked = if handle.is_null() { ptr::null_mut() } else { GlobalLock(handle) };
        let mut text = None;
        if !locked.is_null() {
            let letters = slice::from_raw_parts(locked.cast::<u16>(), (GlobalSize(handle) / 2).min(most + 1));
            text = letters.iter().position(|letter| *letter == 0).map(|end| String::from_utf16_lossy(&letters[..end]));
            GlobalUnlock(handle);
        }
        CloseClipboard();
        text
    }
}
