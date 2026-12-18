"""tools/list_game_actions.py against a local gRPC server standing in for the game: made-up actions only."""

from __future__ import annotations

import sys
import unittest
from concurrent import futures
from pathlib import Path

import grpc

import sc_telemetry_v1_pb2 as pb

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
from list_game_actions import list_actions, report  # noqa: E402

SERVICE = "sc.game.telemetry.v1.GameTelemetryService"


class ListActionsTests(unittest.TestCase):
    def setUp(self) -> None:
        self.bearers: list[str | None] = []
        self.triggered: list[bytes] = []

        def listed(request, context):
            bearer = dict(context.invocation_metadata()).get("authorization")
            self.bearers.append(bearer)
            if bearer != "Bearer made-up":
                context.abort(grpc.StatusCode.UNAUTHENTICATED, "Missing or wrong telemetry passphrase.")
            response = pb.ListTriggerableActionsResponse()
            response.actions.add(action_name="v_toggle_landing_system", category="Flight", holdable=False)
            response.actions.add(action_name="v_open_all_doors", category="Doors", holdable=False)
            response.actions.add(action_name="v_eject", category="Flight", holdable=True)
            return response

        def trigger(request, context):  # must never be called by the tool
            self.triggered.append(request)
            return b""

        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=2))
        self.server.add_generic_rpc_handlers([
            grpc.method_handlers_generic_handler(SERVICE, {
                "ListTriggerableActions": grpc.unary_unary_rpc_method_handler(
                    listed,
                    request_deserializer=pb.ListTriggerableActionsRequest.FromString,
                    response_serializer=pb.ListTriggerableActionsResponse.SerializeToString,
                ),
                "TriggerGameAction": grpc.unary_unary_rpc_method_handler(trigger),
            })
        ])
        self.address = f"127.0.0.1:{self.server.add_insecure_port('127.0.0.1:0')}"
        self.server.start()

    def tearDown(self) -> None:
        self.server.stop(None)

    def test_lists_the_actions_and_triggers_nothing(self) -> None:
        actions = list_actions(self.address, "made-up")
        self.assertEqual([item["action"] for item in actions], ["v_open_all_doors", "v_eject", "v_toggle_landing_system"])
        self.assertEqual(self.bearers, ["Bearer made-up"])
        self.assertEqual(self.triggered, [])
        text = report(actions)
        self.assertIn("[Flight]", text)
        self.assertIn("v_eject  (can be held)", text)
        self.assertNotIn("made-up", text)

    def test_a_wrong_passphrase_is_an_error(self) -> None:
        with self.assertRaises(grpc.RpcError) as caught:
            list_actions(self.address, "other")
        self.assertEqual(caught.exception.code(), grpc.StatusCode.UNAUTHENTICATED)
        self.assertEqual(self.triggered, [])


if __name__ == "__main__":
    unittest.main()
