"""Top-view ship images from FleetYards.net, downloaded once and cached on this PC.

The game reports a class name such as ``DRAK_Marauder_200000304238``; FleetYards lists each
model with an ``scIdentifier`` such as ``drak_marauder``. Only public, anonymous requests are
sent: the model list (about once a week) and the image of a ship the first time it is flown.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from pathlib import Path
from typing import Any, Awaitable, Callable

from dashboard import card_layout_path
from sound_profiles import _write_json_atomically


MODELS_URL = "https://api.fleetyards.net/v1/models?perPage=all"
IMAGE_URL_PREFIXES = ("https://api.fleetyards.net/", "https://fleetyards.net/")
INDEX_MAX_AGE_SECONDS = 7 * 24 * 3600
# A ship missing from a list older than this triggers a refresh (a newly released ship).
INDEX_REFRESH_FOR_UNKNOWN_SECONDS = 24 * 3600
# An image link that fails on a list older than this triggers a refresh: FleetYards replaced the
# picture and the old link now answers 404.
INDEX_REFRESH_FOR_BROKEN_LINK_SECONDS = 3600
# FleetYards names some player ships after the game's "_PU" entity (``aegs_idris_m_pu``) while
# the game reports the plain one (``AEGS_Idris_M``).
PU_SUFFIX = "_pu"
RETRY_AFTER_FAILURE_SECONDS = 10 * 60
MAX_INDEX_BYTES = 40 * 1024 * 1024
MAX_IMAGE_BYTES = 3 * 1024 * 1024
REQUEST_TIMEOUT_SECONDS = 30
USER_AGENT = "CitizenTelemetry"
IDENTIFIER_PATTERN = re.compile(r"[a-z0-9_]{1,80}")

Fetch = Callable[[str, int], Awaitable[bytes]]


def ship_images_directory() -> Path:
    return card_layout_path().with_name("ship-images")


def normalize_class_name(class_name: object) -> str | None:
    """``DRAK_Marauder_200000304238`` -> ``drak_marauder``."""
    if not isinstance(class_name, str):
        return None
    text = re.sub(r"(_\d+)+$", "", class_name.strip().lower())
    return text if IDENTIFIER_PATTERN.fullmatch(text) else None


def match_identifier(class_name: object, identifiers: set[str]) -> str | None:
    """Exact identifier, else its "_pu" twin, else the longest one the class name starts with
    (variants, editions)."""
    key = normalize_class_name(class_name)
    if key is None:
        return None
    if key in identifiers:
        return key
    if key + PU_SUFFIX in identifiers:
        return key + PU_SUFFIX
    best = None
    for identifier in identifiers:
        if key.startswith(identifier + "_") and (best is None or len(identifier) > len(best)):
            best = identifier
    return best


def image_type(data: bytes) -> str | None:
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    return None


def parse_models(payload: Any) -> dict[str, str]:
    """{scIdentifier: small top-view URL} for every model that has one."""
    items = payload.get("items") if isinstance(payload, dict) else payload
    found: dict[str, str] = {}
    if not isinstance(items, list):
        return found
    for item in items:
        if not isinstance(item, dict):
            continue
        identifier = item.get("scIdentifier")
        media = item.get("media")
        top = media.get("topView") if isinstance(media, dict) else None
        url = (top.get("smallUrl") or top.get("url")) if isinstance(top, dict) else None
        if (
            isinstance(identifier, str)
            and IDENTIFIER_PATTERN.fullmatch(identifier.lower())
            and isinstance(url, str)
            and url.startswith(IMAGE_URL_PREFIXES)
        ):
            found[identifier.lower()] = url
    return found


async def _http_fetch(url: str, max_bytes: int) -> bytes:
    import aiohttp

    timeout = aiohttp.ClientTimeout(total=REQUEST_TIMEOUT_SECONDS)
    async with aiohttp.ClientSession(timeout=timeout, headers={"User-Agent": USER_AGENT}) as session:
        async with session.get(url) as response:
            response.raise_for_status()
            data = bytearray()
            async for chunk in response.content.iter_chunked(64 * 1024):
                data.extend(chunk)
                if len(data) > max_bytes:
                    raise ValueError("Response is too large.")
            return bytes(data)


class ShipImages:
    def __init__(self, directory: Path, fetch: Fetch | None = None, clock: Callable[[], float] = time.time) -> None:
        self.directory = directory
        self.fetch = fetch or _http_fetch
        self.clock = clock
        self.enabled = True
        # When the cache was last cleared: pages add it to the image URL, so the browser's own
        # copy of an old picture is not reused.
        self.cleared = 0
        self._index: dict[str, str] = {}
        self._index_time = 0.0
        self._index_lock: asyncio.Lock | None = None
        self._image_locks: dict[str, asyncio.Lock] = {}
        self._failed: dict[str, float] = {}  # "index" or identifier -> time of the last failure
        self._load()

    # --- settings and cached index -------------------------------------------------------

    @property
    def _settings_path(self) -> Path:
        return self.directory / "settings.json"

    @property
    def _index_path(self) -> Path:
        return self.directory / "index.json"

    def _load(self) -> None:
        try:
            settings = json.loads(self._settings_path.read_text(encoding="utf-8"))
            self.enabled = not (isinstance(settings, dict) and settings.get("enabled") is False)
            cleared = settings.get("cleared") if isinstance(settings, dict) else None
            if isinstance(cleared, int) and not isinstance(cleared, bool) and cleared > 0:
                self.cleared = cleared
        except (OSError, json.JSONDecodeError):
            pass
        try:
            saved = json.loads(self._index_path.read_text(encoding="utf-8"))
            models = saved.get("models") if isinstance(saved, dict) else None
            if isinstance(models, dict):
                self._index = {
                    key: url
                    for key, url in models.items()
                    if isinstance(key, str) and IDENTIFIER_PATTERN.fullmatch(key)
                    and isinstance(url, str) and url.startswith(IMAGE_URL_PREFIXES)
                }
                self._index_time = float(saved.get("fetched", 0) or 0)
        except (OSError, json.JSONDecodeError, ValueError, TypeError):
            pass

    def _save_settings(self) -> None:
        self.directory.mkdir(parents=True, exist_ok=True)
        settings: dict[str, Any] = {"enabled": self.enabled}
        if self.cleared:
            settings["cleared"] = self.cleared
        _write_json_atomically(self._settings_path, settings)

    def set_enabled(self, enabled: bool) -> None:
        self.enabled = enabled
        self._save_settings()

    # --- CLEAR CACHE -----------------------------------------------------------------------

    def _cache_files(self) -> list[Path]:
        files = [self._index_path] if self._index_path.is_file() else []
        images = self.directory / "images"
        if images.is_dir():
            files += [path for path in images.iterdir() if path.is_file() and path.suffix in (".img", ".tmp")]
        return files

    def cache_info(self) -> dict[str, int]:
        """How many ship pictures are kept, and the size of everything CLEAR CACHE removes."""
        files = self._cache_files()
        size = 0
        for path in files:
            try:
                size += path.stat().st_size
            except OSError:
                pass
        return {"images": sum(1 for path in files if path.suffix == ".img"), "bytes": size}

    def clear_cache(self) -> dict[str, int]:
        """Forget the model list and every picture; both come back on their own when needed.
        The SHIP IMAGES setting stays."""
        freed = self.cache_info()
        for path in self._cache_files():
            try:
                path.unlink()
            except FileNotFoundError:
                pass
        self._index, self._index_time = {}, 0.0
        self._failed.clear()
        self.cleared = max(int(self.clock()), self.cleared + 1)
        self._save_settings()
        return freed

    def _recently_failed(self, key: str) -> bool:
        failed = self._failed.get(key)
        return failed is not None and self.clock() - failed < RETRY_AFTER_FAILURE_SECONDS

    async def _refresh_index(self) -> None:
        if self._index_lock is None:
            self._index_lock = asyncio.Lock()
        async with self._index_lock:
            if self._recently_failed("index"):
                return
            started = self.clock()
            if self._index and started - self._index_time < 60:
                return  # another request just refreshed it
            try:
                models = parse_models(json.loads(await self.fetch(MODELS_URL, MAX_INDEX_BYTES)))
            except Exception:  # network, HTTP, JSON: keep the old list and retry later
                self._failed["index"] = self.clock()
                return
            if not models:
                self._failed["index"] = self.clock()
                return
            self._index, self._index_time = models, self.clock()
            self._failed.pop("index", None)
            try:
                self.directory.mkdir(parents=True, exist_ok=True)
                _write_json_atomically(self._index_path, {"fetched": self._index_time, "models": models})
            except OSError:
                pass

    async def identifier_for(self, class_name: object) -> str | None:
        if normalize_class_name(class_name) is None:
            return None
        age = self.clock() - self._index_time
        if not self._index or age > INDEX_MAX_AGE_SECONDS:
            await self._refresh_index()
        identifier = match_identifier(class_name, set(self._index))
        if identifier is None and age > INDEX_REFRESH_FOR_UNKNOWN_SECONDS:
            await self._refresh_index()
            identifier = match_identifier(class_name, set(self._index))
        return identifier

    # --- images ----------------------------------------------------------------------------

    def _image_path(self, identifier: str) -> Path:
        return self.directory / "images" / f"{identifier}.img"

    async def image_for(self, class_name: object) -> tuple[bytes, str] | None:
        """(image bytes, content type) for the ship, or None when there is none to show."""
        if not self.enabled:
            return None
        identifier = await self.identifier_for(class_name)
        if identifier is None:
            return None
        path = self._image_path(identifier)
        cached = self._read_image(path)
        if cached is not None:
            return cached
        lock = self._image_locks.setdefault(identifier, asyncio.Lock())
        async with lock:
            cached = self._read_image(path)
            if cached is not None:
                return cached
            if self._recently_failed(identifier):
                return None
            url = self._index[identifier]
            try:
                data = await self.fetch(url, MAX_IMAGE_BYTES)
            except Exception:
                data = None
            if data is None and self.clock() - self._index_time > INDEX_REFRESH_FOR_BROKEN_LINK_SECONDS:
                # The link may be stale: get the current list and try its link once.
                await self._refresh_index()
                new_url = self._index.get(identifier)
                if new_url and new_url != url:
                    try:
                        data = await self.fetch(new_url, MAX_IMAGE_BYTES)
                    except Exception:
                        data = None
            if data is None:
                self._failed[identifier] = self.clock()
                return None
            kind = image_type(data)
            if kind is None:
                self._failed[identifier] = self.clock()
                return None
            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                temporary = path.with_suffix(".tmp")
                temporary.write_bytes(data)
                temporary.replace(path)
            except OSError:
                pass  # still show it, just not cached
            return data, kind

    @staticmethod
    def _read_image(path: Path) -> tuple[bytes, str] | None:
        try:
            data = path.read_bytes()
        except OSError:
            return None
        kind = image_type(data)
        return (data, kind) if kind else None
