"""The game's telemetry passphrase (5.0): read from made-up profiles and sent to a local gRPC server, never the game."""

from __future__ import annotations

import asyncio
import queue
import tempfile
import unittest
from concurrent import futures
from pathlib import Path

import grpc

import game_schema
from game_schema import app_schema
from telemetry_app import AUTH_STATUS, TelemetryConnection
from telemetry_passphrase import (
    PROFILE, auth_problem, game_passphrase, load_typed_passphrase, profile_passphrase, save_typed_passphrase, sendable,
)

PASSPHRASE = "made-up-phrase"


def write_profile(branch: Path, passphrase: str | None) -> None:
    path = branch / PROFILE
    path.parent.mkdir(parents=True, exist_ok=True)
    attribute = f' <Attr name="GameTelemetryPassphrase" value="{passphrase}"/>\n' if passphrase is not None else ""
    path.write_text(
        f'<Attributes Version="35">\n <Attr name="AudioMasterVolume" value="1"/>\n{attribute}</Attributes>\n',
        encoding="utf-8",
    )


class ProfileTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name) / "StarCitizen"

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_the_game_rules_for_a_passphrase(self) -> None:
        self.assertTrue(sendable("three-made-up-words"))
        self.assertTrue(sendable("x" * 128))
        self.assertFalse(sendable("x" * 129))
        self.assertFalse(sendable(""))
        self.assertFalse(sendable(" padded"))
        self.assertFalse(sendable("accentué"))
        self.assertFalse(sendable("two\nlines"))

    def test_reads_the_passphrase_saved_in_the_profile(self) -> None:
        write_profile(self.root / "PTU", PASSPHRASE)
        self.assertEqual(profile_passphrase(self.root / "PTU"), PASSPHRASE)

    def test_nothing_when_telemetry_never_made_one(self) -> None:
        write_profile(self.root / "LIVE", None)
        self.assertIsNone(profile_passphrase(self.root / "LIVE"))
        self.assertIsNone(profile_passphrase(self.root / "EPTU"))  # no profile at all
        broken = self.root / "TECH-PREVIEW" / PROFILE
        broken.parent.mkdir(parents=True)
        broken.write_text("<Attributes><Attr", encoding="utf-8")
        self.assertIsNone(profile_passphrase(self.root / "TECH-PREVIEW"))

    def test_the_followed_log_branch_comes_first_then_live(self) -> None:
        write_profile(self.root / "LIVE", "live-phrase")
        write_profile(self.root / "PTU", "ptu-phrase")
        self.assertEqual(game_passphrase(None, [self.root]), ("live-phrase", "LIVE"))
        self.assertEqual(game_passphrase(self.root / "PTU" / "Game.log", [self.root]), ("ptu-phrase", "PTU"))
        write_profile(self.root / "PTU", None)
        self.assertEqual(game_passphrase(self.root / "PTU" / "Game.log", [self.root]), ("live-phrase", "LIVE"))
        self.assertIsNone(game_passphrase(None, [Path(self.directory.name) / "nowhere"]))

    def test_a_typed_passphrase_is_kept_and_forgotten(self) -> None:
        path = Path(self.directory.name) / "telemetry-passphrase.json"
        self.assertIsNone(load_typed_passphrase(path))
        save_typed_passphrase(path, PASSPHRASE)
        self.assertEqual(load_typed_passphrase(path), PASSPHRASE)
        save_typed_passphrase(path, None)
        self.assertFalse(path.exists())

    def test_the_game_refusals_are_told_apart(self) -> None:
        self.assertEqual(auth_problem("Missing or wrong telemetry passphrase. Send 'authorization: Bearer <passphrase>'."), "wrong")
        self.assertEqual(auth_problem("Game telemetry has no passphrase yet. Retry later."), "not-yet")
        self.assertEqual(auth_problem("Too many wrong telemetry passphrases. Retry after one second."), "too-many")
        self.assertEqual(auth_problem("Client disconnected: the passphrase changed (id=3)"), "changed")
        self.assertIsNone(auth_problem("Socket closed"))


