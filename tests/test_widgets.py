"""Cockpit widgets: types, display settings and page positions (all optional, added to format 1)."""

import copy
import json
import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from controls import DEFAULT_CONTROLS, MAX_PAGES, PAGE_COLUMNS, PAGE_ROWS, save_controls, validate_controls
from ship_profiles import get_profile, load_profiles, save_profile
from remote_access import RemoteAccess
from test_controls import FakeBackend, fake_sender
from web_app import TelemetryWebApp

KEY = {"code": "KeyN", "label": "N", "ctrl": False, "shift": False, "alt": False}


def widget(**fields) -> dict:
    base = {"id": "w", "label": "W", "key": KEY, "press": "tap", "holdMs": 500, "state": {"field": None, "activeValue": None}}
    return {**base, **fields}


def shields_display(**fields) -> dict:
    return widget(**{
        "id": "shields-level",
        "type": "display",
        "label": "SHIELDS",
        "key": None,
        "state": {"field": "vehicle.state.shields.level", "activeValue": None},
        "display": {"style": "bar", "min": 0, "max": 1, "unit": "%"},
        **fields,
    })


def controls_with(*widgets, grid: str | None = None) -> dict:
    panel = {"id": "main", "title": "MAIN", "buttons": list(widgets)}
    if grid is not None:
        panel["grid"] = grid
    return {"panels": [panel]}


def at(x, y, w=1, h=1, page=0) -> dict:
    return {"page": page, "x": x, "y": y, "w": w, "h": h}


class WidgetValidationTests(unittest.TestCase):
    def test_files_without_the_new_fields_still_load_and_get_defaults(self) -> None:
        old = {"version": 1, "panels": [{"id": "landing", "title": "LANDING", "buttons": [
            {"id": "gear", "label": "GEAR", "key": KEY, "press": "tap", "holdMs": 500, "steps": [],
             "state": {"field": "vehicle.state.flight.state.gear", "activeValue": None}}]}]}
        button = validate_controls(old)["panels"][0]["buttons"][0]
        self.assertEqual((button["type"], button["pos"], button["display"]["style"]), ("button", None, "number"))
        self.assertEqual(button["style"], {"accent": None, "backlight": None, "textSize": "normal", "shape": "rounded"})
        self.assertEqual(validate_controls(old)["panels"][0]["grid"], "8x5")
        self.assertEqual(validate_controls(old)["panels"][0]["theme"], "standard")
        self.assertEqual(button["key"], KEY)
        # Validating again changes nothing: the client compares saved and edited copies as JSON.
        once = validate_controls(old)
        self.assertEqual(validate_controls(once), once)
        self.assertEqual(validate_controls(DEFAULT_CONTROLS), validate_controls(validate_controls(DEFAULT_CONTROLS)))

    def test_widget_types_and_positions(self) -> None:
        cleaned = validate_controls(controls_with(
            widget(id="lights", type="toggle", pos={"x": 0, "y": 0, "w": 2, "h": 1}),
            widget(id="eject", type="guarded", press="hold", pos={"x": 2, "y": 0, "w": 2, "h": 2}),
            shields_display(pos={"x": 0, "y": 1, "w": 2, "h": 1}),
        ))
        types = [button["type"] for button in cleaned["panels"][0]["buttons"]]
        self.assertEqual(types, ["toggle", "guarded", "display"])
        self.assertEqual(cleaned["panels"][0]["buttons"][2]["display"], {
            "style": "bar", "min": 0, "max": 1, "unit": "%", "thresholds": [], "status": False, "segments": None})

    def test_invalid_widgets_are_rejected(self) -> None:
        corner = {"x": PAGE_COLUMNS - 1, "y": PAGE_ROWS - 1, "w": 1, "h": 1}
        bad = [
            [widget(type="lever")],
            [shields_display(key=KEY)],  # a display with a key
            [shields_display(press="hold")],
            [shields_display(state={"field": None, "activeValue": None})],  # shows nothing
            [shields_display(display={"style": "radar"})],
            [shields_display(display={"style": "bar", "min": 5, "max": 1})],
            [shields_display(display={"style": "bar", "min": "0"})],
            [shields_display(display={"style": "bar", "unit": "much too long"})],
            [widget(pos={**corner, "w": 2})],  # past the right edge
            [widget(pos={**corner, "h": 2})],  # past the bottom
            [widget(pos={"x": -1, "y": 0, "w": 1, "h": 1})],
            [widget(pos={"x": 0, "y": 0, "w": 1.5, "h": 1})],
            [widget(id="a", pos={"x": 0, "y": 0, "w": 2, "h": 2}), widget(id="b", pos={"x": 1, "y": 1, "w": 2, "h": 2})],
            [widget(pos=at(0, 0, page=MAX_PAGES))],
            [widget(pos=at(0, 0, page=-1))],
            [widget(pos=at(PAGE_COLUMNS, 0))],  # only fits a fine grid
            [widget(style={"accent": "red"})],
            [widget(style={"backlight": "#12345"})],
            [widget(style={"textSize": "giant"})],
            [widget(style={"shape": "star"})],
            [widget(style="bold")],
        ]
        for widgets in bad:
            with self.subTest(widgets=widgets), self.assertRaises(ValueError):
                validate_controls(controls_with(*widgets))
        with self.assertRaises(ValueError):
            validate_controls(controls_with(widget(), grid="4x4"))
        with self.assertRaises(ValueError):
            validate_controls({"panels": [{"id": "p", "title": "P", "theme": "neon", "buttons": []}]})

    def test_pages_grids_and_styles(self) -> None:
        cleaned = validate_controls(controls_with(
            # Same cells, different pages: no overlap.
            widget(id="a", pos=at(0, 0, 4, 5, page=0)),
            widget(id="b", pos=at(0, 0, 4, 5, page=1)),
            # A fine grid reaches further.
            widget(id="c", pos=at(15, 9, page=2), style={"accent": "#D3B77F", "textSize": "large", "shape": "round", "icon": "later"}),
            grid="16x10",
        ))
        panel = cleaned["panels"][0]
        self.assertEqual(panel["grid"], "16x10")
        self.assertEqual([button["pos"]["page"] for button in panel["buttons"]], [0, 1, 2])
        # Colours are stored in lower case; unknown keys from a newer version are dropped.
        self.assertEqual(panel["buttons"][2]["style"], {"accent": "#d3b77f", "backlight": None, "textSize": "large", "shape": "round"})
        self.assertEqual(validate_controls(cleaned), cleaned)
        # A position saved before pages existed lands on the first page.
        legacy = validate_controls(controls_with(widget(pos={"x": 1, "y": 1, "w": 2, "h": 2})))
        self.assertEqual(legacy["panels"][0]["buttons"][0]["pos"], at(1, 1, 2, 2))

    def test_ship_profiles_keep_every_new_field(self) -> None:
        data = controls_with(
            widget(id="a", type="toggle", pos=at(3, 2, 2, 2, page=1), style={"backlight": "#73c9a4", "shape": "square"}),
            shields_display(pos=at(0, 0, 4, 2)),
            grid="16x10",
        )
        data["panels"][0]["theme"] = "military"
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "controls.json"
            save_profile(path, validate_controls, DEFAULT_CONTROLS, "drak_marauder", data)
            stored = get_profile(load_profiles(path, validate_controls, DEFAULT_CONTROLS), "drak_marauder")
        self.assertEqual(stored, validate_controls(data))
        self.assertEqual((stored["panels"][0]["grid"], stored["panels"][0]["theme"]), ("16x10", "military"))


class DisplayNeverPressesTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        base = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.controls_path = base / "controls.json"
        self.app.grid_path = base / "grid.json"
        self.app.remote = RemoteAccess(base / "phone.json")
        self.app.remote.set_enabled(True)
        self.app.remote_client_allowed = lambda address: address == "127.0.0.1"
        self.app.remote_hosts = {"127.0.0.1"}
        self.backend = FakeBackend()
        self.app.key_sender = fake_sender(self.backend)
        save_controls(self.app.controls_path, controls_with(widget(id="gear"), shields_display()))
        self.pc = TestClient(TestServer(self.app._create_http_app()))
        self.phone = TestClient(TestServer(self.app._create_remote_app()))
        await self.pc.start_server()
        await self.phone.start_server()

    async def asyncTearDown(self) -> None:
        await self.pc.close()
        await self.phone.close()
        self.directory.cleanup()

    async def test_a_display_is_refused_from_the_pc_and_the_phone(self) -> None:
        response = await self.pc.post("/api/controls/press", json={"buttonId": "shields-level"})
        self.assertEqual(response.status, 400)
        code = (await (await self.pc.post("/api/remote/code", json={})).json())["pairing"]["code"]
        self.assertEqual((await self.phone.post("/api/remote/pair", json={"code": code})).status, 200)
        response = await self.phone.post("/api/controls/press", json={"buttonId": "shields-level"})
        self.assertEqual(response.status, 400)
        self.assertEqual(self.backend.events, [])
        # The button next to it still works.
        self.assertEqual((await self.pc.post("/api/controls/press", json={"buttonId": "gear"})).status, 200)

    async def test_saved_widgets_come_back_unchanged(self) -> None:
        sent = copy.deepcopy(controls_with(
            widget(id="lights", type="toggle", pos={"x": 0, "y": 0, "w": 2, "h": 1}),
            shields_display(pos={"x": 2, "y": 0, "w": 3, "h": 1}),
        ))
        response = await self.pc.post("/api/controls", json={"controls": sent})
        self.assertEqual(response.status, 200)
        saved = (await (await self.pc.get("/api/controls")).json())["controls"]
        self.assertEqual(saved, validate_controls(sent))
        self.assertEqual(json.loads(json.dumps(saved)), saved)


if __name__ == "__main__":
    unittest.main()
