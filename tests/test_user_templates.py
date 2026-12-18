"""The player's widget templates: saved through the API, exported as a pack, imported elsewhere."""

import base64
import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from cockpit_images import CockpitImages
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from user_templates import MAX_TEMPLATES, PACK_FORMAT, TemplateStore, validate_template
from web_app import TelemetryWebApp

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def key(code: str) -> dict:
    return {"code": code, "label": code[-1], "ctrl": False, "shift": False, "alt": False}


def look_with(picture: str) -> dict:
    empty = lambda: {  # noqa: E731
        "background": {"color": None, "opacity": None, "pattern": None, "image": None},
        "border": {"color": None, "width": None, "corners": None, "glow": None},
        "text": {"content": None, "font": None, "size": None, "align": None, "color": None, "glow": None},
    }
    idle = empty()
    idle["background"]["image"] = picture
    return {"idle": idle, "active": empty()}


def template(template_id: str, name: str, widget: dict, w: float = 2, h: float = 2) -> dict:
    return {"id": template_id, "name": name, "size": {"w": w, "h": h}, "widget": {"label": name.upper(), **widget}}


def sample(picture: str) -> list[dict]:
    zone = {"id": "pwr", "label": "POWER", "key": key("KeyU"), "press": "tap", "holdMs": 500}
    step = {"key": key("KeyN"), "press": "tap", "holdMs": 500, "delayMs": 100}
    return [
        template("tpl-card", "My systems", {"type": "card", "card": "ship-systems", "key": None, "actions": [zone]}, 4, 2),
        template("tpl-frame", "Frame", {"type": "decor", "decor": "divider", "key": None, "label": ""}, 4, 0.185),
        template("tpl-speed", "Speed", {"type": "display", "key": None, "state": {"field": "vehicle.state.speed", "activeValue": None}}),
        template("tpl-seq", "Takeoff", {"press": "sequence", "steps": [step, step]}),
        template("tpl-pic", "Picture button", {"key": key("KeyL"), "look": look_with(picture), "hidden": True, "locked": True}),
    ]


