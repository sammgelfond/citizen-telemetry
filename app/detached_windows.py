"""Open dashboard tabs in their own windows, and remember where the player put them.

Only the main window opens at launch. A detached window opens when the player clicks the
button, and comes back at the position and size it had last time, if that spot is still on
a connected screen. Every window, the main one included, can go full screen (F11 in the
page); the app remembers which ones were and opens them full screen again.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any, Callable, Protocol

from dashboard import card_layout_path
from sound_profiles import _write_json_atomically


TAB_TITLES = {
    "dashboard": "Dashboard",
    "alerts": "Alerts & Sounds",
    "cockpit": "Cockpit",
    "huds": "HUDs",
    "logbook": "Logbook",
}
WINDOW_TITLE_PREFIX = "Star Citizen | "
DEFAULT_SIZES = {
    "dashboard": (1280, 860),
    "alerts": (1100, 860),
    "cockpit": (900, 640),
    "huds": (1000, 760),
    "logbook": (1000, 820),
}
MIN_SIZE = (360, 240)
MAIN_WINDOW = "main"
MAIN_TITLE = "Star Citizen | Flight Telemetry"
MAIN_SIZE = (1440, 920)
MAIN_MIN_SIZE = (960, 640)
# Every window the app opens: the main one and one per tab.
WINDOW_IDS = (MAIN_WINDOW, *TAB_TITLES)
MAX_COORDINATE = 100_000
GEOMETRY_FORMAT_VERSION = 1

Geometry = dict[str, int]


def windows_path() -> Path:
    return card_layout_path().with_name("windows.json")


def window_title(tab: str) -> str:
    return f"{WINDOW_TITLE_PREFIX}{TAB_TITLES[tab]}"


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def clean_geometry(value: object) -> Geometry | None:
    """Physical-pixel rectangle {x, y, width, height}, or None when unusable."""
    if not isinstance(value, dict):
        return None
    x, y, width, height = (value.get(key) for key in ("x", "y", "width", "height"))
    if not all(_is_int(item) for item in (x, y, width, height)):
        return None
    assert isinstance(x, int) and isinstance(y, int) and isinstance(width, int) and isinstance(height, int)
    if abs(x) > MAX_COORDINATE or abs(y) > MAX_COORDINATE:
        return None
    if not (MIN_SIZE[0] <= width <= MAX_COORDINATE and MIN_SIZE[1] <= height <= MAX_COORDINATE):
        return None
    return {"x": x, "y": y, "width": width, "height": height}


def _read(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def load_geometries(path: Path) -> dict[str, Geometry]:
    windows = _read(path).get("windows")
    if not isinstance(windows, dict):
        return {}
    cleaned = {}
    for window, geometry in windows.items():
        rect = clean_geometry(geometry)
        if window in WINDOW_IDS and rect is not None:
            cleaned[window] = rect
    return cleaned


def load_fullscreen(path: Path) -> set[str]:
    """Windows that were full screen when last closed. 0.1.11 and older drop this list when they save."""
    listed = _read(path).get("fullscreen")
    if not isinstance(listed, list):
        return set()
    return {window for window in listed if isinstance(window, str) and window in WINDOW_IDS}


def save_geometries(path: Path, geometries: dict[str, Geometry], fullscreen: set[str] | None = None) -> None:
    data: dict[str, Any] = {"version": GEOMETRY_FORMAT_VERSION, "windows": geometries}
    if fullscreen:
        data["fullscreen"] = [window for window in WINDOW_IDS if window in fullscreen]
    _write_json_atomically(path, data)


class WindowHandle(Protocol):
    def bring_to_front(self) -> None: ...
    def close(self) -> None: ...
    def toggle_fullscreen(self) -> None: ...


class WindowBackend(Protocol):
    def open(
        self,
        tab: str,
        title: str,
        url: str,
        size: tuple[int, int],
        geometry: Geometry | None,
        on_geometry: Callable[[Geometry], None],
        on_closed: Callable[[], None],
        *,
        min_size: tuple[int, int] = MIN_SIZE,
        fullscreen: bool = False,
    ) -> WindowHandle: ...

    def is_on_screen(self, geometry: Geometry) -> bool: ...


class DetachedWindows:
    """Thread-safe registry of the app's windows: the main one and the detached tabs."""

    def __init__(self, path: Path, backend: WindowBackend | None = None) -> None:
        self.path = path
        self.backend = backend
        self.base_url: str | None = None
        self.on_change: Callable[[], None] = lambda: None
        # The main window closed: other windows the app owns (the HUDs) close too, or the app
        # would keep running with no window to close it from.
        self.on_close_all: Callable[[], None] = lambda: None
        self._lock = threading.Lock()
        self._open: dict[str, WindowHandle] = {}
        self._main: WindowHandle | None = None
        self._geometries = load_geometries(path)
        # Full screen now (only flipped through set_fullscreen: pywebview reports no change),
        # and as saved: a window closed full screen opens full screen next time.
        self._fullscreen: set[str] = set()
        self._saved_fullscreen = load_fullscreen(path)

    @property
    def available(self) -> bool:
        return self.backend is not None and self.base_url is not None

    def open_tabs(self) -> list[str]:
        with self._lock:
            return [tab for tab in TAB_TITLES if tab in self._open]

    def fullscreen_windows(self) -> list[str]:
        with self._lock:
            return [window for window in WINDOW_IDS if window in self._fullscreen]

    def choose_folder(self, directory: str = "") -> str | None:
        """Windows' folder picker over the main window; None when the player cancels."""
        with self._lock:
            main = self._main
        choose = getattr(main, "choose_folder", None)
        if choose is None:
            raise RuntimeError("Picking a folder only works in the desktop app: type the path instead.")
        return choose(directory)

    def open_main(self, url: str) -> WindowHandle:
        """The main window, where the player left it last time (and full screen if it was)."""
        if self.backend is None:
            raise RuntimeError("Windows are only available in the desktop app.")
        with self._lock:
            saved = self._geometries.get(MAIN_WINDOW)
            geometry = saved if saved is not None and self.backend.is_on_screen(saved) else None
            fullscreen = MAIN_WINDOW in self._saved_fullscreen
            self._main = self.backend.open(
                MAIN_WINDOW,
                MAIN_TITLE,
                url,
                MAIN_SIZE,
                geometry,
                lambda rect: self._remember(MAIN_WINDOW, rect),
                self.close_all,  # closing the main window closes the detached ones too
                min_size=MAIN_MIN_SIZE,
                fullscreen=fullscreen,
            )
            if fullscreen:
                self._fullscreen.add(MAIN_WINDOW)
            return self._main

    def set_fullscreen(self, window: str, on: bool) -> bool:
        """Put a window full screen or back; returns whether it is full screen now."""
        if window not in WINDOW_IDS:
            raise ValueError("Unknown window.")
        with self._lock:
            handle = self._main if window == MAIN_WINDOW else self._open.get(window)
            if handle is None:
                raise LookupError("This window is not open.")
            if (window in self._fullscreen) == on:
                return on
            # Marked before the change: the resize it causes must not become the saved position.
            self._fullscreen.add(window)
        try:
            # Outside the lock: the window's own events (moved, resized) take it while it changes.
            handle.toggle_fullscreen()
        except Exception:
            with self._lock:
                if not on:
                    self._fullscreen.add(window)
                else:
                    self._fullscreen.discard(window)
            raise
        with self._lock:
            if on:
                self._saved_fullscreen.add(window)
            else:
                self._fullscreen.discard(window)
                self._saved_fullscreen.discard(window)
            self._save_locked()
        self.on_change()
        return on

    def open(self, tab: str) -> None:
        if tab not in TAB_TITLES:
            raise ValueError("Unknown tab.")
        if self.backend is None or self.base_url is None:
            raise RuntimeError("Separate windows are only available in the desktop app.")
        with self._lock:
            existing = self._open.get(tab)
            if existing is not None:
                existing.bring_to_front()
                return
            saved = self._geometries.get(tab)
            geometry = saved if saved is not None and self.backend.is_on_screen(saved) else None
            url = f"{self.base_url}?window={tab}#{tab}"
            fullscreen = tab in self._saved_fullscreen
            self._open[tab] = self.backend.open(
                tab,
                window_title(tab),
                url,
                DEFAULT_SIZES[tab],
                geometry,
                lambda rect: self._remember(tab, rect),
                lambda: self._closed(tab),
                fullscreen=fullscreen,
            )
            if fullscreen:
                self._fullscreen.add(tab)
        self.on_change()

    def close(self, tab: str) -> None:
        with self._lock:
            handle = self._open.get(tab)
        if handle is not None:
            handle.close()  # _closed() runs from the window's closed event

    def quit(self) -> None:
        """Close the app as if the player closed the main window (INSTALL & RESTART)."""
        with self._lock:
            main = self._main
        if main is not None:
            main.close()  # its closed event runs close_all()
        else:
            self.close_all()

    def close_all(self) -> None:
        """Main window closed: save every position first, then close the windows."""
        with self._lock:
            handles = list(self._open.values())
            self._open.clear()
            self._fullscreen.clear()
            self._main = None
            self._save_locked()
        for handle in handles:
            try:
                handle.close()
            except Exception:  # noqa: BLE001 - the window may already be gone
                pass
        self.on_close_all()

    def _remember(self, tab: str, rect: Geometry) -> None:
        cleaned = clean_geometry(rect)
        if cleaned is None:
            return
        with self._lock:
            if tab in self._fullscreen:
                return  # keep the normal position, the one leaving full screen goes back to
            self._geometries[tab] = cleaned

    def _closed(self, tab: str) -> None:
        with self._lock:
            if self._open.pop(tab, None) is None:
                return
            self._fullscreen.discard(tab)  # still in _saved_fullscreen: it opens full screen again
            self._save_locked()
        self.on_change()

    def _save_locked(self) -> None:
        try:
            save_geometries(self.path, dict(self._geometries), set(self._saved_fullscreen))
        except OSError:
            pass  # losing a window position is not worth an error dialog


