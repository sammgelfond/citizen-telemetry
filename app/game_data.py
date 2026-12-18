"""The game's own default keybinds, read from Data.p4k (read only) and kept in a local cache.

Data.p4k is a zip64 archive. Two of its files are read, without extracting anything to disk:
``Data\\Libs\\Config\\defaultProfile.xml`` (every default bind, in the game's binary XML, CryXmlB)
and ``Data\\Localization\\english\\global.ini`` (the names shown in Options → Keybindings). Both
are compressed with zstd, which Python reads since 3.14.

The result is cached in the app's settings folder, keyed on the archive's size and date, so the
archive is read again only after a patch. Nothing from the game is ever written to the game
folder or put in the repository.
"""

from __future__ import annotations

import json
import struct
import threading
import uuid
import xml.etree.ElementTree as ElementTree
from dataclasses import dataclass
from pathlib import Path
from typing import Any

P4K_NAME = "Data.p4k"
MANIFEST_NAME = "build_manifest.id"
PROFILE_ENTRY = "Data\\Libs\\Config\\defaultProfile.xml"
LOCALIZATION_ENTRY = "Data\\Localization\\english\\global.ini"
# Bump when the extraction changes: every cache is then made again.
EXTRACTOR_VERSION = 1
CHUNK = 8 * 1024 * 1024
MAX_ENTRY_BYTES = 64 * 1024 * 1024
ZSTD_MAGIC = b"\x28\xb5\x2f\xfd"
STORED, ZSTD = 0, 100
# Action maps for developers, spectators or tools: never shown.
HIDDEN_MAPS = frozenset({
    "debug", "spectator", "flycam", "view_director_mode", "character_customizer",
    "RemoteRigidEntityController", "server_renderer", "ui_textfield",
})
# A delayed mode fires after its press threshold: the app holds the key that long, plus this.
DELAYED_MARGIN_MS = 250
MIN_HOLD_MS, MAX_HOLD_MS = 50, 3000

_lock = threading.Lock()


class GameDataError(Exception):
    """The game files could not be read; the message says why, for the player."""


@dataclass(frozen=True)
class Entry:
    name: str
    method: int
    compressed_size: int
    size: int
    offset: int


def _end_of_archive(file: Any, size: int) -> tuple[int, int, int]:
    """(entry count, central directory size, central directory offset)."""
    tail_length = min(size, 65_557 + 20)  # end record + the longest comment + zip64 locator
    file.seek(size - tail_length)
    tail = file.read(tail_length)
    end = tail.rfind(b"PK\x05\x06")
    if end < 0 or end + 22 > len(tail):
        raise GameDataError("Data.p4k has no end record.")
    count, directory_size, directory_offset = struct.unpack_from("<HII", tail, end + 10)
    locator = end - 20
    if locator >= 0 and tail[locator:locator + 4] == b"PK\x06\x07":
        (record_offset,) = struct.unpack_from("<Q", tail, locator + 8)
        file.seek(record_offset)
        record = file.read(56)
        if record[:4] != b"PK\x06\x06":
            raise GameDataError("Data.p4k has a broken zip64 end record.")
        count, directory_size, directory_offset = struct.unpack_from("<QQQ", record, 32)
    return count, directory_size, directory_offset