class TemplateValidationTests(unittest.TestCase):
    def test_a_template_is_checked_like_a_widget(self) -> None:
        cleaned = validate_template(template("tpl-a", "  Gear  ", {"key": key("KeyN")}, 1.23456, 5))
        self.assertEqual((cleaned["name"], cleaned["size"]), ("Gear", {"w": 1.235, "h": 5.0}))
        self.assertNotIn("pos", cleaned["widget"])
        self.assertNotIn("id", cleaned["widget"])
        for bad in (
            template("tpl a", "Bad id", {}),
            template("tpl-a", "", {}),
            template("tpl-a", "X" * 41, {}),
            template("tpl-a", "Size", {}, 0, 1),
            template("tpl-a", "Size", {}, 9, 1),
            template("tpl-a", "Size", {}, 1, True),
            template("tpl-a", "Display with a key", {"type": "display", "key": key("KeyN"), "state": {"field": "x", "activeValue": None}}),
            template("tpl-a", "Decor with a key", {"type": "decor", "decor": "plate", "key": key("KeyN")}),
            {"id": "tpl-a", "name": "No widget", "size": {"w": 1, "h": 1}},
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_template(bad)

    def test_a_missing_file_means_no_template(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            store = TemplateStore(Path(directory) / "templates.json")
            self.assertEqual(store.load(), [])
            with self.assertRaises(ValueError):
                store.save([template(f"tpl-{index}", "T", {}) for index in range(MAX_TEMPLATES + 1)])
            with self.assertRaises(ValueError):
                store.save([template("tpl-a", "A", {}), template("tpl-a", "B", {})])


class TemplateApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = base / "controls.json"
        self.app.templates = TemplateStore(base / "templates.json")
        self.app.template_export_dir = base / "saves" / "templates"
        self.app.cockpit_images = CockpitImages(base / "images")
        self.app.remote = RemoteAccess(base / "phone.json")
        self.app.key_sender = fake_sender(FakeBackend())
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()
        self.picture = self.app.cockpit_images.save(PNG)

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def test_save_list_export_and_import_into_another_pc(self) -> None:
        response = await self.pc.post("/api/templates", json={"templates": sample(self.picture)})
        self.assertEqual(response.status, 200, await response.text())
        saved = (await response.json())["templates"]
        self.assertEqual([item["id"] for item in saved], ["tpl-card", "tpl-frame", "tpl-speed", "tpl-seq", "tpl-pic"])
        self.assertEqual(saved[1]["widget"]["label"], "")
        self.assertEqual(saved[0]["widget"]["actions"][0]["key"]["code"], "KeyU")
        self.assertEqual(len(saved[3]["widget"]["steps"]), 2)
        self.assertEqual((saved[4]["widget"]["hidden"], saved[4]["widget"]["locked"]), (False, False))
        listed = await (await self.pc.get("/api/templates")).json()
        self.assertEqual(listed["templates"], saved)

        response = await self.pc.post("/api/templates/export", json={"name": "My cockpit", "ids": ["tpl-pic", "tpl-card"]})
        self.assertEqual(response.status, 200, await response.text())
        exported = await response.json()
        self.assertEqual(exported["count"], 2)
        packs = list((Path(self.directory.name) / "saves" / "templates").glob("*.json"))
        self.assertEqual(len(packs), 1)
        self.assertTrue(packs[0].name.startswith("my-cockpit--"))
        pack = json.loads(packs[0].read_text(encoding="utf-8"))
        self.assertEqual(pack["format"], PACK_FORMAT)
        self.assertEqual(base64.b64decode(pack["pictures"][self.picture]), PNG)

        # Another PC: no templates, no pictures yet.
        other = Path(self.directory.name) / "other"
        self.app.templates = TemplateStore(other / "templates.json")
        self.app.cockpit_images = CockpitImages(other / "images")
        response = await self.pc.post("/api/templates/import", json={"pack": pack})
        self.assertEqual(response.status, 200, await response.text())
        imported = await response.json()
        self.assertEqual(imported["added"], 2)
        self.assertEqual([item["name"] for item in imported["templates"]], ["My systems", "Picture button"], "saved order")
        self.assertTrue(all(item["id"].startswith("tpl-") and item["id"] not in ("tpl-pic", "tpl-card") for item in imported["templates"]))
        picture = imported["templates"][1]["widget"]["look"]["idle"]["background"]["image"]
        self.assertEqual(picture, self.picture, "same content, same name")
        self.assertEqual(self.app.cockpit_images.read(picture)[0], PNG)

    async def test_pack_pictures_are_stored_again_never_trusted(self) -> None:
        lying = "ffffffffffffffffffffffffffffffff.png"
        pack = {
            "format": PACK_FORMAT,
            "version": 1,
            "name": "Lies",
            "templates": [template("x", "Lying picture", {"key": key("KeyL"), "look": look_with(lying)}),
                          template("y", "Missing picture", {"key": key("KeyL"), "look": look_with("00000000000000000000000000000000.png")})],
            "pictures": {lying: base64.b64encode(PNG).decode("ascii")},
        }
        imported = await (await self.pc.post("/api/templates/import", json={"pack": pack})).json()
        pictures = [item["widget"]["look"] for item in imported["templates"]]
        self.assertEqual(pictures[0]["idle"]["background"]["image"], self.picture, "renamed after its content")
        self.assertTrue(pictures[1] is None or pictures[1]["idle"]["background"]["image"] is None, "missing picture dropped")

    async def test_bad_packs_and_bad_templates_are_refused(self) -> None:
        for body in ({"pack": {"format": "something-else", "version": 1}}, {"pack": None}, {"pack": {"format": PACK_FORMAT, "version": 1, "templates": []}}):
            with self.subTest(body=body):
                response = await self.pc.post("/api/templates/import", json=body)
                self.assertEqual(response.status, 400)
        pack = {"format": PACK_FORMAT, "version": 1, "templates": [template("x", "Bad", {"type": "display", "key": key("KeyN")})], "pictures": {}}
        self.assertEqual((await self.pc.post("/api/templates/import", json={"pack": pack})).status, 400)
        self.assertEqual((await self.pc.post("/api/templates", json={"templates": "nope"})).status, 400)
        self.assertEqual((await self.pc.post("/api/templates/export", json={"name": "Empty"})).status, 400, "nothing to export")
        self.assertEqual(await (await self.pc.get("/api/templates")).json(), {"templates": []})

    async def test_a_phone_cannot_reach_templates(self) -> None:
        for method, path in (("GET", "/api/templates"), ("POST", "/api/templates"), ("POST", "/api/templates/import")):
            with self.subTest(path=path):
                response = await self.phone.request(method, path, json={})
                self.assertIn(response.status, (401, 403, 404, 405))


if __name__ == "__main__":
    unittest.main()