class StreamTests(unittest.TestCase):
    """A local gRPC server stands in for the game 5.0: it streams only with the right passphrase."""

    def setUp(self) -> None:
        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=2))
        self.refusal = "Missing or wrong telemetry passphrase. Send 'authorization: Bearer <passphrase>'."
        self.received: list[str | None] = []

        def stream(request: bytes, context) -> object:
            metadata = dict(context.invocation_metadata())
            self.received.append(metadata.get("authorization"))
            if metadata.get("authorization") != f"Bearer {PASSPHRASE}":
                context.abort(grpc.StatusCode.UNAUTHENTICATED, self.refusal)
            response = app_schema().response(b"")
            response.vehicle.state.flight.instruments.speed = 120.0
            yield response.SerializeToString()

        handler = grpc.unary_stream_rpc_method_handler(stream)
        self.server.add_generic_rpc_handlers(
            [grpc.method_handlers_generic_handler(game_schema.SERVICE, {game_schema.METHOD: handler})]
        )
        self.port = self.server.add_insecure_port("127.0.0.1:0")
        self.server.start()

    def tearDown(self) -> None:
        self.server.stop(None)

    def run_stream(self, passphrase: str | None) -> tuple[TelemetryConnection, list[tuple[str, object]]]:
        messages: queue.Queue = queue.Queue()
        connection = TelemetryConnection(f"127.0.0.1:{self.port}", messages, app_schema, lambda: passphrase)
        connection.start()
        received = []
        while True:
            kind, payload = messages.get(timeout=10)
            received.append((kind, payload))
            if kind == "finished":
                return connection, received

    def test_the_passphrase_is_sent_as_a_bearer_token(self) -> None:
        connection, received = self.run_stream(PASSPHRASE)
        frames = [payload for kind, payload in received if kind == "frame"]
        self.assertEqual(frames[0]["vehicle.state.flight.instruments.speed"], 120.0)
        self.assertEqual(self.received, [f"Bearer {PASSPHRASE}"])
        self.assertIsNone(connection.auth_problem)

    def test_a_wrong_passphrase_is_explained_without_showing_it(self) -> None:
        connection, received = self.run_stream("not-the-one")
        errors = [payload for kind, payload in received if kind == "error"]
        self.assertEqual(errors, [AUTH_STATUS["wrong"]])
        self.assertEqual(connection.auth_problem, "wrong")
        self.assertNotIn("not-the-one", " ".join(str(payload) for _kind, payload in received))

    def test_no_passphrase_tells_where_to_find_one(self) -> None:
        connection, received = self.run_stream(None)
        self.assertEqual(self.received, [None])
        self.assertIn(("error", AUTH_STATUS["missing"]), received)
        self.assertEqual(connection.auth_problem, "missing")

    def test_a_refusal_naming_a_new_passphrase_is_told_apart(self) -> None:
        self.refusal = "Client disconnected: the passphrase changed (id=1)"
        connection, received = self.run_stream("old-phrase")
        self.assertIn(("error", AUTH_STATUS["changed"]), received)
        self.assertEqual(connection.auth_problem, "changed")


