"""The game's own telemetry schema, read from made-up executables: never the game's files."""

from __future__ import annotations

import queue
import tempfile
import unittest
from concurrent import futures
from pathlib import Path

import grpc
from google.protobuf import descriptor_pb2
from google.protobuf.json_format import MessageToDict

import game_schema
from game_schema import app_schema, game_executables, load_stream_schema, schema_from
from telemetry_app import TelemetryConnection, flatten_telemetry
from test_telemetry_schema import fake_exe, game_types

NEW_FIELD = "vehicle.state.new_reading"


def game_schema_with_new_field() -> dict[str, descriptor_pb2.FileDescriptorProto]:
    """The app's schema dressed as the game's, with a VehicleState field the app does not know."""
    return {game_schema.FILE_NAMES[0]: game_types(add="new_reading")}


def frame_with_new_field() -> bytes:
    """A frame as the game would send it: a speed the app knows and a reading it does not."""
    response = schema_from(game_schema_with_new_field()).response(b"")
    response.vehicle.state.new_reading = 1.5
    response.vehicle.state.flight.instruments.speed = 120.0
    return response.SerializeToString()


def paths(message) -> dict[str, object]:
    return flatten_telemetry(MessageToDict(message, preserving_proto_field_name=True))


class SchemaTests(unittest.TestCase):
    def test_the_game_schema_decodes_a_field_the_app_does_not_know(self) -> None:
        game = schema_from(game_schema_with_new_field())
        self.assertEqual(game.source, "game")
        self.assertEqual(game.path, "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream")
        data = frame_with_new_field()
        self.assertEqual(paths(game.response(data))[NEW_FIELD], 1.5)
        # The app's own schema drops it, but still reads the rest.
        app = paths(app_schema().response(data))
        self.assertNotIn(NEW_FIELD, app)
        self.assertEqual(app["vehicle.state.flight.instruments.speed"], 120.0)

    def test_descriptors_without_the_service_are_not_used(self) -> None:
        types = game_types()
        del types.service[:]
        self.assertIsNone(schema_from({game_schema.FILE_NAMES[0]: types}))
        self.assertIsNone(schema_from({}))

    def test_the_first_executable_with_a_schema_wins_else_the_app(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            empty, good = root / "empty.exe", root / "good.exe"
            empty.write_bytes(b"MZ nothing here")
            good.write_bytes(fake_exe(game_types(add="new_reading")))
            self.assertEqual(load_stream_schema([root / "missing.exe", empty, good]).source, "game")
            self.assertEqual(load_stream_schema([empty]).source, "app")

    def test_the_branch_played_last_is_read_first_then_live(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            game = Path(directory) / "StarCitizen"
            for branch in ("EPTU", "LIVE", "PTU", "TECH-PREVIEW"):
                (game / branch / "Bin64").mkdir(parents=True)
                if branch != "TECH-PREVIEW":
                    (game / branch / "Bin64" / "StarCitizen.exe").write_bytes(b"MZ")
            found = game_executables(game / "PTU" / "Game.log", [game])
            self.assertEqual([exe.parent.parent.name for exe in found], ["PTU", "LIVE", "EPTU"])
            self.assertEqual([exe.parent.parent.name for exe in game_executables(None, [game, Path(directory) / "gone"])], ["LIVE", "EPTU", "PTU"])


class StreamTests(unittest.TestCase):
    """A local gRPC server stands in for the game: it sends one frame with a new field."""

    def setUp(self) -> None:
        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=2))

        def stream(request: bytes, context) -> object:
            yield frame_with_new_field()

        handler = grpc.unary_stream_rpc_method_handler(stream)
        self.server.add_generic_rpc_handlers(
            [grpc.method_handlers_generic_handler(game_schema.SERVICE, {game_schema.METHOD: handler})]
        )
        self.port = self.server.add_insecure_port("127.0.0.1:0")
        self.server.start()

    def tearDown(self) -> None:
        self.server.stop(None)

    def frames(self, schema) -> list[dict]:
        messages: queue.Queue = queue.Queue()
        connection = TelemetryConnection(f"127.0.0.1:{self.port}", messages, schema)
        connection.start()
        frames = []
        while True:
            kind, payload = messages.get(timeout=10)
            if kind == "frame":
                frames.append(payload)
            if kind == "finished":
                return frames

    def test_the_stream_is_decoded_with_the_game_schema(self) -> None:
        [frame] = self.frames(lambda: schema_from(game_schema_with_new_field()))
        self.assertEqual(frame[NEW_FIELD], 1.5)
        self.assertEqual(frame["vehicle.state.flight.instruments.speed"], 120.0)

    def test_a_schema_that_cannot_be_read_falls_back_to_the_app(self) -> None:
        def broken():
            raise OSError("no game here")

        [frame] = self.frames(broken)
        self.assertNotIn(NEW_FIELD, frame)
        self.assertEqual(frame["vehicle.state.flight.instruments.speed"], 120.0)


if __name__ == "__main__":
    unittest.main()
