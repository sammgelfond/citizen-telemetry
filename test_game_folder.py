import tempfile
import unittest
from pathlib import Path
from unittest import mock

from aiohttp.test_utils import TestClient, TestServer

from detached_windows import DetachedWindows
from sc_keybinds import PROFILE_PATH, game_folders, game_root, load_game_folder, save_game_folder
from web_app import TelemetryWebApp


def no_drives(chosen: Path | None = None) -> list[Path]:
    """game_folders without the drive search: tests never look at the player's own install."""
    return [chosen] if chosen is not None else []


class GameRootTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.game = self.root / "Roberts Space Industries" / "StarCitizen"
        (self.game / "LIVE").mkdir(parents=True)

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_the_star_citizen_folder_its_branch_or_the_folder_above_all_lead_to_it(self) -> None:
        self.assertEqual(game_root(self.game), self.game)
        self.assertEqual(game_root(self.game / "LIVE"), self.game)
        self.assertEqual(game_root(self.game.parent), self.game)

    def test_a_folder_without_the_game_is_refused(self) -> None:
        self.assertIsNone(game_root(self.root))
        self.assertIsNone(game_root(self.root / "missing"))
        (self.root / "Other" / "LIVE").mkdir(parents=True)
        self.assertIsNone(game_root(self.root / "Other" / "LIVE" / "Data"))

    def test_saved_folder_round_trip(self) -> None:
        path = self.root / "settings" / "game-folder.json"
        self.assertIsNone(load_game_folder(path))
        save_game_folder(path, self.game)
        self.assertEqual(load_game_folder(path), self.game)
        save_game_folder(path, None)
        self.assertIsNone(load_game_folder(path))
        path.write_text("{broken", encoding="utf-8")
        self.assertIsNone(load_game_folder(path))

    def test_the_picked_folder_comes_first_while_it_exists(self) -> None:
        real_is_dir = Path.is_dir

        def only_temporary(path: Path) -> bool:  # never the player's drives
            return str(path).startswith(str(self.root)) and real_is_dir(path)

        with mock.patch("pathlib.Path.is_dir", only_temporary):
            self.assertEqual(game_folders(self.game), [self.game])
            self.assertEqual(game_folders(), [])
            self.assertEqual(game_folders(self.root / "moved"), [])


class RescanTests(unittest.TestCase):
    def test_missions_look_for_the_game_again_after_a_new_pick(self) -> None:
        from mission_log import GameLogReader

        scans: list[int] = []
        reader = GameLogReader(scan=lambda: scans.append(1) or [])
        reader.poll()
        reader.poll()
        self.assertEqual(len(scans), 1)  # not every poll
        reader.rescan()
        reader.poll()
        self.assertEqual(len(scans), 2)


class GameFolderRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        root = Path(self.temporary.name)
        self.game = root / "Jeux" / "StarCitizen"
        (self.game / "LIVE" / PROFILE_PATH).parent.mkdir(parents=True)
        (self.game / "PTU").mkdir()
        self.patch = mock.patch("web_app.game_folders", no_drives)
        self.patch.start()
        self.app = TelemetryWebApp()
        self.app.game_folder_path = root / "settings" / "game-folder.json"  # not the player's setting
        self.app.game_folder = None
        self.app.windows = DetachedWindows(root / "windows.json")  # no desktop window
        self.local = TestClient(TestServer(self.app._create_http_app()))
        self.remote = TestClient(TestServer(self.app._create_remote_app()))
        await self.local.start_server()
        await self.remote.start_server()

    async def asyncTearDown(self) -> None:
        await self.local.close()
        await self.remote.close()
        self.patch.stop()
        self.temporary.cleanup()

    async def test_pick_a_folder_then_go_back_to_auto(self) -> None:
        self.assertEqual(await (await self.local.get("/api/game-folder")).json(), {"chosen": None, "found": []})

        response = await self.local.post("/api/game-folder", json={"folder": f' "{self.game / "LIVE"}" '})
        self.assertEqual(response.status, 200)
        view = await response.json()
        self.assertEqual(view["chosen"], str(self.game))
        self.assertEqual(view["found"], [{"folder": str(self.game), "branches": ["LIVE", "PTU"]}])
        self.assertEqual(load_game_folder(self.app.game_folder_path), self.game)
        keybinds = await (await self.local.get("/api/keybinds")).json()
        self.assertEqual(keybinds["branches"], ["LIVE", "PTU"])

        response = await self.local.post("/api/game-folder", json={"folder": None})
        self.assertEqual((await response.json())["chosen"], None)
        self.assertIsNone(self.app.game_folder)
        self.assertIsNone(load_game_folder(self.app.game_folder_path))

    async def test_a_folder_without_the_game_is_refused_and_nothing_saved(self) -> None:
        response = await self.local.post("/api/game-folder", json={"folder": str(self.game.parent.parent)})
        self.assertEqual(response.status, 400)
        self.assertIn("StarCitizen folder", (await response.json())["error"])
        self.assertFalse(self.app.game_folder_path.exists())
        self.assertEqual((await self.local.post("/api/game-folder", json={"folder": 3})).status, 400)
        self.assertEqual((await self.local.post("/api/game-folder", json={})).status, 400)

    async def test_browse_needs_the_desktop_window(self) -> None:
        response = await self.local.post("/api/game-folder/browse", json={})
        self.assertEqual(response.status, 409)

    async def test_browse_returns_the_picked_folder(self) -> None:
        picked = mock.Mock(return_value=str(self.game))
        with mock.patch.object(self.app.windows, "choose_folder", picked):
            response = await self.local.post("/api/game-folder/browse", json={})
        self.assertEqual(await response.json(), {"folder": str(self.game)})
        self.assertIsNone(self.app.game_folder)  # the route only picks; the page then saves it (POST /api/game-folder)

    async def test_the_phone_cannot_see_or_change_it(self) -> None:
        self.assertNotEqual((await self.remote.get("/api/game-folder")).status, 200)
        self.assertNotEqual((await self.remote.post("/api/game-folder", json={"folder": None})).status, 200)
        self.assertNotEqual((await self.remote.post("/api/game-folder/browse", json={})).status, 200)


if __name__ == "__main__":
    unittest.main()
