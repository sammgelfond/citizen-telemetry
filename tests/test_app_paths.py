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
        self.assertTrue((app_paths.SOURCE_DIR / "app" / "web_app.py").is_file())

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

    @unittest.skipUnless(sys.platform == "win32", "NTFS streams are a Windows thing")
    def test_unblock_drops_the_download_mark_from_libraries_only(self) -> None:
        import tempfile

        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "pythonnet" / "runtime").mkdir(parents=True)
            marked = root / "pythonnet" / "runtime" / "Python.Runtime.dll"
            clean = root / "clean.dll"
            page = root / "index.html"
            for path in (marked, clean, page):
                path.write_bytes(b"x")
            for path in (marked, page):
                try:
                    Path(str(path) + app_paths.ZONE_STREAM).write_text("[ZoneTransfer]\nZoneId=3\n")
                except OSError:
                    self.skipTest("the temporary folder has no NTFS streams")

            self.assertEqual(app_paths.unblock_libraries(root), 1)
            self.assertFalse(Path(str(marked) + app_paths.ZONE_STREAM).exists())
            self.assertEqual(marked.read_bytes(), b"x")
            self.assertTrue(Path(str(page) + app_paths.ZONE_STREAM).exists())
            self.assertEqual(app_paths.unblock_libraries(root), 0)


if __name__ == "__main__":
    unittest.main()
