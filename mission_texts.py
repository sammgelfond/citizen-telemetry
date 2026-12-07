"""Mission descriptions, read from the game's Data.p4k (read only) and kept in a local cache.

Game.log names the contract of each mission (``contractDefinitionId``) but never its brief. The
brief lives in the game's database, ``Data\\Game2.dcb`` (DataForge): each contract has an ``id``
and string overrides whose ``Title`` and ``Description`` are keys into
``Data\\Localization\\english\\global.ini``. A sub-contract takes its parent's texts and may
override them. Numbers the brief quotes (``~mission(ScripAmount)``) are filled in when the contract
fixes them: a ``MissionProperty`` with that ``extendedTextToken`` and one integer option.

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
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from game_data import GameDataError, P4K_NAME, find_entries, game_version, load_game_defaults, read_entry
from sc_keybinds import BRANCHES

DATABASE_ENTRY = "Data\\Game2.dcb"
LOCALIZATION_ENTRY = "Data\\Localization\\english\\global.ini"
# Bump when the extraction or the text cleaning changes: every cache is then made again.
TEXTS_VERSION = 2
MAX_DATABASE_BYTES = 1024 * 1024 * 1024
MAX_DESCRIPTION = 4000
DATAFORGE_VERSIONS = (8,)
# Placeholder keys meaning "no text".
EMPTY_KEYS = frozenset({"", "loc_uninitialized", "loc_empty"})

# DataForge data types (the size of one value in an instance, or in its value array).
BOOLEAN, CLASS, GUID_TYPE, STRING, LOCALE, ENUM, STRONG, REFERENCE = 0x01, 0x10, 0x0E, 0x0A, 0x0D, 0x0F, 0x110, 0x310
INT32, SINGLE = 0x04, 0x0B
# struct formats of the number types.
NUMBERS = {BOOLEAN: "?", 0x02: "b", 0x03: "h", INT32: "i", 0x05: "q", 0x06: "B", 0x07: "H", 0x08: "I", 0x09: "Q", SINGLE: "f", 0x0C: "d"}
VALUE_SIZES = {
    0x01: 1, 0x02: 1, 0x03: 2, 0x04: 4, 0x05: 8, 0x06: 1, 0x07: 2, 0x08: 4, 0x09: 8,
    STRING: 4, 0x0B: 4, 0x0C: 8, LOCALE: 4, GUID_TYPE: 16, ENUM: 4,
    STRONG: 8, 0x210: 8, REFERENCE: 20,
}
# The value arrays, in the order of their counts in the header, and the size of one value.
ARRAYS = (
    ("bool", 1), ("int8", 1), ("int16", 2), ("int32", 4), ("int64", 8), ("uint8", 1), ("uint16", 2),
    ("uint32", 4), ("uint64", 8), ("single", 4), ("double", 8), ("guid", 16), ("string", 4),
    ("locale", 4), ("enum", 4), ("strong", 8), ("weak", 8), ("reference", 20), ("enumOption", 4),
)
ARRAY_OF_TYPE = {
    STRING: "string", LOCALE: "locale", ENUM: "enum", GUID_TYPE: "guid", STRONG: "strong", REFERENCE: "reference",
    BOOLEAN: "bool", 0x02: "int8", 0x03: "int16", INT32: "int32", 0x05: "int64", 0x06: "uint8", 0x07: "uint16",
    0x08: "uint32", 0x09: "uint64", SINGLE: "single", 0x0C: "double",
}
NO_PARENT = 0xFFFFFFFF
STRUCT_SIZE, PROPERTY_SIZE, ENUM_SIZE, MAPPING_SIZE = 16, 12, 8, 8
RECORD_SIZES = (36, 32)

PLACEHOLDER = re.compile(r"~\w+\(([^)|]*)[^)]*\)")
MISSION_TOKEN = re.compile(r"~mission\(([^)|]*)[^)]*\)", re.IGNORECASE)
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
        self._by_guid: dict[bytes, tuple[int, int]] | None = None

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
        self.records_at, self.record_size, self.record_count = position, record_size, records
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

    def _record_rows(self) -> Iterator[tuple[int, bytes, int, int]]:
        """(name offset, stored GUID, class, offset of its instance) for every usable record."""
        # 36-byte records: name, file, (unknown), class, GUID, instance; 32-byte ones lack the unknown.
        class_at = 12 if self.record_size == 36 else 8
        for number in range(self.record_count):
            at = self.records_at + number * self.record_size
            (name,) = struct.unpack_from("<I", self.data, at)
            (index,) = struct.unpack_from("<I", self.data, at + class_at)
            (instance,) = struct.unpack_from("<H", self.data, at + self.record_size - 4)
            if index >= len(self.structs) or instance >= self.instance_count(index):
                continue
            yield name, self.data[at + class_at + 4:at + class_at + 20], index, self.instance(index, instance)

    def records(self) -> Iterator[tuple[str, int, int]]:
        """(record name, class, offset of its instance) for every record, e.g.
        ("EntityClassDefinition.KLWE_LaserRepeater_S3", class, offset)."""
        for name, _guid, index, at in self._record_rows():
            yield self.name(name), index, at

    def record(self, stored_guid: bytes) -> tuple[int, int] | None:
        """(class, offset of its instance) of the record with this GUID (as stored), or None."""
        if self._by_guid is None:
            self._by_guid = {guid: (index, at) for _name, guid, index, at in self._record_rows()}
        return self._by_guid.get(stored_guid)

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
        """A field of the instance at `at`: a str, a GUID, a number, (class, offset) for an inline
        class, a pointed-to instance or a referenced record (None when empty), or a list of those
        for an array. None if the class has no such field."""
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
        size = VALUE_SIZES[field.kind]
        values = [self._single(field, self.arrays[array] + (first + n) * size) for n in range(count)]
        return [value for value in values if value is not None] if field.kind in (STRONG, REFERENCE) else values

    def _single(self, field: Field, position: int) -> Any:
        if field.kind == CLASS:
            return (field.struct, position)
        if field.kind == STRONG:  # (class, instance number) of an instance stored elsewhere; None when empty
            index, number = struct.unpack_from("<II", self.data, position)
            if index >= len(self.structs) or number >= self.instance_count(index):
                return None
            return (index, self.instance(index, number))
        if field.kind == REFERENCE:  # a record, by GUID (after 4 bytes of instance number)
            return self.record(self.data[position + 4:position + 20])
        if field.kind in NUMBERS:
            (number,) = struct.unpack_from("<" + NUMBERS[field.kind], self.data, position)
            return number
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


def _contract_units(forge: DataForge) -> Iterator[tuple[str, list[tuple[int, int]]]]:
    """(id, the instances that set its params, parent first) for every contract and sub-contract."""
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
            own = forge.value(index, at, "paramOverrides")
            yield forge.value(index, at, "id"), [own]
            for sub_index, sub_at in forge.value(index, at, "subContracts") or []:
                sub_id = forge.value(sub_index, sub_at, "id")
                if isinstance(sub_id, str):
                    yield sub_id, [own, (sub_index, sub_at)]


def contract_keys(forge: DataForge) -> dict[str, dict[str, str]]:
    """{contract id: {"Title": key, "Description": key, ...}} for every contract and sub-contract.
    A sub-contract keeps its parent's keys unless it has its own."""
    keys: dict[str, dict[str, str]] = {}
    for identifier, chain in _contract_units(forge):
        merged: dict[str, str] = {}
        for index, at in chain:
            merged.update(_string_overrides(forge, index, at))
        keys[identifier] = merged
    return keys


