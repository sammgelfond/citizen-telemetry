import asyncio
import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from automations import (
    DEFAULT_AUTOMATIONS,
    AutomationEngine,
    condition_met,
    load_automations,
    save_automations,
    validate_automations,
)
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


MISL = "vehicle.state.annunciators.misl"
KEY = {"code": "KeyG", "label": "G", "ctrl": False, "shift": False, "alt": False}


def rule(**changes):
    data = copy.deepcopy(DEFAULT_AUTOMATIONS["rules"][0])
    data.update(enabled=True, key=dict(KEY))
    data.update(changes)
    return data


def frame(misl: str) -> dict[str, object]:
    return {MISL: f"ANNUNCIATOR_STATE_{misl}"}


class ConditionTests(unittest.TestCase):
    def test_operators(self) -> None:
        any_of = DEFAULT_AUTOMATIONS["rules"][0]["condition"]
        self.assertTrue(condition_met(any_of, frame("MAJOR_FLASHING")))
        self.assertFalse(condition_met(any_of, frame("NOMINAL")))
        self.assertFalse(condition_met(any_of, {}))

        shields = {"field": "vehicle.state.shields.level", "operator": "below", "values": [], "threshold": 30}
        self.assertTrue(condition_met(shields, {"vehicle.state.shields.level": 0.25}))  # ratio read as 25 %
        self.assertFalse(condition_met(shields, {"vehicle.state.shields.level": 0.8}))

        landed = {"field": "vehicle.state.flight.state.is_landed", "operator": "is_on", "values": [], "threshold": None}
        self.assertTrue(condition_met(landed, {"vehicle.state.flight.state.is_landed": True}))
        self.assertFalse(condition_met({**landed, "operator": "is_on"}, {"vehicle.state.flight.state.is_landed": False}))
        self.assertTrue(condition_met({**landed, "operator": "is_off"}, {"vehicle.state.flight.state.is_landed": False}))

        equals_true = {"field": "x", "operator": "equals", "values": [True], "threshold": None}
        self.assertFalse(condition_met(equals_true, {"x": 1}))
        self.assertTrue(condition_met(equals_true, {"x": True}))


class EngineTests(unittest.TestCase):
    def engine(self, **changes) -> AutomationEngine:
        engine = AutomationEngine(armed=True)
        engine.set_rules(validate_automations({"rules": [rule(**changes)]})["rules"])
        return engine

    def test_fires_on_edge_only_and_not_on_first_frame(self) -> None:
        engine = self.engine()
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 0), [])  # already true at connect: baseline
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 10), [])
        engine.on_frame(frame("NOMINAL"), 11)
        self.assertEqual(len(engine.on_frame(frame("MINOR_ON"), 12)), 1)
        self.assertEqual(engine.on_frame(frame("MINOR_ON"), 13), [])  # still true, no repeat set

    def test_reconnect_resets_baseline(self) -> None:
        engine = self.engine()
        engine.on_frame(frame("NOMINAL"), 0)
        engine.reset()
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 10), [])

    def test_cooldown_delays_then_fires_and_repeat_while_true(self) -> None:
        engine = self.engine(cooldownMs=3000, repeatMs=2000)
        engine.on_frame(frame("NOMINAL"), 0)
        self.assertEqual(len(engine.on_frame(frame("MAJOR_ON"), 1)), 1)
        engine.on_frame(frame("NOMINAL"), 1.5)
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 2), [])  # new event inside the cooldown
        self.assertEqual(len(engine.on_frame(frame("MAJOR_ON"), 4.1)), 1)  # cooldown over: fires
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 5), [])
        self.assertEqual(len(engine.on_frame(frame("MAJOR_ON"), 6.2)), 1)  # repeat every 2 s

    def test_disarmed_disabled_or_unbound_never_fire(self) -> None:
        for engine in (self.engine(), self.engine(enabled=False), self.engine(key=None)):
            if engine.rules[0]["enabled"] and engine.rules[0]["key"]:
                engine.armed = False
            engine.on_frame(frame("NOMINAL"), 0)
            self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 1), [])

    def test_arming_during_an_ongoing_event_waits_for_the_next_one(self) -> None:
        engine = self.engine(repeatMs=1000)
        engine.armed = False
        engine.on_frame(frame("NOMINAL"), 0)
        engine.on_frame(frame("MAJOR_ON"), 1)
        engine.armed = True
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 2), [])
        self.assertEqual(engine.on_frame(frame("MAJOR_ON"), 9), [])  # no repeat for the old event
        engine.on_frame(frame("NOMINAL"), 3)
        self.assertEqual(len(engine.on_frame(frame("MAJOR_ON"), 4)), 1)


