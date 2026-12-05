"""Mission descriptions, read from the game's Data.p4k (read only) and kept in a local cache.

Game.log names the contract of each mission (``contractDefinitionId``) but never its brief. The
brief lives in the game's database, ``Data\\Game2.dcb`` (DataForge): each contract has an ``id``
and string overrides whose ``Title`` and ``Description`` are keys into
``Data\\Localization\\english\\global.ini``. A sub-contract takes its parent's texts and may
override them.

Only the contracts are read: the rest of the database is skipped by its sizes. The result
(English text, cleaned) is cached per branch in the app's settings folder, keyed on the archive's
size and date, so the 340 MB database is read again only after a patch, on a background thread.
Nothing from the game is ever written to the game folder or put in the repository.
"""

from __future__ import annotations

import json
import re
import struct
import threading
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from game_data import GameDataError, P4K_NAME, find_entries, game_version, load_game_defaults, read_entry
from sc_keybinds import BRANCHES

DATABASE_ENTRY = "Data\\Game2.dcb"
LOCALIZATION_ENTRY = "Data\\Localization\\english\\global.ini"
# Bump when the extraction or the text cleaning changes: every cache is then made again.
TEXTS_VERSION = 1
MAX_DATABASE_BYTES = 1024 * 1024 * 1024
MAX_DESCRIPTION = 4000
DATAFORGE_VERSIONS = (8,)
# Placeholder keys meaning "no text".
EMPTY_KEYS = frozenset({"", "loc_uninitialized", "loc_empty"})

# DataForge data types (the size of one value in an instance, or in its value array).
BOOLEAN, CLASS, GUID_TYPE, STRING, LOCALE, ENUM = 0x01, 0x10, 0x0E, 0x0A, 0x0D, 0x0F
VALUE_SIZES = {
    0x01: 1, 0x02: 1, 0x03: 2, 0x04: 4, 0x05: 8, 0x06: 1, 0x07: 2, 0x08: 4, 0x09: 8,
    STRING: 4, 0x0B: 4, 0x0C: 8, LOCALE: 4, GUID_TYPE: 16, ENUM: 4,
    0x110: 8, 0x210: 8, 0x310: 20,
}
# The value arrays, in the order of their counts in the header, and the size of one value.
ARRAYS = (
    ("bool", 1), ("int8", 1), ("int16", 2), ("int32", 4), ("int64", 8), ("uint8", 1), ("uint16", 2),
    ("uint32", 4), ("uint64", 8), ("single", 4), ("double", 8), ("guid", 16), ("string", 4),
    ("locale", 4), ("enum", 4), ("strong", 8), ("weak", 8), ("reference", 20), ("enumOption", 4),
)
ARRAY_OF_TYPE = {STRING: "string", LOCALE: "locale", ENUM: "enum", GUID_TYPE: "guid"}
NO_PARENT = 0xFFFFFFFF
STRUCT_SIZE, PROPERTY_SIZE, ENUM_SIZE, MAPPING_SIZE = 16, 12, 8, 8
RECORD_SIZES = (36, 32)

PLACEHOLDER = re.compile(r"~\w+\(([^)|]*)[^)]*\)")
MARKUP = re.compile(r"</?[A-Za-z][A-Za-z0-9_]*>")


@dataclass(frozen=True)
class Field:
    name: str
    kind: int
    array: bool
    struct: int  # the class of a CLASS field
    offset: int


