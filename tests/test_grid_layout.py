import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from grid_layout import (
    FOOT_CARDS,
    allowed_cards,
    load_auto_switch,
    load_grid_layout,
    save_auto_switch,
    save_grid_layout,
    validate_grid,
)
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


    def test_the_foot_view_only_takes_foot_cards(self) -> None:
        foot = allowed_cards("foot")
        self.assertEqual(foot, frozenset(FOOT_CARDS))
        self.assertEqual(validate_grid([{"id": "vitals", "x": 0, "y": 0, "w": 6, "h": 12}], foot)[0]["id"], "vitals")
        with self.assertRaises(ValueError):
            validate_grid([{"id": "shields", "x": 0, "y": 0, "w": 3, "h": 6}], foot)
        self.assertIn("shields", allowed_cards("ship"))
        status = [{"id": "foot_status", "x": 0, "y": 0, "w": 6, "h": 9}]
        self.assertEqual(validate_grid(status, foot), status)
        self.assertEqual(validate_grid(status, allowed_cards("ship")), status)

    def test_auto_switch_is_on_until_turned_off(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dashboard-views.json"
            self.assertTrue(load_auto_switch(path))
            save_auto_switch(path, False)
            self.assertFalse(load_auto_switch(path))
            path.write_text("not json", encoding="utf-8")
            self.assertTrue(load_auto_switch(path))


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


    async def test_foot_view_has_its_own_grid_and_auto_setting(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.grid_path = Path(directory) / "dashboard-grid.json"
            app.foot_grid_path = Path(directory) / "dashboard-grid-foot.json"
            app.dashboard_views_path = Path(directory) / "dashboard-views.json"
            app.dashboard_auto_switch = load_auto_switch(app.dashboard_views_path)  # not the player's choice
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                foot = [{"id": "vitals", "x": 0, "y": 0, "w": 6, "h": 12}]
                response = await client.post("/api/grid?view=foot", json={"grid": foot})
                self.assertEqual(response.status, 200)
                self.assertEqual(await (await client.get("/api/grid?view=foot")).json(), {"grid": foot})
                self.assertEqual(await (await client.get("/api/grid")).json(), {"grid": None})  # SHIP untouched
                self.assertFalse(app.grid_path.exists())

                response = await client.post("/api/grid?view=foot", json={"grid": [{"id": "shields", "x": 0, "y": 0, "w": 3, "h": 6}]})
                self.assertEqual(response.status, 400)
                self.assertEqual((await client.get("/api/grid?view=space")).status, 400)

                self.assertTrue(app._state()["dashboardAutoSwitch"])
                response = await client.post("/api/dashboard-views", json={"autoSwitch": False})
                self.assertEqual(response.status, 200)
                self.assertFalse(app._state()["dashboardAutoSwitch"])
                self.assertFalse(load_auto_switch(app.dashboard_views_path))
                self.assertEqual((await client.post("/api/dashboard-views", json={"autoSwitch": "no"})).status, 400)
            finally:
                await client.close()

    async def test_cockpit_auto_is_its_own_setting_on_by_default(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            app = TelemetryWebApp()
            app.dashboard_views_path = Path(directory) / "dashboard-views.json"
            app.dashboard_auto_switch = load_auto_switch(app.dashboard_views_path)
            app.cockpit_auto_path = Path(directory) / "cockpit-auto.json"
            app.cockpit_auto_switch = load_auto_switch(app.cockpit_auto_path)  # not the player's choice
            client = TestClient(TestServer(app._create_http_app()))
            await client.start_server()
            try:
                self.assertTrue(app._state()["cockpitAutoSwitch"])
                response = await client.post("/api/cockpit-auto", json={"autoSwitch": False})
                self.assertEqual(response.status, 200)
                self.assertFalse(app._state()["cockpitAutoSwitch"])
                self.assertTrue(app._state()["dashboardAutoSwitch"])  # the DASHBOARD keeps its own
                self.assertFalse(load_auto_switch(app.cockpit_auto_path))
                self.assertFalse(app.dashboard_views_path.exists())
                self.assertEqual((await client.post("/api/cockpit-auto", json={"autoSwitch": 0})).status, 400)
            finally:
                await client.close()


if __name__ == "__main__":
    unittest.main()