def _fixed_integer(forge: DataForge, pointer: Any) -> int | None:
    """The number of a MissionPropertyValue_Integer with one option and no variation, else None
    (the game picks among several options, or around the value, only when the mission starts)."""
    if not isinstance(pointer, tuple) or forge.struct_names[pointer[0]] != "MissionPropertyValue_Integer":
        return None
    options = forge.value(pointer[0], pointer[1], "options") or []
    if len(options) != 1 or not isinstance(options[0], tuple):
        return None
    value = forge.value(options[0][0], options[0][1], "value")
    variation = forge.value(options[0][0], options[0][1], "variation")
    if isinstance(value, bool) or not isinstance(value, int) or variation not in (0, None):
        return None
    return value


def _token_values(forge: DataForge, index: int, at: int) -> dict[str, str | None]:
    """{text token (lower case): number as shown, or None when not fixed} of a propertyOverrides list."""
    values: dict[str, str | None] = {}
    for item in forge.value(index, at, "propertyOverrides") or []:
        if not isinstance(item, tuple):
            continue
        token = forge.value(item[0], item[1], "extendedTextToken")
        if not isinstance(token, str) or not token.strip():
            continue
        number = _fixed_integer(forge, forge.value(item[0], item[1], "value"))
        values[token.strip().lower()] = None if number is None else f"{number:,}"
    return values