class DataForge:
    """The parts of a DataForge database needed to read class instances by field name."""

    def __init__(self, data: bytes) -> None:
        self.data = data
        try:
            self._read_header()
        except (struct.error, IndexError) as error:
            raise GameDataError(f"Broken game database: {error}") from error
        self._layouts: dict[int, dict[str, Field]] = {}

    def _read_header(self) -> None:
        data = self.data
        (version,) = struct.unpack_from("<I", data, 4)
        if version not in DATAFORGE_VERSIONS:
            raise GameDataError(f"Unknown game database version {version}.")
        structs, properties, enums, mappings, records = struct.unpack_from("<5I", data, 16)
        counts = struct.unpack_from(f"<{len(ARRAYS)}I", data, 36)
        text_length, name_length = struct.unpack_from("<2I", data, 36 + 4 * len(ARRAYS))
        position = 44 + 4 * len(ARRAYS)
        self.structs = [struct.unpack_from("<IIHHI", data, position + i * STRUCT_SIZE) for i in range(structs)]
        position += STRUCT_SIZE * structs
        self.properties = [struct.unpack_from("<IHHH", data, position + i * PROPERTY_SIZE) for i in range(properties)]
        position += PROPERTY_SIZE * properties + ENUM_SIZE * enums
        self.mappings = [struct.unpack_from("<II", data, position + i * MAPPING_SIZE) for i in range(mappings)]
        position += MAPPING_SIZE * mappings
        arrays_size = sum(size * count for (_name, size), count in zip(ARRAYS, counts))
        instances_size = 0
        for count, index in self.mappings:
            if index >= structs:
                raise GameDataError("Broken game database: bad data mapping.")
            instances_size += self.structs[index][4] * count
        # The record size changed between versions: the one that makes the file add up is right.
        rest = position + arrays_size + text_length + name_length + instances_size
        record_size = next((size for size in RECORD_SIZES if rest + size * records == len(data)), None)
        if record_size is None:
            raise GameDataError("The game database has an unknown layout.")
        position += record_size * records
        self.arrays: dict[str, int] = {}
        for (name, size), count in zip(ARRAYS, counts):
            self.arrays[name] = position
            position += size * count
        self.text_at, position = position, position + text_length
        self.names_at, position = position, position + name_length
        self.names_end = position
        self.instances: dict[int, tuple[int, int]] = {}
        for count, index in self.mappings:
            self.instances.setdefault(index, (position, count))
            position += self.structs[index][4] * count
        self.struct_names = [self.name(entry[0]) for entry in self.structs]

    def _string(self, start: int, offset: int, end: int) -> str:
        at = start + offset
        if not start <= at < end:
            raise GameDataError("Broken game database: bad text offset.")
        return self.data[at:self.data.index(b"\x00", at, end)].decode("utf-8", "replace")

    def text(self, offset: int) -> str:
        return self._string(self.text_at, offset, self.names_at)

    def name(self, offset: int) -> str:
        return self._string(self.names_at, offset, self.names_end)

    def layout(self, index: int) -> dict[str, Field]:
        """{field name: Field} for a class, its parents' fields first, with their offsets."""
        if index in self._layouts:
            return self._layouts[index]
        chain = []
        current, seen = index, set()
        while current != NO_PARENT:
            if current in seen or current >= len(self.structs):
                raise GameDataError("Broken game database: bad class parent.")
            seen.add(current)
            chain.append(current)
            current = self.structs[current][1]
        fields: dict[str, Field] = {}
        offset = 0
        for class_index in reversed(chain):
            _name, _parent, count, first, _size = self.structs[class_index]
            for number in range(count):
                name, field_struct, kind, conversion = self.properties[first + number]
                array = conversion != 0
                fields.setdefault(self.name(name), Field(self.name(name), kind, array, field_struct, offset))
                if array:
                    offset += 8
                elif kind == CLASS:
                    offset += self.structs[field_struct][4]
                elif kind in VALUE_SIZES:
                    offset += VALUE_SIZES[kind]
                else:
                    raise GameDataError(f"Unknown game database type {kind:#x}.")
        self._layouts[index] = fields
        return fields

    def struct_index(self, name: str) -> int | None:
        return self.struct_names.index(name) if name in self.struct_names else None

    def instance(self, index: int, number: int) -> int:
        """The offset of a class's instance number."""
        start, count = self.instances.get(index, (0, 0))
        if not 0 <= number < count:
            raise GameDataError("Broken game database: bad instance.")
        return start + number * self.structs[index][4]

    def instance_count(self, index: int) -> int:
        return self.instances.get(index, (0, 0))[1]

    def value(self, index: int, at: int, name: str) -> Any:
        """A field of the instance at `at`: a str, a GUID, (class, offset) for an inline class,
        or a list of those for an array. None if the class has no such field."""
        field = self.layout(index).get(name)
        if field is None:
            return None
        position = at + field.offset
        if not field.array:
            return self._single(field, position)
        count, first = struct.unpack_from("<II", self.data, position)
        if field.kind == CLASS:
            return [(field.struct, self.instance(field.struct, first + n)) for n in range(count)]
        array = ARRAY_OF_TYPE.get(field.kind)
        if array is None:
            return []
        size = 16 if field.kind == GUID_TYPE else 4
        return [self._single(field, self.arrays[array] + (first + n) * size) for n in range(count)]

    def _single(self, field: Field, position: int) -> Any:
        if field.kind == CLASS:
            return (field.struct, position)
        if field.kind in (STRING, LOCALE, ENUM):
            return self.text(struct.unpack_from("<I", self.data, position)[0])
        if field.kind == GUID_TYPE:
            return guid_text(self.data[position:position + 16])
        return None


def guid_text(raw: bytes) -> str:
    """A GUID as the game's log writes it. DataForge stores each half of it byte-reversed."""
    if len(raw) != 16:
        raise GameDataError("Broken game database: short GUID.")
    return str(uuid.UUID(bytes=raw[7::-1] + raw[:7:-1]))


