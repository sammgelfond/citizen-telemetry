import tempfile
import unittest
from pathlib import Path

from aiohttp import WSServerHandshakeError
from aiohttp.test_utils import TestClient, TestServer

from remote_access import (
    COOKIE_NAME,
    MAX_CODE_ATTEMPTS,
    RemoteAccess,
    address_key,
    clean_device_name,
    is_private_client,
)
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


class RemoteAccessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.clock = Clock()
        self.remote = RemoteAccess(Path(self.directory.name) / "phone.json", clock=self.clock)
        self.remote.set_enabled(True)

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_code_pairs_once_and_token_is_stored_hashed(self) -> None:
        code, _ = self.remote.new_code()
        token = self.remote.pair(code, "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit")
        self.assertIsNotNone(token)
        self.assertEqual(self.remote.device_for(token)["name"], "Android 15 - Pixel 9")
        self.assertIsNone(self.remote.pair(code, None))  # used once
        saved = (Path(self.directory.name) / "phone.json").read_text()
        self.assertNotIn(token, saved)
        self.assertIsNotNone(RemoteAccess(Path(self.directory.name) / "phone.json").device_for(token))

    def test_expired_code_and_attempt_cap(self) -> None:
        code, lifetime = self.remote.new_code()
        self.clock.now += lifetime
        self.assertIsNone(self.remote.pair(code, None))

        code, _ = self.remote.new_code()
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(MAX_CODE_ATTEMPTS):
            self.assertIsNone(self.remote.pair(wrong, None))
        self.assertIsNone(self.remote.pair(code, None))  # burned by the wrong tries
        self.assertIsNone(self.remote.code_status())

    def test_disabled_access_and_revoke_reject_tokens(self) -> None:
        code, _ = self.remote.new_code()
        token = self.remote.pair(code, None)
        self.remote.set_enabled(False)
        self.assertIsNone(self.remote.device_for(token))
        self.remote.set_enabled(True)
        device = self.remote.device_for(token)
        self.assertTrue(self.remote.revoke(device["id"]))
        self.assertIsNone(self.remote.device_for(token))
        self.assertIsNone(self.remote.device_for("made-up"))

    def test_private_clients_only(self) -> None:
        for address in ("192.168.1.40", "10.0.0.5", "172.20.1.1", "::ffff:192.168.1.40"):
            self.assertTrue(is_private_client(address), address)
        for address in ("8.8.8.8", "127.0.0.1", "", None, "not-an-ip", "2001:db8::1"):
            self.assertFalse(is_private_client(address), address)
        self.assertEqual(clean_device_name(None), "Phone")
        self.assertEqual(clean_device_name("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "iPhone")
        self.assertEqual(sorted(["10.6.0.2", "172.16.0.4", "192.168.1.31"], key=address_key),
                         ["192.168.1.31", "172.16.0.4", "10.6.0.2"])


class PhoneServerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.remote = RemoteAccess(base / "phone.json")
        self.app.remote.set_enabled(True)
        self.app.controls_path = base / "controls.json"
        self.app.grid_path = base / "grid.json"
        self.app.foot_grid_path = base / "grid-foot.json"
        self.app.dashboard_views_path = base / "dashboard-views.json"
        self.app.cockpit_auto_path = base / "cockpit-auto.json"
        self.app.dashboard_auto_switch = True
        self.app.app_theme_path = base / "app-theme.json"
        # The test client connects from 127.0.0.1; treat it as a phone on the home network.
        self.app.remote_client_allowed = lambda address: address == "127.0.0.1"
        self.app.remote_hosts = {"127.0.0.1"}
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        await self.phone.start_server()
        await self.pc.start_server()

    async def asyncTearDown(self) -> None:
        await self.phone.close()
        await self.pc.close()
        self.directory.cleanup()

    async def pair(self) -> None:
        response = await self.pc.post("/api/remote/code", json={})
        code = (await response.json())["pairing"]["code"]
        response = await self.phone.post("/api/remote/pair", json={"code": code})
        self.assertEqual(response.status, 200)
        self.assertIn(COOKIE_NAME, response.cookies)
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])

    async def test_unpaired_phone_gets_401_but_can_load_the_page(self) -> None:
        self.assertEqual((await self.phone.get("/api/controls")).status, 401)
        whoami = await (await self.phone.get("/api/remote/whoami")).json()
        self.assertEqual(whoami, {"remote": True, "paired": False, "device": None})
        with self.assertRaises(WSServerHandshakeError) as raised:
            await self.phone.ws_connect("/ws")
        self.assertEqual(raised.exception.status, 401)
        self.assertNotEqual((await self.phone.get("/")).status, 401)

    async def test_paired_phone_reads_and_presses_with_game_in_front_only(self) -> None:
        await self.pair()
        self.assertEqual((await self.phone.get("/api/controls")).status, 200)
        response = await self.phone.post("/api/controls/press", json={"buttonId": "gear"})
        self.assertEqual(response.status, 200)
        self.assertEqual(self.backend.focused, [])  # never took focus

        self.backend.foreground = False
        response = await self.phone.post("/api/controls/press", json={"buttonId": "gear"})
        self.assertEqual(response.status, 409)
        self.assertEqual(len(self.backend.events), 2)  # only the first press

    async def test_phone_cannot_change_settings_or_run_commands(self) -> None:
        await self.pair()
        for path in ("/api/controls", "/api/grid", "/api/grid?view=foot", "/api/dashboard-views", "/api/cockpit-auto", "/api/app-theme", "/api/welcome", "/api/animations", "/api/injuries/clear",
                     "/api/huds", "/api/huds/shown", "/api/huds/move", "/api/huds/size", "/api/huds/off", "/api/huds/toggle-key", "/api/huds/export", "/api/huds/show", "/api/huds/import",
                     "/api/ship-images/cache/clear", "/api/windows/open", "/api/windows/fullscreen", "/api/updates", "/api/updates/check", "/api/updates/install", "/api/remote/enable", "/api/remote/code", "/api/sound-alerts"):
            response = await self.phone.post(path, json={})
            self.assertIn(response.status, (404, 405), path)
        # The phone reads both dashboard views.
        self.assertEqual((await self.phone.get("/api/grid?view=foot")).status, 200)
        self.assertIn((await self.phone.get("/api/remote")).status, (200, 404))
        self.assertNotIn("pairing", await (await self.phone.get("/api/remote")).text())

        socket = await self.phone.ws_connect("/ws")
        await socket.receive_json()  # initial state
        await socket.send_json({"command": "connect", "address": "203.0.113.5:1"})
        self.assertEqual((await socket.receive_json())["message"], "Not available from the phone.")
        self.assertIsNone(self.app.connection)
        await socket.close()

    async def test_revoke_closes_the_phone_socket(self) -> None:
        await self.pair()
        socket = await self.phone.ws_connect("/ws")
        await socket.receive_json()
        device_id = self.app.remote.public_devices()[0]["id"]
        response = await self.pc.post("/api/remote/revoke", json={"id": device_id})
        self.assertEqual(response.status, 200)
        while not socket.closed:
            message = await socket.receive()
            if message.type.name in ("CLOSE", "CLOSED", "CLOSING"):
                break
        self.assertEqual((await self.phone.get("/api/controls")).status, 401)

    async def test_foreign_host_and_outside_clients_are_refused(self) -> None:
        await self.pair()
        response = await self.phone.get("/api/controls", headers={"Host": "evil.example:2950"})
        self.assertEqual(response.status, 421)
        response = await self.pc.get("/api/controls", headers={"Host": "evil.example"})
        self.assertEqual(response.status, 421)
        self.app.remote_client_allowed = lambda address: False
        self.assertEqual((await self.phone.get("/")).status, 403)

    async def test_pc_state_follows_pairing_and_connected_phones(self) -> None:
        before = self.app._state()["phoneAccess"]
        await self.pair()
        after = self.app._state()["phoneAccess"]
        self.assertNotEqual(before, after)
        self.assertEqual(after["paired"], 1)
        self.assertFalse(after["pairing"])

        pc_socket = await self.pc.ws_connect("/ws")
        self.assertEqual((await pc_socket.receive_json())["phoneAccess"]["phones"], 0)
        phone_socket = await self.phone.ws_connect("/ws")
        self.assertEqual((await pc_socket.receive_json())["phoneAccess"]["phones"], 1)
        await phone_socket.close()
        self.assertEqual((await pc_socket.receive_json())["phoneAccess"]["phones"], 0)
        await pc_socket.close()

    async def test_wrong_code_is_refused(self) -> None:
        await self.pc.post("/api/remote/code", json={})
        response = await self.phone.post("/api/remote/pair", json={"code": "abc"})
        self.assertEqual(response.status, 403)
        self.assertNotIn(COOKIE_NAME, response.cookies)


if __name__ == "__main__":
    unittest.main()