class StorageTests(unittest.TestCase):
    def test_default_is_disabled_without_key_and_round_trips(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "automations.json"
            data = load_automations(path)
            self.assertFalse(data["rules"][0]["enabled"])
            self.assertIsNone(data["rules"][0]["key"])
            data["rules"][0]["key"] = KEY
            save_automations(path, data)
            self.assertEqual(load_automations(path)["rules"][0]["key"]["code"], "KeyG")

    def test_rejects_invalid_rules(self) -> None:
        bad = [
            rule(cooldownMs=100),
            rule(repeatMs=0),
            rule(enabled="yes"),
            rule(condition={"field": MISL, "operator": "between", "values": [], "threshold": None}),
            rule(condition={"field": MISL, "operator": "any_of", "values": [], "threshold": None}),
            rule(condition={"field": MISL, "operator": "equals", "values": ["A", "B"], "threshold": None}),
            rule(condition={"field": MISL, "operator": "above", "values": [], "threshold": "high"}),
            rule(key={**KEY, "code": "NotAKey"}),
        ]
        for data in bad:
            with self.subTest(data=data), self.assertRaises(ValueError):
                validate_automations({"rules": [data]})
        with self.assertRaises(ValueError):
            validate_automations({"rules": [rule(), rule()]})


class AutomationServerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.automations_path = Path(self.directory.name) / "automations.json"
        save_automations(self.app.automations_path, {"rules": [rule()]})
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def fire(self) -> None:
        self.app._fire_automations(frame("NOMINAL"))
        self.app._fire_automations(frame("MAJOR_ON"))
        await asyncio.gather(*self.app._automation_tasks)

    async def test_disarmed_at_start_then_armed_sends_and_logs(self) -> None:
        self.assertFalse(self.app._state()["automationsArmed"])
        await self.fire()
        self.assertEqual(self.backend.events, [])

        response = await self.client.post("/api/automations/arm", json={"armed": True})
        self.assertEqual(response.status, 200)
        self.app.automation.reset()
        await self.fire()
        self.assertEqual([(e.scan_code, e.key_up) for e in self.backend.events], [(0x22, False), (0x22, True)])
        log = self.app._state()["automationLog"]
        self.assertEqual((log[0]["result"], log[0]["value"]), ("sent", "ANNUNCIATOR_STATE_MAJOR_ON"))

    async def test_game_not_in_front_is_logged_and_focus_is_never_taken(self) -> None:
        self.app.automation.armed = True
        self.backend.foreground = False
        await self.fire()
        self.assertEqual((self.backend.focused, self.backend.events), ([], []))
        self.assertEqual(self.app._state()["automationLog"][0]["result"], "not_in_front")

    async def test_two_rules_on_the_same_frame_both_send_in_order(self) -> None:
        second = rule(id="noise", name="NOISE", key={**KEY, "code": "KeyH", "label": "H"})
        save_automations(self.app.automations_path, {"rules": [rule(), second]})
        self.app._load_automation_rules()
        self.app.automation.armed = True
        await self.fire()
        downs = [e.scan_code for e in self.backend.events if not e.key_up]
        self.assertEqual(downs, [0x22, 0x23])
        self.assertEqual([entry["result"] for entry in self.app._state()["automationLog"]], ["sent", "sent"])

    async def test_busy_sender_is_logged(self) -> None:
        self.app.automation.armed = True
        self.app.key_sender._lock.acquire()
        try:
            await self.fire()
        finally:
            self.app.key_sender._lock.release()
        self.assertEqual(self.app._state()["automationLog"][0]["result"], "busy")

    async def test_save_endpoint_updates_live_rules(self) -> None:
        response = await self.client.post("/api/automations", json={"automations": {"rules": []}})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.app.automation.rules, [])
        response = await self.client.post("/api/automations", json={"automations": {"rules": [rule(cooldownMs=1)]}})
        self.assertEqual(response.status, 400)


if __name__ == "__main__":
    unittest.main()
