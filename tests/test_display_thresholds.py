"""Display colour thresholds, status names and segmented bars (later fields of a display)."""

import tempfile
import unittest
from pathlib import Path

from controls import DEFAULT_CONTROLS, MAX_SEGMENTS, MAX_THRESHOLD_LABEL, MAX_THRESHOLDS, MIN_SEGMENTS, validate_controls
from ship_profiles import get_profile, load_profiles, save_profile
from test_widgets import controls_with, shields_display

LEVEL = [
    {"from": 0, "color": "#ff5a4a", "label": "CRITICAL", "blink": True},
    {"from": 25, "color": "#ffb347", "label": "LOW", "blink": False},
    {"from": 50, "color": "#5dd39e", "label": "OK", "blink": False},
]


def bar(**display) -> dict:
    return shields_display(display={"style": "bar", "min": 0, "max": 1, "unit": "%", **display})


def cleaned_display(widget: dict) -> dict:
    return validate_controls(controls_with(widget))["panels"][0]["buttons"][0]["display"]


class ThresholdValidationTests(unittest.TestCase):
    def test_old_displays_get_no_thresholds(self) -> None:
        display = cleaned_display(shields_display())
        self.assertEqual((display["thresholds"], display["status"], display["segments"]), ([], False, None))

    def test_thresholds_status_and_segments_are_kept(self) -> None:
        display = cleaned_display(bar(thresholds=LEVEL, segments=12))
        self.assertEqual((display["thresholds"], display["segments"]), (LEVEL, 12))
        status = cleaned_display(bar(style="number", thresholds=[{**LEVEL[0], "label": "  LOW  "}], status=True))
        self.assertEqual((status["status"], status["thresholds"][0]["label"]), (True, "LOW"))
        # Validating again changes nothing (the client compares saved and edited copies).
        once = validate_controls(controls_with(bar(thresholds=LEVEL, segments=12)))
        self.assertEqual(validate_controls(once), once)

    def test_status_and_segments_only_belong_to_their_style(self) -> None:
        # Same clean-up as withDisplayKind in cockpit.ts: a gauge has neither.
        display = cleaned_display(bar(style="gauge", status=True, segments=8))
        self.assertEqual((display["status"], display["segments"]), (False, None))
        self.assertEqual(cleaned_display(bar(status=True))["status"], False)

    def test_invalid_thresholds_are_refused(self) -> None:
        bad = [
            bar(thresholds="red"),
            bar(thresholds=[LEVEL[0]] * 2),  # two start at the same value
            bar(thresholds=[{**LEVEL[0], "from": 10 * i} for i in range(MAX_THRESHOLDS + 1)]),
            bar(thresholds=[{**LEVEL[0], "from": None}]),
            bar(thresholds=[{**LEVEL[0], "from": "5"}]),
            bar(thresholds=[{**LEVEL[0], "color": "red"}]),
            bar(thresholds=[{**LEVEL[0], "color": "#ff0000;background:url(x)"}]),
            bar(thresholds=[{**LEVEL[0], "label": "X" * (MAX_THRESHOLD_LABEL + 1)}]),
            bar(thresholds=[{**LEVEL[0], "blink": "yes"}]),
            bar(thresholds=["#ff0000"]),
            bar(segments=MIN_SEGMENTS - 1),
            bar(segments=MAX_SEGMENTS + 1),
            bar(segments=4.5),
            bar(status="yes"),
        ]
        for widget in bad:
            with self.subTest(display=widget["display"]), self.assertRaises(ValueError):
                validate_controls(controls_with(widget))

    def test_thresholds_survive_a_ship_profile(self) -> None:
        data = controls_with(bar(thresholds=LEVEL, segments=12))
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "controls.json"
            save_profile(path, validate_controls, DEFAULT_CONTROLS, "drak_marauder", data)
            stored = get_profile(load_profiles(path, validate_controls, DEFAULT_CONTROLS), "drak_marauder")
        self.assertEqual(stored["panels"][0]["buttons"][0]["display"]["thresholds"], LEVEL)
        self.assertEqual(stored["panels"][0]["buttons"][0]["display"]["segments"], 12)


if __name__ == "__main__":
    unittest.main()
