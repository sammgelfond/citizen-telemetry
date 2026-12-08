import copy
import json
import tempfile
import unittest
from pathlib import Path

from hud_layouts import (
    DEFAULT_HUD,
    MAX_HUDS,
    default_huds,
    load_huds,
    save_huds,
    set_places,
    set_shown,
    validate_huds,
)


def hud(**changes):
    data = copy.deepcopy(DEFAULT_HUD)
    data.update(changes)
    return data


class HudFileTests(unittest.TestCase):
    def test_default_is_one_hidden_hud_of_displays(self) -> None:
        huds = default_huds()["huds"]
        self.assertEqual(len(huds), 1)
        self.assertFalse(huds[0]["shown"])
        self.assertTrue(all(button["type"] == "display" for button in huds[0]["buttons"]))
        # Values the game sends today (LIVE has no shields or quantum state).
        fields = [button["state"]["field"] for button in huds[0]["buttons"]]
        self.assertTrue(all(field.startswith("vehicle.state.flight.instruments.") for field in fields), fields)

    def test_missing_or_broken_file_gives_the_default(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "huds.json"
            self.assertEqual(load_huds(path), default_huds())
            path.write_text("{", encoding="utf-8")
            self.assertEqual(load_huds(path), default_huds())
            path.write_text(json.dumps({"huds": [hud(width=5)]}), encoding="utf-8")
            self.assertEqual(load_huds(path), default_huds())

    def test_saved_and_read_back(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "huds.json"
            saved = save_huds(path, {"huds": [hud(shown=True, background="none", opacity=60, x=-1900, y=40)]})
            self.assertEqual(load_huds(path), saved)
            self.assertEqual(saved["huds"][0]["x"], -1900)  # a screen left of the main one

    def test_only_widgets_that_show(self) -> None:
        button = {"id": "gear", "type": "button", "label": "GEAR", "key": None, "pos": {"page": 0, "x": 0, "y": 0, "w": 4, "h": 4}}
        with self.assertRaises(ValueError):
            validate_huds({"huds": [hud(buttons=[button])]})

    def test_cards_keep_no_zones(self) -> None:
        card = {
            "id": "c", "type": "card", "card": "flight-settings", "label": "FLIGHT", "key": None,
            "actions": [{"id": "cruise", "label": "CRUISE", "key": None, "press": "tap", "holdMs": 500}],
            "pos": {"page": 0, "x": 0, "y": 0, "w": 48, "h": 27},
        }
        cleaned = validate_huds({"huds": [hud(buttons=[card])]})
        self.assertEqual(cleaned["huds"][0]["buttons"][0]["actions"], [])

    def test_every_widget_has_a_place_on_one_page(self) -> None:
        unplaced = {**DEFAULT_HUD["buttons"][0], "pos": None}
        second_page = {**DEFAULT_HUD["buttons"][0], "pos": {"page": 1, "x": 0, "y": 0, "w": 4, "h": 4}}
        for button in (unplaced, second_page):
            with self.assertRaises(ValueError):
                validate_huds({"huds": [hud(buttons=[button])]})

    def test_window_settings_are_checked(self) -> None:
        for changes in ({"width": 10}, {"height": 99999}, {"background": "blur"}, {"opacity": 5}, {"shown": "yes"}, {"x": 1.5}):
            with self.assertRaises(ValueError, msg=changes):
                validate_huds({"huds": [hud(**changes)]})

    def test_ids_are_unique_and_count_is_limited(self) -> None:
        with self.assertRaises(ValueError):
            validate_huds({"huds": [hud(), hud()]})  # same HUD id
        other = hud(id="hud-other")
        with self.assertRaises(ValueError):
            validate_huds({"huds": [hud(), other]})  # same widget ids
        many = [hud(id=f"hud-{n}", buttons=[]) for n in range(MAX_HUDS + 1)]
        with self.assertRaises(ValueError):
            validate_huds({"huds": many})

    def test_shown_and_places(self) -> None:
        data = default_huds()
        shown = set_shown(data, "hud-flight", True)
        self.assertTrue(shown["huds"][0]["shown"])
        self.assertFalse(data["huds"][0]["shown"])  # a copy
        with self.assertRaises(LookupError):
            set_shown(data, "nope", True)
        moved = set_places(shown, {"hud-flight": (100, 20), "gone": (1, 1)})
        self.assertEqual((moved["huds"][0]["x"], moved["huds"][0]["y"]), (100, 20))


if __name__ == "__main__":
    unittest.main()