def contract_values(forge: DataForge) -> dict[str, dict[str, str]]:
    """{contract id: {text token (lower case): number}} for the numbers a contract fixes, such as
    its scrip reward. A sub-contract keeps its parent's unless it sets its own."""
    values: dict[str, dict[str, str]] = {}
    for identifier, chain in _contract_units(forge):
        merged: dict[str, str | None] = {}
        for index, at in chain:
            merged.update(_token_values(forge, index, at))
        fixed = {token: number for token, number in merged.items() if number is not None}
        if fixed:
            values[identifier] = fixed
    return values


def fill_values(text: str, values: dict[str, str]) -> str:
    """'~mission(ScripAmount)' -> '4' when the contract fixes it; other placeholders stay."""
    if not values:
        return text
    return MISSION_TOKEN.sub(lambda match: values.get(match.group(1).strip().lower(), match.group(0)), text)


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


def mission_texts(
    keys: dict[str, dict[str, str]], labels: dict[str, str], values: dict[str, dict[str, str]] | None = None
) -> dict[str, dict[str, str]]:
    """{contract id: {"title", "description"}} in English, for the contracts that have a text, with
    the numbers each contract fixes filled in."""
    lowered = {key.lower(): value for key, value in labels.items()}
    texts: dict[str, dict[str, str]] = {}
    for contract_id, params in keys.items():
        entry: dict[str, str] = {}
        for param, field in (("Title", "title"), ("Description", "description")):
            raw = lowered.get(params.get(param, "").lower())
            cleaned = clean_text(fill_values(raw, (values or {}).get(contract_id, {}))) if raw else ""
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
    forge = DataForge(read_entry(p4k, database, MAX_DATABASE_BYTES))
    keys, values = contract_keys(forge), contract_values(forge)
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
    return mission_texts(keys, labels, values)


# One big database read at a time: each one holds the whole decompressed file (about 340 MB).
_DATABASE_LOCK = threading.Lock()


def load_cached_table(
    branch_folder: Path, cache_dir: Path, prefix: str, version: int, field: str,
    read: Callable[[Path], dict[str, Any]], force: bool = False,
) -> dict[str, Any] | None:
    """A table read from a branch's Data.p4k by `read`, cached in `<prefix>-<branch>.json` under
    `field`, from the cache or the archive (always the archive when forced).

    None when the branch has no Data.p4k; GameDataError when it cannot be read.
    """
    p4k = branch_folder / P4K_NAME
    try:
        stat = p4k.stat()
    except OSError:
        return None
    source = {"extractor": version, "size": stat.st_size, "modified": stat.st_mtime_ns}
    cache = cache_dir / f"{prefix}-{branch_folder.name}.json"
    try:
        cached = None if force else json.loads(cache.read_text(encoding="utf-8"))
        if isinstance(cached, dict) and cached.get("source") == source and isinstance(cached.get(field), dict):
            return cached[field]
    except (OSError, ValueError):
        pass
    try:
        with _DATABASE_LOCK:
            table = read(p4k)
    except OSError as error:
        raise GameDataError(f"Could not read Data.p4k: {error}") from error
    data = {"source": source, "version": game_version(branch_folder), field: table}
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
    return table


