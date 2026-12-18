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
from game_schema import (
    app_schema, field_paths, game_executables, load_seen_fields, load_stream_schema, new_fields, save_seen_fields, schema_from,
)
from telemetry_app import TelemetryConnection, flatten_telemetry, frame_values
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


def with_ammo_racks() -> dict[str, descriptor_pb2.FileDescriptorProto]:
    """A game schema with a new message type, used as a repeated VehicleState field."""
    types = game_types()
    rack = types.message_type.add(name="AmmoRack")
    rack.field.add(name="count", number=1, type=descriptor_pb2.FieldDescriptorProto.TYPE_UINT32,
                   label=descriptor_pb2.FieldDescriptorProto.LABEL_OPTIONAL)
    state = next(message for message in types.message_type if message.name == "VehicleState")
    state.field.add(name="ammo_racks", number=98, type=descriptor_pb2.FieldDescriptorProto.TYPE_MESSAGE,
                    type_name=f".{types.package}.AmmoRack", label=descriptor_pb2.FieldDescriptorProto.LABEL_REPEATED)
    return {game_schema.FILE_NAMES[0]: types}


class NewFieldTests(unittest.TestCase):
    def test_paths_are_named_like_the_dashboard_names_them(self) -> None:
        paths = field_paths(app_schema().message)
        self.assertIn("vehicle.state.flight.instruments.speed", paths)
        self.assertIn("weapons.countermeasures.*.amount", paths)  # repeated: frames say 0, 1, 2…

    def test_only_what_the_game_adds_is_new(self) -> None:
        self.assertEqual(new_fields(schema_from(game_schema_with_new_field())), [NEW_FIELD])
        self.assertEqual(new_fields(schema_from({game_schema.FILE_NAMES[0]: game_types()})), [])
        # What the app expects and the game lacks (like shields today) is not "new".
        self.assertEqual(new_fields(schema_from({game_schema.FILE_NAMES[0]: game_types(drop="type")})), [])
        self.assertEqual(new_fields(app_schema()), [])

    def test_a_new_type_lists_its_values(self) -> None:
        self.assertEqual(new_fields(schema_from(with_ammo_racks())), ["vehicle.state.ammo_racks.*.count"])

    def test_seen_values_are_kept_on_the_pc(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "telemetry-schema.json"
            self.assertEqual(load_seen_fields(path), set())
            save_seen_fields(path, {"b", "a"})
            self.assertEqual(load_seen_fields(path), {"a", "b"})
            path.write_text("{broken", encoding="utf-8")
            self.assertEqual(load_seen_fields(path), set())


class PrivacyTests(unittest.TestCase):
    def test_the_player_name_and_frame_header_never_reach_the_app(self) -> None:
        response = app_schema().response(b"")
        response.header.sequence = 41
        response.actor.state.player_name = "Made_Up_Pilot"
        response.actor.state.crime_stat = 2
        values = frame_values(MessageToDict(response, preserving_proto_field_name=True))
        self.assertEqual(values["actor.state.crime_stat"], 2)
        self.assertFalse(any("player_name" in path or path.startswith("header.") for path in values))
        self.assertNotIn("Made_Up_Pilot", repr(values))

    def test_the_notice_never_names_them_either(self) -> None:
        types = game_types()
        state = next(message for message in types.message_type if message.name == "ActorState")
        state.field.add(name="player_title", number=97, type=descriptor_pb2.FieldDescriptorProto.TYPE_STRING,
                        label=descriptor_pb2.FieldDescriptorProto.LABEL_OPTIONAL)
        self.assertEqual(new_fields(schema_from({game_schema.FILE_NAMES[0]: types})), ["actor.state.player_title"])
        self.assertIn("actor.state.player_name", field_paths(app_schema().message))
        self.assertTrue(game_schema.PRIVATE_PATHS <= field_paths(app_schema().message))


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
        self.schema = None
        while True:
            kind, payload = messages.get(timeout=10)
            if kind == "frame":
                frames.append(payload)
            if kind == "schema":
                self.schema = payload
            if kind == "finished":
                return frames

    def test_the_stream_is_decoded_with_the_game_schema(self) -> None:
        [frame] = self.frames(lambda: schema_from(game_schema_with_new_field()))
        self.assertEqual(frame[NEW_FIELD], 1.5)
        self.assertEqual(self.schema, {"source": "game", "newFields": [NEW_FIELD]})
        self.assertEqual(frame["vehicle.state.flight.instruments.speed"], 120.0)

    def test_a_schema_that_cannot_be_read_falls_back_to_the_app(self) -> None:
        def broken():
            raise OSError("no game here")

        [frame] = self.frames(broken)
        self.assertNotIn(NEW_FIELD, frame)
        self.assertEqual(self.schema, {"source": "app", "newFields": []})
        self.assertEqual(frame["vehicle.state.flight.instruments.speed"], 120.0)


class NoticeRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        from aiohttp.test_utils import TestClient, TestServer
        from web_app import TelemetryWebApp

        self.directory = tempfile.TemporaryDirectory()
        self.app = TelemetryWebApp()
        self.app.seen_fields_path = Path(self.directory.name) / "telemetry-schema.json"  # never the player's
        self.app.seen_fields = set()
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_ok_hides_the_values_until_newer_ones_come(self) -> None:
        self.assertIsNone(self.app._telemetry_schema_state())  # not connected yet
        self.app.telemetry_schema = {"source": "game", "newFields": ["a", "b"]}
        self.assertEqual(self.app._telemetry_schema_state()["unseen"], ["a", "b"])
        response = await self.client.post("/api/telemetry-schema/seen", json={})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.app._telemetry_schema_state()["unseen"], [])
        self.assertEqual(load_seen_fields(self.app.seen_fields_path), {"a", "b"})
        # A later patch adds "c"; "a" is now known to the app: only "c" is shown, and OK forgets "a".
        self.app.telemetry_schema = {"source": "game", "newFields": ["b", "c"]}
        self.assertEqual(self.app._telemetry_schema_state()["unseen"], ["c"])
        await self.client.post("/api/telemetry-schema/seen", json={})
        self.assertEqual(load_seen_fields(self.app.seen_fields_path), {"b", "c"})

    def test_the_phone_cannot_dismiss(self) -> None:
        routes = {resource.canonical for resource in self.app._create_remote_app().router.resources()}
        self.assertNotIn("/api/telemetry-schema/seen", routes)


if __name__ == "__main__":
    unittest.main()
