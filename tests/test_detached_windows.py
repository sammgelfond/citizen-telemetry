import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from detached_windows import DetachedWindows, clean_geometry, load_fullscreen, load_geometries
from web_app import TelemetryWebApp


class FakeHandle:
    def __init__(self, backend, tab, on_geometry, on_closed):
        self.backend = backend
        self.tab = tab
        self.on_geometry = on_geometry
        self.on_closed = on_closed
        self.fronted = 0
        self.closed = False
        self.toggles = 0

    def bring_to_front(self):
        self.fronted += 1

    def close(self):
        self.closed = True
        self.on_closed()  # pywebview fires 'closed' after destroy

    def toggle_fullscreen(self):
        self.toggles += 1


class FakeBackend:
    def __init__(self, on_screen=True):
        self.on_screen = on_screen
        self.opened: list[dict] = []
        self.handles: dict[str, FakeHandle] = {}

    def open(self, tab, title, url, size, geometry, on_geometry, on_closed, *, min_size=(360, 240), fullscreen=False):
        self.opened.append(
            {"tab": tab, "title": title, "url": url, "size": size, "geometry": geometry, "fullscreen": fullscreen}
        )
        handle = FakeHandle(self, tab, on_geometry, on_closed)
        self.handles[tab] = handle
        return handle

    def is_on_screen(self, geometry):
        return self.on_screen


RECT = {"x": 2000, "y": 100, "width": 900, "height": 640}


def manager(directory: str, backend: FakeBackend | None = None) -> DetachedWindows:
    windows = DetachedWindows(Path(directory) / "windows.json", backend if backend is not None else FakeBackend())
    windows.base_url = "http://127.0.0.1:1234/"
    return windows


