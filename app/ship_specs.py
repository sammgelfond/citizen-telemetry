"""Each ship's own specs, read from Data.p4k (read only) and cached: crew, role, size, speeds and
fuel tanks.

Telemetry names the ship by its class only, never its parts, so only what belongs to the hull is
read: the parts a player can swap (shield generators, quantum drives, weapons…) would show the
stock fit, not theirs, and are left out. From the ship's ``EntityClassDefinition`` record:

- ``VehicleComponentParams``: crew, career and role (keys into ``english\\global.ini``) and the
  bounding box (its three sides in metres, largest first: which one is the length depends on how
  the ship's model is turned);
- its default loadout (``SEntityComponentDefaultLoadoutParams``), walked through its nested
  loadouts: the hydrogen and quantum fuel tanks (``ResourceContainer`` capacity, in SCU) and the
  flight controller (``IFCSParams``: SCM, boost and top speed in m/s).

Cargo is left out on purpose: some ships keep cargo grids outside their default loadout (a
Constellation Taurus would read 6 SCU), and a wrong number is worse than none.

The table ({class in lower case: {...}}) is cached per branch like the item names. Nothing from
the game is ever written to the game folder or put in the repository.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

from game_data import GameDataError, find_entries, read_entry
from item_names import INSTANCE_SUFFIX, _label, read_labels
from mission_texts import (
    DATABASE_ENTRY, LOCALIZATION_ENTRY, MAX_DATABASE_BYTES, DataForge, load_cached_table,
)

# Bump when the extraction changes: every cache is then made again.
SPECS_VERSION = 1
ENTITY_PREFIX = "EntityClassDefinition."
MAX_LOADOUT_DEPTH = 6
# The cargo unit classes a capacity can be given in, and their field, in SCU.
CARGO_UNITS = {"SStandardCargoUnit": ("standardCargoUnits", 1.0), "SCentiCargoUnit": ("centiSCU", 0.01), "SMicroCargoUnit": ("microSCU", 1e-6)}
FUEL_TANKS = {"FuelTank": "hydrogen", "QuantumFuelTank": "quantum"}


class _Reader:
    def __init__(self, forge: DataForge) -> None:
        self.forge = forge
        self.entity = forge.struct_index("EntityClassDefinition")
        if self.entity is None:
            raise GameDataError("The game database has no item classes.")
        self.entities: dict[str, int] = {}
        for record, index, at in forge.records():
            if index == self.entity and record.startswith(ENTITY_PREFIX):
                self.entities[record[len(ENTITY_PREFIX):].lower()] = at

    def name_of(self, index: int) -> str:
        return self.forge.struct_names[index]

    def get(self, pair: Any, *path: str) -> Any:
        """A field reached through inline classes, pointers and references: None on any gap."""
        value = pair
        for name in path:
            if not isinstance(value, tuple):
                return None
            value = self.forge.value(*value, name)
        return value

    def components(self, at: int) -> dict[str, tuple[int, int]]:
        """{component class: (class, offset)} of an entity, first of each class."""
        found: dict[str, tuple[int, int]] = {}
        for index, component_at in self.forge.value(self.entity, at, "Components") or []:
            found.setdefault(self.name_of(index), (index, component_at))
        return found

    def number(self, pair: Any, *path: str) -> float | None:
        value = self.get(pair, *path)
        return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) else None

    def loadout_items(self, loadout: Any, depth: int = 0) -> list[int]:
        """The instance offsets of the entities a default loadout puts on the ship, nested ones too."""
        if not isinstance(loadout, tuple) or depth > MAX_LOADOUT_DEPTH or self.name_of(loadout[0]) != "SItemPortLoadoutManualParams":
            return []
        items: list[int] = []
        for entry in self.get(loadout, "entries") or []:
            at = None
            class_name = self.get(entry, "entityClassName")
            if isinstance(class_name, str) and class_name:
                at = self.entities.get(class_name.lower())
            else:
                reference = self.get(entry, "entityClassReference")
                if isinstance(reference, tuple) and reference[0] == self.entity:
                    at = reference[1]
            if at is not None:
                items.append(at)
            items += self.loadout_items(self.get(entry, "loadout"), depth + 1)
        return items

    def capacity(self, container: Any) -> float | None:
        """A ResourceContainer's capacity in SCU."""
        unit = self.get(container, "capacity")
        if not isinstance(unit, tuple) or self.name_of(unit[0]) not in CARGO_UNITS:
            return None
        field, scale = CARGO_UNITS[self.name_of(unit[0])]
        amount = self.number(unit, field)
        return amount * scale if amount is not None else None

    def ship(self, at: int) -> dict[str, Any] | None:
        parts = self.components(at)
        vehicle = parts.get("VehicleComponentParams")
        if vehicle is None:
            return None
        specs: dict[str, Any] = {}
        crew = self.number(vehicle, "crewSize")
        if crew is not None and crew > 0:
            specs["crew"] = int(crew)
        for field in ("vehicleCareer", "vehicleRole"):
            key = self.get(vehicle, field)
            if isinstance(key, str) and key.strip().lstrip("@"):
                specs[field] = key.strip().lstrip("@")
        box = self.get(vehicle, "maxBoundingBoxSize")
        sides = [self.number(box, axis) for axis in ("x", "y", "z")]
        if all(side is not None and side > 0 for side in sides):
            specs["size"] = sorted((round(side, 1) for side in sides), reverse=True)
        tanks = {"hydrogen": 0.0, "quantum": 0.0}
        for item in self.loadout_items(self.get(parts.get("SEntityComponentDefaultLoadoutParams"), "loadout")):
            item_parts = self.components(item)
            kind = self.get(item_parts.get("SAttachableComponentParams"), "AttachDef", "Type")
            if kind in FUEL_TANKS:
                tanks[FUEL_TANKS[kind]] += self.capacity(item_parts.get("ResourceContainer")) or 0.0
            elif kind == "FlightController" and "scm" not in specs:
                for source, field in (("scmSpeed", "scm"), ("boostSpeedForward", "boost"), ("maxSpeed", "max")):
                    speed = self.number(item_parts.get("IFCSParams"), source)
                    if speed is not None and speed > 0:
                        specs[field] = round(speed)
        for fuel, amount in tanks.items():
            if amount > 0:
                specs[fuel] = round(amount, 2)
        return specs or None


