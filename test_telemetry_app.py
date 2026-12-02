import asyncio
import json
import tempfile
import time
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer
from google.protobuf.json_format import MessageToDict

import sc_telemetry_v1_pb2 as pb
from dashboard import card_for_path, display_value
from sound_profiles import PROFILE_FORMAT, PROFILE_VERSION, CurrentSoundAlertsStore, SoundProfileStore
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

    async def test_log_records_only_changes_since_the_previous_frame(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.log_writer = TelemetryLogWriter(Path(directory))
            app._start_log()
            app.messages.put(("frame", {"speed": 1, "gear": "UP"}))
            app.messages.put(("frame", {"speed": 2, "gear": "UP"}))
            app.messages.put(("frame", {"speed": 2, "gear": "DOWN"}))
            poll_task = asyncio.create_task(app._poll_telemetry())
            try:
                await asyncio.sleep(0.1)
            finally:
                poll_task.cancel()
                try:
                    await poll_task
                except asyncio.CancelledError:
                    pass
            path = app.log_writer.stop()
            assert path is not None
            entries = [json.loads(line)["changes"] for line in path.read_text(encoding="utf-8").splitlines()]

        self.assertEqual(entries, [{"speed": 1, "gear": "UP"}, {"speed": 2}, {"gear": "DOWN"}])

    async def test_state_reports_pending_connection_as_active(self) -> None:
        app = TelemetryWebApp()
        self.assertFalse(app._state()["connectionActive"])

        app.connection = object()  # type: ignore[assignment]

        self.assertTrue(app._state()["connectionActive"])

    async def test_connected_server_without_frames_shows_spawn_hint(self) -> None:
        app = TelemetryWebApp()
        app.connection = object()  # type: ignore[assignment]
        app.connected_at = time.monotonic() - 16
        poll_task = asyncio.create_task(app._poll_telemetry())
        try:
            await asyncio.sleep(0.1)
        finally:
            poll_task.cancel()
            try:
                await poll_task
            except asyncio.CancelledError:
                pass

        self.assertIn("SPAWN IN GAME", app.status_text)
        self.assertEqual(app.status_tone, "warning")

    async def test_disconnect_clears_stale_live_status_without_connection(self) -> None:
        app = TelemetryWebApp()
        app.status_text = "LIVE TELEMETRY · READ ONLY"
        app.status_tone = "good"

        await app._handle_command(None, '{"command":"disconnect"}')

        self.assertEqual(app.status_text, "DISCONNECTED")
        self.assertEqual(app.status_tone, "warning")

    async def test_sound_profile_api_saves_lists_and_loads_named_profiles(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.sound_profiles = SoundProfileStore(Path(directory))
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                profile = {
                    "format": PROFILE_FORMAT,
                    "version": PROFILE_VERSION,
                    "name": "Landing alerts",
                    "alerts": [
                        {
                            "id": "low-altitude",
                            "audio": {"type": "audio/wav", "base64": "c291bmQ="},
                            "volume": 45,
                        }
                    ],
                }
                response = await client.post("/api/sound-profiles", json={"profile": profile})
                self.assertEqual(response.status, 200)
                saved = (await response.json())["profile"]

                response = await client.get("/api/sound-profiles")
                self.assertEqual((await response.json())["profiles"], [saved])

                response = await client.get(f"/api/sound-profiles/{saved['id']}")
                self.assertEqual((await response.json())["profile"], profile)
            finally:
                await client.close()

    async def test_current_sound_alerts_survive_an_app_restart(self) -> None:
        profile = {
            "format": PROFILE_FORMAT,
            "version": PROFILE_VERSION,
            "name": "Current alerts",
            "alerts": [{"id": "custom-1", "enabled": True, "audio": {"type": "audio/wav", "base64": "c291bmQ="}}],
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "sound-alerts.json"
            for step in ("save", "reload"):
                app = TelemetryWebApp()
                app.current_sounds = CurrentSoundAlertsStore(path)
                client = TestClient(TestServer(app._create_http_app()))
                await client.start_server()
                try:
                    if step == "save":
                        response = await client.get("/api/sound-alerts")
                        self.assertEqual(await response.json(), {"profile": None})
                        response = await client.post("/api/sound-alerts", json={"profile": profile})
                        self.assertEqual(response.status, 200)
                        response = await client.post("/api/sound-alerts", json={"profile": {"name": "bad"}})
                        self.assertEqual(response.status, 400)
                    else:
                        response = await client.get("/api/sound-alerts")
                        self.assertEqual((await response.json())["profile"], profile)
                finally:
                    await client.close()

    async def test_requests_from_other_websites_are_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.grid_path = Path(directory) / "dashboard-grid.json"
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                grid = {"grid": [{"id": "fuel", "x": 0, "y": 0, "w": 3, "h": 6}]}
                response = await client.post("/api/grid", json=grid, headers={"Origin": "https://evil.example"})
                self.assertEqual(response.status, 403)
                response = await client.post("/api/grid", data=json.dumps(grid), headers={"Content-Type": "text/plain"})
                self.assertEqual(response.status, 415)
                self.assertFalse(app.grid_path.exists())

                own_origin = f"http://{client.host}:{client.port}"
                response = await client.post("/api/grid", json=grid, headers={"Origin": own_origin})
                self.assertEqual(response.status, 200)
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
