"""tools/telemetry_schema.py on made-up executables: never the game's files."""

from __future__ import annotations

import io
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from google.protobuf import descriptor_pb2

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "tools"))
import telemetry_schema as schema  # noqa: E402

FIELD = descriptor_pb2.FieldDescriptorProto


def game_types(drop: str | None = None, add: str | None = None) -> descriptor_pb2.FileDescriptorProto:
    """The app's schema dressed as the game's types.proto, a VehicleState field dropped or added."""
    descriptor = schema.app_descriptors()[0]
    descriptor.name = "sc/game/telemetry/v1/types.proto"
    for message in descriptor.message_type:
        if message.name != "VehicleState":
            continue
        if drop:
            kept = [field for field in message.field if field.name != drop]
            del message.field[:]
            message.field.extend(kept)
        if add:
            message.field.add(name=add, number=99, type=FIELD.TYPE_FLOAT, label=FIELD.LABEL_OPTIONAL)
    return descriptor


def fake_exe(*descriptors: descriptor_pb2.FileDescriptorProto) -> bytes:
    """Junk, a false match of the file name, then the serialized descriptors, then junk."""
    name = schema.FILE_NAMES[0].encode()
    data = b"MZ" + bytes(range(256)) * 4 + b"\x0a" + bytes([len(name)]) + name + b"\xff\xff\x00garbage"
    for descriptor in descriptors:
        data += b"\x00" * 16 + descriptor.SerializeToString() + b"\x00" * 16
    return data + bytes(range(256))


class TelemetrySchemaTests(unittest.TestCase):
    def test_same_schema_has_no_difference(self) -> None:
        found = schema.find_descriptors(fake_exe(game_types()))
        self.assertEqual(list(found), ["sc/game/telemetry/v1/types.proto"], "the false match is skipped")
        self.assertEqual(schema.compare(schema.flatten(list(found.values())), schema.flatten(schema.app_descriptors())), [])

    def test_new_and_missing_fields_are_listed(self) -> None:
        found = schema.find_descriptors(fake_exe(game_types(drop="health", add="hull_integrity")))
        lines = schema.compare(schema.flatten(list(found.values())), schema.flatten(schema.app_descriptors()))
        self.assertIn("- message VehicleState.health optional float = 11", lines)
        self.assertIn("+ message VehicleState.hull_integrity float = 99", lines)
        self.assertEqual(len(lines), 2)

    def test_changed_type_is_listed(self) -> None:
        descriptor = game_types()
        for message in descriptor.message_type:
            if message.name == "VehicleState":
                for field in message.field:
                    if field.name == "health":
                        field.type = FIELD.TYPE_DOUBLE
        lines = schema.compare(schema.flatten([descriptor]), schema.flatten(schema.app_descriptors()))
        self.assertEqual(lines, ["~ message VehicleState.health: app optional float = 11, game optional double = 11"])

    def test_proto_text_and_command_line(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            exe = Path(directory) / "LIVE" / "Bin64" / "StarCitizen.exe"
            exe.parent.mkdir(parents=True)
            exe.write_bytes(fake_exe(game_types(drop="master_mode")))
            out = Path(directory) / "game.proto"
            printed = io.StringIO()
            with redirect_stdout(printed):
                status = schema.main([str(exe), "--proto", str(out)])
            self.assertEqual(status, 1)
            self.assertIn("- message VehicleState.master_mode optional VehicleMasterModeState = 12", printed.getvalue())
            text = out.read_text(encoding="utf-8")
            self.assertIn("message VehicleState {", text)
            self.assertIn("  optional float health = 11;", text)
            self.assertNotIn("master_mode", text.split("message VehicleState {")[1].split("}")[0])

            exe.write_bytes(b"no schema here")
            with redirect_stdout(io.StringIO()):
                self.assertEqual(schema.main([str(exe)]), 2)


if __name__ == "__main__":
    unittest.main()