class DetachedWindowsTests(unittest.TestCase):
    def test_open_twice_brings_the_same_window_to_front(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            backend = FakeBackend()
            windows = manager(directory, backend)
            changes = []
            windows.on_change = lambda: changes.append(1)
            windows.open("cockpit")
            windows.open("cockpit")
            self.assertEqual(len(backend.opened), 1)
            self.assertEqual(backend.handles["cockpit"].fronted, 1)
            self.assertEqual(backend.opened[0]["url"], "http://127.0.0.1:1234/?window=cockpit#cockpit")
            self.assertEqual(backend.opened[0]["title"], "Star Citizen | Cockpit")
            self.assertEqual(windows.open_tabs(), ["cockpit"])
            self.assertEqual(len(changes), 1)

    def test_closing_reattaches_saves_geometry_and_reopens_there(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            backend = FakeBackend()
            windows = manager(directory, backend)
            windows.open("cockpit")
            backend.handles["cockpit"].on_geometry(RECT)
            backend.handles["cockpit"].close()
            self.assertEqual(windows.open_tabs(), [])
            self.assertEqual(load_geometries(windows.path), {"cockpit": RECT})

            reopened = manager(directory, backend)  # next launch
            reopened.open("cockpit")
            self.assertEqual(backend.opened[-1]["geometry"], RECT)

    def test_saved_position_off_screen_is_not_reused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            Path(directory, "windows.json").write_text(json.dumps({"version": 1, "windows": {"cockpit": RECT}}))
            backend = FakeBackend(on_screen=False)
            manager(directory, backend).open("cockpit")
            self.assertIsNone(backend.opened[0]["geometry"])

    def test_main_window_closed_saves_then_closes_everything(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            backend = FakeBackend()
            windows = manager(directory, backend)
            windows.open("cockpit")
            windows.open("alerts")
            backend.handles["alerts"].on_geometry(RECT)
            windows.close_all()
            self.assertTrue(all(handle.closed for handle in backend.handles.values()))
            self.assertEqual(windows.open_tabs(), [])
            self.assertEqual(load_geometries(windows.path), {"alerts": RECT})

    def test_unknown_tab_and_no_backend(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                manager(directory).open("settings")
            windows = DetachedWindows(Path(directory) / "windows.json")
            windows.base_url = "http://127.0.0.1:1/"
            self.assertFalse(windows.available)
            with self.assertRaises(RuntimeError):
                windows.open("cockpit")

    def test_main_window_comes_back_where_it_was(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            backend = FakeBackend()
            windows = manager(directory, backend)
            windows.open_main("http://127.0.0.1:1234/")
            self.assertEqual(backend.opened[0]["title"], "Star Citizen | Flight Telemetry")
            self.assertIsNone(backend.opened[0]["geometry"])
            backend.handles["main"].on_geometry(RECT)
            windows.open("cockpit")
            backend.handles["main"].close()  # closing the main window closes everything
            self.assertTrue(backend.handles["cockpit"].closed)
            self.assertEqual(load_geometries(windows.path), {"main": RECT})

            manager(directory, backend).open_main("http://127.0.0.1:1234/")
            self.assertEqual(backend.opened[-1]["geometry"], RECT)

    def test_full_screen_toggles_once_and_is_remembered(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            backend = FakeBackend()
            windows = manager(directory, backend)
            changes = []
            windows.on_change = lambda: changes.append(1)
            windows.open_main("http://127.0.0.1:1234/")
            windows.open("cockpit")
            self.assertTrue(windows.set_fullscreen("cockpit", True))
            self.assertTrue(windows.set_fullscreen("cockpit", True))  # already: no second toggle
            self.assertEqual(backend.handles["cockpit"].toggles, 1)
            self.assertEqual(windows.fullscreen_windows(), ["cockpit"])
            self.assertEqual(load_fullscreen(windows.path), {"cockpit"})

            backend.handles["cockpit"].close()  # closed full screen: opens full screen next time
            self.assertEqual(windows.fullscreen_windows(), [])
            windows.open("cockpit")
            self.assertTrue(backend.opened[-1]["fullscreen"])
            self.assertEqual(windows.fullscreen_windows(), ["cockpit"])
            self.assertFalse(windows.set_fullscreen("cockpit", False))
            self.assertEqual(backend.handles["cockpit"].toggles, 1)  # the new window's own toggle
            self.assertEqual(load_fullscreen(windows.path), set())

            windows.set_fullscreen("main", True)
            backend.handles["main"].on_geometry({"x": 0, "y": 0, "width": 1920, "height": 1080})  # the full screen
            backend.handles["main"].close()
            self.assertNotIn("main", load_geometries(windows.path))
            reopened = manager(directory, backend)
            reopened.open_main("http://127.0.0.1:1234/")
            self.assertTrue(backend.opened[-1]["fullscreen"])
            self.assertEqual(reopened.fullscreen_windows(), ["main"])

            with self.assertRaises(ValueError):
                reopened.set_fullscreen("settings", True)
            with self.assertRaises(LookupError):
                reopened.set_fullscreen("alerts", True)  # not open

    def test_old_files_and_bad_full_screen_lists(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory, "windows.json")
            path.write_text(json.dumps({"version": 1, "windows": {"cockpit": RECT}}))
            self.assertEqual(load_fullscreen(path), set())
            path.write_text(json.dumps({"version": 1, "windows": {}, "fullscreen": ["main", "nope", 3]}))
            self.assertEqual(load_fullscreen(path), {"main"})
            path.write_text(json.dumps({"version": 1, "windows": {}, "fullscreen": "main"}))
            self.assertEqual(load_fullscreen(path), set())

    def test_geometry_validation(self) -> None:
        self.assertEqual(clean_geometry(RECT), RECT)
        for bad in ({**RECT, "width": 10}, {**RECT, "x": True}, {**RECT, "y": 10**9}, None, {"x": 1}):
            self.assertIsNone(clean_geometry(bad))


class WindowsApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.windows = manager(self.directory.name)
        self.app.grid_path = Path(self.directory.name) / "grid.json"
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_open_and_close_endpoints(self) -> None:
        response = await self.client.post("/api/windows/open", json={"tab": "cockpit"})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.app._state()["detachedTabs"], ["cockpit"])
        self.assertTrue(self.app._state()["windowsAvailable"])
        response = await self.client.post("/api/windows/close", json={"tab": "cockpit"})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.app._state()["detachedTabs"], [])
        response = await self.client.post("/api/windows/open", json={"tab": "nope"})
        self.assertEqual(response.status, 400)

    async def test_full_screen_endpoint(self) -> None:
        self.app.windows.open_main("http://127.0.0.1:1234/")
        response = await self.client.post("/api/windows/fullscreen", json={"window": "main", "on": True})
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), {"fullscreen": ["main"]})
        self.assertEqual(self.app._state()["fullscreenWindows"], ["main"])
        response = await self.client.post("/api/windows/fullscreen", json={"window": "cockpit", "on": True})
        self.assertEqual(response.status, 409)  # not open
        for bad in ({"window": "settings", "on": True}, {"window": "main", "on": "yes"}, {"window": "main"}):
            response = await self.client.post("/api/windows/fullscreen", json=bad)
            self.assertEqual(response.status, 400)
        self.app.windows.backend = None
        response = await self.client.post("/api/windows/fullscreen", json={"window": "main", "on": False})
        self.assertEqual(response.status, 409)

    async def test_without_desktop_windows_the_button_is_refused(self) -> None:
        self.app.windows.backend = None
        self.assertFalse(self.app._state()["windowsAvailable"])
        response = await self.client.post("/api/windows/open", json={"tab": "cockpit"})
        self.assertEqual(response.status, 409)

    async def test_revision_bumps_only_on_successful_save_with_writer_id(self) -> None:
        grid = [{"id": "flight", "x": 0, "y": 0, "w": 6, "h": 10}]
        response = await self.client.post("/api/grid", json={"grid": "bad"}, headers={"X-Client-Id": "win-a"})
        self.assertEqual(response.status, 400)
        self.assertEqual(self.app.revisions["grid"], {"n": 0, "by": None})
        response = await self.client.post("/api/grid", json={"grid": grid}, headers={"X-Client-Id": "win-a"})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.app.revisions["grid"], {"n": 1, "by": "win-a"})
        await self.client.post("/api/grid", json={"grid": grid}, headers={"X-Client-Id": "bad id!"})
        self.assertEqual(self.app.revisions["grid"], {"n": 2, "by": None})


if __name__ == "__main__":
    unittest.main()
