"""Send keyboard presses to the Star Citizen window (Windows only).

Telemetry is read-only, so the Cockpit tab acts on the game the same way a
keyboard would: it brings the game window to the front and presses the key the
player bound in Star Citizen. Keys are sent as hardware scan codes so they match
the physical key the game expects, whatever the keyboard layout.
"""

from __future__ import annotations

import ctypes
import sys
import threading
import time
from dataclasses import dataclass
from typing import Callable, Protocol


GAME_WINDOW_CLASS = "CryENGINE"
GAME_TITLE_PREFIX = "Star Citizen"
FOCUS_SETTLE_SECONDS = 0.15
FOCUS_TIMEOUT_SECONDS = 0.5
TAP_HOLD_SECONDS = 0.08
MODIFIER_GAP_SECONDS = 0.02
MIN_HOLD_MS = 50
MAX_HOLD_MS = 3000

# KeyboardEvent.code -> (set-1 scan code, extended key)
SCAN_CODES: dict[str, tuple[int, bool]] = {
    "Escape": (0x01, False),
    "Digit1": (0x02, False), "Digit2": (0x03, False), "Digit3": (0x04, False),
    "Digit4": (0x05, False), "Digit5": (0x06, False), "Digit6": (0x07, False),
    "Digit7": (0x08, False), "Digit8": (0x09, False), "Digit9": (0x0A, False),
    "Digit0": (0x0B, False), "Minus": (0x0C, False), "Equal": (0x0D, False),
    "Backspace": (0x0E, False), "Tab": (0x0F, False),
    "KeyQ": (0x10, False), "KeyW": (0x11, False), "KeyE": (0x12, False),
    "KeyR": (0x13, False), "KeyT": (0x14, False), "KeyY": (0x15, False),
    "KeyU": (0x16, False), "KeyI": (0x17, False), "KeyO": (0x18, False),
    "KeyP": (0x19, False), "BracketLeft": (0x1A, False), "BracketRight": (0x1B, False),
    "Enter": (0x1C, False),
    "KeyA": (0x1E, False), "KeyS": (0x1F, False), "KeyD": (0x20, False),
    "KeyF": (0x21, False), "KeyG": (0x22, False), "KeyH": (0x23, False),
    "KeyJ": (0x24, False), "KeyK": (0x25, False), "KeyL": (0x26, False),
    "Semicolon": (0x27, False), "Quote": (0x28, False), "Backquote": (0x29, False),
    "Backslash": (0x2B, False),
    "KeyZ": (0x2C, False), "KeyX": (0x2D, False), "KeyC": (0x2E, False),
    "KeyV": (0x2F, False), "KeyB": (0x30, False), "KeyN": (0x31, False),
    "KeyM": (0x32, False), "Comma": (0x33, False), "Period": (0x34, False),
    "Slash": (0x35, False), "IntlBackslash": (0x56, False),
    "NumpadMultiply": (0x37, False), "Space": (0x39, False), "CapsLock": (0x3A, False),
    "F1": (0x3B, False), "F2": (0x3C, False), "F3": (0x3D, False), "F4": (0x3E, False),
    "F5": (0x3F, False), "F6": (0x40, False), "F7": (0x41, False), "F8": (0x42, False),
    "F9": (0x43, False), "F10": (0x44, False), "F11": (0x57, False), "F12": (0x58, False),
    "ScrollLock": (0x46, False),
    "Numpad7": (0x47, False), "Numpad8": (0x48, False), "Numpad9": (0x49, False),
    "NumpadSubtract": (0x4A, False),
    "Numpad4": (0x4B, False), "Numpad5": (0x4C, False), "Numpad6": (0x4D, False),
    "NumpadAdd": (0x4E, False),
    "Numpad1": (0x4F, False), "Numpad2": (0x50, False), "Numpad3": (0x51, False),
    "Numpad0": (0x52, False), "NumpadDecimal": (0x53, False),
    "NumpadEnter": (0x1C, True), "NumpadDivide": (0x35, True),
    "Home": (0x47, True), "ArrowUp": (0x48, True), "PageUp": (0x49, True),
    "ArrowLeft": (0x4B, True), "ArrowRight": (0x4D, True),
    "End": (0x4F, True), "ArrowDown": (0x50, True), "PageDown": (0x51, True),
    "Insert": (0x52, True), "Delete": (0x53, True),
}

