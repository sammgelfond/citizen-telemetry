import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from app_motion import load_animations, save_animations
from web_app import TelemetryWebApp


class AnimationsFileTests(unittest.TestCase):
    def test_on_by_default_and_saved(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "animations.json"
            self.assertTrue(load_animations(path))
            save_animations(path, False)
            self.assertFalse(load_animations(path))
            path.write_text("{", encoding="utf-8")
            self.assertTrue(load_animations(path))


class AnimationsRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_switch(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.animations_path = Path(directory) / "animations.json"
            app.animations = True  # not the player's choice
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                self.assertTrue(app._state()["animations"])
                self.assertEqual((await client.post("/api/animations", json={"enabled": False})).status, 200)
                self.assertFalse(app._state()["animations"])
                self.assertFalse(load_animations(app.animations_path))
                for body in ({}, {"enabled": "off"}, []):
                    self.assertEqual((await client.post("/api/animations", json=body)).status, 400, body)
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