class RegenerateTests(unittest.IsolatedAsyncioTestCase):
    """REGENERATE in the game: the stream simply stops, and the profile holds a new passphrase."""

    async def asyncSetUp(self) -> None:
        import web_app
        from web_app import TelemetryWebApp

        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name) / "StarCitizen"
        write_profile(self.root / "LIVE", "old-phrase")
        self.received: list[str | None] = []
        self.done = False
        self.accepted = "old-phrase"

        def stream(request: bytes, context) -> object:
            bearer = dict(context.invocation_metadata()).get("authorization")
            self.received.append(bearer)
            if bearer != f"Bearer {self.accepted}":
                context.abort(grpc.StatusCode.UNAUTHENTICATED, "Missing or wrong telemetry passphrase.")
            yield app_schema().response(b"").SerializeToString()
            if self.accepted == "old-phrase":
                # The player presses Regenerate: the game makes a new one, saves it a moment later and drops the app.
                self.accepted = "new-phrase"
                return
            while not self.done and context.is_active():
                import time
                time.sleep(0.02)

        self.server = grpc.server(futures.ThreadPoolExecutor(max_workers=4))
        handler = grpc.unary_stream_rpc_method_handler(stream)
        self.server.add_generic_rpc_handlers(
            [grpc.method_handlers_generic_handler(game_schema.SERVICE, {game_schema.METHOD: handler})]
        )
        port = self.server.add_insecure_port("127.0.0.1:0")
        self.server.start()

        self.saved_delay = web_app.AUTH_RETRY_SECONDS
        web_app.AUTH_RETRY_SECONDS = 0.1
        self.app = TelemetryWebApp(f"127.0.0.1:{port}")
        self.app.passphrase_path = Path(self.directory.name) / "telemetry-passphrase.json"  # never the player's
        self.app.game_folders = [self.root]  # never the player's drives
        self.app._telemetry_schema = app_schema
        self.poll = asyncio.create_task(self.app._poll_telemetry())

    async def asyncTearDown(self) -> None:
        import web_app

        self.done = True
        self.poll.cancel()
        if self.app.connection is not None:
            self.app.connection.stop()
        self.server.stop(None)
        web_app.AUTH_RETRY_SECONDS = self.saved_delay
        self.directory.cleanup()

    async def wait_for(self, condition, seconds: float = 10.0) -> None:
        for _ in range(int(seconds / 0.05)):
            if condition():
                return
            await asyncio.sleep(0.05)
        self.fail(f"timed out; calls: {self.received}; status: {self.app.status_text}")

    async def test_the_app_reads_the_new_passphrase_and_connects_again(self) -> None:
        self.app._connect()
        await self.wait_for(lambda: self.accepted == "new-phrase")
        await asyncio.sleep(0.15)  # the game saves the new one late: the first retry is refused
        write_profile(self.root / "LIVE", "new-phrase")
        await self.wait_for(lambda: self.received[-1] == "Bearer new-phrase" and self.app.status_text == "LIVE TELEMETRY")
        self.assertEqual(self.received[0], "Bearer old-phrase")
        self.assertNotIn("phrase", self.app.status_text.lower().replace("passphrase", ""))

    async def test_disconnect_never_reconnects(self) -> None:
        self.accepted = "kept"
        write_profile(self.root / "LIVE", "kept")
        self.app._connect()
        await self.wait_for(lambda: self.app.status_text == "LIVE TELEMETRY")
        self.app.connection.stop()
        self.app.status_text = "DISCONNECTING…"
        await self.wait_for(lambda: self.app.connection is None)
        await asyncio.sleep(0.4)
        self.assertIsNone(self.app.connection)
        self.assertEqual(self.received, ["Bearer kept"])


class RouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        from aiohttp.test_utils import TestClient, TestServer
        from web_app import TelemetryWebApp

        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name) / "StarCitizen"
        self.app = TelemetryWebApp()
        self.app.passphrase_path = Path(self.directory.name) / "telemetry-passphrase.json"  # never the player's
        self.app.game_folders = [self.root]  # never the player's drives
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_settings_tell_where_it_comes_from_never_the_passphrase(self) -> None:
        response = await self.client.get("/api/telemetry-passphrase")
        self.assertEqual(await response.json(), {"source": None, "branch": None})
        write_profile(self.root / "PTU", PASSPHRASE)
        response = await self.client.get("/api/telemetry-passphrase")
        self.assertEqual(await response.json(), {"source": "game", "branch": "PTU"})
        self.assertEqual(self.app._telemetry_passphrase(), PASSPHRASE)

        response = await self.client.post("/api/telemetry-passphrase", json={"passphrase": " typed-phrase "})
        body = await response.text()
        self.assertEqual(response.status, 200)
        self.assertNotIn("typed-phrase", body)
        self.assertEqual(self.app._telemetry_passphrase(), "typed-phrase")
        self.assertNotIn("typed-phrase", str(self.app._state()))

        response = await self.client.post("/api/telemetry-passphrase", json={"passphrase": None})
        self.assertEqual(await response.json(), {"source": "game", "branch": "PTU"})

    async def test_a_passphrase_the_game_cannot_take_is_refused(self) -> None:
        for bad in ["accentué", "x" * 129, 12]:
            response = await self.client.post("/api/telemetry-passphrase", json={"passphrase": bad})
            self.assertEqual(response.status, 400)
        self.assertFalse(self.app.passphrase_path.exists())

    def test_the_phone_cannot_read_or_change_it(self) -> None:
        routes = {resource.canonical for resource in self.app._create_remote_app().router.resources()}
        self.assertNotIn("/api/telemetry-passphrase", routes)


if __name__ == "__main__":
    unittest.main()