def spec_keys(forge: DataForge) -> dict[str, dict[str, Any]]:
    """{ship class in lower case: specs} with career and role still as global.ini keys."""
    reader = _Reader(forge)
    ships: dict[str, dict[str, Any]] = {}
    for class_name, at in reader.entities.items():
        specs = reader.ship(at)
        if specs:
            ships[class_name] = specs
    return ships


def ship_specs(keys: dict[str, dict[str, Any]], labels: dict[str, str]) -> dict[str, dict[str, Any]]:
    """The specs with career and role in English ("career", "role"); a key without text is dropped."""
    ships: dict[str, dict[str, Any]] = {}
    for class_name, specs in keys.items():
        entry = {key: value for key, value in specs.items() if key not in ("vehicleCareer", "vehicleRole")}
        for source, field in (("vehicleCareer", "career"), ("vehicleRole", "role")):
            text = _label(labels.get(str(specs.get(source, "")).lower()))
            if text:
                entry[field] = text
        if entry:
            ships[class_name] = entry
    return ships


def read_ship_specs(p4k: Path) -> dict[str, dict[str, Any]]:
    entries = find_entries(p4k, [DATABASE_ENTRY, LOCALIZATION_ENTRY])
    database, localization = entries.get(DATABASE_ENTRY.lower()), entries.get(LOCALIZATION_ENTRY.lower())
    if database is None or localization is None:
        raise GameDataError("Data.p4k has no ship database.")
    keys = spec_keys(DataForge(read_entry(p4k, database, MAX_DATABASE_BYTES)))
    wanted = {str(specs[field]).lower() for specs in keys.values() for field in ("vehicleCareer", "vehicleRole") if field in specs}
    return ship_specs(keys, read_labels(read_entry(p4k, localization).decode("utf-8", "replace"), wanted))


def load_ship_specs(branch_folder: Path, cache_dir: Path, force: bool = False) -> dict[str, dict[str, Any]] | None:
    """The ship specs of a branch folder (LIVE…), from the cache or the archive."""
    return load_cached_table(branch_folder, cache_dir, "ship-specs", SPECS_VERSION, "ships", read_ship_specs, force)


def specs_for(ships: dict[str, dict[str, Any]], raw: Any) -> dict[str, Any] | None:
    """The specs of a ship class as telemetry sends it, instance number or not."""
    if not isinstance(raw, str):
        return None
    key = raw.strip().lower()
    while key:
        if key in ships:
            return ships[key]
        shorter = INSTANCE_SUFFIX.sub("", key)
        if shorter == key:
            return None
        key = shorter
    return None
