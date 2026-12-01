import asyncio
import json
import tempfile
import unittest
from pathlib import Path

from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
from dashboard import card_for_path, display_value
from telemetry_app import TelemetryLogWriter, changed_values, flatten_telemetry
from web_app import TelemetryWebApp


class TelemetrySchemaTests(unittest.TestCase):
    def test_decodes_selected_game_fields_into_dotted_paths(self) -> None:
        frame = pb.TelemetryStreamResponse()
        frame.vehicle.state.name = "Test ship"
        frame.vehicle.state.flight.instruments.speed = 125.5
        frame.actor.vitals.health.current = 80
        frame.actor.state.locomotion = pb.ACTOR_LOCOMOTION_STATE_EVA
        frame.events.events.add().type = pb.GameEvent.GAME_EVENT_TYPE_ACTOR_ENTER_SEAT

        values = flatten_telemetry(
            MessageToDict(
                frame,
                preserving_proto_field_name=True,
                always_print_fields_with_no_presence=True,
            )
        )

        self.assertEqual(values["vehicle.state.name"], "Test ship")
        self.assertEqual(values["vehicle.state.flight.instruments.speed"], 125.5)
        self.assertEqual(values["actor.vitals.health.current"], 80)
        self.assertEqual(values["actor.state.locomotion"], "ACTOR_LOCOMOTION_STATE_EVA")
        self.assertEqual(values["events.events.0.type"], "GAME_EVENT_TYPE_ACTOR_ENTER_SEAT")

    def test_decodes_all_telemetry_groups_for_the_dashboard(self) -> None:
        frame = pb.TelemetryStreamResponse()
        frame.vehicle.state.power.engines = True
        frame.vehicle.state.shields.level = 0.75
        frame.vehicle.state.flight.state.gear = pb.VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED
        frame.weapons.countermeasures.add().amount = 4
        frame.force_feedback.angular.x.resistance = 0.5
        frame.turret.light_amplification = True

        values = flatten_telemetry(
            MessageToDict(
                frame,
                preserving_proto_field_name=True,
                always_print_fields_with_no_presence=True,
            )
        )

        self.assertTrue(values["vehicle.state.power.engines"])
        self.assertEqual(values["vehicle.state.shields.level"], 0.75)
        self.assertEqual(
            values["vehicle.state.flight.state.gear"],
            "VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED",
        )
        self.assertEqual(values["weapons.countermeasures.0.amount"], 4)
        self.assertEqual(values["force_feedback.angular.x.resistance"], 0.5)
        self.assertTrue(values["turret.light_amplification"])

    def test_dashboard_groups_fields_and_formats_deployment_state_in_english(self) -> None:
        self.assertEqual(card_for_path("vehicle.state.flight.state.gear"), "landing_gear")
        self.assertEqual(card_for_path("vehicle.state.power.engines"), "power")
        self.assertEqual(card_for_path("vehicle.state.shields.faces.0"), "shields")
        self.assertEqual(card_for_path("force_feedback.angular.x.resistance"), "force_feedback")
        self.assertEqual(
            display_value("VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED"),
            "Deployed",
        )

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


class TelemetryWebAppStateTests(unittest.IsolatedAsyncioTestCase):
    async def test_finished_live_stream_updates_connection_status(self) -> None:
        app = TelemetryWebApp()
        app.messages.put(("connected", None))
        app.messages.put(("frame", {"vehicle.state.flight.instruments.speed": 12.5}))
        poll_task = asyncio.create_task(app._poll_telemetry())
        try:
            await asyncio.sleep(0.1)
            self.assertEqual(app.status_text, "LIVE TELEMETRY · READ ONLY")

            app.messages.put(("finished", None))
            await asyncio.sleep(0.1)

            self.assertEqual(app.status_text, "STREAM ENDED")
            self.assertEqual(app.status_tone, "warning")
            self.assertIsNone(app.connection)
        finally:
            poll_task.cancel()
            try:
                await poll_task
            except asyncio.CancelledError:
                pass

    async def test_disconnect_clears_stale_live_status_without_connection(self) -> None:
        app = TelemetryWebApp()
        app.status_text = "LIVE TELEMETRY · READ ONLY"
        app.status_tone = "good"

        await app._handle_command(None, '{"command":"disconnect"}')

        self.assertEqual(app.status_text, "DISCONNECTED")
        self.assertEqual(app.status_tone, "warning")


if __name__ == "__main__":
    unittest.main()
