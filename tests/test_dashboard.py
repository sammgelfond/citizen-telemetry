import tempfile
import unittest
from pathlib import Path

from dashboard import (
    CARD_CATALOG,
    DEFAULT_CARD_LAYOUT,
    card_for_path,
    load_card_layout,
    save_card_layout,
)


class DashboardLayoutTests(unittest.TestCase):
    def test_missing_layout_uses_defaults_and_custom_layout_persists(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dashboard-layout.json"

            self.assertEqual(load_card_layout(path), list(DEFAULT_CARD_LAYOUT))

            layout = ["shields", "landing_gear", "flight"]
            save_card_layout(path, layout)

            self.assertEqual(load_card_layout(path), layout)

    def test_invalid_or_duplicate_cards_are_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "dashboard-layout.json"
            path.write_text('["shields", "missing"]', encoding="utf-8")

            with self.assertRaises(ValueError):
                load_card_layout(path)

            with self.assertRaises(ValueError):
                save_card_layout(path, ["shields", "shields"])

    def test_catalog_contains_addable_visual_cards_without_game_actions(self) -> None:
        self.assertIn("shields", CARD_CATALOG)
        self.assertIn("landing_gear", CARD_CATALOG)
        self.assertEqual(card_for_path("vehicle.state.shields.level"), "shields")
        self.assertEqual(card_for_path("vehicle.state.flight.state.gear"), "landing_gear")


if __name__ == "__main__":
    unittest.main()
