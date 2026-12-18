"""New versions: found and downloaded by themselves, installed only when the player says so.

The packaged app (CitizenTelemetry.exe) looks at the project's GitHub releases at start and every
few hours. When a newer one has the Windows build (`CitizenTelemetry-<version>-windows.zip`), it
downloads it, checks its SHA-256 against the one GitHub gives, checks every path in the zip, and
unpacks it in `_update` beside the .exe. INSTALL & RESTART then starts the new .exe with
`--apply-update`: it waits for the old app to close, swaps the files in (the old ones are kept as
`*.old` until it worked, put back if it failed) and starts the app again, which removes the
leftovers. `config`, `logs` and anything else the player put in the folder stay as they are.

Run from the source files, the app only says that a new version exists, with a link.
The requests carry the generic User-Agent and nothing about the player; SETTINGS turns them off.
Releases must keep the tag `vX.Y.Z[-suffix]` and the asset name above, or no copy finds them.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import zipfile
from collections.abc import Awaitable, Callable
from pathlib import Path, PurePosixPath
from typing import Any

from app_paths import data_dir, is_packaged, resource_dir
from dashboard import card_layout_path
from sound_profiles import _write_json_atomically

REPOSITORY = "sammgelfond/citizen-telemetry"
API_URL = f"https://api.github.com/repos/{REPOSITORY}/releases?per_page=30"
DOWNLOAD_PREFIX = f"https://github.com/{REPOSITORY}/releases/download/"
RELEASES_PAGE = f"https://github.com/{REPOSITORY}/releases"
USER_AGENT = "CitizenTelemetry"
APP_FOLDER = "CitizenTelemetry"
EXE_NAME = "CitizenTelemetry.exe"
STAGING = "_update"
OLD_SUFFIX = ".old"
# Never replaced by an update: the player's exports and logs.
KEPT = ("config", "logs", STAGING)
FIRST_CHECK_SECONDS = 20
CHECK_EVERY_SECONDS = 6 * 3600
RETRY_AFTER_ERROR_SECONDS = 3600
MAX_LIST_BYTES = 2 * 1024 * 1024
MAX_ZIP_BYTES = 300 * 1024 * 1024
VERSION_PATTERN = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$")
DIGEST_PATTERN = re.compile(r"^sha256:([0-9a-f]{64})$")

# A test may point the app at a local fake of GitHub (never anything else).
_test_api = os.environ.get("CT_UPDATE_API", "")
if _test_api.startswith("http://127.0.0.1:"):
    API_URL = _test_api
    DOWNLOAD_PREFIX = _test_api.rsplit("/", 1)[0] + "/"

Version = tuple[tuple[int, int, int], int, tuple[tuple[int, int, str], ...]]
FetchJson = Callable[[str], Awaitable[Any]]
Download = Callable[[str, Path, int], Awaitable[None]]


def updates_settings_path() -> Path:
    return card_layout_path().with_name("updates.json")


def parse_version(text: object) -> Version | None:
    """Sortable form of "0.1.12-alpha" (or "v0.1.12-alpha"); a release ranks above its pre-releases."""
    if not isinstance(text, str):
        return None
    match = VERSION_PATTERN.match(text.strip())
    if match is None:
        return None
    numbers = (int(match.group(1)), int(match.group(2)), int(match.group(3)))
    suffix = match.group(4) or ""
    # Each dot-separated part of the suffix: numbers compare as numbers (rc.9 < rc.10) and
    # rank below words, as in semantic versioning.
    parts = tuple((0, int(part), "") if part.isdigit() else (1, 0, part) for part in suffix.split(".")) if suffix else ()
    return numbers, 0 if suffix else 1, parts


def current_version() -> str:
    """The app's version, from the web interface's package.json (shipped in the packaged app)."""
    try:
        data = json.loads((resource_dir() / "web" / "package.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return "0.0.0"
    version = data.get("version") if isinstance(data, dict) else None
    return version if isinstance(version, str) and parse_version(version) else "0.0.0"


# The installer's entry in Windows Settings → Apps (tools/installer.iss: same AppId, per user).
UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{D330B506-BEE6-4E2E-A0C4-6A331EB1B499}_is1"


def sync_uninstall_entry(app_dir: Path, version: str, registry: Any = None) -> bool:
    """Installed with the setup: show the running version in Settings → Apps after an update.

    Only when the entry points at this very folder (a zip copy elsewhere leaves it alone). Returns
    True when it changed the shown version.
    """
    if registry is None:
        if sys.platform != "win32":
            return False
        import winreg as registry
    try:
        with registry.OpenKey(registry.HKEY_CURRENT_USER, UNINSTALL_KEY, 0, registry.KEY_READ | registry.KEY_SET_VALUE) as key:
            location, _ = registry.QueryValueEx(key, "InstallLocation")
            here = os.path.normcase(os.path.abspath(str(app_dir)))
            if os.path.normcase(os.path.abspath(str(location).rstrip("\\/"))) != here:
                return False
            try:
                shown, _ = registry.QueryValueEx(key, "DisplayVersion")
            except OSError:
                shown = None
            if shown == version:
                return False
            registry.SetValueEx(key, "DisplayVersion", 0, registry.REG_SZ, version)
            return True
    except OSError:
        return False  # not installed with the setup


def windows_asset_name(version: str) -> str:
    return f"CitizenTelemetry-{version}-windows.zip"


def newest_release(releases: object, current: str) -> dict[str, Any] | None:
    """The newest published release above `current`: {version, page, asset} (asset may be None)."""
    if not isinstance(releases, list):
        return None
    mine = parse_version(current)
    best: tuple[Version, dict[str, Any]] | None = None
    for release in releases:
        if not isinstance(release, dict) or release.get("draft"):
            continue
        tag = release.get("tag_name")
        parsed = parse_version(tag)
        if parsed is None or (mine is not None and parsed <= mine):
            continue
        if best is None or parsed > best[0]:
            best = (parsed, release)
    if best is None:
        return None
    release = best[1]
    version = str(release["tag_name"]).strip().removeprefix("v")
    page = release.get("html_url")
    return {
        "version": version,
        "page": page if isinstance(page, str) and page.startswith("https://github.com/") else RELEASES_PAGE,
        "asset": _windows_asset(release, version),
    }


def _windows_asset(release: dict[str, Any], version: str) -> dict[str, Any] | None:
    """The Windows build of a release, only with a GitHub download URL, a size and a SHA-256."""
    assets = release.get("assets")
    if not isinstance(assets, list):
        return None
    for asset in assets:
        if not isinstance(asset, dict) or asset.get("name") != windows_asset_name(version):
            continue
        url, size, digest = asset.get("browser_download_url"), asset.get("size"), asset.get("digest")
        match = DIGEST_PATTERN.match(digest) if isinstance(digest, str) else None
        if (
            isinstance(url, str)
            and url.startswith(DOWNLOAD_PREFIX)
            and isinstance(size, int)
            and not isinstance(size, bool)
            and 0 < size <= MAX_ZIP_BYTES
            and match is not None
        ):
            return {"url": url, "size": size, "sha256": match.group(1)}
    return None


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for block in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def safe_members(archive: zipfile.ZipFile) -> list[zipfile.ZipInfo]:
    """Every entry, if all sit inside CitizenTelemetry/ and the .exe is there; ValueError otherwise."""
    members = archive.infolist()
    for member in members:
        name = member.filename
        path = PurePosixPath(name)
        if (
            "\\" in name
            or ":" in name
            or path.is_absolute()
            or ".." in path.parts
            or not path.parts
            or path.parts[0] != APP_FOLDER
        ):
            raise ValueError(f"Unexpected path in the update: {name!r}")
    if f"{APP_FOLDER}/{EXE_NAME}" not in {member.filename for member in members}:
        raise ValueError(f"The update has no {EXE_NAME}.")
    return members


def unpack(zip_path: Path, staging: Path) -> Path:
    """Unpack a checked zip into staging/CitizenTelemetry and return that folder."""
    target = staging / APP_FOLDER
    shutil.rmtree(target, ignore_errors=True)
    with zipfile.ZipFile(zip_path) as archive:
        members = safe_members(archive)
        archive.extractall(staging, members)
    return target


# --- applying an update (run by the new .exe with --apply-update) ---------------------------


def _retry(action: Callable[[], None], attempts: int = 40, delay: float = 0.25) -> None:
    """Antivirus scans and closing processes hold files for a moment: try again for ~10 s."""
    for attempt in range(attempts):
        try:
            action()
            return
        except PermissionError:
            if attempt == attempts - 1:
                raise
            time.sleep(delay)


def _remove(path: Path) -> None:
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    elif path.exists() or path.is_symlink():
        path.unlink()


def apply_update(source: Path, target: Path, attempts: int = 40) -> None:
    """Swap the files of `source` (the unpacked update) into `target` (the app's folder).

    The old files become *.old first; if anything fails, the new ones are removed and the old
    ones put back, so the app still starts. Kept folders (config, logs) are never touched.
    """
    names = [entry.name for entry in source.iterdir() if entry.name not in KEPT]
    moved: list[str] = []
    copied: list[str] = []
    try:
        for name in names:
            current, old = target / name, target / f"{name}{OLD_SUFFIX}"
            if old.exists():
                _retry(lambda old=old: _remove(old), attempts)
            if current.exists():
                _retry(lambda current=current, old=old: current.rename(old), attempts)
                moved.append(name)
        for name in names:
            entry, destination = source / name, target / name
            if entry.is_dir():
                shutil.copytree(entry, destination)
            else:
                shutil.copy2(entry, destination)
            copied.append(name)
        for kept in ("config/saves",):
            (target / kept).mkdir(parents=True, exist_ok=True)
    except Exception:
        for name in copied:
            try:
                _remove(target / name)
            except OSError:
                pass
        for name in moved:
            try:
                (target / f"{name}{OLD_SUFFIX}").rename(target / name)
            except OSError:
                pass
        raise


def wait_for_exit(pid: int, timeout: float = 60.0) -> None:
    """Wait until the old app's process has closed (Windows: WaitForSingleObject)."""
    import ctypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = ctypes.c_void_p
    handle = kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if not handle:
        return  # already gone
    try:
        kernel32.WaitForSingleObject(ctypes.c_void_p(handle), int(timeout * 1000))
    finally:
        kernel32.CloseHandle(ctypes.c_void_p(handle))


def run_apply_update(arguments: list[str]) -> None:
    """`CitizenTelemetry.exe --apply-update PID TARGET`, started from _update by INSTALL & RESTART."""
    pid, target = int(arguments[0]), Path(arguments[1])
    source = Path(sys.executable).resolve().parent
    wait_for_exit(pid)
    apply_update(source, target)
    subprocess.Popen([str(target / EXE_NAME)], cwd=str(target), close_fds=True, creationflags=_DETACHED)


_DETACHED = 0x00000008 | 0x00000200 if sys.platform == "win32" else 0  # DETACHED_PROCESS | NEW_PROCESS_GROUP


# --- the app side ---------------------------------------------------------------------------


async def _http_json(url: str) -> Any:
    import aiohttp

    timeout = aiohttp.ClientTimeout(total=20)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/vnd.github+json"}
    async with aiohttp.ClientSession(timeout=timeout, headers=headers) as session:
        async with session.get(url) as response:
            response.raise_for_status()
            data = bytearray()  # read(n) may stop at whatever has arrived: read it all
            async for chunk in response.content.iter_chunked(64 * 1024):
                data.extend(chunk)
                if len(data) > MAX_LIST_BYTES:
                    raise ValueError("The release list is too large.")
            return json.loads(bytes(data))


async def _http_download(url: str, path: Path, max_bytes: int) -> None:
    import aiohttp

    timeout = aiohttp.ClientTimeout(total=15 * 60, sock_read=60)
    async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": USER_AGENT}) as session:
        async with session.get(url) as response:
            response.raise_for_status()
            written = 0
            with path.open("wb") as file:
                async for chunk in response.content.iter_chunked(256 * 1024):
                    written += len(chunk)
                    if written > max_bytes:
                        raise ValueError("The download is larger than announced.")
                    file.write(chunk)


class AppUpdates:
    """What the app knows about new versions, sent to the page as the state's `update`."""

    def __init__(
        self,
        settings_path: Path,
        app_dir: Path | None = None,
        packaged: bool | None = None,
        version: str | None = None,
        fetch_json: FetchJson | None = None,
        download: Download | None = None,
    ) -> None:
        self.settings_path = settings_path
        self.app_dir = app_dir if app_dir is not None else data_dir()
        self.packaged = is_packaged() if packaged is None else packaged
        self.version = version or current_version()
        self.fetch_json = fetch_json or _http_json
        self.download = download or _http_download
        self.enabled = True
        # idle, checking, up-to-date, downloading, ready (staged: INSTALL), available (link only), error
        self.status = "idle"
        self.latest: str | None = None
        self.page = RELEASES_PAGE
        self.error = ""
        self.checked = 0.0
        self.on_change: Callable[[], None] = lambda: None
        self._lock: asyncio.Lock | None = None
        self._load()

    def _load(self) -> None:
        try:
            settings = json.loads(self.settings_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return
        self.enabled = not (isinstance(settings, dict) and settings.get("enabled") is False)

    def set_enabled(self, enabled: bool) -> None:
        _write_json_atomically(self.settings_path, {"enabled": enabled})
        self.enabled = enabled
        if not enabled and self.status in ("checking", "error", "up-to-date"):
            self.status = "idle"

    def snapshot(self) -> dict[str, Any]:
        return {
            "current": self.version,
            "latest": self.latest,
            "status": self.status,
            "page": self.page,
            "error": self.error,
            "enabled": self.enabled,
            "packaged": self.packaged,
            "checked": int(self.checked),
        }

    @property
    def staging(self) -> Path:
        return self.app_dir / STAGING

    def _set(self, status: str, error: str = "") -> None:
        self.status, self.error = status, error
        self.on_change()

    async def check(self, force: bool = False) -> None:
        """Look for a newer release; download and unpack its Windows build (packaged app only)."""
        if not (self.enabled or force):
            return
        if self._lock is None:
            self._lock = asyncio.Lock()
        if self._lock.locked():
            return
        async with self._lock:
            self._set("checking")
            try:
                found = newest_release(await self.fetch_json(API_URL), self.version)
            except Exception as error:  # noqa: BLE001 - offline, rate limit, bad answer: try later
                self.checked = time.time()
                self._set("error", f"Could not check for updates: {error}")
                return
            self.checked = time.time()
            if found is None:
                self.latest = None
                self._set("up-to-date")
                return
            self.latest, self.page = found["version"], found["page"]
            asset = found["asset"]
            if not self.packaged or asset is None:
                self._set("available")
                return
            if self._staged_version() == self.latest:
                self._set("ready")
                return
            self._set("downloading")
            try:
                await self._fetch_build(asset)
            except Exception as error:  # noqa: BLE001 - keep the link; the player can download it by hand
                self._set("available", f"Could not download the update: {error}")
                return
            self._set("ready")

    async def _fetch_build(self, asset: dict[str, Any]) -> None:
        staging = self.staging
        await asyncio.to_thread(lambda: (shutil.rmtree(staging, ignore_errors=True), staging.mkdir(parents=True)))
        zip_path = staging / "download.zip"
        await self.download(asset["url"], zip_path, asset["size"])
        size = zip_path.stat().st_size
        if size != asset["size"]:
            raise ValueError(f"size {size} instead of {asset['size']}")
        if await asyncio.to_thread(sha256_of, zip_path) != asset["sha256"]:
            raise ValueError("the file does not match its SHA-256")
        await asyncio.to_thread(unpack, zip_path, staging)
        zip_path.unlink()
        (staging / "version.txt").write_text(self.latest or "", encoding="utf-8")

    def _staged_version(self) -> str | None:
        try:
            text = (self.staging / "version.txt").read_text(encoding="utf-8").strip()
        except OSError:
            return None
        return text if (self.staging / APP_FOLDER / EXE_NAME).is_file() else None

    def start_install(self, pid: int | None = None, launch: Callable[[list[str]], None] | None = None) -> None:
        """Start the new .exe, which waits for this app to close and then swaps the files."""
        if not self.packaged:
            raise RuntimeError("Updates install only in the packaged app; download the new version by hand.")
        if self.status != "ready" or self._staged_version() != self.latest:
            raise RuntimeError("No downloaded update is ready.")
        exe = self.staging / APP_FOLDER / EXE_NAME
        command = [str(exe), "--apply-update", str(pid if pid is not None else os.getpid()), str(self.app_dir)]
        (launch or _launch)(command)

    def clean(self) -> None:
        """After an update: the old files, and the unpacked update once it is the running version."""
        for entry in self.app_dir.glob(f"*{OLD_SUFFIX}"):
            try:
                _remove(entry)
            except OSError:
                pass
        staged = self._staged_version()
        installed = parse_version(self.version)
        if self.staging.exists() and (staged is None or (installed is not None and parse_version(staged) <= installed)):
            try:
                _remove(self.staging)
            except OSError:
                pass

    async def run(self) -> None:
        """At start (after a moment, once the updater has let go of its files) and every few hours."""
        await asyncio.sleep(FIRST_CHECK_SECONDS)
        if self.packaged:
            await asyncio.to_thread(self.clean)
            await asyncio.to_thread(sync_uninstall_entry, self.app_dir, self.version)
        while True:
            await self.check()
            await asyncio.sleep(RETRY_AFTER_ERROR_SECONDS if self.status == "error" else CHECK_EVERY_SECONDS)


def _launch(command: list[str]) -> None:
    subprocess.Popen(command, cwd=str(Path(command[0]).parent), close_fds=True, creationflags=_DETACHED)
