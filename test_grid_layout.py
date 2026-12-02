import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from grid_layout import load_grid_layout, save_grid_layout, validate_grid
from web_app import TelemetryWebApp


class GridLayoutStorageTests(unittest.TestCase):
    def test_missing_file_means_no_saved_grid_and_saved_grid_round_trips(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dashboard-grid.json"
            self.assertIsNone(load_grid_layout(path))

            grid = [{"id": "flight", "x": 0, "y": 0, "w": 6, "h": 10}, {"id": "ship", "x": 6, "y": 3, "w": 6, "h": 8}]
            save_grid_layout(path, grid)

            self.assertEqual(load_grid_layout(path), grid)

    def test_rejects_invalid_cards(self) -> None:
        invalid_grids = [
            [{"id": "missing", "x": 0, "y": 0, "w": 2, "h": 2}],
            [{"id": "flight", "x": 0, "y": 0, "w": 2, "h": 2}, {"id": "flight", "x": 4, "y": 0, "w": 2, "h": 2}],
            [{"id": "flight", "x": 8, "y": 0, "w": 6, "h": 2}],
            [{"id": "flight", "x": True, "y": 0, "w": 2, "h": 2}],
            [{"id": "flight", "x": 0, "y": 0, "w": 2.5, "h": 2}],
            [{"id": "flight", "x": 0, "y": -1, "w": 2, "h": 2}],
            [{"id": "flight", "x": 0, "y": 0, "w": 2, "h": 0}],
            "flight",
        ]
        for grid in invalid_grids:
            with self.subTest(grid=grid), self.assertRaises(ValueError):
                validate_grid(grid)


class GridLayoutApiTests(unittest.IsolatedAsyncioTestCase):
    async def test_grid_api_saves_and_loads(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.grid_path = Path(directory) / "dashboard-grid.json"
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                response = await client.get("/api/grid")
                self.assertEqual(await response.json(), {"grid": None})

                grid = [{"id": "fuel", "x": 3, "y": 2, "w": 3, "h": 6}]
                response = await client.post("/api/grid", json={"grid": grid})
                self.assertEqual(response.status, 200)
                response = await client.get("/api/grid")
                self.assertEqual(await response.json(), {"grid": grid})

                response = await client.post("/api/grid", json={"grid": [{"id": "fuel", "x": 11, "y": 0, "w": 3, "h": 6}]})
                self.assertEqual(response.status, 400)
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
