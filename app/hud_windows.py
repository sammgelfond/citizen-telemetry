"""The HUD windows over the game: frameless, always on top, see-through, and the mouse goes through.

One window per shown HUD (`hud_layouts.py`). They never take the focus from the game: they are
created hidden and shown without being activated, and they stay out of the taskbar and Alt+Tab.
MOVE HUDS (SETTINGS) turns the mouse back on for them, so the player drags them; turning it off
gives the spots they were left at, saved with the HUDs.

Everything Windows-specific is in `PyWebviewHudBackend`; tests use a fake backend.
"""

from __future__ import annotations

import threading
from typing import Any, Callable, Protocol

Place = tuple[int, int]


def hud_title(hud_id: str) -> str:
    # Each window has its own title: nothing finds windows by title here, but it keeps them apart.
    return f"Star Citizen | HUD {hud_id}"


class HudHandle(Protocol):
    def set_click_through(self, on: bool) -> None: ...
    def position(self) -> Place | None: ...
    def resize(self, width: int, height: int) -> None: ...
    def close(self) -> None: ...


class HudBackend(Protocol):
    def open_hud(
        self,
        hud_id: str,
        title: str,
        url: str,
        size: tuple[int, int],
        place: Place | None,
        click_through: bool,
        on_closed: Callable[[], None],
    ) -> HudHandle: ...


class HudWindows:
    """Thread-safe registry of the open HUD windows."""

    def __init__(self, backend: HudBackend | None = None) -> None:
        self.backend = backend
        self.base_url: str | None = None
        self.on_change: Callable[[], None] = lambda: None
        # Called with the spots the HUDs were left at when MOVE HUDS ends (or the app closes during it).
        self.on_places: Callable[[dict[str, Place]], None] = lambda places: None
        self._lock = threading.Lock()
        self._open: dict[str, HudHandle] = {}
        self._sizes: dict[str, tuple[int, int]] = {}
        self._moving = False
        self._off = False

    @property
    def off(self) -> bool:
        """Every HUD hidden for now (the HUD key, or the tab's button); not saved: on at each start."""
        return self._off

    def set_off(self, off: bool) -> None:
        self._off = off
        self.on_change()

    @property
    def available(self) -> bool:
        return self.backend is not None and self.base_url is not None

    @property
    def moving(self) -> bool:
        return self._moving

    def open_ids(self) -> list[str]:
        with self._lock:
            return list(self._open)

    def sync(self, huds: list[dict[str, Any]]) -> None:
        """Open the shown HUDs, close the others, and follow size changes."""
        if self.backend is None or self.base_url is None:
            return
        wanted = {hud["id"]: hud for hud in huds if hud["shown"]}
        to_close: list[HudHandle] = []
        changed = False
        with self._lock:
            for hud_id in list(self._open):
                if hud_id not in wanted:
                    to_close.append(self._open.pop(hud_id))
                    self._sizes.pop(hud_id, None)
                    changed = True
            for hud_id, hud in wanted.items():
                size = (hud["width"], hud["height"])
                handle = self._open.get(hud_id)
                if handle is not None:
                    if self._sizes.get(hud_id) != size:
                        handle.resize(*size)
                        self._sizes[hud_id] = size
                    continue
                place = (hud["x"], hud["y"]) if hud["x"] is not None and hud["y"] is not None else None
                self._open[hud_id] = self.backend.open_hud(
                    hud_id,
                    hud_title(hud_id),
                    f"{self.base_url}?hud={hud_id}",
                    size,
                    place,
                    not self._moving,
                    lambda hud_id=hud_id: self._closed(hud_id),  # type: ignore[misc]
                )
                self._sizes[hud_id] = size
                changed = True
        for handle in to_close:
            self._close_quietly(handle)
        if changed:
            self.on_change()

    def set_moving(self, on: bool) -> dict[str, Place]:
        """MOVE HUDS on or off; off returns where each open HUD is now."""
        with self._lock:
            self._moving = on
            handles = dict(self._open)
        places: dict[str, Place] = {}
        for hud_id, handle in handles.items():
            handle.set_click_through(not on)
            if not on and (place := handle.position()) is not None:
                places[hud_id] = place
        self.on_change()
        return places

    def resize(self, hud_id: str, size: tuple[int, int]) -> bool:
        """One open HUD window to this size (CSS pixels) now, while its corner is dragged."""
        with self._lock:
            handle = self._open.get(hud_id)
            if handle is None:
                return False
            self._sizes[hud_id] = size
        handle.resize(*size)
        return True

    def close_all(self) -> None:
        """The main window closed: keep the spots of a move in progress, then close every HUD."""
        if self._moving:
            places = self.set_moving(False)
            if places:
                self.on_places(places)
        with self._lock:
            handles = list(self._open.values())
            self._open.clear()
            self._sizes.clear()
        for handle in handles:
            self._close_quietly(handle)

    def _closed(self, hud_id: str) -> None:
        with self._lock:
            if self._open.pop(hud_id, None) is None:
                return
            self._sizes.pop(hud_id, None)
        self.on_change()

    @staticmethod
    def _close_quietly(handle: HudHandle) -> None:
        try:
            handle.close()
        except Exception:  # noqa: BLE001 - the window may already be gone
            pass


