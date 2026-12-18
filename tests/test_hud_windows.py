import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from detached_windows import DetachedWindows
import json

from cockpit_images import CockpitImages
from hud_layouts import DEFAULT_HUD, default_huds, load_huds, set_shown
from hud_hotkey import MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, hotkey_parts, load_hotkey, save_hotkey
from hud_windows import HudWindows
from web_app import TelemetryWebApp


class FakeHud:
    def __init__(self, hud_id, url, size, place, click_through, on_closed) -> None:
        self.hud_id = hud_id
        self.url = url
        self.size = size
        self.place = place or (500, 32)
        self.click_through = click_through
        self.on_closed = on_closed
        self.closed = False

    def set_click_through(self, on: bool) -> None:
        self.click_through = on

    def position(self):
        return self.place

    def resize(self, width: int, height: int) -> None:
        self.size = (width, height)

    def close(self) -> None:
        self.closed = True
        self.on_closed()


class FakeHudBackend:
    def __init__(self) -> None:
        self.opened: list[FakeHud] = []

    def open_hud(self, hud_id, title, url, size, place, click_through, on_closed):
        window = FakeHud(hud_id, url, size, place, click_through, on_closed)
        self.opened.append(window)
        return window


def shown_huds(**changes):
    hud = {**default_huds()["huds"][0], "shown": True, **changes}
    return [hud]


class HudWindowsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.backend = FakeHudBackend()
        self.windows = HudWindows(self.backend)
        self.windows.base_url = "http://127.0.0.1:1/"

    def test_opens_shown_huds_click_through(self) -> None:
        self.windows.sync(default_huds()["huds"])  # hidden: nothing opens
        self.assertEqual(self.backend.opened, [])
        self.windows.sync(shown_huds(x=10, y=20))
        window = self.backend.opened[0]
        self.assertEqual(window.url, "http://127.0.0.1:1/?hud=hud-flight")
        self.assertEqual(window.place, (10, 20))
        self.assertTrue(window.click_through)
        self.assertEqual(self.windows.open_ids(), ["hud-flight"])
        self.windows.sync(shown_huds())  # already open: not opened twice
        self.assertEqual(len(self.backend.opened), 1)

    def test_follows_size_and_closes_hidden_ones(self) -> None:
        self.windows.sync(shown_huds())
        self.windows.sync(shown_huds(width=300, height=90))
        self.assertEqual(self.backend.opened[0].size, (300, 90))
        self.windows.sync(default_huds()["huds"])
        self.assertTrue(self.backend.opened[0].closed)
        self.assertEqual(self.windows.open_ids(), [])

    def test_move_turns_the_mouse_on_then_gives_the_places(self) -> None:
        self.windows.sync(shown_huds())
        self.assertEqual(self.windows.set_moving(True), {})
        window = self.backend.opened[0]
        self.assertFalse(window.click_through)
        window.place = (-1500, 300)  # dragged to another screen
        self.assertEqual(self.windows.set_moving(False), {"hud-flight": (-1500, 300)})
        self.assertTrue(window.click_through)

    def test_huds_opened_while_moving_take_the_mouse(self) -> None:
        self.windows.set_moving(True)
        self.windows.sync(shown_huds())
        self.assertFalse(self.backend.opened[0].click_through)

    def test_closing_the_main_window_closes_the_huds_and_keeps_a_move(self) -> None:
        kept = []
        self.windows.on_places = kept.append
        self.windows.sync(shown_huds())
        self.windows.set_moving(True)
        self.backend.opened[0].place = (40, 50)
        with tempfile.TemporaryDirectory() as directory:
            main = DetachedWindows(Path(directory) / "windows.json")
            main.on_close_all = self.windows.close_all
            main.close_all()
        self.assertTrue(self.backend.opened[0].closed)
        self.assertEqual(kept, [{"hud-flight": (40, 50)}])
        self.assertFalse(self.windows.moving)

    def test_nothing_opens_outside_the_desktop_app(self) -> None:
        windows = HudWindows()
        windows.sync(shown_huds())
        self.assertEqual(windows.open_ids(), [])
        self.assertFalse(windows.available)


class FakeHotkeyBackend:
    def __init__(self, listened) -> None:
        self.listened = listened

    def listen(self, key, on_press):
        self.listened.append((key, on_press))
        return None


