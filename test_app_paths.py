import sys
import unittest
from pathlib import Path
from unittest import mock

import app_paths


class AppPathsTests(unittest.TestCase):
    def test_from_the_sources_everything_is_the_project_folder(self) -> None:
        with mock.patch.object(sys, "frozen", False, create=True):
            self.assertFalse(app_paths.is_packaged())
            self.assertEqual(app_paths.resource_dir(), app_paths.SOURCE_DIR)
            self.assertEqual(app_paths.data_dir(), app_paths.SOURCE_DIR)
        self.assertTrue((app_paths.SOURCE_DIR / "web_app.py").is_file())

    def test_packaged_reads_the_bundle_and_writes_beside_the_exe(self) -> None:
        exe = Path("C:/Games/CitizenTelemetry/CitizenTelemetry.exe")
        bundle = "C:/Games/CitizenTelemetry/_internal"
        with (
            mock.patch.object(sys, "frozen", True, create=True),
            mock.patch.object(sys, "_MEIPASS", bundle, create=True),
            mock.patch.object(sys, "executable", str(exe)),
        ):
            self.assertTrue(app_paths.is_packaged())
            self.assertEqual(app_paths.resource_dir(), Path(bundle))
            self.assertEqual(app_paths.data_dir(), exe.resolve().parent)


if __name__ == "__main__":
    unittest.main()