# Win32 constants
GWL_EXSTYLE = -20
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
WS_EX_LAYERED = 0x00080000
WS_EX_NOACTIVATE = 0x08000000
LWA_ALPHA = 0x2
SW_SHOWNOACTIVATE = 4
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
SWP_NOZORDER = 0x0004
SWP_NOACTIVATE = 0x0010
DWMWA_SYSTEMBACKDROP_TYPE = 38
DWMSBT_NONE = 1
SM_CXSCREEN = 0
TOP_MARGIN = 32  # a new HUD opens at the top centre of the main screen


class PyWebviewHudBackend:
    """Real HUD windows. Checked by hand (2026-12-08): see-through pixel by pixel, the mouse goes
    through, and neither opening nor reloading takes the focus from the window in front."""

    def __init__(self) -> None:
        import ctypes
        from ctypes import wintypes

        import webview

        self.webview = webview
        self.ctypes = ctypes
        self.wintypes = wintypes
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.dwmapi = ctypes.WinDLL("dwmapi")
        self.user32.GetWindowLongW.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.GetWindowLongW.restype = ctypes.c_long
        self.user32.SetWindowLongW.argtypes = (wintypes.HWND, ctypes.c_int, ctypes.c_long)
        self.user32.SetWindowLongW.restype = ctypes.c_long
        self.user32.SetLayeredWindowAttributes.argtypes = (wintypes.HWND, wintypes.COLORREF, ctypes.c_ubyte, wintypes.DWORD)
        self.user32.ShowWindow.argtypes = (wintypes.HWND, ctypes.c_int)
        self.user32.GetWindowRect.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.RECT))
        self.user32.SetWindowPos.argtypes = (
            wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT,
        )
        self.user32.GetDpiForWindow.argtypes = (wintypes.HWND,)
        self.user32.GetDpiForWindow.restype = wintypes.UINT
        self.user32.MonitorFromPoint.argtypes = (wintypes.POINT, wintypes.DWORD)
        self.user32.MonitorFromPoint.restype = wintypes.HANDLE
        self.dwmapi.DwmSetWindowAttribute.argtypes = (wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD)
        self.dwmapi.DwmExtendFrameIntoClientArea.argtypes = (wintypes.HWND, ctypes.c_void_p)

    def open_hud(self, hud_id, title, url, size, place, click_through, on_closed):  # type: ignore[no-untyped-def]
        window = self.webview.create_window(
            title,
            url,
            width=size[0],
            height=size[1],
            min_size=(40, 20),
            frameless=True,
            easy_drag=True,  # only reached while MOVE HUDS is on: otherwise the mouse goes through
            shadow=False,
            on_top=True,
            focus=False,
            hidden=True,  # shown below without taking the focus
            background_color="#000000",
        )
        if window is None:
            raise RuntimeError("The HUD window could not be created.")
        handle = _HudHandle(self, window, size)

        def shown() -> None:
            try:
                handle.prepare(place, click_through)
            except Exception as error:  # noqa: BLE001 - a HUD that cannot be prepared stays hidden
                print(f"HUD {hud_id} could not be shown: {error!r}")  # logs/app.log when packaged

        window.events.shown += shown
        window.events.closed += on_closed
        return handle

    def hwnd(self, window: Any) -> int:
        return int(window.native.Handle.ToInt64())

    def set_styles(self, hwnd: int, click_through: bool) -> None:
        style = self.user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        style = (style | WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) & ~WS_EX_APPWINDOW
        style = style | WS_EX_TRANSPARENT if click_through else style & ~WS_EX_TRANSPARENT
        self.user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
        self.user32.SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)

    def see_through(self, window: Any, hwnd: int) -> None:
        """The page's transparent pixels show what is behind: DWM glass over the whole window,
        no Mica backdrop (pywebview sets one in dark mode), a transparent WebView2."""

        class Margins(self.ctypes.Structure):
            _fields_ = [(side, self.ctypes.c_int) for side in ("left", "right", "top", "bottom")]

        def no_backdrop() -> None:
            backdrop = self.ctypes.c_int(DWMSBT_NONE)
            self.dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_SYSTEMBACKDROP_TYPE, self.ctypes.byref(backdrop), 4)

        no_backdrop()
        self.dwmapi.DwmExtendFrameIntoClientArea(hwnd, self.ctypes.byref(Margins(-1, -1, -1, -1)))
        from System import Action  # type: ignore[import-not-found]  # pythonnet, there with pywebview
        from System.Drawing import Color  # type: ignore[import-not-found]

        form = window.native
        # pywebview sets Mica again on any Windows setting change (UserPreferenceChanged), which
        # would tint the whole HUD: on this window, that refresh keeps the backdrop off instead.
        form.update_title_bar_theme = no_backdrop
        done = threading.Event()

        def clear() -> None:
            try:
                form.browser.webview.DefaultBackgroundColor = Color.Transparent
            finally:
                done.set()

        form.Invoke(Action(clear))
        done.wait(2)

    def on_screen(self, place: Place) -> bool:
        point = self.wintypes.POINT(place[0] + 20, place[1] + 10)
        return bool(self.user32.MonitorFromPoint(point, 0))  # MONITOR_DEFAULTTONULL

    def rect(self, hwnd: int) -> tuple[int, int, int, int] | None:
        rect = self.wintypes.RECT()
        if not self.user32.GetWindowRect(hwnd, self.ctypes.byref(rect)):
            return None
        return rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top

    def move(self, hwnd: int, place: Place) -> None:
        self.user32.SetWindowPos(hwnd, None, place[0], place[1], 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE)

    def set_size(self, hwnd: int, size: tuple[int, int]) -> None:
        """The page gets exactly this many CSS pixels: pywebview's own size counts a title bar the
        frameless window does not have, and is in the DPI of another moment."""
        scale = (self.user32.GetDpiForWindow(hwnd) or 96) / 96
        width, height = round(size[0] * scale), round(size[1] * scale)
        self.user32.SetWindowPos(hwnd, None, 0, 0, width, height, SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE)