class PyWebviewBackend:
    """Real windows through pywebview; geometry is read and applied in physical pixels via Win32.

    pywebview scales coordinates with the DPI of whichever monitor the window is on at that
    moment, which shifts windows on mixed-DPI setups, so positions bypass it entirely.
    """

    def __init__(self) -> None:
        import ctypes
        import os
        from ctypes import wintypes

        import webview

        self.webview = webview
        self.ctypes = ctypes
        self.wintypes = wintypes
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.pid = os.getpid()
        self.user32.MonitorFromRect.restype = wintypes.HANDLE
        self.user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
        self.user32.SetWindowPos.argtypes = (
            wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT,
        )
        self.user32.IsZoomed.argtypes = (wintypes.HWND,)
        self.user32.IsIconic.argtypes = (wintypes.HWND,)
        self.user32.GetWindowLongW.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.GetWindowLongW.restype = wintypes.LONG

    def is_on_screen(self, geometry: Geometry) -> bool:
        # The title bar area must be on a monitor, otherwise the window cannot be grabbed.
        rect = self.wintypes.RECT(
            geometry["x"] + 40, geometry["y"], geometry["x"] + max(41, geometry["width"] - 40), geometry["y"] + 30
        )
        monitor = self.user32.MonitorFromRect(self.ctypes.byref(rect), 0)  # MONITOR_DEFAULTTONULL
        return bool(monitor)

    def find_own_window(self, title: str) -> int | None:
        found: list[int] = []
        wintypes = self.wintypes

        @self.ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def callback(hwnd: int, _param: int) -> bool:
            pid = wintypes.DWORD()
            self.user32.GetWindowThreadProcessId(hwnd, self.ctypes.byref(pid))
            if pid.value != self.pid:
                return True
            buffer = self.ctypes.create_unicode_buffer(256)
            self.user32.GetWindowTextW(hwnd, buffer, 256)
            if buffer.value == title:
                found.append(int(hwnd))
                return False
            return True

        self.user32.EnumWindows(callback, 0)
        return found[0] if found else None

    def read_rect(self, hwnd: int) -> Geometry | None:
        if self.user32.IsZoomed(hwnd) or self.user32.IsIconic(hwnd):
            return None  # keep the last normal position
        if self.user32.GetWindowLongW(hwnd, -16) & 0x00C00000 != 0x00C00000:  # GWL_STYLE, WS_CAPTION
            return None  # full screen: no title bar
        rect = self.wintypes.RECT()
        if not self.user32.GetWindowRect(hwnd, self.ctypes.byref(rect)):
            return None
        return {"x": rect.left, "y": rect.top, "width": rect.right - rect.left, "height": rect.bottom - rect.top}

    def open(self, tab, title, url, size, geometry, on_geometry, on_closed, *, min_size=MIN_SIZE, fullscreen=False):  # type: ignore[no-untyped-def]
        window = self.webview.create_window(title, url, width=size[0], height=size[1], min_size=min_size)
        if window is None:
            raise RuntimeError("The window could not be created.")
        handle = _PyWebviewHandle(self, window, title)

        def shown() -> None:
            hwnd = handle.hwnd()
            if hwnd and geometry is not None:
                # SWP_NOZORDER | SWP_NOACTIVATE
                self.user32.SetWindowPos(
                    hwnd, None, geometry["x"], geometry["y"], geometry["width"], geometry["height"], 0x0004 | 0x0010
                )
            if fullscreen:
                # Only now, once on its own spot: full screen fills the screen the window is on,
                # and leaving it brings the window back to that spot.
                window.toggle_fullscreen()

        def changed() -> None:
            hwnd = handle.hwnd()
            rect = self.read_rect(hwnd) if hwnd else None
            if rect is not None:
                on_geometry(rect)

        window.events.shown += shown
        window.events.moved += changed
        window.events.resized += changed
        window.events.closed += on_closed
        return handle


class _PyWebviewHandle:
    def __init__(self, backend: PyWebviewBackend, window: Any, title: str) -> None:
        self.backend = backend
        self.window = window
        self.title = title
        self._hwnd: int | None = None

    def hwnd(self) -> int | None:
        if self._hwnd is None:
            self._hwnd = self.backend.find_own_window(self.title)
        return self._hwnd

    def bring_to_front(self) -> None:
        self.window.restore()
        self.window.show()
        self.window.on_top = True
        self.window.on_top = False

    def close(self) -> None:
        self.window.destroy()

    def toggle_fullscreen(self) -> None:
        self.window.toggle_fullscreen()

    def choose_folder(self, directory: str) -> str | None:
        picked = self.window.create_file_dialog(self.backend.webview.FileDialog.FOLDER, directory=directory)
        return str(picked[0]) if picked else None
