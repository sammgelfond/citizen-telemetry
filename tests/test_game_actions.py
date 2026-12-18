"""In-game actions sent by cockpit buttons (Star Citizen 5.0): a fake game only, never the real one."""

from __future__ import annotations

import copy
import threading
import time
import tempfile
import unittest
from concurrent import futures
from pathlib import Path

import grpc
from aiohttp.test_utils import TestClient, TestServer

import sc_telemetry_v1_pb2 as pb
from controls import DEFAULT_CONTROLS, validate_controls
import game_actions
from game_actions import FILTERED, KEY_FALLBACK, NO_ANSWER, OK, RATE_LIMITED, UNREACHABLE, GameActions, GrpcActionsClient, Result, action_name
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


class FakeActions:
    """Answers like the game and records what was asked, without any game."""

    def __init__(self, status: str = OK) -> None:
        self.status = status
        self.sent: list[tuple[str, int | None]] = []

    def list(self) -> list[dict]:
        return [{"action": "v_vtol_toggle", "category": "spaceship_movement", "holdable": False}]

    def trigger(self, action: str, hold_ms: int | None) -> Result:
        self.sent.append((action, hold_ms))
        return Result(self.status, "" if self.status == OK else f"refused: {self.status}")


def panel_with(button: dict) -> dict:
    controls = copy.deepcopy(DEFAULT_CONTROLS)
    controls["panels"][0]["buttons"] = [button]
    return controls


def vtol_button(**changes) -> dict:
    button = {
        "id": "vtol", "type": "button", "label": "VTOL",
        "key": {"code": "KeyK", "label": "K", "ctrl": False, "shift": False, "alt": False},
        "press": "tap", "holdMs": 500, "gameAction": "v_vtol_toggle",
    }
    button.update(changes)
    return button


class ValidationTests(unittest.TestCase):
    def test_names_as_the_game_gives_them(self) -> None:
        self.assertEqual(action_name("v_ifcs_gsafe_on"), "v_ifcs_gsafe_on")
        self.assertEqual(action_name("toggleEquipHelmet"), "toggleEquipHelmet")
        self.assertIsNone(action_name(None))
        for bad in ["", "1abc", "v-dash", "x" * 97, 3, "v_open; rm"]:
            with self.assertRaises(ValueError):
                action_name(bad)

    def test_a_button_and_its_zones_keep_their_action(self) -> None:
        zone = {"id": "up", "label": "UP", "key": None, "press": "tap", "holdMs": 500, "gameAction": "v_ifcs_speed_limiter_up"}
        saved = validate_controls(panel_with(vtol_button(actions=[zone])))
        button = saved["panels"][0]["buttons"][0]
        self.assertEqual(button["gameAction"], "v_vtol_toggle")
        self.assertEqual(button["actions"][0]["gameAction"], "v_ifcs_speed_limiter_up")
        # Older files have none.
        old = validate_controls(DEFAULT_CONTROLS)
        self.assertTrue(all(b["gameAction"] is None for b in old["panels"][0]["buttons"]))

    def test_what_never_presses_has_no_action(self) -> None:
        display = {"id": "d", "type": "display", "label": "SPEED", "key": None, "gameAction": "v_vtol_toggle",
                   "state": {"field": "vehicle.state.flight.instruments.speed", "activeValue": None}}
        with self.assertRaises(ValueError):
            validate_controls(panel_with(display))
        rocker = vtol_button(key=None, control="rocker")
        with self.assertRaises(ValueError):
            validate_controls(panel_with(rocker))
        with self.assertRaises(ValueError):
            validate_controls(panel_with(vtol_button(gameAction="not valid")))

    def test_a_sequence_keeps_its_keys(self) -> None:
        step = {"key": {"code": "KeyK", "label": "K", "ctrl": False, "shift": False, "alt": False}, "press": "tap", "holdMs": 500, "delayMs": 200}
        saved = validate_controls(panel_with(vtol_button(press="sequence", steps=[step])))
        self.assertIsNone(saved["panels"][0]["buttons"][0]["gameAction"])


class PressTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.controls_path = Path(self.directory.name) / "controls.json"
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.actions = FakeActions()
        self.app.game_actions = GameActions(self.actions)  # never the real game
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def save(self, button: dict) -> None:
        response = await self.client.post("/api/controls", json={"controls": panel_with(button)})
        self.assertEqual(response.status, 200, await response.text())

    def live(self) -> None:
        self.app.connection = object()  # stands for a stream sending frames
        self.app.frame_count = 1

    async def press(self, **body) -> tuple[int, dict]:
        response = await self.client.post("/api/controls/press", json={"buttonId": "vtol", **body})
        return response.status, await response.json()

    async def test_the_action_goes_to_the_game_and_no_key_is_pressed(self) -> None:
        await self.save(vtol_button())
        self.live()
        status, body = await self.press()
        self.assertEqual((status, body["via"]), (200, "game"))
        self.assertEqual(self.actions.sent, [("v_vtol_toggle", None)])
        self.assertEqual(self.backend.events, [])

    async def test_a_held_press_holds_the_action(self) -> None:
        await self.save(vtol_button(press="hold", holdMs=800))
        self.live()
        await self.press()
        self.assertEqual(self.actions.sent, [("v_vtol_toggle", 800)])

    async def test_when_the_game_refuses_the_key_is_pressed_once(self) -> None:
        for refusal in (FILTERED, UNREACHABLE):
            self.actions.status, self.actions.sent, self.backend.events = refusal, [], []
            await self.save(vtol_button())
            self.live()
            status, body = await self.press()
            self.assertEqual((status, body["via"]), (200, "key"))
            self.assertEqual(len(self.actions.sent), 1)
            self.assertEqual([e.key_up for e in self.backend.events], [False, True])

    async def test_too_fast_presses_nothing_else(self) -> None:
        self.actions.status = RATE_LIMITED
        await self.save(vtol_button())
        self.live()
        status, body = await self.press()
        self.assertEqual((status, body["status"]), (409, RATE_LIMITED))
        self.assertEqual(self.backend.events, [])

    async def test_no_answer_never_presses_the_key_too(self) -> None:
        # The game may have done it: a key on top would flip a toggle back.
        self.actions.status = NO_ANSWER
        await self.save(vtol_button())
        self.live()
        status, body = await self.press()
        self.assertEqual((status, body["status"]), (409, NO_ANSWER))
        self.assertEqual(self.backend.events, [])

    async def test_not_connected_presses_the_key(self) -> None:
        await self.save(vtol_button())
        status, body = await self.press()
        self.assertEqual((status, body["via"]), (200, "key"))
        self.assertEqual(self.actions.sent, [])

    async def test_an_action_without_key_says_why_it_could_not(self) -> None:
        await self.save(vtol_button(key=None))
        status, body = await self.press()
        self.assertEqual(status, 409)
        self.assertIn("connect", body["error"])
        self.actions.status = FILTERED
        self.live()
        status, body = await self.press()
        self.assertEqual((status, body["error"]), (409, "refused: FILTERED"))

    async def test_a_zone_sends_its_own_action(self) -> None:
        zone = {"id": "up", "label": "UP", "key": None, "press": "tap", "holdMs": 500, "gameAction": "v_ifcs_speed_limiter_up"}
        await self.save(vtol_button(actions=[zone]))
        self.live()
        status, body = await self.press(action="up")
        self.assertEqual((status, body["via"]), (200, "game"))
        self.assertEqual(self.actions.sent, [("v_ifcs_speed_limiter_up", None)])

    async def test_the_list_is_for_the_pc_only(self) -> None:
        self.app.game_actions.refresh()
        response = await self.client.get("/api/game-actions")
        self.assertEqual((await response.json())["actions"][0]["action"], "v_vtol_toggle")
        routes = {resource.canonical for resource in self.app._create_remote_app().router.resources()}
        self.assertNotIn("/api/game-actions", routes)
        self.assertIn("/api/controls/press", routes)


class GrpcClientTests(unittest.TestCase):
    """GrpcActionsClient against a local server standing in for the game."""

    def setUp(self) -> None:
        self.requests: list[tuple[str, int | None, str | None]] = []
        self.status = pb.TRIGGER_GAME_ACTION_STATUS_OK
        self.slow = threading.Event()

        def trigger(request, context):
            if self.slow.is_set():
                time.sleep(0.5)
            bearer = dict(context.invocation_metadata()).get("authorization")
            self.requests.append((request.action_name, request.hold_ms if request.HasField("hold_ms") else None, bearer))
            return pb.TriggerGameActionResponse(status=self.status)

        def listed(request, context):
            response = pb.ListTriggerableActionsResponse()
            response.actions.add(action_name="v_eject", category="seat_general", holdable=True)
            response.actions.add(action_name="bad name!", category="x")
            return response

        handlers = {
            "TriggerGameAction": grpc.unary_unary_rpc_method_handler(
                trigger, request_deserializer=pb.TriggerGameActionRequest.FromString, response_serializer=pb.TriggerGameActionResponse.SerializeToString),
            "ListTriggerableActions": grpc.unary_unary_rpc_method_handler(
                listed, request_deserializer=pb.ListTriggerableActionsRequest.FromString, response_serializer=pb.ListTriggerableActionsResponse.SerializeToString),
        }
        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=2))
        self.server.add_generic_rpc_handlers([grpc.method_handlers_generic_handler("sc.game.telemetry.v1.GameTelemetryService", handlers)])
        address = f"127.0.0.1:{self.server.add_insecure_port('127.0.0.1:0')}"
        self.server.start()
        self.client = GrpcActionsClient(lambda: address, lambda: "made-up")

    def tearDown(self) -> None:
        self.server.stop(None)

    def test_trigger_sends_the_name_the_hold_and_the_passphrase(self) -> None:
        self.assertTrue(self.client.trigger("v_eject", 1200).ok)
        self.assertTrue(self.client.trigger("v_eject", None).ok)
        self.assertEqual(self.requests, [("v_eject", 1200, "Bearer made-up"), ("v_eject", None, "Bearer made-up")])

    def test_the_game_status_is_read(self) -> None:
        self.status = pb.TRIGGER_GAME_ACTION_STATUS_RATE_LIMITED
        result = self.client.trigger("v_eject", None)
        self.assertEqual(result.status, RATE_LIMITED)
        self.assertIn("Too fast", result.message)

    def test_the_list_keeps_valid_names_only(self) -> None:
        self.assertEqual(self.client.list(), [{"action": "v_eject", "category": "seat_general", "holdable": True}])

    def test_a_slow_game_is_no_answer_and_no_key(self) -> None:
        self.slow.set()
        previous, game_actions.CALL_TIMEOUT = game_actions.CALL_TIMEOUT, 0.1
        try:
            result = self.client.trigger("v_eject", None)
        finally:
            game_actions.CALL_TIMEOUT = previous
        self.assertEqual(result.status, NO_ANSWER)
        self.assertNotIn(NO_ANSWER, KEY_FALLBACK)

    def test_no_game_is_unreachable(self) -> None:
        self.server.stop(None)
        self.assertEqual(self.client.trigger("v_eject", None).status, UNREACHABLE)


if __name__ == "__main__":
    unittest.main()
