"""The key that hides and shows every HUD, even while the game has the focus.

Windows' RegisterHotKey on a thread of its own: the app only listens, it never sends a key. While
the app runs, Windows keeps that key for it (the game no longer gets it), so the player picks one
the game does not use. The key is saved in `hud-hotkey.json` beside the other settings.
"""

from __future__ import annotations

import json
import sys
import threading
from pathlib import Path
from typing import Any, Callable, Protocol

from controls import _validate_key
from dashboard import card_layout_path
from game_input import SCAN_CODES
from sound_profiles import _write_json_atomically

MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_NOREPEAT = 0x4000
MAPVK_VSC_TO_VK_EX = 3
WM_HOTKEY = 0x0312
WM_APP_REBIND = 0x8001
WM_QUIT = 0x0012
HOTKEY_ID = 0x4854  # "HT"


# Windows takes the HUD key from every program, the game included: a key alone (F, 1, Space…) would
# stop working in Star Citizen while the app runs. Only these are allowed without Ctrl, Shift or Alt.
ALONE_OK = frozenset({"ScrollLock"})
NEEDS_MODIFIER = "Add Ctrl, Shift or Alt: a key alone would stop working in Star Citizen while the app runs."


def _hud_key(key: object) -> dict[str, Any] | None:
    cleaned = _validate_key(key)
    if cleaned is not None and cleaned["code"] not in ALONE_OK and not (cleaned.get("ctrl") or cleaned.get("shift") or cleaned.get("alt")):
        raise ValueError(NEEDS_MODIFIER)
    return cleaned


def hotkey_path() -> Path:
    return card_layout_path().with_name("hud-hotkey.json")


def load_hotkey(path: Path) -> dict[str, Any] | None:
    """The saved key, or None (none set, a file that cannot be read, or a key alone saved by 1.0.0)."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return _hud_key(data.get("key")) if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def save_hotkey(path: Path, key: object) -> dict[str, Any] | None:
    cleaned = _hud_key(key)
    _write_json_atomically(path, {"version": 1, "key": cleaned})
    return cleaned


def hotkey_parts(key: dict[str, Any], to_vk: Callable[[int], int]) -> tuple[int, int]:
    """RegisterHotKey's modifiers and virtual key for a saved key. Windows does not tell the
    left modifier from the right one here: either side works."""
    scan, extended = SCAN_CODES[key["code"]]
    modifiers = MOD_NOREPEAT
    if key.get("ctrl"):
        modifiers |= MOD_CONTROL
    if key.get("shift"):
        modifiers |= MOD_SHIFT
    if key.get("alt"):
        modifiers |= MOD_ALT
    return modifiers, to_vk(scan | (0xE000 if extended else 0))


class HotkeyBackend(Protocol):
    def listen(self, key: dict[str, Any] | None, on_press: Callable[[], None]) -> str | None:
        """Listen for this key (None: none); returns why it could not, or None."""
        ...


class HudHotkey:
    """The HUD key: what is saved, whether it is listened to, and what a press does."""

    def __init__(self, backend: HotkeyBackend | None, on_press: Callable[[], None]) -> None:
        self.backend = backend
        self.on_press = on_press
        self.key: dict[str, Any] | None = None
        self.problem: str | None = None

    def set_key(self, key: dict[str, Any] | None) -> None:
        self.key = key
        self.problem = self.backend.listen(key, self.on_press) if self.backend is not None else None

    def state(self) -> dict[str, Any]:
        return {"key": self.key, "problem": self.problem}


class Win32HotkeyBackend:
    """RegisterHotKey must be called on the thread that reads its messages: one thread keeps a
    message loop and (re)registers the key when asked."""

    def __init__(self) -> None:
        import ctypes
        from ctypes import wintypes

        self.ctypes = ctypes
        self.wintypes = wintypes
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.kernel32 = ctypes.WinDLL("kernel32")
        self.user32.RegisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT)
        self.user32.UnregisterHotKey.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.MapVirtualKeyW.argtypes = (wintypes.UINT, wintypes.UINT)
        self.user32.MapVirtualKeyW.restype = wintypes.UINT
        self.user32.PostThreadMessageW.argtypes = (wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
        self.user32.GetMessageW.argtypes = (ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT)
        self._lock = threading.Lock()
        self._thread_id = 0
        self._ready = threading.Event()
        self._wanted: tuple[dict[str, Any] | None, Callable[[], None]] = (None, lambda: None)
        self._done = threading.Event()
        self._result: str | None = None
        threading.Thread(target=self._loop, name="hud-hotkey", daemon=True).start()
        self._ready.wait(2)

    def listen(self, key: dict[str, Any] | None, on_press: Callable[[], None]) -> str | None:
        with self._lock:
            if not self._thread_id:
                return "The HUD key could not be listened to."
            self._wanted = (key, on_press)
            self._done.clear()
            self.user32.PostThreadMessageW(self._thread_id, WM_APP_REBIND, 0, 0)
            if not self._done.wait(2):
                return "The HUD key could not be listened to."
            return self._result

    def _register(self) -> None:
        user32 = self.user32
        user32.UnregisterHotKey(None, HOTKEY_ID)
        key = self._wanted[0]
        self._result = None
        if key is not None:
            modifiers, vk = hotkey_parts(key, lambda scan: user32.MapVirtualKeyW(scan, MAPVK_VSC_TO_VK_EX))
            if not vk or not user32.RegisterHotKey(None, HOTKEY_ID, modifiers, vk):
                self._result = "Windows refused this key: another program uses it. Pick another one."
        self._done.set()

    def _loop(self) -> None:
        msg = self.wintypes.MSG()
        # Calling a user32 function gives this thread its message queue before anyone posts to it.
        self.user32.PeekMessageW(self.ctypes.byref(msg), None, 0, 0, 0)
        self._thread_id = self.kernel32.GetCurrentThreadId()
        self._ready.set()
        while self.user32.GetMessageW(self.ctypes.byref(msg), None, 0, 0) > 0:
            if msg.message == WM_APP_REBIND:
                self._register()
            elif msg.message == WM_HOTKEY and msg.wParam == HOTKEY_ID:
                try:
                    self._wanted[1]()
                except Exception as error:  # noqa: BLE001 - a failing press must not end the loop
                    print(f"HUD key press failed: {error!r}")


def default_backend() -> HotkeyBackend | None:
    return Win32HotkeyBackend() if sys.platform == "win32" else None
