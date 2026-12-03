"""Widget looks (idle and active) and the pictures they can use. Added to format 1, all optional."""

import base64
import copy
import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from cockpit_images import MAX_COCKPIT_IMAGE_BYTES, CockpitImages
from controls import DEFAULT_CONTROLS, save_controls, validate_controls
from remote_access import COOKIE_NAME, RemoteAccess
from ship_profiles import get_profile, load_profiles, save_profile
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
JPEG = b"\xff\xd8\xff" + b"\x00" * 32
IMAGE = "0123456789abcdef0123456789abcdef.png"


def full_state(**changes) -> dict:
    state = {
        "background": {"color": "#112233", "opacity": 80, "pattern": "carbon", "image": IMAGE},
        "border": {"color": "#AABBCC", "width": 2, "corners": 999, "glow": 6},
        "text": {"content": "GEAR", "font": "mono", "size": "large", "align": "center", "color": "#ffffff", "glow": 4},
    }
    for section, values in changes.items():
        state[section] = {**state[section], **values}
    return state


def controls_with_look(look: object) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"][0]["look"] = look
    return data


def first_look(controls: dict) -> object:
    return controls["panels"][0]["buttons"][0]["look"]


class LookValidationTests(unittest.TestCase):
    def test_widgets_without_a_look_load_unchanged(self) -> None:
        old = copy.deepcopy(DEFAULT_CONTROLS)
        for button in old["panels"][0]["buttons"]:
            del button["look"]
        cleaned = validate_controls(old)
        self.assertTrue(all(button["look"] is None for button in cleaned["panels"][0]["buttons"]))
        # Loading, saving and loading again changes nothing.
        self.assertEqual(validate_controls(json.loads(json.dumps(cleaned))), cleaned)
        self.assertEqual(cleaned, validate_controls(DEFAULT_CONTROLS))

    def test_a_full_look_is_kept_and_cleaned(self) -> None:
        look = {"idle": full_state(), "active": full_state(text={"content": ""}), "future": 1}
        look["idle"]["border"]["shine"] = True  # a newer version's setting
        cleaned = first_look(validate_controls(controls_with_look(look)))
        self.assertEqual(set(cleaned), {"idle", "active"})
        self.assertNotIn("shine", cleaned["idle"]["border"])
        self.assertEqual(cleaned["idle"]["border"]["color"], "#aabbcc")
        self.assertEqual(cleaned["idle"]["background"]["image"], IMAGE)
        self.assertEqual(cleaned["active"]["text"]["content"], "")
        self.assertEqual(validate_controls(controls_with_look(cleaned))["panels"][0]["buttons"][0]["look"], cleaned)

    def test_missing_values_inherit_and_an_empty_look_is_no_look(self) -> None:
        cleaned = first_look(validate_controls(controls_with_look({"active": {"border": {"glow": 10}}})))
        self.assertEqual(cleaned["active"]["border"], {"color": None, "width": None, "corners": None, "glow": 10})
        self.assertIsNone(cleaned["idle"]["background"]["color"])
        self.assertIsNone(cleaned["idle"]["text"]["content"])
        for empty in ({}, {"idle": None, "active": {}}, {"idle": {"text": {"color": None}}}):
            with self.subTest(look=empty):
                self.assertIsNone(first_look(validate_controls(controls_with_look(empty))))

    def test_invalid_looks_are_rejected(self) -> None:
        invalid = [
            "red",
            {"idle": "red"},
            {"idle": {"background": "red"}},
            {"idle": full_state(background={"color": "red"})},
            {"idle": full_state(background={"color": "#12345"})},
            {"idle": full_state(background={"opacity": 101})},
            {"idle": full_state(background={"opacity": -1})},
            {"idle": full_state(background={"opacity": 50.5})},
            {"idle": full_state(background={"opacity": True})},
            {"idle": full_state(background={"pattern": "url(evil)"})},
            {"idle": full_state(background={"image": "../controls.json"})},
            {"idle": full_state(background={"image": "0123456789abcdef0123456789abcdef.svg"})},
            {"idle": full_state(background={"image": "https://example.com/a.png"})},
            {"idle": full_state(background={"image": IMAGE + "\n"})},
            {"idle": full_state(text={"color": "#aabbcc\n"})},
            {"idle": full_state(border={"width": 9})},
            {"idle": full_state(border={"corners": 1000})},
            {"active": full_state(border={"glow": 25})},
            {"active": full_state(text={"font": "Comic Sans; color: red"})},
            {"active": full_state(text={"size": "giant"})},
            {"active": full_state(text={"align": "justify"})},
            {"active": full_state(text={"content": "X" * 41})},
            {"active": full_state(text={"content": 3})},
            {"active": full_state(text={"glow": "4"})},
        ]
        for look in invalid:
            with self.subTest(look=look), self.assertRaises(ValueError):
                validate_controls(controls_with_look(look))

    def test_ship_profiles_keep_the_look(self) -> None:
        look = {"idle": full_state(), "active": full_state(border={"glow": 12})}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "controls.json"
            # An old version-1 file, then a ship profile with a look, through the file and back.
            save_controls(path, DEFAULT_CONTROLS)
            save_profile(path, validate_controls, DEFAULT_CONTROLS, "drak_marauder", controls_with_look(look))
            profiles = load_profiles(path, validate_controls, DEFAULT_CONTROLS)
            self.assertEqual(first_look(get_profile(profiles, "drak_marauder")), validate_controls(controls_with_look(look))["panels"][0]["buttons"][0]["look"])
            self.assertIsNone(first_look(get_profile(profiles, "default")))
            self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["version"], 2)


class CockpitImageStoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.images = CockpitImages(Path(self.directory.name) / "images")

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_pictures_are_named_after_their_content(self) -> None:
        name = self.images.save(PNG)
        self.assertRegex(name, r"^[0-9a-f]{32}\.png$")
        self.assertEqual(self.images.save(PNG), name)
        self.assertEqual(len(list((Path(self.directory.name) / "images").iterdir())), 1)
        self.assertTrue(self.images.save(JPEG).endswith(".jpg"))
        self.assertEqual(self.images.read(name), (PNG, "image/png"))
        # The name is checked, so nothing outside the folder can be read.
        for bad in ("../x.png", "abc.png", None, IMAGE):
            self.assertIsNone(self.images.read(bad))
        # A picture referenced by a widget may be missing: the cockpit still loads.
        validate_controls(controls_with_look({"idle": {"background": {"image": IMAGE}}}))

    def test_only_small_pictures_are_stored(self) -> None:
        for data in (b"", b"<svg onload='x'></svg>", b"GIF89a" + b"\x00" * 10, PNG + b"\x00" * MAX_COCKPIT_IMAGE_BYTES):
            with self.subTest(size=len(data)), self.assertRaises(ValueError):
                self.images.save(data)
        self.assertFalse((Path(self.directory.name) / "images").exists())


class CockpitImageRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.cockpit_images = CockpitImages(base / "images")
        self.app.controls_path = base / "controls.json"
        self.app.remote = RemoteAccess(base / "phone.json")
        self.app.remote.set_enabled(True)
        self.app.remote_client_allowed = lambda address: address == "127.0.0.1"
        self.app.remote_hosts = {"127.0.0.1"}
        self.app.key_sender = fake_sender(FakeBackend())
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def upload(self, client: TestClient, data: bytes):
        return await client.post("/api/cockpit-images", json={"data": base64.b64encode(data).decode()})

    async def test_upload_then_show_on_the_pc_and_the_phone(self) -> None:
        response = await self.upload(self.pc, PNG)
        self.assertEqual(response.status, 200)
        name = (await response.json())["name"]
        response = await self.pc.get(f"/api/cockpit-images/{name}")
        self.assertEqual(response.status, 200)
        self.assertEqual(response.content_type, "image/png")
        self.assertEqual(await response.read(), PNG)

        # The phone needs pairing, then can show the picture but never add one.
        self.assertEqual((await self.phone.get(f"/api/cockpit-images/{name}")).status, 401)
        code = (await (await self.pc.post("/api/remote/code", json={})).json())["pairing"]["code"]
        response = await self.phone.post("/api/remote/pair", json={"code": code})
        self.assertIn(COOKIE_NAME, response.cookies)
        response = await self.phone.get(f"/api/cockpit-images/{name}")
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.read(), PNG)
        self.assertIn((await self.upload(self.phone, JPEG)).status, (404, 405))

    async def test_bad_uploads_and_names(self) -> None:
        self.assertEqual((await self.upload(self.pc, b"<svg></svg>")).status, 400)
        self.assertEqual((await self.upload(self.pc, PNG + b"\x00" * MAX_COCKPIT_IMAGE_BYTES)).status, 400)
        self.assertEqual((await self.pc.post("/api/cockpit-images", json={"data": "not base64!"})).status, 400)
        self.assertEqual((await self.pc.post("/api/cockpit-images", json={})).status, 400)
        response = await self.pc.post("/api/cockpit-images", data=PNG, headers={"Content-Type": "image/png"})
        self.assertEqual(response.status, 415)
        response = await self.pc.post(
            "/api/cockpit-images", json={"data": base64.b64encode(PNG).decode()}, headers={"Origin": "https://evil.example"}
        )
        self.assertEqual(response.status, 403)
        self.assertEqual((await self.pc.get(f"/api/cockpit-images/{IMAGE}")).status, 404)
        self.assertEqual((await self.pc.get("/api/cockpit-images/..%2Fcontrols.json")).status, 404)

    async def test_saved_looks_come_back_from_the_api(self) -> None:
        look = {"idle": full_state(), "active": full_state(text={"color": "#ff0000"})}
        response = await self.pc.post("/api/controls", json={"controls": controls_with_look(look)})
        self.assertEqual(response.status, 200)
        saved = (await (await self.pc.get("/api/controls")).json())["controls"]
        self.assertEqual(first_look(saved)["active"]["text"]["color"], "#ff0000")
        response = await self.pc.post("/api/controls", json={"controls": controls_with_look({"idle": {"border": {"width": 99}}})})
        self.assertEqual(response.status, 400)


if __name__ == "__main__":
    unittest.main()
