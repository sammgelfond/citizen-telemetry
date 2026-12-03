"""Decorations ("decor" widgets): frames, dividers, text, stripes, plates and pictures. They never press anything."""

import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DECOR_KINDS, DEFAULT_CONTROLS, validate_controls
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


def decor(**fields) -> dict:
    return {
        "id": "frame", "label": "FLIGHT", "type": "decor", "decor": "frame", "key": None,
        "press": "tap", "holdMs": 500, "state": {"field": None, "activeValue": None},
        "pos": {"page": 0, "x": 0, "y": 0, "w": 4, "h": 3}, **fields,
    }


def controls_with_decor(**fields) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"].append(decor(**fields))
    return data


def last(controls: dict) -> dict:
    return controls["panels"][0]["buttons"][-1]


class DecorValidationTests(unittest.TestCase):
    def test_every_kind_loads_and_other_types_never_keep_one(self) -> None:
        for kind in DECOR_KINDS:
            with self.subTest(kind=kind):
                cleaned = last(validate_controls(controls_with_decor(decor=kind)))
                self.assertEqual((cleaned["type"], cleaned["decor"], cleaned["key"], cleaned["actions"]), ("decor", kind, None, []))
        # A divider or a stripe may have no text; a button still needs a name.
        self.assertEqual(last(validate_controls(controls_with_decor(decor="divider", label="  ")))["label"], "")
        self.assertIsNone(validate_controls(DEFAULT_CONTROLS)["panels"][0]["buttons"][0]["decor"])
        stray = copy.deepcopy(DEFAULT_CONTROLS)
        stray["panels"][0]["buttons"][0]["decor"] = "frame"
        self.assertIsNone(validate_controls(stray)["panels"][0]["buttons"][0]["decor"])
        nameless = copy.deepcopy(DEFAULT_CONTROLS)
        nameless["panels"][0]["buttons"][0]["label"] = ""
        with self.assertRaises(ValueError):
            validate_controls(nameless)

    def test_a_decoration_may_sit_under_widgets_but_stays_on_its_page(self) -> None:
        data = controls_with_decor()
        buttons = data["panels"][0]["buttons"]
        buttons[0]["pos"] = {"page": 0, "x": 0, "y": 0, "w": 2, "h": 2}
        buttons[1]["pos"] = {"page": 0, "x": 2, "y": 0, "w": 2, "h": 2}
        buttons.append(decor(id="plate", decor="plate", pos={"page": 0, "x": 1, "y": 1, "w": 2, "h": 2}))
        self.assertEqual(len(validate_controls(data)["panels"][0]["buttons"]), 5)
        buttons[1]["pos"] = {"page": 0, "x": 1, "y": 0, "w": 2, "h": 2}
        with self.assertRaises(ValueError):
            validate_controls(data)  # two widgets still cannot overlap
        buttons[1]["pos"] = {"page": 0, "x": 2, "y": 0, "w": 2, "h": 2}
        buttons[-1]["pos"] = {"page": 0, "x": 7, "y": 0, "w": 2, "h": 2}
        with self.assertRaises(ValueError):
            validate_controls(data)  # past the page edge

    def test_a_decoration_never_presses_or_lights(self) -> None:
        zone = {"id": "up", "label": "UP", "key": None, "press": "tap", "holdMs": 500}
        key = {"code": "KeyN", "label": "N", "ctrl": False, "shift": False, "alt": False}
        for fields in (
            {"decor": "poster"},
            {"decor": None},
            {"key": key},
            {"press": "hold"},
            {"press": "sequence", "steps": [{"key": key, "press": "tap", "holdMs": 500, "delayMs": 0}]},
            {"actions": [zone]},
            {"state": {"field": "vehicle.state.lights_enabled", "activeValue": None}},
        ):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                validate_controls(controls_with_decor(**fields))


class LayerTests(unittest.TestCase):
    def test_hidden_and_locked_default_to_false_and_are_kept(self) -> None:
        self.assertEqual(
            {(item["hidden"], item["locked"]) for item in validate_controls(DEFAULT_CONTROLS)["panels"][0]["buttons"]},
            {(False, False)},
        )
        data = controls_with_decor(hidden=True, locked=True)
        cleaned = last(validate_controls(data))
        self.assertEqual((cleaned["hidden"], cleaned["locked"]), (True, True))
        for fields in ({"hidden": "yes"}, {"locked": 1}, {"hidden": None}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                validate_controls(controls_with_decor(**fields))


class DecorPressTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = base / "controls.json"
        self.app.remote = RemoteAccess(base / "phone.json")
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        await self.pc.start_server()
        response = await self.pc.post("/api/controls", json={"controls": controls_with_decor()})
        self.assertEqual(response.status, 200)

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        self.directory.cleanup()

    async def test_the_server_refuses_to_press_a_decoration(self) -> None:
        for extra in ({}, {"action": "up"}):
            with self.subTest(extra=extra):
                response = await self.pc.post("/api/controls/press", json={"buttonId": "frame", **extra})
                self.assertEqual(response.status, 400)
        self.assertEqual(self.backend.events, [])


if __name__ == "__main__":
    unittest.main()
