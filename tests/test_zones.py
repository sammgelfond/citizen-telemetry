"""Widget zones ("actions"): extra keys of one widget. A press of a zone sends that zone's key only."""

import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DEFAULT_CONTROLS, MAX_ACTIONS, validate_controls
from game_input import SCAN_CODES
from remote_access import COOKIE_NAME, RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


def key(code: str, **mods) -> dict:
    return {"code": code, "label": code[-1], "ctrl": False, "shift": False, "alt": False, **mods}


def zone(zone_id: str, code: str | None, **fields) -> dict:
    return {"id": zone_id, "label": zone_id.upper(), "key": key(code) if code else None, "press": "tap", "holdMs": 500, **fields}


def controls_with_zones(*zones, **button_fields) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"][0].update(actions=list(zones), **button_fields)
    return data


def first(controls: dict) -> dict:
    return controls["panels"][0]["buttons"][0]


class ZoneValidationTests(unittest.TestCase):
    def test_old_widgets_have_no_zones_and_zones_are_kept(self) -> None:
        old = copy.deepcopy(DEFAULT_CONTROLS)
        del old["panels"][0]["buttons"][0]["actions"]
        self.assertEqual(first(validate_controls(old))["actions"], [])
        cleaned = first(validate_controls(controls_with_zones(zone("up", "KeyK"), zone("down", None, press="hold", holdMs=900))))
        self.assertEqual([item["id"] for item in cleaned["actions"]], ["up", "down"])
        self.assertIsNone(cleaned["actions"][1]["key"])
        self.assertEqual(cleaned["actions"][1]["holdMs"], 900)
        self.assertEqual(first(validate_controls(controls_with_zones(*cleaned["actions"])))["actions"], cleaned["actions"])

    def test_invalid_zones_are_rejected(self) -> None:
        invalid = [
            controls_with_zones(zone("main", "KeyK")),
            controls_with_zones(zone("Up!", "KeyK")),
            controls_with_zones(zone("up", "KeyK"), zone("up", "KeyL")),
            controls_with_zones(zone("up", "NotAKey")),
            controls_with_zones(zone("up", "KeyK", press="sequence")),
            controls_with_zones(zone("up", "KeyK", holdMs=5)),
            controls_with_zones(zone("up", "KeyK", label="X" * 41)),
            controls_with_zones(*(zone(f"z{index}", "KeyK") for index in range(MAX_ACTIONS + 1))),
            controls_with_zones("up"),
            # A display never presses anything, zones included.
            controls_with_zones(zone("up", "KeyK"), type="display", key=None, state={"field": "vehicle.state.health", "activeValue": None}),
        ]
        data = copy.deepcopy(DEFAULT_CONTROLS)
        data["panels"][0]["buttons"][0]["actions"] = "up"
        invalid.append(data)
        for controls in invalid:
            with self.subTest(controls=first(controls).get("actions")), self.assertRaises(ValueError):
                validate_controls(controls)


def card(**fields) -> dict:
    """The SHIP SYSTEMS card: no key of its own, a zone per wired tile."""
    return {
        "id": "systems", "label": "SHIP SYSTEMS", "type": "card", "card": "ship-systems", "key": None,
        "press": "tap", "holdMs": 500, "state": {"field": None, "activeValue": None},
        "actions": [zone("pwr", "KeyU"), zone("shld", "KeyO")], **fields,
    }


def controls_with_card(**fields) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"].append(card(**fields))
    return data


class CardValidationTests(unittest.TestCase):
    def test_a_card_loads_and_other_types_never_keep_a_card(self) -> None:
        cleaned = validate_controls(controls_with_card())["panels"][0]["buttons"][-1]
        self.assertEqual((cleaned["type"], cleaned["card"], cleaned["key"]), ("card", "ship-systems", None))
        self.assertEqual([item["id"] for item in cleaned["actions"]], ["pwr", "shld"])
        self.assertIsNone(first(validate_controls(DEFAULT_CONTROLS))["card"])
        stray = copy.deepcopy(DEFAULT_CONTROLS)
        stray["panels"][0]["buttons"][0]["card"] = "ship-systems"
        self.assertIsNone(first(validate_controls(stray))["card"])
        gear = validate_controls(controls_with_card(card="gear-vtol", actions=[zone("gear", "KeyN"), zone("vtol", "KeyK")]))
        self.assertEqual(gear["panels"][0]["buttons"][-1]["card"], "gear-vtol")

    def test_the_dashboard_cards_load_with_or_without_zones(self) -> None:
        # FLIGHT, FUEL… only show: no zone at all. WEAPONS presses decoys and noise.
        for name in ("flight", "ship", "shields", "fuel", "power", "vitals", "environment", "events", "foot-status"):
            with self.subTest(card=name):
                cleaned = validate_controls(controls_with_card(card=name, actions=[]))["panels"][0]["buttons"][-1]
                self.assertEqual((cleaned["card"], cleaned["actions"]), (name, []))
        weapons = validate_controls(controls_with_card(card="weapons", actions=[zone("decoy", "KeyH"), zone("noise", "KeyJ")]))
        self.assertEqual([item["id"] for item in weapons["panels"][0]["buttons"][-1]["actions"]], ["decoy", "noise"])
        settings = validate_controls(controls_with_card(card="flight-settings", actions=[zone("coupled", "KeyC")]))
        self.assertEqual(settings["panels"][0]["buttons"][-1]["card"], "flight-settings")

    def test_invalid_cards_are_rejected(self) -> None:
        for fields in ({"card": "radar"}, {"card": None}, {"key": key("KeyN")}, {"press": "hold"}, {"press": "sequence"}):
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                validate_controls(controls_with_card(**fields))


class ZonePressTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = base / "controls.json"
        self.app.remote = RemoteAccess(base / "phone.json")
        self.app.remote.set_enabled(True)
        self.app.remote_client_allowed = lambda address: address == "127.0.0.1"
        self.app.remote_hosts = {"127.0.0.1"}
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()
        controls = controls_with_zones(zone("vtol", "KeyK"), zone("lights", "KeyL", press="hold", holdMs=300), zone("empty", None))
        response = await self.pc.post("/api/controls", json={"controls": controls})
        self.assertEqual(response.status, 200)

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    def pressed(self) -> list[tuple[int, bool]]:
        return [(event.scan_code, event.key_up) for event in self.backend.events]

    async def test_a_zone_sends_its_own_key_only(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "gear", "action": "vtol"})
        self.assertEqual(response.status, 200)
        self.assertEqual(await response.json(), {"pressed": "gear", "action": "vtol", "via": "key"})
        k = SCAN_CODES["KeyK"][0]
        self.assertEqual(self.pressed(), [(k, False), (k, True)])

        self.backend.events.clear()
        response = await self.pc.post("/api/controls/press", json={"buttonId": "gear", "action": "lights"})
        self.assertEqual(response.status, 200)
        l_code = SCAN_CODES["KeyL"][0]
        self.assertEqual(self.pressed(), [(l_code, False), (l_code, True)])

        # No action, or "main": the widget's own key, as before zones existed.
        for payload in ({"buttonId": "gear"}, {"buttonId": "gear", "action": "main"}):
            self.backend.events.clear()
            self.assertEqual((await self.pc.post("/api/controls/press", json=payload)).status, 200)
            n = SCAN_CODES["KeyN"][0]
            self.assertEqual(self.pressed(), [(n, False), (n, True)])

    async def test_zone_errors_send_nothing(self) -> None:
        cases = [
            ({"buttonId": "gear", "action": "missing"}, 404),
            ({"buttonId": "gear", "action": "empty"}, 400),
            ({"buttonId": "gear", "action": 3}, 400),
            ({"buttonId": "missing", "action": "vtol"}, 404),
        ]
        for payload, status in cases:
            with self.subTest(payload=payload):
                self.assertEqual((await self.pc.post("/api/controls/press", json=payload)).status, status)
        self.app.macro = {"buttonId": "other", "step": 1, "steps": 2}
        self.assertEqual((await self.pc.post("/api/controls/press", json={"buttonId": "gear", "action": "vtol"})).status, 409)
        self.app.macro = None
        self.assertEqual(self.backend.events, [])

    async def test_a_card_presses_only_through_its_zones(self) -> None:
        response = await self.pc.post("/api/controls", json={"controls": controls_with_card()})
        self.assertEqual(response.status, 200)
        # The card itself has no key: a press without a zone sends nothing.
        self.assertEqual((await self.pc.post("/api/controls/press", json={"buttonId": "systems"})).status, 400)
        self.assertEqual(self.backend.events, [])
        response = await self.pc.post("/api/controls/press", json={"buttonId": "systems", "action": "shld"})
        self.assertEqual(response.status, 200)
        o = SCAN_CODES["KeyO"][0]
        self.assertEqual(self.pressed(), [(o, False), (o, True)])

    async def test_a_paired_phone_can_press_a_zone(self) -> None:
        payload = {"buttonId": "gear", "action": "vtol"}
        self.assertEqual((await self.phone.post("/api/controls/press", json=payload)).status, 401)
        code = (await (await self.pc.post("/api/remote/code", json={})).json())["pairing"]["code"]
        response = await self.phone.post("/api/remote/pair", json={"code": code})
        self.assertIn(COOKIE_NAME, response.cookies)
        self.assertEqual((await self.phone.post("/api/controls/press", json=payload)).status, 200)
        k = SCAN_CODES["KeyK"][0]
        self.assertEqual(self.pressed(), [(k, False), (k, True)])


if __name__ == "__main__":
    unittest.main()
