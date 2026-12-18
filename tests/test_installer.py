"""tools/installer.iss: what the installer must keep for updates and uninstalls to work."""

from __future__ import annotations

import re
import unittest
from pathlib import Path

import app_updates

ISS = (Path(__file__).resolve().parent.parent / "tools" / "installer.iss").read_text(encoding="utf-8")


def setting(name: str) -> str:
    match = re.search(rf"^{name}=(.*)$", ISS, re.MULTILINE)
    assert match, name
    return match.group(1).strip()


class InstallerTests(unittest.TestCase):
    def test_installed_copies_stay_writable_so_updates_work(self) -> None:
        # Per user, in %LOCALAPPDATA%\Programs: INSTALL & RESTART swaps files there without admin.
        self.assertEqual(setting("PrivilegesRequired"), "lowest")
        self.assertEqual(setting("DefaultDirName"), r"{userpf}\CitizenTelemetry")

    def test_windows_finds_earlier_installs_by_the_same_id(self) -> None:
        self.assertEqual(setting("AppId"), "{{D330B506-BEE6-4E2E-A0C4-6A331EB1B499}")
        # The app updates that entry's version: same id, as Inno Setup names the key.
        self.assertTrue(app_updates.UNINSTALL_KEY.endswith(setting("AppId")[1:] + "_is1"))

    def test_the_setup_never_takes_the_name_updates_download(self) -> None:
        name = setting("OutputBaseFilename").replace("{#AppVersion}", "1.2.3") + ".exe"
        self.assertEqual(name, "CitizenTelemetry-1.2.3-setup.exe")
        self.assertNotEqual(name, app_updates.windows_asset_name("1.2.3"))

    def test_uninstall_keeps_the_players_files(self) -> None:
        removed = re.findall(r'^Type: \w+; Name: "\{app\}\\([^"]+)"', ISS.split("[UninstallDelete]")[1], re.MULTILINE)
        self.assertIn("_internal", removed)
        self.assertIn("_update", removed)
        self.assertFalse([name for name in removed if name.startswith("config")])


class FakeRegistry:
    """Just enough of winreg for one key; never the real registry."""

    HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, REG_SZ = 1, 2, 4, 1

    def __init__(self, values: dict[str, str] | None) -> None:
        self.values = values

    def OpenKey(self, root, path, reserved, access):  # noqa: N802 - winreg's names
        if self.values is None or path != app_updates.UNINSTALL_KEY:
            raise FileNotFoundError(path)
        return self

    def __enter__(self):
        return self

    def __exit__(self, *exc) -> None:
        return None

    def QueryValueEx(self, key, name):  # noqa: N802
        if name not in self.values:
            raise FileNotFoundError(name)
        return self.values[name], self.REG_SZ

    def SetValueEx(self, key, name, reserved, kind, value):  # noqa: N802
        self.values[name] = value


class SettingsAppsVersionTests(unittest.TestCase):
    APP = Path(r"C:\Users\Someone\AppData\Local\Programs\CitizenTelemetry")

    def test_an_installed_copy_shows_its_version_after_an_update(self) -> None:
        registry = FakeRegistry({"InstallLocation": str(self.APP) + "\\", "DisplayVersion": "1.0.0-rc.3"})
        self.assertTrue(app_updates.sync_uninstall_entry(self.APP, "1.0.0", registry))
        self.assertEqual(registry.values["DisplayVersion"], "1.0.0")
        self.assertFalse(app_updates.sync_uninstall_entry(self.APP, "1.0.0", registry))  # already right

    def test_a_zip_copy_or_no_install_changes_nothing(self) -> None:
        registry = FakeRegistry({"InstallLocation": str(self.APP), "DisplayVersion": "1.0.0-rc.3"})
        self.assertFalse(app_updates.sync_uninstall_entry(Path(r"D:\Games\CitizenTelemetry"), "1.0.0", registry))
        self.assertEqual(registry.values["DisplayVersion"], "1.0.0-rc.3")
        self.assertFalse(app_updates.sync_uninstall_entry(self.APP, "1.0.0", FakeRegistry(None)))


if __name__ == "__main__":
    unittest.main()
