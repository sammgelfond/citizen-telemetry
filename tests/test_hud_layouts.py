import copy
import json
import re
import tempfile
import unittest
from pathlib import Path

from cockpit_images import CockpitImages
from controls import MAX_TEXT_LENGTH
from hud_layouts import (
    DEFAULT_HUD,
    HUD_PACK_FORMAT,
    MAX_HUD_SIZE,
    MAX_HUDS,
    MIN_HUD_SIZE,
    MIN_OPACITY,
    add_hud,
    default_huds,
    export_hud,
    import_hud,
    keep_places,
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


    def test_a_saved_list_keeps_the_spots_it_has_here(self) -> None:
        current = set_places(default_huds(), {"hud-flight": (700, 12)})
        incoming = {"huds": [hud(x=None, y=None), hud(id="hud-new", buttons=[], x=5, y=5)]}
        kept = validate_huds(keep_places(current, incoming))
        self.assertEqual((kept["huds"][0]["x"], kept["huds"][0]["y"]), (700, 12))
        self.assertEqual((kept["huds"][1]["x"], kept["huds"][1]["y"]), (5, 5))
        self.assertEqual(keep_places(current, "junk"), "junk")

    def test_at_most_eight(self) -> None:
        data = validate_huds({"huds": [hud(id=f"hud-{n}", buttons=[]) for n in range(MAX_HUDS)]})
        with self.assertRaises(ValueError):
            add_hud(data, hud(id="hud-more", buttons=[]))


class HudPackTests(unittest.TestCase):
    def test_export_then_import_gives_a_new_hidden_hud(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            images = CockpitImages(Path(directory) / "images")
            moved = hud(shown=True, x=40, y=50)
            path = export_hud(moved, images, Path(directory))
            pack = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(pack["format"], HUD_PACK_FORMAT)
            self.assertEqual((pack["hud"]["shown"], pack["hud"]["x"]), (False, None))  # this PC's own
            imported = import_hud(pack, images)
            self.assertNotEqual(imported["id"], DEFAULT_HUD["id"])
            self.assertFalse({button["id"] for button in imported["buttons"]} & {button["id"] for button in DEFAULT_HUD["buttons"]})
            self.assertEqual([button["label"] for button in imported["buttons"]], [button["label"] for button in DEFAULT_HUD["buttons"]])
            self.assertFalse(imported["shown"])

    def test_bad_files_are_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            images = CockpitImages(Path(directory) / "images")
            with self.assertRaises(ValueError):
                export_hud(hud(buttons=[]), images, Path(directory))  # empty
            for pack in (
                {"format": "citizen-telemetry-cockpit-panel", "version": 1},
                {"format": HUD_PACK_FORMAT, "version": 2, "hud": DEFAULT_HUD},
                {"format": HUD_PACK_FORMAT, "version": 1, "hud": hud(width=1)},
                {"format": HUD_PACK_FORMAT, "version": 1, "hud": hud(buttons=[])},
            ):
                with self.assertRaises(ValueError, msg=pack.get("format")):
                    import_hud(pack, images)


class HudShowConditionTests(unittest.TestCase):
    def test_old_huds_show_always(self) -> None:
        self.assertEqual(validate_huds({"huds": [hud()]})["huds"][0]["show"], {"when": "always", "field": None, "equals": None})

    def test_conditions_are_checked_and_cleaned(self) -> None:
        def show(rule):
            return validate_huds({"huds": [hud(show=rule)]})["huds"][0]["show"]

        self.assertEqual(show({"when": "foot", "field": "x", "equals": "y"}), {"when": "foot", "field": None, "equals": None})
        self.assertEqual(show({"when": "value", "field": " vehicle.state.flight.state.gear ", "equals": ""}),
                         {"when": "value", "field": "vehicle.state.flight.state.gear", "equals": None})
        self.assertEqual(show({"when": "value", "field": "actor.state.locomotion", "equals": "ACTOR_LOCOMOTION_STATE_EVA"})["equals"],
                         "ACTOR_LOCOMOTION_STATE_EVA")
        for rule in ({"when": "sometimes"}, {"when": "value"}, {"when": "value", "field": ""}, {"when": "value", "field": "a", "equals": 3}, "always"):
            with self.assertRaises(ValueError, msg=rule):
                show(rule)


class HudLimitsMatchTheEditorTests(unittest.TestCase):
    """The HUD editor (huds.ts) keeps sizes, opacity and names within what the server accepts."""

    def test_same_limits_as_huds_ts(self) -> None:
        text = (Path(__file__).parent.parent / "web" / "src" / "huds.ts").read_text(encoding="utf-8")

        def number(pattern: str) -> int:
            found = re.search(pattern, text)
            self.assertIsNotNone(found, pattern)
            assert found is not None
            return int(found.group(1))

        self.assertEqual(number(r"MIN_HUD_SIZE = \{ width: (\d+)"), MIN_HUD_SIZE[0])
        self.assertEqual(number(r"MIN_HUD_SIZE = \{ width: \d+, height: (\d+)"), MIN_HUD_SIZE[1])
        self.assertEqual(number(r"MAX_HUD_SIZE = \{ width: (\d+)"), MAX_HUD_SIZE[0])
        self.assertEqual(number(r"MAX_HUD_SIZE = \{ width: \d+, height: (\d+)"), MAX_HUD_SIZE[1])
        self.assertEqual(number(r"MIN_OPACITY = (\d+)"), MIN_OPACITY)
        self.assertEqual(number(r"MAX_HUDS = (\d+)"), MAX_HUDS)
        self.assertEqual(number(r"MAX_NAME = (\d+)"), MAX_TEXT_LENGTH)


if __name__ == "__main__":
    unittest.main()
