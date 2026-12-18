"""Whole cockpit panels in a file: exported from one PC, imported on another."""

import base64
import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from cockpit_images import CockpitImages
from panel_packs import PANEL_PACK_FORMAT, PANEL_PACK_VERSION, import_panel
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from test_user_templates import PNG, key, look_with
from web_app import TelemetryWebApp


def widget(button_id: str, label: str, pos: dict | None, **settings) -> dict:
    return {"id": button_id, "label": label, "key": None, "pos": pos, **settings}


def sample_panel(picture: str) -> dict:
    zone = {"id": "pwr", "label": "POWER", "key": key("KeyU"), "press": "tap", "holdMs": 500}
    return {
        "id": "panel-mine",
        "title": "MY DECK",
        "grid": "8x5",
        "theme": "military",
        "buttons": [
            widget("button-gear", "GEAR", {"page": 0, "x": 0, "y": 0, "w": 2, "h": 2}, key=key("KeyN"), look=look_with(picture)),
            widget("button-sys", "SYSTEMS", {"page": 0, "x": 2, "y": 0, "w": 4, "h": 2}, type="card", card="ship-systems", actions=[zone]),
            widget("button-speed", "SPEED", {"page": 1, "x": 0, "y": 0, "w": 2, "h": 1}, type="display",
                   state={"field": "vehicle.state.speed", "activeValue": None}),
            widget("button-frame", "", {"page": 0, "x": 0, "y": 0, "w": 8, "h": 5}, type="decor", decor="frame"),
        ],
    }


class PanelPackTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = self.base / "controls.json"
        self.app.panel_export_dir = self.base / "saves" / "panels"
        self.app.cockpit_images = CockpitImages(self.base / "images")
        self.app.remote = RemoteAccess(self.base / "phone.json")
        self.app.key_sender = fake_sender(FakeBackend())
        self.revealed: list[Path] = []
        self.app.reveal_file = self.revealed.append  # never opens Explorer in tests
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()
        self.picture = self.app.cockpit_images.save(PNG)

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def export(self, panel: dict) -> dict:
        response = await self.pc.post("/api/panels/export", json={"panel": panel})
        self.assertEqual(response.status, 200, await response.text())
        files = list((self.base / "saves" / "panels").glob("*.json"))
        self.assertEqual(len(files), 1)
        self.assertTrue(files[0].name.startswith("my-deck--"))
        return json.loads(files[0].read_text(encoding="utf-8"))

    async def test_show_file_opens_only_the_last_export(self) -> None:
        response = await self.pc.post("/api/panels/show", json={})
        self.assertEqual(response.status, 404, "nothing exported yet")
        await self.export(sample_panel(self.picture))
        response = await self.pc.post("/api/panels/show", json={"path": "C:/Windows/notepad.exe"})
        self.assertEqual(response.status, 200, await response.text())
        files = list((self.base / "saves" / "panels").glob("*.json"))
        self.assertEqual(self.revealed, files, "the exported file, never a path from the request")
        response = await self.phone.post("/api/panels/show", json={})
        self.assertNotEqual(response.status, 200, "PC only")
        self.assertEqual(len(self.revealed), 1)

    async def test_export_then_import_on_another_pc(self) -> None:
        pack = await self.export(sample_panel(self.picture))
        self.assertEqual((pack["format"], pack["version"], pack["name"]), (PANEL_PACK_FORMAT, PANEL_PACK_VERSION, "MY DECK"))
        self.assertEqual(base64.b64decode(pack["pictures"][self.picture]), PNG)
        self.assertEqual(len(pack["panel"]["buttons"]), 4)

        # Another PC: no pictures yet.
        self.app.cockpit_images = CockpitImages(self.base / "other" / "images")
        response = await self.pc.post("/api/panels/import", json={"pack": pack})
        self.assertEqual(response.status, 200, await response.text())
        panel = (await response.json())["panel"]
        self.assertEqual((panel["title"], panel["theme"], panel["grid"]), ("MY DECK", "military", "8x5"))
        self.assertNotEqual(panel["id"], "panel-mine")
        ids = [button["id"] for button in panel["buttons"]]
        self.assertEqual(len(set(ids)), 4)
        self.assertFalse(set(ids) & {"button-gear", "button-sys", "button-speed", "button-frame"}, "new ids")
        self.assertEqual([button["pos"] for button in panel["buttons"]], [button["pos"] for button in pack["panel"]["buttons"]])
        self.assertEqual(panel["buttons"][1]["actions"][0]["key"]["code"], "KeyU", "zones keep their keys")
        picture = panel["buttons"][0]["look"]["idle"]["background"]["image"]
        self.assertEqual(picture, self.picture, "same content, same name")
        self.assertEqual(self.app.cockpit_images.read(picture)[0], PNG)

    async def test_a_lost_picture_is_left_out(self) -> None:
        panel = sample_panel("0" * 32 + ".png")
        pack = await self.export(panel)
        self.assertEqual(pack["pictures"], {})
        self.assertIsNone(pack["panel"]["buttons"][0]["look"]["idle"]["background"]["image"])

    async def test_bad_exports_and_files_are_refused(self) -> None:
        empty = {**sample_panel(self.picture), "buttons": []}
        overlapping = sample_panel(self.picture)
        overlapping["buttons"][2]["pos"] = {"page": 0, "x": 1, "y": 1, "w": 2, "h": 1}
        for panel in (empty, overlapping, None, "panel"):
            with self.subTest(export=panel):
                response = await self.pc.post("/api/panels/export", json={"panel": panel})
                self.assertEqual(response.status, 400)
        self.assertFalse((self.base / "saves" / "panels").exists(), "nothing written")

        good = {"format": PANEL_PACK_FORMAT, "version": PANEL_PACK_VERSION, "panel": sample_panel(self.picture), "pictures": {}}
        for pack in (
            {**good, "format": "citizen-telemetry-cockpit-templates"},
            {**good, "version": 2},
            {**good, "panel": overlapping},
            {**good, "panel": empty},
            {**good, "pictures": []},
            None,
        ):
            with self.subTest(pack=pack):
                response = await self.pc.post("/api/panels/import", json={"pack": pack})
                self.assertEqual(response.status, 400)

    def test_pictures_are_checked_and_stored_again(self) -> None:
        images = CockpitImages(self.base / "fresh")
        bad = {"format": PANEL_PACK_FORMAT, "version": PANEL_PACK_VERSION, "panel": sample_panel(self.picture),
               "pictures": {self.picture: base64.b64encode(b"not a picture").decode("ascii")}}
        with self.assertRaises(ValueError):
            import_panel(bad, images)
        # A picture missing from the file is dropped; the look falls back to the theme.
        odd = {**bad, "pictures": {}}
        panel = import_panel(odd, images)
        self.assertIsNone(panel["buttons"][0]["look"], "a look with nothing left is stored as null")
        # Under a false name, a picture is stored under the name of its content.
        named = {**bad, "pictures": {self.picture: base64.b64encode(PNG).decode("ascii")}}
        self.assertEqual(import_panel(named, images)["buttons"][0]["look"]["idle"]["background"]["image"], self.picture)

    async def test_the_phone_cannot_export_or_import(self) -> None:
        for path in ("/api/panels/export", "/api/panels/import"):
            response = await self.phone.post(path, json={})
            self.assertNotEqual(response.status, 200)


if __name__ == "__main__":
    unittest.main()
