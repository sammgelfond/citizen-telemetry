import json
import re
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from app_themes import APP_THEMES, DEFAULT_APP_THEME, load_app_theme, save_app_theme
from web_app import TelemetryWebApp

THEMES_TS = Path(__file__).parent.parent / "web" / "src" / "appThemes.ts"


class AppThemeFileTests(unittest.TestCase):
    def test_ids_match_the_client_list(self) -> None:
        text = THEMES_TS.read_text(encoding="utf-8")
        block = text[text.index("export const APP_THEMES"):]
        ids = tuple(re.findall(r'^    id: "([a-z]+)",$', block, re.M))
        self.assertEqual(ids, APP_THEMES)
        self.assertIn(f'DEFAULT_APP_THEME = "{DEFAULT_APP_THEME}"', text)
        self.assertEqual(APP_THEMES[0], DEFAULT_APP_THEME)

    def test_save_and_load(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "settings" / "app-theme.json"
            self.assertEqual(load_app_theme(path), "brass")  # no file yet
            save_app_theme(path, "salvage")
            self.assertEqual(load_app_theme(path), "salvage")
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), {"theme": "salvage"})
            with self.assertRaises(ValueError):
                save_app_theme(path, "neon")
            self.assertEqual(load_app_theme(path), "salvage")
            self.assertEqual(sorted(p.name for p in path.parent.iterdir()), ["app-theme.json"])  # no temporary file left

    def test_unknown_or_broken_file_means_brass(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "app-theme.json"
            for content in ('{"theme": "neon"}', '{"theme": 3}', '["salvage"]', "not json"):
                path.write_text(content, encoding="utf-8")
                self.assertEqual(load_app_theme(path), "brass", content)


class AppThemeRouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_pc_sets_the_theme_for_every_window(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.app_theme_path = Path(directory) / "app-theme.json"
            app.app_theme = load_app_theme(app.app_theme_path)  # not the player's choice
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                self.assertEqual(app._state()["appTheme"], "brass")
                response = await client.post("/api/app-theme", json={"theme": "explorer"})
                self.assertEqual(response.status, 200)
                self.assertEqual(await response.json(), {"theme": "explorer"})
                self.assertEqual(app._state()["appTheme"], "explorer")
                self.assertEqual(load_app_theme(app.app_theme_path), "explorer")
                for body in ({"theme": "neon"}, {"theme": None}, {}, ["explorer"]):
                    self.assertEqual((await client.post("/api/app-theme", json=body)).status, 400, body)
                self.assertEqual(app._state()["appTheme"], "explorer")
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
