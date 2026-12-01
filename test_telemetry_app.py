import json
import tempfile
import unittest
from pathlib import Path

from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
from telemetry_app import changed_values, flatten_telemetry, TelemetryLogWriter


class TelemetrySchemaTests(unittest.TestCase):
    def test_decodes_selected_game_fields_into_dotted_paths(self) -> None:
        frame = pb.TelemetryStreamResponse()
        frame.vehicle.state.name = "Test ship"
        frame.vehicle.state.flight.instruments.speed = 125.5
        frame.actor.vitals.health.current = 80
        frame.actor.state.locomotion = pb.ACTOR_LOCOMOTION_STATE_EVA
        frame.events.events.add().type = pb.GameEvent.GAME_EVENT_TYPE_ACTOR_ENTER_SEAT

        values = flatten_telemetry(MessageToDict(frame, preserving_proto_field_name=True))

        self.assertEqual(values["vehicle.state.name"], "Test ship")
        self.assertEqual(values["vehicle.state.flight.instruments.speed"], 125.5)
        self.assertEqual(values["actor.vitals.health.current"], 80)
        self.assertEqual(values["actor.state.locomotion"], "ACTOR_LOCOMOTION_STATE_EVA")
        self.assertEqual(values["events.events.0.type"], "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT")

    def test_default_scalar_fields_are_omitted_from_a_frame(self) -> None:
        values = flatten_telemetry(MessageToDict(pb.TelemetryStreamResponse()))

        self.assertEqual(values, {})

    def test_changed_values_include_only_updates_and_default_resets(self) -> None:
        changes = changed_values(
            {"vehicle.speed": 12.5, "actor.health": 100},
            {"vehicle.speed": 10.0, "actor.health": 100, "vehicle.lights": True},
        )

        self.assertEqual(changes, {"vehicle.speed": 12.5, "vehicle.lights": None})

    def test_log_writes_timestamped_jsonl_and_can_be_stopped(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            writer = TelemetryLogWriter(Path(directory))
            path = writer.start()
            writer.record({"vehicle.speed": 12.5, "vehicle.lights": None})
            stopped_path = writer.stop()

            self.assertEqual(path, stopped_path)
            self.assertFalse(writer.is_active)
            entry = json.loads(path.read_text(encoding="utf-8"))
            self.assertIn("timestamp", entry)
            self.assertEqual(entry["changes"], {"vehicle.speed": 12.5, "vehicle.lights": None})


if __name__ == "__main__":
    unittest.main()
