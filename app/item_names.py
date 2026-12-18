"""Ship and item names as the game shows them, read from Data.p4k (read only) and cached.

Telemetry names ships and weapons by their class (``DRAK_Cutlass_Black``,
``KLWE_LaserRepeater_S3_200000305711``), never by the name the game shows. That name is a key into
``english\\global.ini``, found in the game's database (``Data\\Game2.dcb``): each
``EntityClassDefinition`` record has a ``SAttachableComponentParams`` component whose
``AttachDef.Localization`` holds ``Name`` and ``ShortName``. The key often is ``item_Name<class>``
but not always (variants, turrets, racks and most ships use another one), so it is read, not
guessed.

The table ({class in lower case: {"name", "short"}}) is cached per branch like the mission texts.
Nothing from the game is ever written to the game folder or put in the repository.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from game_data import GameDataError, find_entries, read_entry
from mission_texts import (
    DATABASE_ENTRY, EMPTY_KEYS, LOCALIZATION_ENTRY, MAX_DATABASE_BYTES, DataForge, load_cached_table,
)

# Bump when the extraction changes: every cache is then made again.
NAMES_VERSION = 1
NO_NAME_KEYS = EMPTY_KEYS | {"loc_placeholder"}
ENTITY_CLASS = "EntityClassDefinition"
ATTACHABLE = "SAttachableComponentParams"
MAX_NAME = 80
# The instance number the game adds to a class name: "KLWE_LaserRepeater_S3_200000305711".
INSTANCE_SUFFIX = re.compile(r"_\d+$")


def _key(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    key = value.strip().lstrip("@")
    return key if key and key.lower() not in NO_NAME_KEYS else None


def name_keys(forge: DataForge) -> dict[str, tuple[str, str | None]]:
    """{class in lower case: (name key, short name key or None)} for every entity class with a name."""
    entity, attachable = forge.struct_index(ENTITY_CLASS), forge.struct_index(ATTACHABLE)
    if entity is None or attachable is None:
        raise GameDataError("The game database has no item classes.")
    prefix = f"{ENTITY_CLASS}."
    keys: dict[str, tuple[str, str | None]] = {}
    for record, index, at in forge.records():
        if index != entity or not record.startswith(prefix):
            continue
        for component, component_at in forge.value(entity, at, "Components") or []:
            if component != attachable:
                continue
            definition = forge.value(attachable, component_at, "AttachDef")
            localization = forge.value(*definition, "Localization") if isinstance(definition, tuple) else None
            if isinstance(localization, tuple):
                name = _key(forge.value(*localization, "Name"))
                if name:
                    keys[record[len(prefix):].lower()] = (name, _key(forge.value(*localization, "ShortName")))
            break
    return keys


def _label(text: str | None) -> str | None:
    """A global.ini text fit for a one-line name, or None for a placeholder."""
    if not text:
        return None
    label = " ".join(text.replace("\\n", " ").split())
    if not label or label.startswith("<=") or "PLACEHOLDER" in label.upper():
        return None
    return label if len(label) <= MAX_NAME else label[:MAX_NAME - 1].rstrip() + "…"


def item_names(keys: dict[str, tuple[str, str | None]], labels: dict[str, str]) -> dict[str, dict[str, str]]:
    """{class: {"name", "short"}} for the classes whose name has an English text. `labels` is
    keyed in lower case; "short" is there only when it differs from the name."""
    names: dict[str, dict[str, str]] = {}
    for class_name, (name_key, short_key) in keys.items():
        name = _label(labels.get(name_key.lower()))
        if not name:
            continue
        entry = {"name": name}
        short = _label(labels.get(short_key.lower())) if short_key else None
        if short and short != name:
            entry["short"] = short
        names[class_name] = entry
    return names


def read_labels(text: str, wanted: set[str]) -> dict[str, str]:
    """{key in lower case: text} of the global.ini lines whose key (any case) is wanted."""
    labels: dict[str, str] = {}
    for line in text.splitlines():
        key, separator, value = line.partition("=")
        key = key.lstrip("﻿").split(",", 1)[0].strip().lower()
        if separator and key in wanted:
            labels[key] = value.strip()
    return labels


def read_item_names(p4k: Path) -> dict[str, dict[str, str]]:
    entries = find_entries(p4k, [DATABASE_ENTRY, LOCALIZATION_ENTRY])
    database, localization = entries.get(DATABASE_ENTRY.lower()), entries.get(LOCALIZATION_ENTRY.lower())
    if database is None or localization is None:
        raise GameDataError("Data.p4k has no item database.")
    keys = name_keys(DataForge(read_entry(p4k, database, MAX_DATABASE_BYTES)))
    wanted = {key.lower() for pair in keys.values() for key in pair if key}
    return item_names(keys, read_labels(read_entry(p4k, localization).decode("utf-8", "replace"), wanted))


def load_item_names(branch_folder: Path, cache_dir: Path, force: bool = False) -> dict[str, dict[str, str]] | None:
    """The item names of a branch folder (LIVE…), from the cache or the archive."""
    return load_cached_table(branch_folder, cache_dir, "item-names", NAMES_VERSION, "names", read_item_names, force)


def item_name(names: dict[str, dict[str, str]], raw: Any) -> dict[str, str] | None:
    """The game's name for a class as telemetry sends it, instance number or not."""
    if not isinstance(raw, str):
        return None
    key = raw.strip().lower()
    while key:
        if key in names:
            return names[key]
        shorter = INSTANCE_SUFFIX.sub("", key)
        if shorter == key:
            return None
        key = shorter
    return None
