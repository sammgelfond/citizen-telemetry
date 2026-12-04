"""Buttons drawn as other controls: a hold ring, and a rocker whose halves press their own keys."""

import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import CONTROL_KINDS, DEFAULT_CONTROLS, validate_controls
from game_input import key_sequence
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


def key(code: str) -> dict:
    return {"code": code, "label": code[-1], "ctrl": False, "shift": False, "alt": False}


def zone(zone_id: str, code: str) -> dict:
    return {"id": zone_id, "label": zone_id.upper(), "key": key(code), "press": "tap", "holdMs": 500}


def controls_with(**fields) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"].append({**copy.deepcopy(data["panels"][0]["buttons"][0]), "id": "extra", **fields})
    return data


def last(controls: dict) -> dict:
    return controls["panels"][0]["buttons"][-1]


ROCKER = {"control": "rocker", "key": None, "actions": [zone("up", "KeyU"), zone("down", "KeyD")]}


class ControlValidationTests(unittest.TestCase):
    def test_each_control_loads_and_other_types_never_keep_one(self) -> None:
        self.assertIsNone(validate_controls(DEFAULT_CONTROLS)["panels"][0]["buttons"][0]["control"])
        self.assertEqual(last(validate_controls(controls_with(control="hold-ring", press="hold")))["control"], "hold-ring")
        rocker = last(validate_controls(controls_with(**ROCKER)))
        self.assertEqual((rocker["control"], rocker["key"], [item["id"] for item in rocker["actions"]]), ("rocker", None, ["up", "down"]))
        self.assertIsNone(last(validate_controls(controls_with(type="toggle", control="rocker")))["control"])
        self.assertEqual(set(CONTROL_KINDS), {"hold-ring", "rocker"})

    def test_a_rocker_has_no_key_of_its_own(self) -> None:
        for fields in (
            {**ROCKER, "key": key("KeyN")},
            {**ROCKER, "press": "hold"},
            {"control": "knob"},
            {"control": 3},
        ):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                validate_controls(controls_with(**fields))


class ControlPressTests(unittest.IsolatedAsyncioTestCase):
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
        data = controls_with(**ROCKER)
        data["panels"][0]["buttons"].append({**copy.deepcopy(data["panels"][0]["buttons"][0]), "id": "ring", "control": "hold-ring"})
        response = await self.pc.post("/api/controls", json={"controls": data})
        self.assertEqual(response.status, 200, await response.text())

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        self.directory.cleanup()

    async def test_each_half_presses_only_its_key(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "extra", "action": "down"})
        self.assertEqual(response.status, 200, await response.text())
        _, down, up = key_sequence("KeyD", False, False, False)
        self.assertEqual(self.backend.events, [down, up])

    async def test_a_rocker_itself_presses_nothing(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "extra"})
        self.assertEqual(response.status, 400)
        self.assertEqual(self.backend.events, [])

    async def test_a_hold_ring_presses_its_key_once(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "ring"})
        self.assertEqual(response.status, 200, await response.text())
        _, down, up = key_sequence("KeyN", False, False, False)
        self.assertEqual(self.backend.events, [down, up])


if __name__ == "__main__":
    unittest.main()
