"""SETTINGS → BUG REPORT: the diagnostic zip, and what it must never hold."""

import json
import os
import tempfile
import time
import unittest
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from diagnostics import DIAGNOSTIC_PREFIX, KEEP_DIAGNOSTICS, scrub, write_diagnostic
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp

# Made-up names: never the player's.
NAMES = [("PilotPC-77", "<pc>"), ("jdoe", "<user>")]


def read_zip(path: Path) -> dict[str, str]:
    with zipfile.ZipFile(path) as archive:
        return {name: archive.read(name).decode("utf-8") for name in archive.namelist()}


class ScrubTests(unittest.TestCase):
    def test_user_folders_names_and_addresses_are_replaced(self) -> None:
        text = (
            r"Reading C:\Users\jdoe\AppData\Local\CitizenTelemetry\controls.json" "\n"
            "and D:/users/Someone Else/Desktop/a.txt\n"
            "jdoe on PilotPC-77 (mail jdoe.pilot@example.com)\n"
            "phone at http://192.168.1.24:2943 and fe80::1c2b:3ff:fe4d:5e6f%12, full 2001:db8:0:0:0:0:0:1\n"
        )
        clean = scrub(text, NAMES)
        for secret in ("jdoe", "PilotPC-77", "Someone", "example.com", "192.168", "fe80", "2001:db8"):
            self.assertNotIn(secret, clean)
        self.assertIn(r"C:\Users\<user>\AppData\Local\CitizenTelemetry", clean)
        self.assertIn("<user> on <pc>", clean)
        self.assertIn("http://<ip>:2943", clean)

    def test_what_helps_a_bug_report_is_kept(self) -> None:
        text = (
            "12:34:56.789 connected to 127.0.0.1:2942 (bound to 0.0.0.0, ::1)\n"
            "version 1.0.0-rc.4, game 4.4.0-live.10123456, std::string, jdoes and xjdoe stay\n"
            r"C:\Program Files\Roberts Space Industries\StarCitizen\LIVE\Game.log" "\n"
        )
        self.assertEqual(scrub(text, NAMES), text)


class WriteTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.logs = self.base / "logs"
        (self.logs / "telemetry-schema").mkdir(parents=True)

    def tearDown(self) -> None:
        self.directory.cleanup()

    def write(self, summary: dict | None = None, second: int = 0) -> Path:
        now = datetime(2026, 12, 8, 12, 0, second, tzinfo=timezone.utc)
        return write_diagnostic(summary or {}, self.logs, self.logs / "diagnostics", now, NAMES)

    def test_the_zip_holds_the_summary_the_log_and_the_newest_report(self) -> None:
        (self.logs / "app.log").write_text(r"Error in C:\Users\jdoe\x.json" "\n", encoding="utf-8", newline="\n")
        old = self.logs / "telemetry-schema" / "report-20261201-000000.txt"
        old.write_text("old report\n", encoding="utf-8", newline="\n")
        os.utime(old, (time.time() - 100, time.time() - 100))
        (self.logs / "telemetry-schema" / "report-20261207-000000.txt").write_text("new report\n", encoding="utf-8", newline="\n")
        path = self.write({"app": {"version": "1.0.0", "folder": r"C:\Users\jdoe\Apps"}})
        self.assertEqual(path.name, f"{DIAGNOSTIC_PREFIX}20261208-120000.zip")
        files = read_zip(path)
        self.assertEqual(set(files), {"README.txt", "summary.json", "app.log", "telemetry-schema-report.txt"})
        summary = json.loads(files["summary.json"])
        self.assertEqual(summary["app"]["version"], "1.0.0")
        self.assertEqual(summary["app"]["folder"], r"C:\Users\<user>\Apps")
        self.assertIn("windows", summary["system"])
        self.assertNotIn("jdoe", files["app.log"])
        self.assertEqual(files["telemetry-schema-report.txt"], "new report\n")
        self.assertEqual(list((self.logs / "diagnostics").glob("*.part")), [])

    def test_without_a_log_the_zip_still_comes(self) -> None:
        self.assertEqual(set(read_zip(self.write())), {"README.txt", "summary.json"})

    def test_a_long_log_keeps_its_end(self) -> None:
        (self.logs / "app.log").write_text("early line\n" * 300_000 + "the last line\n", encoding="utf-8", newline="\n")
        log = read_zip(self.write())["app.log"]
        self.assertTrue(log.startswith("[… the first "))
        self.assertTrue(log.endswith("the last line\n"))
        self.assertLess(len(log), 2_100_000)

    def test_only_the_newest_files_stay(self) -> None:
        for second in range(KEEP_DIAGNOSTICS + 2):
            path = self.write(second=second)
            os.utime(path, (1_000_000 + second, 1_000_000 + second))
        kept = sorted(path.name for path in (self.logs / "diagnostics").glob("*.zip"))
        self.assertEqual(len(kept), KEEP_DIAGNOSTICS)
        self.assertTrue(kept[-1].endswith(f"12000{KEEP_DIAGNOSTICS + 1}.zip"))


class RouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.game_folders = []  # never scan the player's drives
        self.app.game_data_dir = self.base / "game-data"
        self.app.logs_dir = self.base / "logs"
        self.app.diagnostics_dir = self.base / "logs" / "diagnostics"
        self.app.remote = RemoteAccess(self.base / "phone.json")
        self.app.key_sender = fake_sender(FakeBackend())
        self.revealed: list[Path] = []
        self.app.reveal_file = self.revealed.append  # never opens Explorer in tests
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def test_the_pc_writes_it_and_shows_it(self) -> None:
        self.app.latest_values = {"vehicle.state.speed": 123.5, "actor.state.player_name": "SecretPilot"}
        response = await self.pc.post("/api/diagnostics", json={})
        self.assertEqual(response.status, 200, await response.text())
        name = (await response.json())["file"]
        path = self.app.diagnostics_dir / name
        self.assertEqual(self.revealed, [path])
        files = read_zip(path)
        self.assertNotIn("SecretPilot", "".join(files.values()), "telemetry values never go in")
        summary = json.loads(files["summary.json"])
        self.assertEqual(summary["telemetryFields"], ["actor.state.player_name", "vehicle.state.speed"])
        self.assertEqual(summary["connection"]["status"], "DISCONNECTED")
        self.assertEqual(summary["phone"]["paired"], 0)

    async def test_the_phone_cannot_ask_for_it(self) -> None:
        response = await self.phone.post("/api/diagnostics", json={})
        self.assertNotEqual(response.status, 200)
        self.assertFalse(self.app.diagnostics_dir.exists())


if __name__ == "__main__":
    unittest.main()
