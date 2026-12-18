import copy
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DEFAULT_CONTROLS, find_button, load_controls, save_controls, validate_controls
from game_input import GameInputError, GameKeySender, KeyEvent, key_sequence
from web_app import TelemetryWebApp


class FakeBackend:
    """Records events instead of touching the real keyboard."""

    def __init__(self, window: int | None = 42, focus: bool = True, accept: bool = True) -> None:
        self.window = window
        self.focus = focus
        self.foreground = True
        self.accept = accept
        self.events: list[KeyEvent] = []
        self.focused: list[int] = []

    def find_game_window(self) -> int | None:
        return self.window

    def is_foreground(self, hwnd: int) -> bool:
        return self.foreground

    def focus_window(self, hwnd: int) -> str:
        self.focused.append(hwnd)
        return "switched" if self.focus else "failed"

    def send(self, event: KeyEvent) -> bool:
        self.events.append(event)
        return self.accept


def fake_sender(backend: FakeBackend) -> GameKeySender:
    return GameKeySender(backend, sleep=lambda _seconds: None)


class KeySequenceTests(unittest.TestCase):
    def test_letters_and_extended_keys_map_to_scan_codes(self) -> None:
        _mods, down, up = key_sequence("KeyN", False, False, False)
        self.assertEqual((down.scan_code, down.extended, down.key_up), (0x31, False, False))
        self.assertEqual((up.scan_code, up.key_up), (0x31, True))
        _mods, down, _up = key_sequence("ArrowUp", False, False, False)
        self.assertEqual((down.scan_code, down.extended), (0x48, True))
        _mods, down, _up = key_sequence("NumpadEnter", False, False, False)
        self.assertEqual((down.scan_code, down.extended), (0x1C, True))

    def test_unknown_key_is_rejected(self) -> None:
        with self.assertRaises(GameInputError):
            key_sequence("MediaPlayPause", False, False, False)

    def test_right_hand_modifiers_have_their_own_codes(self) -> None:
        mods, _down, _up = key_sequence("KeyR", True, True, True, right_ctrl=True, right_shift=True, right_alt=True)
        self.assertEqual([(m.scan_code, m.extended) for m in mods], [(0x1D, True), (0x36, False), (0x38, True)])
        mods, _down, _up = key_sequence("KeyR", False, False, True, right_alt=True)
        self.assertEqual([(m.scan_code, m.extended) for m in mods], [(0x38, True)])
        # A right flag without its modifier presses nothing more.
        mods, _down, _up = key_sequence("KeyR", False, False, False, right_alt=True)
        self.assertEqual(mods, [])


class GameKeySenderTests(unittest.TestCase):
    def test_tap_focuses_game_then_presses_and_releases_modifiers_in_order(self) -> None:
        backend = FakeBackend()
        fake_sender(backend).press("KeyN", ctrl=True, alt=True)
        self.assertEqual(backend.focused, [42])
        self.assertEqual(
            [(event.scan_code, event.key_up) for event in backend.events],
            [(0x1D, False), (0x38, False), (0x31, False), (0x31, True), (0x38, True), (0x1D, True)],
        )

    def test_no_key_is_sent_when_game_is_missing_or_not_focused(self) -> None:
        for backend in (FakeBackend(window=None), FakeBackend(focus=False)):
            with self.subTest(window=backend.window, focus=backend.focus):
                with self.assertRaises(GameInputError):
                    fake_sender(backend).press("KeyN")
                self.assertEqual(backend.events, [])

    def test_blocked_input_is_reported_and_keys_are_released(self) -> None:
        backend = FakeBackend(accept=False)
        with self.assertRaises(GameInputError):
            fake_sender(backend).press("KeyN", shift=True)
        # Windows refused the shift press, so it never went down and nothing else is sent.
        self.assertEqual([(event.scan_code, event.key_up) for event in backend.events], [(0x2A, False)])

    def test_foreground_only_mode_never_takes_focus(self) -> None:
        backend = FakeBackend()
        backend.foreground = False
        with self.assertRaises(GameInputError) as raised:
            fake_sender(backend).press("KeyN", require_foreground=True)
        self.assertEqual(raised.exception.reason, "not_in_front")
        self.assertEqual((backend.focused, backend.events), ([], []))

        backend.foreground = True
        fake_sender(backend).press("KeyN", require_foreground=True)
        self.assertEqual(backend.focused, [])
        self.assertEqual(len(backend.events), 2)

    def test_hold_time_is_clamped(self) -> None:
        slept: list[float] = []
        sender = GameKeySender(FakeBackend(), sleep=slept.append)
        sender.press("KeyN", hold_ms=60000)
        self.assertIn(3.0, slept)