class HotkeyTests(unittest.TestCase):
    def test_key_to_windows_hotkey(self) -> None:
        modifiers, vk = hotkey_parts({"code": "KeyH", "ctrl": True, "shift": True, "alt": False}, lambda scan: scan + 1000)
        self.assertEqual(modifiers, MOD_NOREPEAT | MOD_CONTROL | MOD_SHIFT)
        self.assertEqual(vk, 0x23 + 1000)  # H is scan code 0x23
        _, vk = hotkey_parts({"code": "ArrowUp", "ctrl": False, "shift": False, "alt": True}, lambda scan: scan)
        self.assertEqual(vk & 0xE000, 0xE000)  # extended keys carry the E0 prefix

    def test_saved_and_read_back(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "hud-hotkey.json"
            self.assertIsNone(load_hotkey(path))
            key = save_hotkey(path, {"code": "F9", "label": "F9", "ctrl": True})
            self.assertEqual(load_hotkey(path), key)
            save_hotkey(path, None)
            self.assertIsNone(load_hotkey(path))
            with self.assertRaises(ValueError):
                save_hotkey(path, {"code": "NotAKey"})

    def test_a_key_alone_is_refused_it_would_leave_the_game(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "hud-hotkey.json"
            with self.assertRaises(ValueError):
                save_hotkey(path, {"code": "KeyF", "label": "F"})
            self.assertEqual(save_hotkey(path, {"code": "KeyF", "label": "F", "shift": True})["code"], "KeyF")
            self.assertEqual(save_hotkey(path, {"code": "ScrollLock", "label": "Scroll Lock"})["code"], "ScrollLock")
            # A key alone saved by 1.0.0 is ignored at start, so the game gets it back.
            path.write_text(json.dumps({"version": 1, "key": {"code": "KeyF", "label": "F", "ctrl": False, "shift": False, "alt": False}}), encoding="utf-8")
            self.assertIsNone(load_hotkey(path))


class HudRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.huds_path = Path(self.directory.name) / "huds.json"
        self.app.huds = default_huds()  # never the player's HUDs
        self.app.hud_hotkey_path = Path(self.directory.name) / "hud-hotkey.json"
        self.app.hud_hotkey.key = None
        self.listened = []
        self.app.hud_hotkey.backend = FakeHotkeyBackend(self.listened)
        self.backend = FakeHudBackend()
        self.app.hud_windows.backend = self.backend
        self.app.hud_windows.base_url = "http://127.0.0.1:1/"
        self.app.hud_export_dir = Path(self.directory.name) / "exports"
        self.app.cockpit_images = CockpitImages(Path(self.directory.name) / "images")
        self.revealed = []
        self.app.reveal_file = self.revealed.append
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_show_a_hud(self) -> None:
        data = await (await self.client.get("/api/huds")).json()
        self.assertEqual(data["huds"][0]["id"], "hud-flight")
        revision = self.app.revisions["huds"]["n"]
        response = await self.client.post("/api/huds/shown", json={"id": "hud-flight", "shown": True})
        self.assertEqual(response.status, 200)
        self.assertTrue(load_huds(self.app.huds_path)["huds"][0]["shown"])
        self.assertEqual(self.app._state()["hudWindows"]["open"], ["hud-flight"])
        self.assertEqual(self.app.revisions["huds"]["n"], revision + 1)
        self.assertEqual((await self.client.post("/api/huds/shown", json={"id": "nope", "shown": True})).status, 404)
        for body in ({}, {"id": "hud-flight"}, {"id": 3, "shown": True}, []):
            self.assertEqual((await self.client.post("/api/huds/shown", json=body)).status, 400, body)

    async def test_move_saves_where_they_were_left(self) -> None:
        self.app.huds = {**self.app.huds, "huds": set_shown(self.app.huds, "hud-flight", True)["huds"]}
        self.app.hud_windows.sync(self.app.huds["huds"])
        self.assertEqual((await self.client.post("/api/huds/move", json={"on": True})).status, 200)
        self.assertTrue(self.app._state()["hudWindows"]["moving"])
        self.backend.opened[0].place = (123, 45)
        self.assertEqual((await self.client.post("/api/huds/move", json={"on": False})).status, 200)
        hud = load_huds(self.app.huds_path)["huds"][0]
        self.assertEqual((hud["x"], hud["y"]), (123, 45))
        self.assertEqual((await self.client.post("/api/huds/move", json={"on": "yes"})).status, 400)

    async def test_hud_key_and_off_switch(self) -> None:
        self.assertFalse(self.app._state()["hudWindows"]["off"])
        self.assertEqual((await self.client.post("/api/huds/off", json={"off": True})).status, 200)
        self.assertTrue(self.app._state()["hudWindows"]["off"])
        self.assertEqual((await self.client.post("/api/huds/off", json={"off": "yes"})).status, 400)
        response = await self.client.post("/api/huds/toggle-key", json={"key": {"code": "KeyH", "label": "H", "ctrl": True, "shift": True}})
        self.assertEqual(response.status, 200)
        self.assertEqual(load_hotkey(self.app.hud_hotkey_path)["code"], "KeyH")
        self.assertEqual(self.app._state()["hudWindows"]["toggleKey"]["code"], "KeyH")
        key, on_press = self.listened[-1]
        self.assertEqual(key["code"], "KeyH")
        on_press()  # the key pressed in game: shown again
        self.assertFalse(self.app.hud_windows.off)
        on_press()
        self.assertTrue(self.app.hud_windows.off)
        self.assertEqual((await self.client.post("/api/huds/toggle-key", json={"key": None})).status, 200)
        self.assertIsNone(self.listened[-1][0])
        self.assertEqual((await self.client.post("/api/huds/toggle-key", json={"key": {"code": "Nope"}})).status, 400)
        self.assertEqual((await self.client.post("/api/huds/toggle-key", json={})).status, 400)

    async def test_dragging_a_corner_resizes_then_saves(self) -> None:
        self.app.huds = {**self.app.huds, "huds": set_shown(self.app.huds, "hud-flight", True)["huds"]}
        self.app.hud_windows.sync(self.app.huds["huds"])
        revision = self.app.revisions["huds"]["n"]
        response = await self.client.post("/api/huds/size", json={"id": "hud-flight", "width": 600, "height": 90, "save": False})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.backend.opened[0].size, (600, 90))  # the window follows at once
        self.assertEqual(load_huds(self.app.huds_path)["huds"][0]["width"], 520)  # not saved yet
        self.assertEqual(self.app.revisions["huds"]["n"], revision)
        response = await self.client.post("/api/huds/size", json={"id": "hud-flight", "width": 610, "height": 95, "save": True})
        self.assertEqual(response.status, 200)
        hud = load_huds(self.app.huds_path)["huds"][0]
        self.assertEqual((hud["width"], hud["height"]), (610, 95))
        self.assertEqual(self.backend.opened[0].size, (610, 95))
        self.assertEqual(self.app.revisions["huds"]["n"], revision + 1)
        self.assertEqual((await self.client.post("/api/huds/size", json={"id": "nope", "width": 600, "height": 90, "save": True})).status, 404)
        for body in ({"id": "hud-flight", "width": 10, "height": 90, "save": True}, {"id": "hud-flight", "width": 600, "height": 90}, {}):
            self.assertEqual((await self.client.post("/api/huds/size", json=body)).status, 400, body)


    async def test_save_the_list_add_and_delete(self) -> None:
        extra = {**DEFAULT_HUD, "id": "hud-two", "name": "TWO", "shown": True, "buttons": []}
        response = await self.client.post("/api/huds", json={"huds": [DEFAULT_HUD, extra]})
        self.assertEqual(response.status, 200)
        self.assertEqual([hud["id"] for hud in load_huds(self.app.huds_path)["huds"]], ["hud-flight", "hud-two"])
        self.assertEqual(self.app.hud_windows.open_ids(), ["hud-two"])  # shown: opened
        response = await self.client.post("/api/huds", json={"huds": [DEFAULT_HUD]})
        self.assertEqual(self.app.hud_windows.open_ids(), [])  # deleted: closed
        self.assertTrue(self.backend.opened[0].closed)
        self.assertEqual((await self.client.post("/api/huds", json={"huds": [{"id": "x"}]})).status, 400)

    async def test_export_show_and_import(self) -> None:
        self.assertEqual((await self.client.post("/api/huds/show", json={})).status, 404)
        response = await self.client.post("/api/huds/export", json={"id": "hud-flight"})
        self.assertEqual(response.status, 200)
        self.assertEqual((await self.client.post("/api/huds/export", json={"id": "nope"})).status, 404)
        exported = list((Path(self.directory.name) / "exports").glob("*.json"))
        self.assertEqual(len(exported), 1)
        self.assertEqual((await self.client.post("/api/huds/show", json={})).status, 200)
        self.assertEqual(self.revealed, exported)
        pack = json.loads(exported[0].read_text(encoding="utf-8"))
        response = await self.client.post("/api/huds/import", json={"pack": pack})
        self.assertEqual(response.status, 200)
        huds = (await response.json())["huds"]
        self.assertEqual(len(huds), 2)
        self.assertEqual(huds[1]["name"], "FLIGHT HUD")
        self.assertNotEqual(huds[1]["id"], "hud-flight")
        self.assertEqual((await self.client.post("/api/huds/import", json={"pack": {"format": "x"}})).status, 400)


if __name__ == "__main__":
    unittest.main()
