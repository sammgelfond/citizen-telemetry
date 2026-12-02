import asyncio
import copy
import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DEFAULT_CONTROLS, save_controls, validate_controls
from ship_profiles import DEFAULT_PROFILE, load_profiles, save_profile, ship_key
from test_automations import KEY, frame, rule
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp

MARAUDER = "DRAK_Marauder_200000304238"
CLASS = "vehicle.state.class_name"


def panels(title: str, code: str = "KeyN") -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["title"] = title
    data["panels"][0]["buttons"][0]["key"]["code"] = code
    return data


class ProfileFileTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.path = Path(self.directory.name) / "controls.json"

    def tearDown(self) -> None:
        self.directory.cleanup()

    def load(self) -> dict:
        return load_profiles(self.path, validate_controls, DEFAULT_CONTROLS)

    def save(self, name: object, data: object) -> dict:
        return save_profile(self.path, validate_controls, DEFAULT_CONTROLS, name, data)

    def test_a_version_1_file_becomes_the_profile_for_all_ships(self) -> None:
        save_controls(self.path, panels("OLD"))
        profiles = self.load()
        self.assertEqual(profiles["default"]["panels"][0]["title"], "OLD")
        self.assertEqual(profiles["ships"], {})

    def test_ship_profiles_are_saved_deleted_and_validated(self) -> None:
        self.save("drak_marauder", panels("MARAUDER"))
        self.assertEqual(self.load()["ships"]["drak_marauder"]["panels"][0]["title"], "MARAUDER")
        self.assertEqual(json.loads(self.path.read_text())["version"], 2)
        self.save("drak_marauder", None)
        self.assertEqual(self.load()["ships"], {})
        for name in ("DRAK_Marauder_1", "../x", DEFAULT_PROFILE + "x" * 90, 5):
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.save(name, panels("X"))
        with self.assertRaises(ValueError):
            self.save(DEFAULT_PROFILE, None)
        self.path.write_text(json.dumps({"version": 2, "default": panels("A"), "ships": {"default": panels("B")}}))
        with self.assertRaises(ValueError):
            self.load()

    def test_ship_key(self) -> None:
        self.assertEqual(ship_key(MARAUDER), "drak_marauder")
        self.assertIsNone(ship_key(None))


class ShipProfileServerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = base / "controls.json"
        self.app.automations_path = base / "automations.json"
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def post(self, url: str, body: dict) -> tuple[int, dict]:
        response = await self.client.post(url, json=body)
        return response.status, await response.json()

    async def test_the_ship_in_use_picks_its_panels_and_a_stale_press_is_refused(self) -> None:
        status, body = await self.post("/api/controls", {"profile": "drak_marauder", "controls": panels("MARAUDER", "KeyG")})
        self.assertEqual((status, body["active"], body["ships"]), (200, DEFAULT_PROFILE, ["drak_marauder"]))

        revision = self.app.revisions["controls"]["n"]
        self.app._on_ship(MARAUDER)
        self.assertEqual(self.app._state()["shipProfile"], {"ship": "drak_marauder", "controls": "drak_marauder", "automations": DEFAULT_PROFILE})
        self.assertEqual(self.app.revisions["controls"]["n"], revision + 1)
        self.app._on_ship(None)  # no class name for a moment: keep the ship
        self.assertEqual(self.app.ship, "drak_marauder")

        body = await (await self.client.get("/api/controls")).json()
        self.assertEqual((body["profile"], body["controls"]["panels"][0]["title"]), ("drak_marauder", "MARAUDER"))
        body = await (await self.client.get("/api/controls?profile=default")).json()
        self.assertEqual(body["controls"]["panels"][0]["title"], "LANDING")
        self.assertEqual((await self.client.get("/api/controls?profile=rsi_perseus")).status, 404)

        status, body = await self.post("/api/controls/press", {"buttonId": "gear", "profile": DEFAULT_PROFILE})
        self.assertEqual(status, 409)
        self.assertEqual(self.backend.events, [])
        status, _ = await self.post("/api/controls/press", {"buttonId": "gear", "profile": "drak_marauder"})
        self.assertEqual(status, 200)
        self.assertEqual(self.backend.events[0].scan_code, 0x22)  # G, the Marauder key

        # Deleting the ship profile falls back to the panels for all ships.
        status, body = await self.post("/api/controls", {"profile": "drak_marauder", "controls": None})
        self.assertEqual((status, body["profile"], body["ships"]), (200, DEFAULT_PROFILE, []))
        self.assertEqual(self.app.active_profiles["controls"], DEFAULT_PROFILE)

    async def test_switching_ship_never_fires_for_a_condition_already_true(self) -> None:
        marauder_rule = rule(id="marauder", name="MARAUDER DECOY", key={**KEY, "code": "KeyH", "label": "H"})
        status, _ = await self.post("/api/automations", {"profile": "drak_marauder", "automations": {"rules": [marauder_rule]}})
        self.assertEqual(status, 200)
        self.app.automation.armed = True
        self.app._fire_automations(frame("NOMINAL"))

        # The missile alert is already on when the Marauder's rules take over.
        self.app._on_ship(MARAUDER)
        self.assertEqual([r["id"] for r in self.app.automation.rules], ["marauder"])
        self.app._fire_automations({**frame("MAJOR_ON"), CLASS: MARAUDER})
        self.app._fire_automations({**frame("MAJOR_ON"), CLASS: MARAUDER})
        await asyncio.gather(*self.app._automation_tasks)
        self.assertEqual(self.backend.events, [])

        # The next alert is a real event.
        self.app._fire_automations(frame("NOMINAL"))
        self.app._fire_automations(frame("MAJOR_ON"))
        await asyncio.gather(*self.app._automation_tasks)
        self.assertEqual([e.scan_code for e in self.backend.events if not e.key_up], [0x23])

    async def test_a_phone_only_gets_the_profile_in_use(self) -> None:
        await self.post("/api/controls", {"profile": "drak_marauder", "controls": panels("MARAUDER")})
        request = type("R", (), {"app": {}, "query": {"profile": "drak_marauder"}})()
        from web_app import REMOTE_APP

        request.app[REMOTE_APP] = True
        body = json.loads((await self.app._get_controls(request)).text)
        self.assertEqual(body["profile"], DEFAULT_PROFILE)


if __name__ == "__main__":
    unittest.main()