def find_entries(path: Path, names: list[str]) -> dict[str, Entry]:
    """The archive entries named (case ignored), read from its central directory in chunks."""
    wanted = {name.lower() for name in names}
    found: dict[str, Entry] = {}
    with path.open("rb") as file:
        size = file.seek(0, 2)
        count, directory_size, directory_offset = _end_of_archive(file, size)
        file.seek(directory_offset)
        remaining = directory_size
        buffer = bytearray()
        start = 0

        def fill(needed: int) -> bool:
            nonlocal remaining
            while len(buffer) - start < needed and remaining > 0:
                chunk = file.read(min(CHUNK, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                buffer.extend(chunk)
            return len(buffer) - start >= needed

        for _ in range(count):
            if not fill(46) or buffer[start:start + 4] != b"PK\x01\x02":
                raise GameDataError("Data.p4k has a broken file list.")
            name_length, extra_length, comment_length = struct.unpack_from("<HHH", buffer, start + 28)
            total = 46 + name_length + extra_length + comment_length
            if not fill(total):
                raise GameDataError("Data.p4k has a broken file list.")
            name = bytes(buffer[start + 46:start + 46 + name_length]).decode("utf-8", "replace")
            if name.lower() in wanted:
                extra = bytes(buffer[start + 46 + name_length:start + 46 + name_length + extra_length])
                found[name.lower()] = _entry(name, bytes(buffer[start:start + 46]), extra)
                if len(found) == len(wanted):
                    break
            start += total
            if start >= CHUNK:
                del buffer[:start]
                start = 0
    return found


def _entry(name: str, header: bytes, extra: bytes) -> Entry:
    method = struct.unpack_from("<H", header, 10)[0]
    compressed, size = struct.unpack_from("<II", header, 20)
    (offset,) = struct.unpack_from("<I", header, 42)
    zip64 = b""
    position = 0
    while position + 4 <= len(extra):
        kind, length = struct.unpack_from("<HH", extra, position)
        if kind == 0x0001:
            zip64 = extra[position + 4:position + 4 + length]
            break
        position += 4 + length
    values = [value for (value,) in struct.iter_unpack("<Q", zip64[: len(zip64) // 8 * 8])]
    if size == 0xFFFFFFFF:
        size = values.pop(0) if values else size
    if compressed == 0xFFFFFFFF:
        compressed = values.pop(0) if values else compressed
    if offset == 0xFFFFFFFF:
        offset = values.pop(0) if values else offset
    return Entry(name, method, compressed, size, offset)


def read_entry(path: Path, entry: Entry, max_bytes: int = MAX_ENTRY_BYTES) -> bytes:
    """An entry's plain bytes; GameDataError if it is (or decompresses to) more than max_bytes."""
    if entry.size > max_bytes or entry.compressed_size > max_bytes:
        raise GameDataError(f"{entry.name} is too large.")
    with path.open("rb") as file:
        file.seek(entry.offset)
        header = file.read(30)
        if header[:4] != b"PK\x03\x04":
            raise GameDataError(f"{entry.name}: broken entry.")
        name_length, extra_length = struct.unpack_from("<HH", header, 26)
        file.seek(entry.offset + 30 + name_length + extra_length)
        data = file.read(entry.compressed_size)
    if entry.method == STORED:
        return data
    if entry.method != ZSTD or not data.startswith(ZSTD_MAGIC):
        raise GameDataError(f"{entry.name} is encrypted or in an unknown format.")
    try:
        from compression import zstd
    except ImportError as error:
        raise GameDataError("This Python cannot read zstd: Python 3.14 or newer is needed.") from error
    try:
        plain = zstd.decompress(data)
    except zstd.ZstdError as error:
        raise GameDataError(f"{entry.name} could not be decompressed: {error}") from error
    if len(plain) > max_bytes:
        raise GameDataError(f"{entry.name} is too large.")
    return plain


def parse_cryxml(data: bytes) -> ElementTree.Element:
    """The game's binary XML (CryXmlB) as an ElementTree element. Plain XML is read as it is."""
    if data.lstrip()[:1] == b"<":
        return ElementTree.fromstring(data)
    if data[:8] != b"CryXmlB\x00":
        raise GameDataError("Unknown XML format.")
    try:
        (_size, node_at, node_count, attribute_at, attribute_count, child_at, child_count, text_at, text_size) = (
            struct.unpack_from("<9I", data, 8)
        )
        strings = data[text_at:text_at + text_size]

        def text(offset: int) -> str:
            if not 0 <= offset < len(strings):
                raise GameDataError("Broken XML text table.")
            end = strings.index(b"\x00", offset)
            return strings[offset:end].decode("utf-8", "replace")

        nodes: list[tuple[ElementTree.Element, int, int]] = []
        for index in range(node_count):
            tag, content, attributes, children, _parent, first_attribute, first_child, _ = struct.unpack_from(
                "<IIHHiIII", data, node_at + index * 28
            )
            element = ElementTree.Element(text(tag))
            if first_attribute + attributes > attribute_count:
                raise GameDataError("Broken XML attribute table.")
            for number in range(attributes):
                key, value = struct.unpack_from("<II", data, attribute_at + (first_attribute + number) * 8)
                element.set(text(key), text(value))
            body = text(content)
            if body:
                element.text = body
            nodes.append((element, children, first_child))
        for element, children, first_child in nodes:
            if first_child + children > child_count:
                raise GameDataError("Broken XML child table.")
            for number in range(children):
                (child,) = struct.unpack_from("<I", data, child_at + (first_child + number) * 4)
                element.append(nodes[child][0])
    except (struct.error, IndexError, ValueError) as error:
        raise GameDataError(f"Broken binary XML: {error}") from error
    if not nodes:
        raise GameDataError("Empty binary XML.")
    return nodes[0][0]


def read_labels(text: str, keys: set[str]) -> dict[str, str]:
    """{key: text} for the keys asked, from global.ini lines 'key=text' or 'key,P=text'."""
    labels: dict[str, str] = {}
    for line in text.splitlines():
        key, separator, value = line.partition("=")
        key = key.lstrip("﻿").split(",", 1)[0].strip()
        if separator and key in keys:
            labels[key] = value.strip()
    return labels


def _activation_modes(root: ElementTree.Element) -> dict[str, tuple[float, int]]:
    """{mode: (press threshold in seconds, taps)} from the profile's own table."""
    modes: dict[str, tuple[float, int]] = {}
    for mode in root.iter("ActivationMode"):
        try:
            modes[mode.get("name", "")] = (float(mode.get("pressTriggerThreshold", "-1")), int(mode.get("multiTap", "1")))
        except ValueError:
            continue
    return modes


def _hold_ms(threshold: float) -> int:
    return round(min(MAX_HOLD_MS, max(MIN_HOLD_MS, threshold * 1000 + DELAYED_MARGIN_MS)))


def profile_actions(root: ElementTree.Element) -> list[dict[str, Any]]:
    """Every keyboard-relevant action of the profile, in its order, with raw label keys."""
    modes = _activation_modes(root)
    actions: list[dict[str, Any]] = []
    for actionmap in root.iter("actionmap"):
        map_name = actionmap.get("name", "")
        if map_name in HIDDEN_MAPS:
            continue
        for action in actionmap.iter("action"):
            name = action.get("name", "")
            keyboard = action.get("keyboard")
            mode = action.get("activationMode")
            child = action.find("keyboard")
            if child is not None:
                keyboard = child.get("input", keyboard)
                mode = child.get("activationMode", mode)
            if not name or keyboard is None:
                continue
            threshold, taps = modes.get(mode or "", (-1.0, 1))
            actions.append({
                "action": name,
                "map": map_name,
                "groupKey": actionmap.get("UILabel", "").lstrip("@"),
                "labelKey": action.get("UILabel", "").lstrip("@"),
                "keyboard": keyboard.strip(),
                "press": "hold" if threshold > 0 else "tap",
                "holdMs": _hold_ms(threshold) if threshold > 0 else None,
                "doubleTap": taps > 1,
            })
    return actions


def read_game_defaults(p4k: Path) -> list[dict[str, Any]]:
    """The default keyboard binds from the game's archive, with their English names."""
    entries = find_entries(p4k, [PROFILE_ENTRY, LOCALIZATION_ENTRY])
    profile = entries.get(PROFILE_ENTRY.lower())
    if profile is None:
        raise GameDataError("Data.p4k has no defaultProfile.xml.")
    actions = profile_actions(parse_cryxml(read_entry(p4k, profile)))
    labels: dict[str, str] = {}
    localization = entries.get(LOCALIZATION_ENTRY.lower())
    if localization is not None:
        keys = {action["groupKey"] for action in actions} | {action["labelKey"] for action in actions}
        try:
            labels = read_labels(read_entry(p4k, localization).decode("utf-8", "replace"), keys - {""})
        except GameDataError:
            labels = {}  # names are a comfort: the binds still work without them
    for action in actions:
        action["group"] = labels.get(action.pop("groupKey")) or None
        action["label"] = labels.get(action.pop("labelKey")) or None
    return actions


def game_version(branch_folder: Path) -> str | None:
    """'4.10.201.48085' from the branch's build_manifest.id, or None."""
    try:
        data = json.loads((branch_folder / MANIFEST_NAME).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    version = data.get("Data", {}).get("Version") if isinstance(data, dict) else None
    return version if isinstance(version, str) and version else None


def load_game_defaults(branch_folder: Path, cache_dir: Path, force: bool = False) -> dict[str, Any] | None:
    """{"version", "actions"} for a branch folder (LIVE…), from the cache or the archive
    (always the archive when forced: SETTINGS → RELOAD GAME DATA).

    None when the branch has no Data.p4k; GameDataError when it cannot be read.
    """
    p4k = branch_folder / P4K_NAME
    try:
        stat = p4k.stat()
    except OSError:
        return None
    source = {"extractor": EXTRACTOR_VERSION, "size": stat.st_size, "modified": stat.st_mtime_ns}
    cache = cache_dir / f"default-keybinds-{branch_folder.name}.json"
    with _lock:  # several pickers may ask at once: read the archive only once
        try:
            cached = None if force else json.loads(cache.read_text(encoding="utf-8"))
            if isinstance(cached, dict) and cached.get("source") == source and isinstance(cached.get("actions"), list):
                return cached
        except (OSError, ValueError):
            pass
        try:
            actions = read_game_defaults(p4k)
        except OSError as error:
            raise GameDataError(f"Could not read Data.p4k: {error}") from error
        data = {"source": source, "version": game_version(branch_folder), "actions": actions}
        cache.parent.mkdir(parents=True, exist_ok=True)
        temporary = cache.with_name(f".{cache.name}.{uuid.uuid4().hex}.tmp")
        try:
            temporary.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            temporary.replace(cache)
        except OSError:
            pass  # no cache: read again next time
        finally:
            if temporary.exists():
                temporary.unlink()
        return data