MODIFIER_CODES: dict[str, tuple[int, bool]] = {
    "ctrl": (0x1D, False),
    "shift": (0x2A, False),
    "alt": (0x38, False),
    # The right-hand ones: Right Ctrl and Right Alt are "extended" keys, Right Shift has its own code.
    "right_ctrl": (0x1D, True),
    "right_shift": (0x36, False),
    "right_alt": (0x38, True),
}


class GameInputError(Exception):
    """The key press could not be delivered to the game."""

    reason = "error"


class GameBusyError(GameInputError):
    reason = "busy"


class GameNotFoundError(GameInputError):
    reason = "not_found"


class GameNotInFrontError(GameInputError):
    reason = "not_in_front"


class InputBlockedError(GameInputError):
    reason = "blocked"


@dataclass(frozen=True)
class KeyEvent:
    scan_code: int
    extended: bool
    key_up: bool


class InputBackend(Protocol):
    def find_game_window(self) -> int | None: ...
    def is_foreground(self, hwnd: int) -> bool: ...
    def focus_window(self, hwnd: int) -> str:
        """Return 'already', 'switched' or 'failed'."""
        ...
    def send(self, event: KeyEvent) -> bool: ...


def key_sequence(
    code: str,
    ctrl: bool,
    shift: bool,
    alt: bool,
    right_ctrl: bool = False,
    right_shift: bool = False,
    right_alt: bool = False,
) -> tuple[list[KeyEvent], KeyEvent, KeyEvent]:
    """Return (modifiers down, key down, key up); modifiers are released in reverse.

    right_*: press the right-hand modifier instead of the left one (only with the modifier itself).
    """
    if code not in SCAN_CODES:
        raise GameInputError(f"Unsupported key: {code}")
    modifiers = [
        KeyEvent(*MODIFIER_CODES[f"right_{name}" if right else name], key_up=False)
        for name, enabled, right in (("ctrl", ctrl, right_ctrl), ("shift", shift, right_shift), ("alt", alt, right_alt))
        if enabled
    ]
    scan, extended = SCAN_CODES[code]
    return modifiers, KeyEvent(scan, extended, False), KeyEvent(scan, extended, True)


class GameKeySender:
    """Serialises presses so a second click never interleaves with a running one."""

    def __init__(self, backend: InputBackend | None = None, sleep: Callable[[float], None] = time.sleep) -> None:
        self.backend = backend if backend is not None else WindowsInputBackend()
        self.sleep = sleep
        self._lock = threading.Lock()

    def press(
        self,
        code: str,
        ctrl: bool = False,
        shift: bool = False,
        alt: bool = False,
        hold_ms: int | None = None,
        require_foreground: bool = False,
        right_ctrl: bool = False,
        right_shift: bool = False,
        right_alt: bool = False,
    ) -> None:
        """Press a key in the game.

        With require_foreground (used by the phone, and by sequence steps after the first) the key
        is only sent when the game is already the active window; focus is never taken from
        whatever the player is using.
        """
        modifiers, key_down, key_up = key_sequence(code, ctrl, shift, alt, right_ctrl, right_shift, right_alt)
        hold = TAP_HOLD_SECONDS if hold_ms is None else max(MIN_HOLD_MS, min(MAX_HOLD_MS, hold_ms)) / 1000
        if not self._lock.acquire(blocking=False):
            raise GameBusyError("Another key press is still running.")
        try:
            hwnd = self.backend.find_game_window()
            if hwnd is None:
                raise GameNotFoundError("Star Citizen window not found. Is the game running?")
            if require_foreground:
                if not self.backend.is_foreground(hwnd):
                    raise GameNotInFrontError("Star Citizen is not the active window, so no key was sent.")
                focus = "already"
            else:
                focus = self.backend.focus_window(hwnd)
            if focus == "failed":
                raise GameNotInFrontError("Could not bring Star Citizen to the front, so no key was sent.")
            if focus == "switched":
                # Give the game a moment to take keyboard input again.
                self.sleep(FOCUS_SETTLE_SECONDS)
            pressed: list[KeyEvent] = []
            try:
                for modifier in modifiers:
                    self._send(modifier)
                    pressed.append(modifier)
                    self.sleep(MODIFIER_GAP_SECONDS)
                self._send(key_down)
                pressed.append(key_down)
                self.sleep(hold)
            finally:
                # Always release whatever went down, even after a failure.
                for event in reversed(pressed):
                    self.backend.send(KeyEvent(event.scan_code, event.extended, key_up=True))
                    self.sleep(MODIFIER_GAP_SECONDS)
        finally:
            self._lock.release()

    def _send(self, event: KeyEvent) -> None:
        if not self.backend.send(event):
            raise InputBlockedError(
                "Windows blocked the key press. If Star Citizen runs as administrator, run this app the same way."
            )


