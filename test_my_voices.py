import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from my_voices import list_lines, read_line
from web_app import TelemetryWebApp


OGG = b"OggS" + b"\0" * 60  # made up: only the header is checked


def add(directory: Path, name: str, details: object | None = None, data: bytes = OGG) -> None:
    (directory / f"{name}.ogg").write_bytes(data)
    if details is not None:
        (directory / f"{name}.json").write_text(json.dumps(details), encoding="utf-8")


class MyVoicesFileTests(unittest.TestCase):
    def test_lists_lines_by_text(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            add(directory, "shields-down-heart", {"text": "Shields  down.", "voice": "Heart"})
            add(directory, "cargo-heart", {"text": "Cargo secured.", "voice": "Heart"})
            add(directory, "no-details")
            add(directory, "broken", "not an object")
            add(directory, "Bad Name")
            (directory / "notes.txt").write_text("hello", encoding="utf-8")
            self.assertEqual(
                list_lines(directory),
                [
                    {"id": "broken", "text": "broken", "voice": ""},
                    {"id": "cargo-heart", "text": "Cargo secured.", "voice": "Heart"},
                    {"id": "no-details", "text": "no details", "voice": ""},
                    {"id": "shields-down-heart", "text": "Shields down.", "voice": "Heart"},
                ],
            )

    def test_missing_folder_lists_nothing(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(list_lines(Path(folder) / "voices"), [])

    def test_reads_only_ogg_inside_the_folder(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder) / "voices"
            directory.mkdir()
            add(directory, "good")
            add(directory, "not-ogg", data=b"RIFF....WAVE")
            (Path(folder) / "outside.ogg").write_bytes(OGG)
            self.assertEqual(read_line(directory, "good"), OGG)
            for name in ("not-ogg", "missing", "../outside", "..", "GOOD", "", None, 3):
                self.assertIsNone(read_line(directory, name), name)


class MyVoicesRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_list_and_audio(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            app = TelemetryWebApp()
            app.my_voices_dir = Path(folder)
            add(Path(folder), "fuel-low-bella", {"text": "Fuel low.", "voice": "Bella"})
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                response = await client.get("/api/my-voices")
                self.assertEqual(await response.json(), {"lines": [{"id": "fuel-low-bella", "text": "Fuel low.", "voice": "Bella"}]})
                audio = await client.get("/api/my-voices/fuel-low-bella")
                self.assertEqual(audio.status, 200)
                self.assertEqual(audio.content_type, "audio/ogg")
                self.assertEqual(await audio.read(), OGG)
                self.assertEqual((await client.get("/api/my-voices/nothing")).status, 404)
                self.assertEqual((await client.get("/api/my-voices/..%2Fx")).status, 404)
            finally:
                await client.close()

    async def test_not_on_the_phone(self) -> None:
        app = TelemetryWebApp()
        routes = {getattr(route.resource, "canonical", "") for route in app._create_remote_app().router.routes()}
        self.assertFalse(any("my-voices" in route for route in routes))


if __name__ == "__main__":
    unittest.main()