class _HudHandle:
    def __init__(self, backend: PyWebviewHudBackend, window: Any, size: tuple[int, int]) -> None:
        self.backend = backend
        self.window = window
        self.size = size
        self._hwnd: int | None = None

    def prepare(self, place: Place | None, click_through: bool) -> None:
        backend = self.backend
        hwnd = self._hwnd = backend.hwnd(self.window)
        backend.see_through(self.window, hwnd)
        backend.set_styles(hwnd, click_through)
        if place is not None and backend.on_screen(place):
            backend.move(hwnd, place)  # first: the size follows the DPI of the screen it is on
        backend.set_size(hwnd, self.size)
        if place is None or not backend.on_screen(place):
            rect = backend.rect(hwnd)
            width = rect[2] if rect else 0
            place = (max(0, (backend.user32.GetSystemMetrics(SM_CXSCREEN) - width) // 2), TOP_MARGIN)
        backend.move(hwnd, place)
        backend.user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)

    def set_click_through(self, on: bool) -> None:
        if self._hwnd is not None:
            self.backend.set_styles(self._hwnd, on)

    def position(self) -> Place | None:
        rect = self.backend.rect(self._hwnd) if self._hwnd is not None else None
        return (rect[0], rect[1]) if rect else None

    def resize(self, width: int, height: int) -> None:
        self.size = (width, height)
        if self._hwnd is not None:
            self.backend.set_size(self._hwnd, self.size)

    def close(self) -> None:
        self.window.destroy()