def _string_overrides(forge: DataForge, index: int, at: int) -> dict[str, str]:
    """{param: localization key} of a ContractStringParam list."""
    overrides: dict[str, str] = {}
    for item_index, item_at in forge.value(index, at, "stringParamOverrides") or []:
        param = forge.value(item_index, item_at, "param")
        value = forge.value(item_index, item_at, "value")
        if isinstance(param, str) and isinstance(value, str) and value.lstrip("@").lower() not in EMPTY_KEYS:
            overrides[param] = value.lstrip("@")
    return overrides


def contract_keys(forge: DataForge) -> dict[str, dict[str, str]]:
    """{contract id: {"Title": key, "Description": key, ...}} for every contract and sub-contract."""
    keys: dict[str, dict[str, str]] = {}
    for index, _name in enumerate(forge.struct_names):
        try:
            fields = forge.layout(index)
        except GameDataError:
            continue  # a class this reader cannot lay out: skipped, unless it is a contract itself
        identifier, overrides = fields.get("id"), fields.get("paramOverrides")
        if identifier is None or identifier.kind != GUID_TYPE or identifier.array:
            continue
        if overrides is None or overrides.kind != CLASS or overrides.array:
            continue
        for number in range(forge.instance_count(index)):
            at = forge.instance(index, number)
            own = _string_overrides(forge, *forge.value(index, at, "paramOverrides"))
            keys[forge.value(index, at, "id")] = own
            for sub_index, sub_at in forge.value(index, at, "subContracts") or []:
                sub_id = forge.value(sub_index, sub_at, "id")
                if isinstance(sub_id, str):
                    keys[sub_id] = {**own, **_string_overrides(forge, sub_index, sub_at)}
    return keys


def _placeholder(match: re.Match[str]) -> str:
    """'~mission(Location|Address)' -> '[Location]': the game fills these in, the log does not say with what."""
    token = re.sub(r"([a-z])([A-Z0-9])", r"\1 \2", match.group(1).replace("_", " ")).strip()
    return f"[{token[:1].upper()}{token[1:]}]" if token else "[…]"


def clean_text(text: str, limit: int = MAX_DESCRIPTION) -> str:
    """A global.ini text made plain: real line breaks, no markup, placeholders named."""
    text = text.replace("\\n", "\n").replace("\\t", " ")
    text = MARKUP.sub("", text)
    text = PLACEHOLDER.sub(_placeholder, text)
    lines = [" ".join(line.split()) for line in text.split("\n")]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    if len(text) > limit:
        text = text[:limit - 1].rstrip() + "…"
    return text


def mission_texts(keys: dict[str, dict[str, str]], labels: dict[str, str]) -> dict[str, dict[str, str]]:
    """{contract id: {"title", "description"}} in English, for the contracts that have a text."""
    lowered = {key.lower(): value for key, value in labels.items()}
    texts: dict[str, dict[str, str]] = {}
    for contract_id, params in keys.items():
        entry: dict[str, str] = {}
        for param, field in (("Title", "title"), ("Description", "description")):
            raw = lowered.get(params.get(param, "").lower())
            cleaned = clean_text(raw) if raw else ""
            if cleaned:
                entry[field] = cleaned
        if entry:
            texts[contract_id] = entry
    return texts


def read_mission_texts(p4k: Path) -> dict[str, dict[str, str]]:
    entries = find_entries(p4k, [DATABASE_ENTRY, LOCALIZATION_ENTRY])
    database, localization = entries.get(DATABASE_ENTRY.lower()), entries.get(LOCALIZATION_ENTRY.lower())
    if database is None or localization is None:
        raise GameDataError("Data.p4k has no mission database.")
    keys = contract_keys(DataForge(read_entry(p4k, database, MAX_DATABASE_BYTES)))
    wanted = {key for params in keys.values() for key in params.values()}
    # global.ini keys are matched without case: the database does not always spell them alike.
    text = read_entry(p4k, localization).decode("utf-8", "replace")
    lowered_wanted = {key.lower() for key in wanted}
    labels = {}
    for line in text.splitlines():
        key, separator, value = line.partition("=")
        key = key.lstrip("﻿").split(",", 1)[0].strip()
        if separator and key.lower() in lowered_wanted:
            labels[key] = value.strip()
    return mission_texts(keys, labels)