class ControlsStorageTests(unittest.TestCase):
    def test_default_landing_panel_when_nothing_saved_and_round_trip(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "controls.json"
            controls = load_controls(path)
            self.assertEqual(controls["panels"][0]["title"], "LANDING")
            self.assertEqual(find_button(controls, "gear")["key"]["code"], "KeyN")

            controls["panels"][0]["title"] = "MY PANEL"
            save_controls(path, controls)
            self.assertEqual(load_controls(path)["panels"][0]["title"], "MY PANEL")

    def test_rejects_invalid_configurations(self) -> None:
        def variant(change):
            data = copy.deepcopy(DEFAULT_CONTROLS)
            change(data)
            return data

        button = lambda data: data["panels"][0]["buttons"][0]  # noqa: E731
        invalid = [
            variant(lambda d: button(d)["key"].update(code="NotAKey")),
            variant(lambda d: button(d)["key"].update(ctrl="yes")),
            variant(lambda d: button(d)["key"].update(rightAlt="yes")),
            variant(lambda d: button(d).update(holdMs=10)),
            variant(lambda d: button(d).update(holdMs=True)),
            variant(lambda d: button(d).update(press="double")),
            variant(lambda d: button(d).update(label="")),
            variant(lambda d: button(d).update(id="bad id!")),
            variant(lambda d: d["panels"][0]["buttons"].append(copy.deepcopy(button(d)))),
            variant(lambda d: d["panels"].append(copy.deepcopy(d["panels"][0]))),
            variant(lambda d: button(d)["state"].update(field="vehicle state;")),
            {"panels": "LANDING"},
            None,
        ]
        for data in invalid:
            with self.subTest(data=data), self.assertRaises(ValueError):
                validate_controls(data)


class PanelShowTests(unittest.TestCase):
    def _with(self, **fields):
        data = copy.deepcopy(DEFAULT_CONTROLS)
        data["panels"][0].update(fields)
        return data

    def test_pages_turn_up_by_hand_unless_they_have_a_rule(self) -> None:
        panels = validate_controls(DEFAULT_CONTROLS)["panels"]
        self.assertTrue(all(panel["pageShow"] == [] for panel in panels))

    def test_one_rule_per_page_kept_trailing_empties_dropped_unknown_refused(self) -> None:
        rules = [None, "foot", "ship", "turret", "nav", "scm"]
        panel = validate_controls(self._with(pageShow=rules))["panels"][0]
        self.assertEqual(panel["pageShow"], rules)
        panel = validate_controls(self._with(pageShow=["scm", None, None]))["panels"][0]
        self.assertEqual(panel["pageShow"], ["scm"])
        for bad in (["vehicle"], [""], [1], "scm", [None] * 7):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                validate_controls(self._with(pageShow=bad))

    def test_a_test_builds_panel_rule_becomes_its_first_pages(self) -> None:
        panel = validate_controls(self._with(show="scm"))["panels"][0]
        self.assertEqual(panel["pageShow"], ["scm"])
        self.assertNotIn("show", panel)
        with self.assertRaises(ValueError):
            validate_controls(self._with(show="vehicle"))


class ControlsApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.controls_path = Path(self.directory.name) / "controls.json"
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_save_and_load(self) -> None:
        controls = copy.deepcopy(DEFAULT_CONTROLS)
        controls["panels"][0]["buttons"][0]["key"] = {"code": "KeyG", "label": "G", "ctrl": False, "shift": True, "alt": False}
        response = await self.client.post("/api/controls", json={"controls": controls})
        self.assertEqual(response.status, 200)
        response = await self.client.get("/api/controls")
        saved = (await response.json())["controls"]
        self.assertEqual(saved["panels"][0]["buttons"][0]["key"]["code"], "KeyG")

        response = await self.client.post("/api/controls", json={"controls": {"panels": [{"id": "x"}]}})
        self.assertEqual(response.status, 400)

    async def test_a_right_alt_key_is_saved_and_sent_as_right_alt(self) -> None:
        controls = copy.deepcopy(DEFAULT_CONTROLS)
        controls["panels"][0]["buttons"][0]["key"] = {"code": "KeyR", "label": "R", "ctrl": False, "shift": False, "alt": True, "rightAlt": True, "rightCtrl": True}
        response = await self.client.post("/api/controls", json={"controls": controls})
        self.assertEqual(response.status, 200)
        saved = (await response.json())["controls"]["panels"][0]["buttons"][0]["key"]
        self.assertEqual(saved, {"code": "KeyR", "label": "R", "ctrl": False, "shift": False, "alt": True, "rightAlt": True})
        response = await self.client.post("/api/controls/press", json={"buttonId": controls["panels"][0]["buttons"][0]["id"]})
        self.assertEqual(response.status, 200)
        self.assertEqual(
            [(e.scan_code, e.extended, e.key_up) for e in self.backend.events],
            [(0x38, True, False), (0x13, False, False), (0x13, False, True), (0x38, True, True)],
        )

    async def test_press_sends_the_saved_key_only(self) -> None:
        response = await self.client.post("/api/controls/press", json={"buttonId": "gear"})
        self.assertEqual(response.status, 200)
        self.assertEqual([(e.scan_code, e.key_up) for e in self.backend.events], [(0x31, False), (0x31, True)])

    async def test_press_errors(self) -> None:
        response = await self.client.post("/api/controls/press", json={"buttonId": "missing"})
        self.assertEqual(response.status, 404)
        response = await self.client.post("/api/controls/press", json={"code": "KeyN"})
        self.assertEqual(response.status, 400)

        self.backend.window = None
        response = await self.client.post("/api/controls/press", json={"buttonId": "gear"})
        self.assertEqual(response.status, 409)
        self.assertIn("not found", (await response.json())["error"])
        self.assertEqual(self.backend.events, [])

    async def test_press_rejects_foreign_pages(self) -> None:
        response = await self.client.post(
            "/api/controls/press", json={"buttonId": "gear"}, headers={"Origin": "https://evil.example"}
        )
        self.assertEqual(response.status, 403)
        self.assertEqual(self.backend.events, [])


if __name__ == "__main__":
    unittest.main()
