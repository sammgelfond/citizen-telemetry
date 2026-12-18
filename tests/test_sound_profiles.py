import json
import tempfile
import unittest
from pathlib import Path

from sound_profiles import PROFILE_FORMAT, PROFILE_VERSION, SoundProfileStore


class SoundProfileStoreTests(unittest.TestCase):
    def test_named_profiles_are_saved_listed_loaded_and_updated(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            store = SoundProfileStore(Path(directory))
            profile = {
                "format": PROFILE_FORMAT,
                "version": PROFILE_VERSION,
                "name": "  Flight alerts  ",
                "alerts": [
                    {
                        "id": "low-altitude",
                        "audio": {"type": "audio/wav", "base64": "c291bmQ="},
                        "volume": 45,
                    }
                ],
            }

            saved = store.save_profile(profile)

            self.assertEqual(saved["name"], "Flight alerts")
            self.assertEqual(store.list_profiles(), [saved])
            self.assertEqual(store.load_profile(saved["id"])["alerts"], profile["alerts"])

            updated_profile = {**profile, "name": "Landing alerts"}
            updated = store.save_profile(updated_profile, saved["id"])

            self.assertEqual(updated["id"], saved["id"])
            self.assertEqual(store.list_profiles(), [updated])
            self.assertEqual(store.load_profile(updated["id"])["name"], "Landing alerts")

    def test_invalid_profiles_and_path_like_identifiers_are_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            store = SoundProfileStore(Path(directory))

            with self.assertRaises(ValueError):
                store.save_profile({"format": PROFILE_FORMAT, "version": PROFILE_VERSION, "name": "", "alerts": []})
            with self.assertRaises(ValueError):
                store.load_profile("../outside")

    def test_existing_exported_profiles_can_be_copied_into_the_saves_folder(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            store = SoundProfileStore(Path(directory))
            profile = {
                "format": PROFILE_FORMAT,
                "version": PROFILE_VERSION,
                "name": "Older export",
                "alerts": [],
            }
            legacy_path = Path(directory) / "older-export.sound-profile.json"
            legacy_path.write_text(json.dumps(profile), encoding="utf-8")

            self.assertEqual(
                store.list_profiles(),
                [{"id": "older-export.sound-profile", "name": "Older export"}],
            )
            self.assertEqual(store.load_profile("older-export.sound-profile"), profile)


if __name__ == "__main__":
    unittest.main()