def load_mission_texts(branch_folder: Path, cache_dir: Path, force: bool = False) -> dict[str, dict[str, str]] | None:
    """The mission texts of a branch folder (LIVE…), from the cache or the archive (always the
    archive when forced).

    None when the branch has no Data.p4k; GameDataError when it cannot be read.
    """
    p4k = branch_folder / P4K_NAME
    try:
        stat = p4k.stat()
    except OSError:
        return None
    source = {"extractor": TEXTS_VERSION, "size": stat.st_size, "modified": stat.st_mtime_ns}
    cache = cache_dir / f"mission-texts-{branch_folder.name}.json"
    try:
        cached = None if force else json.loads(cache.read_text(encoding="utf-8"))
        if isinstance(cached, dict) and cached.get("source") == source and isinstance(cached.get("texts"), dict):
            return cached["texts"]
    except (OSError, ValueError):
        pass
    try:
        texts = read_mission_texts(p4k)
    except OSError as error:
        raise GameDataError(f"Could not read Data.p4k: {error}") from error
    data = {"source": source, "version": game_version(branch_folder), "texts": texts}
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
    return texts


class MissionTexts:
    """Hands out each branch's mission texts without ever waiting: the first ask starts reading
    them on a thread and gets None; later asks get the table (empty if it could not be read)."""

    def __init__(self, cache_dir: Path, loader: Callable[..., dict[str, dict[str, str]] | None] = load_mission_texts) -> None:
        self.cache_dir = cache_dir
        self.loader = loader
        self.error: str | None = None
        self._tables: dict[Path, dict[str, dict[str, str]]] = {}
        self._loading: set[Path] = set()
        self._lock = threading.Lock()

    def __call__(self, branch_folder: Path) -> dict[str, dict[str, str]] | None:
        with self._lock:
            if branch_folder in self._tables:
                return self._tables[branch_folder]
            if branch_folder in self._loading:
                return None
            self._loading.add(branch_folder)
        threading.Thread(target=self._load, args=(branch_folder,), name="mission-texts", daemon=True).start()
        return None

    def reload(self, branch_folder: Path) -> dict[str, dict[str, str]]:
        """Read the branch's texts from the archive again, now (GameDataError if it cannot)."""
        table = self.loader(branch_folder, self.cache_dir, force=True) or {}
        with self._lock:
            self._tables[branch_folder] = table
        self.error = None
        return table

    def _load(self, branch_folder: Path) -> None:
        table: dict[str, dict[str, str]] = {}
        try:
            table = self.loader(branch_folder, self.cache_dir) or {}
        except GameDataError as error:
            self.error = str(error)
        except Exception as error:  # a game patch the reader does not know must never stop the app
            self.error = f"Could not read the mission texts: {error}"
        with self._lock:
            self._tables[branch_folder] = table
            self._loading.discard(branch_folder)


def branch_folders(folders: list[Path]) -> list[Path]:
    """Each installed branch folder (LIVE, PTU…) that has a Data.p4k, first found wins."""
    found: dict[str, Path] = {}
    for folder in folders:
        for branch in BRANCHES:
            try:
                if branch not in found and (folder / branch / P4K_NAME).is_file():
                    found[branch] = folder / branch
            except OSError:
                continue
    return list(found.values())


def reload_game_data(folders: list[Path], cache_dir: Path, texts: MissionTexts) -> list[dict[str, Any]]:
    """SETTINGS → RELOAD GAME DATA: read every branch's default keys and mission briefs from its
    archive again, whatever the cache holds. One result per branch; the keys and the briefs are
    read on their own, so one failing never keeps the other from being read."""
    results = []
    for folder in branch_folders(folders):
        errors: list[str] = []
        result: dict[str, Any] = {"branch": folder.name, "version": game_version(folder), "keys": None, "missions": None, "error": None}
        for field, read in (
            ("keys", lambda: len((load_game_defaults(folder, cache_dir, force=True) or {}).get("actions", []))),
            ("missions", lambda: len(texts.reload(folder))),
        ):
            try:
                result[field] = read()
            except GameDataError as error:
                errors.append(str(error))
            except OSError as error:
                errors.append(f"Could not read Data.p4k: {error}")
        result["error"] = " ".join(errors) or None
        results.append(result)
    return results


def game_data_summary(cache_dir: Path) -> list[dict[str, Any]]:
    """What the caches hold, per branch: game version, default keys and mission briefs."""
    branches: dict[str, dict[str, Any]] = {}
    for prefix, field, key in (("default-keybinds-", "keys", "actions"), ("mission-texts-", "missions", "texts")):
        try:
            paths = sorted(cache_dir.glob(f"{prefix}*.json"))
        except OSError:
            continue
        for path in paths:
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if not isinstance(data, dict) or not isinstance(data.get(key), (list, dict)):
                continue
            branch = path.stem[len(prefix):]
            entry = branches.setdefault(branch, {"branch": branch, "version": None, "keys": None, "missions": None})
            entry[field] = len(data[key])
            if isinstance(data.get("version"), str):
                entry["version"] = data["version"]
    return list(branches.values())