def load_mission_texts(branch_folder: Path, cache_dir: Path, force: bool = False) -> dict[str, dict[str, str]] | None:
    """The mission texts of a branch folder (LIVE…), from the cache or the archive."""
    return load_cached_table(branch_folder, cache_dir, "mission-texts", TEXTS_VERSION, "texts", read_mission_texts, force)


class GameTable:
    """Hands out a table read from each branch's Data.p4k (mission texts, item names) without
    ever waiting: the first ask starts reading it on a thread and gets None; later asks get the
    table (empty if it could not be read)."""

    def __init__(self, cache_dir: Path, loader: Callable[..., dict[str, Any] | None] = load_mission_texts, what: str = "mission texts") -> None:
        self.cache_dir = cache_dir
        self.loader = loader
        self.what = what
        self.error: str | None = None
        self._tables: dict[Path, dict[str, dict[str, str]]] = {}
        self._loading: set[Path] = set()
        self._lock = threading.Lock()

    def __call__(self, branch_folder: Path) -> dict[str, Any] | None:
        with self._lock:
            if branch_folder in self._tables:
                return self._tables[branch_folder]
            if branch_folder in self._loading:
                return None
            self._loading.add(branch_folder)
        threading.Thread(target=self._load, args=(branch_folder,), name=self.what.replace(" ", "-"), daemon=True).start()
        return None

    def reload(self, branch_folder: Path) -> dict[str, Any]:
        """Read the branch's table from the archive again, now (GameDataError if it cannot)."""
        table = self.loader(branch_folder, self.cache_dir, force=True) or {}
        with self._lock:
            self._tables[branch_folder] = table
        self.error = None
        return table

    def _load(self, branch_folder: Path) -> None:
        table: dict[str, Any] = {}
        try:
            table = self.loader(branch_folder, self.cache_dir) or {}
        except GameDataError as error:
            self.error = str(error)
        except Exception as error:  # a game patch the reader does not know must never stop the app
            self.error = f"Could not read the {self.what}: {error}"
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


def reload_game_data(folders: list[Path], cache_dir: Path, tables: dict[str, GameTable]) -> list[dict[str, Any]]:
    """SETTINGS → RELOAD GAME DATA: read every branch's default keys and its tables
    ({"missions": …, "names": …}) from its archive again, whatever the cache holds. One result
    per branch; each is read on its own, so one failing never keeps the others from being read."""
    results = []
    for folder in branch_folders(folders):
        errors: list[str] = []
        result: dict[str, Any] = {"branch": folder.name, "version": game_version(folder), "keys": None, **{field: None for field in tables}, "error": None}
        reads: list[tuple[str, Callable[[], int]]] = [
            ("keys", lambda: len((load_game_defaults(folder, cache_dir, force=True) or {}).get("actions", []))),
        ]
        reads += [(field, lambda table=table: len(table.reload(folder))) for field, table in tables.items()]
        for field, read in reads:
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
    """What the caches hold, per branch: game version, default keys, mission briefs, item names, ship specs."""
    branches: dict[str, dict[str, Any]] = {}
    for prefix, field, key in (("default-keybinds-", "keys", "actions"), ("mission-texts-", "missions", "texts"), ("item-names-", "names", "names"), ("ship-specs-", "specs", "ships")):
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
            entry = branches.setdefault(branch, {"branch": branch, "version": None, "keys": None, "missions": None, "names": None, "specs": None})
            entry[field] = len(data[key])
            if isinstance(data.get("version"), str):
                entry["version"] = data["version"]
    return list(branches.values())
