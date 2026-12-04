"""Buttons drawn as other controls: a hold ring, and zone-only controls (rocker, rotary knob,
3-position selector, keypad) whose parts each press their own key."""

import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import CONTROL_KINDS, DEFAULT_CONTROLS, MAX_ACTIONS, ZONE_ONLY_CONTROLS, validate_controls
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
ROTARY = {"control": "rotary", "key": None, "actions": [zone("left", "KeyL"), zone("right", "KeyR")]}
SELECTOR = {"control": "selector", "key": None, "actions": [zone("pos-1", "Digit1"), zone("pos-3", "Digit3")]}
KEYPAD = {"control": "keypad", "key": None, "actions": [zone(f"key-{number}", f"Numpad{number % 10}") for number in range(1, 13)]}


class ControlValidationTests(unittest.TestCase):
    def test_each_control_loads_and_other_types_never_keep_one(self) -> None:
        self.assertIsNone(validate_controls(DEFAULT_CONTROLS)["panels"][0]["buttons"][0]["control"])
        self.assertEqual(last(validate_controls(controls_with(control="hold-ring", press="hold")))["control"], "hold-ring")
        rocker = last(validate_controls(controls_with(**ROCKER)))
        self.assertEqual((rocker["control"], rocker["key"], [item["id"] for item in rocker["actions"]]), ("rocker", None, ["up", "down"]))
        self.assertIsNone(last(validate_controls(controls_with(type="toggle", control="rocker")))["control"])
        self.assertEqual(set(CONTROL_KINDS), {"hold-ring", "rocker", "rotary", "selector", "keypad"})
        self.assertEqual(set(ZONE_ONLY_CONTROLS), set(CONTROL_KINDS) - {"hold-ring"})

    def test_rotary_selector_and_keypad_load_with_their_zones(self) -> None:
        for fields in (ROTARY, SELECTOR, KEYPAD):
            with self.subTest(control=fields["control"]):
                loaded = last(validate_controls(controls_with(**fields)))
                self.assertEqual((loaded["control"], loaded["key"]), (fields["control"], None))
                self.assertEqual([item["id"] for item in loaded["actions"]], [item["id"] for item in fields["actions"]])
        self.assertEqual(len(KEYPAD["actions"]), MAX_ACTIONS, "a keypad uses every zone a widget can have")

    def test_a_part_may_have_a_name_and_no_key(self) -> None:
        named = {**SELECTOR, "actions": [{"id": "pos-2", "label": "AUTO", "key": None, "press": "tap", "holdMs": 500}]}
        loaded = last(validate_controls(controls_with(**named)))
        self.assertEqual((loaded["actions"][0]["label"], loaded["actions"][0]["key"]), ("AUTO", None))

    def test_zone_only_controls_have_no_key_of_their_own(self) -> None:
        for fields in (
            {**ROCKER, "key": key("KeyN")},
            {**ROCKER, "press": "hold"},
            {**ROTARY, "key": key("KeyN")},
            {**SELECTOR, "press": "sequence"},
            {**KEYPAD, "key": key("KeyN")},
            {**KEYPAD, "actions": KEYPAD["actions"] + [zone("key-13", "KeyX")]},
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
        for button_id, fields in (("knob", ROTARY), ("selector", SELECTOR), ("keypad", KEYPAD)):
            data["panels"][0]["buttons"].append({**copy.deepcopy(data["panels"][0]["buttons"][0]), "id": button_id, **copy.deepcopy(fields)})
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

    async def test_each_part_presses_only_its_own_key(self) -> None:
        for button_id, action, code in (("knob", "right", "KeyR"), ("selector", "pos-3", "Digit3"), ("keypad", "key-12", "Numpad2")):
            with self.subTest(button=button_id):
                self.backend.events.clear()
                response = await self.pc.post("/api/controls/press", json={"buttonId": button_id, "action": action})
                self.assertEqual(response.status, 200, await response.text())
                _, down, up = key_sequence(code, False, False, False)
                self.assertEqual(self.backend.events, [down, up])

    async def test_the_controls_themselves_and_unbound_parts_press_nothing(self) -> None:
        for button_id, action in (("knob", None), ("knob", "push"), ("selector", None), ("selector", "pos-2"), ("keypad", None)):
            with self.subTest(button=button_id, action=action):
                body = {"buttonId": button_id} if action is None else {"buttonId": button_id, "action": action}
                response = await self.pc.post("/api/controls/press", json=body)
                # 400: the control has no key of its own; 404: that part has no zone yet.
                self.assertIn(response.status, (400, 404))
        self.assertEqual(self.backend.events, [])

    async def test_a_hold_ring_presses_its_key_once(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "ring"})
        self.assertEqual(response.status, 200, await response.text())
        _, down, up = key_sequence("KeyN", False, False, False)
        self.assertEqual(self.backend.events, [down, up])


if __name__ == "__main__":
    unittest.main()