class WindowsInputBackend:
    """Real implementation using user32 (SendInput with scan codes)."""

    def __init__(self) -> None:
        if sys.platform != "win32":
            raise GameInputError("Sending keys to the game is only supported on Windows.")
        from ctypes import wintypes

        self.wintypes = wintypes
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)

        ulong_ptr = ctypes.c_size_t

        class KEYBDINPUT(ctypes.Structure):
            _fields_ = [
                ("wVk", wintypes.WORD),
                ("wScan", wintypes.WORD),
                ("dwFlags", wintypes.DWORD),
                ("time", wintypes.DWORD),
                ("dwExtraInfo", ulong_ptr),
            ]

        class MOUSEINPUT(ctypes.Structure):
            _fields_ = [
                ("dx", wintypes.LONG),
                ("dy", wintypes.LONG),
                ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD),
                ("time", wintypes.DWORD),
                ("dwExtraInfo", ulong_ptr),
            ]

        class INPUTUNION(ctypes.Union):
            _fields_ = [("ki", KEYBDINPUT), ("mi", MOUSEINPUT)]

        class INPUT(ctypes.Structure):
            _fields_ = [("type", wintypes.DWORD), ("union", INPUTUNION)]

        self.KEYBDINPUT = KEYBDINPUT
        self.INPUT = INPUT
        self.user32.SendInput.argtypes = (wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int)
        self.user32.SendInput.restype = wintypes.UINT
        self.user32.FindWindowW.argtypes = (wintypes.LPCWSTR, wintypes.LPCWSTR)
        self.user32.FindWindowW.restype = wintypes.HWND
        self.user32.FindWindowExW.argtypes = (wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR)
        self.user32.FindWindowExW.restype = wintypes.HWND
        self.user32.GetForegroundWindow.restype = wintypes.HWND
        self.user32.SetForegroundWindow.argtypes = (wintypes.HWND,)
        self.user32.IsIconic.argtypes = (wintypes.HWND,)
        self.user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.GetWindowTextW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)

    def find_game_window(self) -> int | None:
        hwnd = self.user32.FindWindowW(GAME_WINDOW_CLASS, None)
        while hwnd:
            buffer = ctypes.create_unicode_buffer(256)
            self.user32.GetWindowTextW(hwnd, buffer, 256)
            if buffer.value.startswith(GAME_TITLE_PREFIX):
                return int(hwnd)
            hwnd = self.user32.FindWindowExW(None, hwnd, GAME_WINDOW_CLASS, None)
        return None

    def is_foreground(self, hwnd: int) -> bool:
        return self._foreground() == hwnd and not self.user32.IsIconic(hwnd)

    def focus_window(self, hwnd: int) -> str:
        if self._foreground() == hwnd and not self.user32.IsIconic(hwnd):
            return "already"
        if self.user32.IsIconic(hwnd):
            self.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
        self.user32.SetForegroundWindow(hwnd)
        deadline = time.monotonic() + FOCUS_TIMEOUT_SECONDS
        while time.monotonic() < deadline:
            time.sleep(0.01)
            if self._foreground() == hwnd:
                return "switched"
        return "failed"

    def _foreground(self) -> int:
        return int(self.user32.GetForegroundWindow() or 0)

    def send(self, event: KeyEvent) -> bool:
        flags = 0x0008  # KEYEVENTF_SCANCODE
        if event.extended:
            flags |= 0x0001  # KEYEVENTF_EXTENDEDKEY
        if event.key_up:
            flags |= 0x0002  # KEYEVENTF_KEYUP
        item = self.INPUT(type=1)  # INPUT_KEYBOARD
        item.union.ki = self.KEYBDINPUT(0, event.scan_code, flags, 0, 0)
        return self.user32.SendInput(1, ctypes.byref(item), ctypes.sizeof(self.INPUT)) == 1
