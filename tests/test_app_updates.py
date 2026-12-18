import asyncio
import hashlib
import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import app_updates
from app_updates import (
    AppUpdates,
    apply_update,
    newest_release,
    parse_version,
    safe_members,
    unpack,
    windows_asset_name,
)

PREFIX = app_updates.DOWNLOAD_PREFIX


def build_zip(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return buffer.getvalue()


GOOD_ZIP = build_zip({
    "CitizenTelemetry/CitizenTelemetry.exe": b"new exe",
    "CitizenTelemetry/_internal/lib.dll": b"new lib",
    "CitizenTelemetry/README.md": b"new readme",
    "CitizenTelemetry/config/saves/": b"",
})


def release(tag: str, data: bytes | None = GOOD_ZIP, draft: bool = False, digest: str | None = None) -> dict:
    version = tag.removeprefix("v")
    assets = []
    if data is not None:
        assets.append({
            "name": windows_asset_name(version),
            "browser_download_url": f"{PREFIX}{tag}/{windows_asset_name(version)}",
            "size": len(data),
            "digest": digest or "sha256:" + hashlib.sha256(data).hexdigest(),
        })
    assets.append({"name": f"CitizenTelemetry-{version}.zip", "browser_download_url": f"{PREFIX}{tag}/src.zip", "size": 5, "digest": "sha256:" + "0" * 64})
    return {"tag_name": tag, "draft": draft, "html_url": f"https://github.com/x/y/releases/tag/{tag}", "assets": assets}


class VersionTests(unittest.TestCase):
    def test_versions_sort_by_numbers_then_release_above_prerelease(self) -> None:
        self.assertLess(parse_version("0.1.11-alpha"), parse_version("v0.1.12-alpha"))
        self.assertLess(parse_version("0.1.12-alpha"), parse_version("0.1.12"))
        self.assertLess(parse_version("0.1.9"), parse_version("0.1.10-alpha"))
        self.assertLess(parse_version("0.1.12-alpha"), parse_version("0.1.12-beta"))
        self.assertLess(parse_version("1.0.0-rc.9"), parse_version("1.0.0-rc.10"))
        self.assertLess(parse_version("1.0.0-beta"), parse_version("1.0.0-rc.1"))
        self.assertLess(parse_version("1.0.0-rc.2"), parse_version("1.0.0"))
        self.assertLess(parse_version("0.1.13-alpha"), parse_version("1.0.0-rc.1"))
        for bad in ("", "1.2", "v1.2.3.4", "latest", None, 3):
            self.assertIsNone(parse_version(bad))

    def test_newest_release_skips_drafts_older_ones_and_needs_the_windows_build(self) -> None:
        releases = [release("v0.1.11-alpha"), release("v0.1.13-alpha", draft=True), release("v0.1.12-alpha"), release("v0.1.10-alpha")]
        found = newest_release(releases, "0.1.11-alpha")
        self.assertEqual(found["version"], "0.1.12-alpha")
        self.assertEqual(found["asset"]["size"], len(GOOD_ZIP))
        self.assertIsNone(newest_release(releases, "0.1.12-alpha"))
        # A release with only the source zip: a link, nothing to install.
        self.assertIsNone(newest_release([release("v0.2.0-alpha", data=None)], "0.1.11-alpha")["asset"])

    def test_assets_need_a_github_download_url_and_a_sha256(self) -> None:
        bad_digest = release("v0.2.0", digest="md5:abc")
        self.assertIsNone(newest_release([bad_digest], "0.1.0")["asset"])
        elsewhere = release("v0.2.0")
        elsewhere["assets"][0]["browser_download_url"] = "https://example.com/CitizenTelemetry.zip"
        self.assertIsNone(newest_release([elsewhere], "0.1.0")["asset"])
        self.assertIsNone(newest_release("nope", "0.1.0"))


class ZipTests(unittest.TestCase):
    def test_paths_must_stay_inside_the_app_folder(self) -> None:
        for name in ("../evil.exe", "CitizenTelemetry/../../evil", "/abs/file", "C:/x", "Other/CitizenTelemetry.exe"):
            data = build_zip({"CitizenTelemetry/CitizenTelemetry.exe": b"x", name: b"y"})
            with zipfile.ZipFile(io.BytesIO(data)) as archive, self.assertRaises(ValueError, msg=name):
                safe_members(archive)
        with zipfile.ZipFile(io.BytesIO(build_zip({"CitizenTelemetry/README.md": b"x"}))) as archive:
            with self.assertRaises(ValueError):
                safe_members(archive)

    def test_unpack(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            zip_path = Path(directory, "u.zip")
            zip_path.write_bytes(GOOD_ZIP)
            folder = unpack(zip_path, Path(directory, "_update"))
            self.assertEqual((folder / "CitizenTelemetry.exe").read_bytes(), b"new exe")
            self.assertTrue((folder / "config" / "saves").is_dir())


def app_folder(root: Path) -> Path:
    target = root / "app"
    (target / "_internal").mkdir(parents=True)
    (target / "_internal" / "old.dll").write_bytes(b"old lib")
    (target / "CitizenTelemetry.exe").write_bytes(b"old exe")
    (target / "README.md").write_bytes(b"old readme")
    (target / "config" / "saves").mkdir(parents=True)
    (target / "config" / "saves" / "mine.json").write_text("{}")
    (target / "logs").mkdir()
    (target / "logs" / "telemetry.jsonl").write_text("x")
    (target / "notes.txt").write_text("the player's")
    return target


class ApplyTests(unittest.TestCase):
    def test_swap_replaces_the_app_and_keeps_the_players_files(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = app_folder(root)
            zip_path = root / "u.zip"
            zip_path.write_bytes(GOOD_ZIP)
            source = unpack(zip_path, target / "_update")
            apply_update(source, target)
            self.assertEqual((target / "CitizenTelemetry.exe").read_bytes(), b"new exe")
            self.assertEqual(sorted(p.name for p in (target / "_internal").iterdir()), ["lib.dll"])  # nothing stale
            self.assertEqual((target / "config" / "saves" / "mine.json").read_text(), "{}")
            self.assertEqual((target / "logs" / "telemetry.jsonl").read_text(), "x")
            self.assertEqual((target / "notes.txt").read_text(), "the player's")
            self.assertTrue((target / "_internal.old" / "old.dll").is_file())  # removed after the restart

            updates = AppUpdates(root / "updates.json", app_dir=target, packaged=True, version="0.1.12-alpha")
            (target / "_update" / "version.txt").write_text("0.1.12-alpha")
            updates.clean()
            self.assertFalse((target / "_internal.old").exists())
            self.assertFalse((target / "CitizenTelemetry.exe.old").exists())
            self.assertFalse((target / "_update").exists())

    def test_a_failed_copy_puts_the_old_files_back(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target = app_folder(root)
            zip_path = root / "u.zip"
            zip_path.write_bytes(GOOD_ZIP)
            source = unpack(zip_path, target / "_update")
            real_copy = app_updates.shutil.copy2

            def failing_copy(src, dst, *args, **kwargs):
                if Path(src).name == "README.md":
                    raise OSError("disk full")
                return real_copy(src, dst, *args, **kwargs)

            with mock.patch.object(app_updates.shutil, "copy2", failing_copy), self.assertRaises(OSError):
                apply_update(source, target, attempts=1)
            self.assertEqual((target / "CitizenTelemetry.exe").read_bytes(), b"old exe")
            self.assertEqual((target / "_internal" / "old.dll").read_bytes(), b"old lib")
            self.assertEqual((target / "README.md").read_bytes(), b"old readme")
            self.assertEqual(list(target.glob("*.old")), [])


class CheckTests(unittest.TestCase):
    def make(self, root: Path, releases: list, data: bytes = GOOD_ZIP, packaged: bool = True) -> tuple[AppUpdates, list]:
        downloads = []

        async def fetch_json(url):
            return releases

        async def download(url, path, max_bytes):
            downloads.append(url)
            path.write_bytes(data)

        target = root / "app"
        target.mkdir(exist_ok=True)
        updates = AppUpdates(root / "updates.json", app_dir=target, packaged=packaged, version="0.1.11-alpha",
                             fetch_json=fetch_json, download=download)
        return updates, downloads

    def test_a_new_build_is_downloaded_checked_and_ready_to_install(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            updates, downloads = self.make(Path(directory), [release("v0.1.12-alpha")])
            changes = []
            updates.on_change = lambda: changes.append(updates.status)
            asyncio.run(updates.check())
            self.assertEqual(updates.status, "ready")
            self.assertEqual(changes, ["checking", "downloading", "ready"])
            self.assertEqual(len(downloads), 1)
            self.assertTrue((updates.staging / "CitizenTelemetry" / "CitizenTelemetry.exe").is_file())
            self.assertFalse((updates.staging / "download.zip").exists())
            asyncio.run(updates.check())  # already there: no second download
            self.assertEqual(len(downloads), 1)

            launched = []
            updates.start_install(pid=1234, launch=launched.append)
            exe = str(updates.staging / "CitizenTelemetry" / "CitizenTelemetry.exe")
            self.assertEqual(launched, [[exe, "--apply-update", "1234", str(updates.app_dir)]])

    def test_a_file_that_does_not_match_its_sha256_is_refused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            updates, _ = self.make(Path(directory), [release("v0.1.12-alpha")], data=GOOD_ZIP[:-1] + b"!")
            asyncio.run(updates.check())
            self.assertEqual(updates.status, "available")  # the link stays
            self.assertIn("SHA-256", updates.error)
            with self.assertRaises(RuntimeError):
                updates.start_install(launch=lambda command: None)

    def test_from_the_sources_only_a_link(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            updates, downloads = self.make(Path(directory), [release("v0.1.12-alpha")], packaged=False)
            asyncio.run(updates.check())
            self.assertEqual((updates.status, updates.latest, downloads), ("available", "0.1.12-alpha", []))
            with self.assertRaises(RuntimeError):
                updates.start_install(launch=lambda command: None)

    def test_up_to_date_offline_and_switched_off(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            updates, _ = self.make(root, [release("v0.1.11-alpha")])
            asyncio.run(updates.check())
            self.assertEqual(updates.status, "up-to-date")

            async def offline(url):
                raise OSError("no network")

            updates.fetch_json = offline
            asyncio.run(updates.check())
            self.assertEqual(updates.status, "error")

            updates.set_enabled(False)
            self.assertEqual(updates.status, "idle")
            asyncio.run(updates.check())  # off: nothing asked
            self.assertEqual(updates.status, "idle")
            self.assertFalse(AppUpdates(root / "updates.json", app_dir=root, packaged=True, version="1.0.0").enabled)


if __name__ == "__main__":
    unittest.main()


class UpdatesApiTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        from aiohttp.test_utils import TestClient, TestServer

        from web_app import TelemetryWebApp

        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.app = TelemetryWebApp()

        async def fetch_json(url):
            return [release("v0.1.12-alpha")]

        async def download(url, path, max_bytes):
            path.write_bytes(GOOD_ZIP)

        (root / "app").mkdir()
        self.app.updates = AppUpdates(root / "updates.json", app_dir=root / "app", packaged=True,
                                      version="0.1.11-alpha", fetch_json=fetch_json, download=download)
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_switch_check_and_install(self) -> None:
        response = await self.client.post("/api/updates/install", json={})
        self.assertEqual(response.status, 409)  # nothing downloaded yet
        response = await self.client.post("/api/updates", json={"enabled": "yes"})
        self.assertEqual(response.status, 400)
        response = await self.client.post("/api/updates", json={"enabled": False})
        self.assertEqual((await response.json())["enabled"], False)
        await self.app.updates.check(force=True)
        state = self.app._state()["update"]
        self.assertEqual((state["status"], state["latest"], state["current"]), ("ready", "0.1.12-alpha", "0.1.11-alpha"))

        launched, quits = [], []
        self.app.windows.quit = lambda: quits.append(1)
        with mock.patch.object(app_updates, "_launch", launched.append):
            response = await self.client.post("/api/updates/install", json={})
            self.assertEqual(response.status, 200)
            await asyncio.sleep(0.8)
        self.assertEqual(launched[0][1], "--apply-update")
        self.assertEqual(quits, [1])  # the app closes so the new one can swap the files
