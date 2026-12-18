import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from web_app import TelemetryWebApp
from welcome import load_welcome_done, save_welcome_done


class WelcomeFileTests(unittest.TestCase):
    def test_new_player_sees_it_until_closed(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "CitizenTelemetry" / "welcome.json"
            self.assertFalse(load_welcome_done(path))  # no settings folder yet
            save_welcome_done(path, True)
            self.assertTrue(load_welcome_done(path))
            save_welcome_done(path, False)
            self.assertFalse(load_welcome_done(path))

    def test_player_with_settings_does_not_see_it(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "welcome.json"
            (Path(directory) / "app-theme.json").write_text(json.dumps({"theme": "brass"}), encoding="utf-8")
            self.assertTrue(load_welcome_done(path))

    def test_pending_screen_survives_other_settings(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.welcome_path = Path(directory) / "welcome.json"
            app.welcome_done = load_welcome_done(app.welcome_path)
            self.assertFalse(app.welcome_done)
            app._keep_welcome_pending()  # what start() does first
            (Path(directory) / "windows.json").write_text("{}", encoding="utf-8")  # the run saves other settings
            self.assertFalse(load_welcome_done(app.welcome_path))

    def test_older_install_writes_nothing(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            (Path(directory) / "windows.json").write_text("{}", encoding="utf-8")
            app = TelemetryWebApp()
            app.welcome_path = Path(directory) / "welcome.json"
            app.welcome_done = load_welcome_done(app.welcome_path)
            app._keep_welcome_pending()
            self.assertTrue(app.welcome_done)
            self.assertFalse(app.welcome_path.exists())

    def test_broken_file_counts_as_done(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "welcome.json"
            path.write_text("{", encoding="utf-8")
            self.assertTrue(load_welcome_done(path))


class WelcomeRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_closing_and_asking_again(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.welcome_path = Path(directory) / "welcome.json"
            app.welcome_done = load_welcome_done(app.welcome_path)  # not the player's file
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                self.assertTrue(app._state()["welcome"])
                response = await client.post("/api/welcome", json={"done": True})
                self.assertEqual(response.status, 200)
                self.assertFalse(app._state()["welcome"])
                self.assertTrue(load_welcome_done(app.welcome_path))
                await client.post("/api/welcome", json={"done": False})
                self.assertTrue(app._state()["welcome"])
                for body in ({}, {"done": "yes"}, []):
                    self.assertEqual((await client.post("/api/welcome", json=body)).status, 400, body)
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
