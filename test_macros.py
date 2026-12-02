import asyncio
import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DEFAULT_CONTROLS, MAX_STEPS, save_controls, validate_controls
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


def key(code: str) -> dict:
    return {"code": code, "label": code[-1], "ctrl": False, "shift": False, "alt": False}


def step(code: str, delay_ms: int = 0, press: str = "tap", hold_ms: int = 500) -> dict:
    return {"key": key(code), "press": press, "holdMs": hold_ms, "delayMs": delay_ms}


def controls_with(steps: list[dict]) -> dict:
    data = copy.deepcopy(DEFAULT_CONTROLS)
    data["panels"][0]["buttons"].append(
        {"id": "takeoff", "label": "TAKEOFF", "key": None, "press": "sequence", "holdMs": 500, "steps": steps,
         "state": {"field": None, "activeValue": None}}
    )
    return data


SCAN = {"KeyU": 0x16, "KeyI": 0x17, "KeyN": 0x31}


class SequenceValidationTests(unittest.TestCase):
    def test_limits(self) -> None:
        cleaned = validate_controls(controls_with([step("KeyU", 2000), step("KeyN", 5000)]))  # last wait unused
        self.assertEqual(len(cleaned["panels"][0]["buttons"][-1]["steps"]), 2)
        self.assertEqual(cleaned["panels"][0]["buttons"][0]["steps"], [])  # a tap button keeps no steps
        bad = [
            [],
            [step("KeyU")] * (MAX_STEPS + 1),
            [{"press": "tap", "holdMs": 500, "delayMs": 0, "key": None}],
            [step("KeyU", 5001)],
            [step("KeyU", 5000), step("KeyI", 5000), step("KeyN")],  # over 10 s in total
            [step("KeyU", press="sequence")],
            [step("NotAKey")],
        ]
        for steps in bad:
            with self.subTest(steps=steps), self.assertRaises(ValueError):
                validate_controls(controls_with(steps))


class SequenceRunTests(unittest.IsolatedAsyncioTestCase):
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

    def use(self, steps: list[dict]) -> None:
        save_controls(self.app.controls_path, controls_with(steps))

    async def press(self, button: str = "takeoff") -> tuple[int, dict]:
        response = await self.client.post("/api/controls/press", json={"buttonId": button})
        return response.status, await response.json()

    def downs(self) -> list[int]:
        return [event.scan_code for event in self.backend.events if not event.key_up]

    async def test_steps_run_in_order_and_only_the_first_takes_focus(self) -> None:
        self.use([step("KeyU", 20), step("KeyI", 20), step("KeyN")])
        status, body = await self.press()
        self.assertEqual((status, body), (200, {"pressed": "takeoff", "steps": 3}))
        self.assertEqual(self.downs(), [SCAN["KeyU"], SCAN["KeyI"], SCAN["KeyN"]])
        self.assertEqual(self.backend.focused, [42])
        self.assertIsNone(self.app._state()["macro"])

    async def test_switching_away_stops_the_sequence_instead_of_typing_elsewhere(self) -> None:
        self.use([step("KeyU"), step("KeyI"), step("KeyN")])
        self.backend.foreground = False  # the game got focus for step 1, then the player alt-tabbed
        status, body = await self.press()
        self.assertEqual((status, body["step"]), (409, 2))
        self.assertIn("Stopped at step 2 of 3", body["error"])
        self.assertEqual(self.downs(), [SCAN["KeyU"]])

    async def test_from_the_phone_every_step_needs_the_game_in_front(self) -> None:
        self.use([step("KeyU")])
        self.backend.foreground = False
        button = validate_controls(controls_with([step("KeyU")]))["panels"][0]["buttons"][-1]
        response = await self.app._run_sequence(button, from_phone=True)
        self.assertEqual(response.status, 409)
        self.assertEqual((self.backend.focused, self.backend.events), ([], []))

    async def test_pressing_again_stops_it_and_other_buttons_wait(self) -> None:
        self.use([step("KeyU", 5000), step("KeyN")])
        self.app.macro_stop_grace = 0.2
        first = asyncio.create_task(self.press())
        for _ in range(100):
            if self.app.macro is not None and self.downs():
                break
            await asyncio.sleep(0.01)
        self.assertEqual(self.app._state()["macro"], {"buttonId": "takeoff", "step": 1, "steps": 2})
        status, body = await self.press("gear")
        self.assertEqual(status, 409)  # no key slips into the middle of a sequence
        status, body = await self.press()
        self.assertEqual((status, body), (200, {"ignored": "takeoff"}))  # a double-click does not stop it
        await asyncio.sleep(0.25)
        status, body = await self.press()
        self.assertEqual((status, body), (200, {"stopping": "takeoff"}))
        status, body = await asyncio.wait_for(first, 2)  # far less than the 5 s wait
        self.assertEqual((status, body), (200, {"stopped": "takeoff", "step": 1}))
        self.assertEqual(self.downs(), [SCAN["KeyU"]])
        self.assertIsNone(self.app.macro)

    async def test_an_automation_pressing_meanwhile_delays_a_step(self) -> None:
        self.use([step("KeyU")])
        lock = self.app.key_sender._lock
        lock.acquire()
        asyncio.get_running_loop().call_later(0.15, lock.release)
        status, _ = await self.press()
        self.assertEqual(status, 200)
        self.assertEqual(self.downs(), [SCAN["KeyU"]])


if __name__ == "__main__":
    unittest.main()
