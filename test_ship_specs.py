"""Ship specs read from the game's database. Every database, archive and text here is made up in
the test: never the game's own files or data."""

import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import mission_texts
import ship_specs
from game_data import GameDataError
from item_names import read_labels
from mission_texts import CLASS, ENUM, INT32, LOCALE, REFERENCE, SINGLE, STRING, STRONG, DataForge, GameTable, game_data_summary
from ship_specs import load_ship_specs, ship_specs as specs_of, spec_keys, specs_for
from test_game_data import INI_NAME, packed, write_p4k
from test_mission_texts import Strings

NULL = 0xFFFFFFFF
SIZES = {INT32: 4, SINGLE: 4, STRING: 4, LOCALE: 4, ENUM: 4, STRONG: 8, REFERENCE: 20}


class Forge:
    """Writes a small DataForge database: classes, instances, records, strong pointers."""

    def __init__(self) -> None:
        self.names, self.texts = Strings(), Strings()
        self.structs: list[list[int]] = []
        self.properties: list[tuple[int, int, int, int]] = []
        self.rows: dict[int, list[bytes]] = {}
        self.strong = bytearray()
        self.records: list[tuple[str, int, int, bytes]] = []

    def add_struct(self, name: str, fields: list[tuple]) -> int:
        """fields: (name, kind) or (name, kind, array, class)."""
        first, size = len(self.properties), 0
        for field in fields:
            field_name, kind, array, field_struct = (*field, 0, 0)[:4]
            self.properties.append((self.names(field_name), field_struct, kind, array))
            size += 8 if array else self.structs[field_struct][4] if kind == CLASS else SIZES[kind]
        self.structs.append([self.names(name), NULL, len(fields), first, size])
        return len(self.structs) - 1

    def add(self, index: int, row: bytes) -> int:
        """A new instance of a class; its number."""
        assert len(row) == self.structs[index][4], (self.structs[index], len(row))
        self.rows.setdefault(index, []).append(row)
        return len(self.rows[index]) - 1

    def pointers(self, targets: list[tuple[int, int]]) -> bytes:
        """An inline array (count, first) of strong pointers to (class, instance number)."""
        first = len(self.strong) // 8
        for target in targets:
            self.strong += struct.pack("<II", *target)
        return struct.pack("<II", len(targets), first)

    def array(self, index: int, rows: list[bytes]) -> bytes:
        """An inline array (count, first) of class instances, stored in the class's own block."""
        numbers = [self.add(index, row) for row in rows]
        return struct.pack("<II", len(rows), numbers[0] if numbers else 0)

    def record(self, name: str, index: int, number: int, guid: bytes) -> None:
        self.records.append((name, index, number, guid))

    def text(self, value: str) -> bytes:
        return struct.pack("<I", self.texts(value))

    def build(self) -> bytes:
        order = sorted(self.rows)
        counts = [0] * 19
        counts[15] = len(self.strong) // 8
        records = bytearray()
        for name, index, number, guid in self.records:
            records += struct.pack("<IIII", self.names(name), self.texts(f"libs/test/{name}.xml"), 0, index) + guid + struct.pack("<HH", number, 0)
        header = struct.pack("<II", 0, 8) + b"\x00" * 8
        header += struct.pack("<5I", len(self.structs), len(self.properties), 0, len(order), len(self.records))
        header += struct.pack("<19I", *counts)
        header += struct.pack("<2I", len(self.texts.data), len(self.names.data))
        body = b"".join(struct.pack("<IIHHI", *entry) for entry in self.structs)
        body += b"".join(struct.pack("<IHHHH", name, field_struct, kind, array, 0) for name, field_struct, kind, array in self.properties)
        body += b"".join(struct.pack("<II", len(self.rows[index]), index) for index in order)
        body += bytes(records) + bytes(self.strong) + bytes(self.texts.data) + bytes(self.names.data)
        body += b"".join(b"".join(self.rows[index]) for index in order)
        return header + body


def guid(number: int) -> bytes:
    return bytes([number]) * 16


def build_database() -> bytes:
    """A ship with crew, role, box and a default loadout: two hydrogen tanks named by class, a
    quantum tank by reference (in micro SCU), a flight controller nested under a seat, an empty
    entry and an unknown class; a prop vehicle with nothing to tell; a tank that is no vehicle."""
    f = Forge()
    vec3 = f.add_struct("Vec3", [("x", SINGLE), ("y", SINGLE), ("z", SINGLE)])
    definition = f.add_struct("SItemDefinition", [("Type", ENUM)])
    attachable = f.add_struct("SAttachableComponentParams", [("AttachDef", CLASS, 0, definition)])
    standard = f.add_struct("SStandardCargoUnit", [("standardCargoUnits", SINGLE)])
    micro = f.add_struct("SMicroCargoUnit", [("microSCU", INT32)])
    container = f.add_struct("ResourceContainer", [("capacity", STRONG)])
    ifcs = f.add_struct("IFCSParams", [("scmSpeed", SINGLE), ("boostSpeedForward", SINGLE), ("maxSpeed", SINGLE)])
    vehicle = f.add_struct("VehicleComponentParams", [
        ("crewSize", INT32), ("vehicleCareer", LOCALE), ("vehicleRole", LOCALE), ("maxBoundingBoxSize", CLASS, 0, vec3),
    ])
    entry = f.add_struct("SItemPortLoadoutEntryParams", [("entityClassName", STRING), ("entityClassReference", REFERENCE), ("loadout", STRONG)])
    manual = f.add_struct("SItemPortLoadoutManualParams", [("entries", CLASS, 1, entry)])
    default = f.add_struct("SEntityComponentDefaultLoadoutParams", [("loadout", STRONG)])
    entity = f.add_struct("EntityClassDefinition", [("Components", STRONG, 1, 0)])

    def item(name: str, kind: str, parts: list[tuple[int, int]], number: int) -> None:
        attach = f.add(attachable, f.text(kind))
        f.record(f"EntityClassDefinition.{name}", entity, f.add(entity, f.pointers([(attachable, attach), *parts])), guid(number))

    item("TEST_Tank_H", "FuelTank", [(container, f.add(container, struct.pack("<II", standard, f.add(standard, struct.pack("<f", 3.9)))))], 1)
    item("TEST_Tank_Q", "QuantumFuelTank", [(container, f.add(container, struct.pack("<II", micro, f.add(micro, struct.pack("<i", 4_600_000)))))], 2)
    item("TEST_Flight", "FlightController", [(ifcs, f.add(ifcs, struct.pack("<3f", 217.0, 465.0, 1150.0)))], 3)
    item("TEST_Seat", "Seat", [], 4)

    def entries(rows: list[tuple[str, bytes, tuple[int, int] | None]]) -> bytes:
        packed_rows = []
        for class_name, reference, nested in rows:
            pointer = struct.pack("<II", *nested) if nested else struct.pack("<II", NULL, NULL)
            packed_rows.append(f.text(class_name) + struct.pack("<I", 0) + reference + pointer)
        return f.array(entry, packed_rows)

    no_reference = b"\x00" * 16
    seat_loadout = f.add(manual, entries([("TEST_Flight", no_reference, None)]))
    ship_loadout = f.add(manual, entries([
        ("TEST_Tank_H", no_reference, None),
        ("test_tank_h", no_reference, None),  # names are matched without case
        ("", guid(2), None),  # by reference
        ("TEST_Seat", no_reference, (manual, seat_loadout)),
        ("", no_reference, None),
        ("TEST_Missing", no_reference, None),
    ]))
    ship_parts = [
        (vehicle, f.add(vehicle, struct.pack("<i", 3) + f.text("@test_career") + f.text("@test_role_missing") + struct.pack("<3f", 26.5, 37.5, 11.5))),
        (default, f.add(default, struct.pack("<II", manual, ship_loadout))),
    ]
    f.record("EntityClassDefinition.TEST_Hauler", entity, f.add(entity, f.pointers(ship_parts)), guid(5))
    prop = [(vehicle, f.add(vehicle, struct.pack("<i", 0) + f.text("") + f.text("") + struct.pack("<3f", 0, 0, 0)))]
    f.record("EntityClassDefinition.TEST_Prop", entity, f.add(entity, f.pointers(prop)), guid(6))
    return f.build()


GLOBAL_INI = "﻿test_career=Test Career\ntest_unused=Never asked\n"


def specs_from(database: bytes) -> dict:
    keys = spec_keys(DataForge(database))
    wanted = {str(specs[field]).lower() for specs in keys.values() for field in ("vehicleCareer", "vehicleRole") if field in specs}
    return specs_of(keys, read_labels(GLOBAL_INI, wanted))


class SpecTests(unittest.TestCase):
    def test_only_vehicles_and_only_what_they_tell(self) -> None:
        self.assertEqual(specs_from(build_database()), {
            "test_hauler": {
                "crew": 3, "size": [37.5, 26.5, 11.5], "scm": 217, "boost": 465, "max": 1150,
                "hydrogen": 7.8, "quantum": 4.6, "career": "Test Career",
            },
        })

    def test_the_raw_keys_before_the_texts(self) -> None:
        keys = spec_keys(DataForge(build_database()))
        self.assertEqual((keys["test_hauler"]["vehicleCareer"], keys["test_hauler"]["vehicleRole"]), ("test_career", "test_role_missing"))
        self.assertNotIn("test_tank_h", keys)

    def test_telemetry_class_names_are_matched(self) -> None:
        ships = specs_from(build_database())
        self.assertEqual(specs_for(ships, "TEST_Hauler_200000304238")["crew"], 3)
        self.assertIsNone(specs_for(ships, "TEST_Other"))
        self.assertIsNone(specs_for(ships, None))

    def test_a_database_without_entities_is_refused(self) -> None:
        from test_mission_texts import CONTRACTS, build_database as contracts_database

        with self.assertRaises(GameDataError):
            spec_keys(DataForge(contracts_database(CONTRACTS)))


class CacheTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.live = root / "StarCitizen" / "LIVE"
        self.live.mkdir(parents=True)
        self.cache = root / "cache"
        write_p4k(self.live / "Data.p4k", [
            (mission_texts.DATABASE_ENTRY, *packed(build_database())),
            (INI_NAME, *packed(GLOBAL_INI.encode("utf-8"))),
        ])

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_read_once_then_from_the_cache(self) -> None:
        first = load_ship_specs(self.live, self.cache)
        self.assertEqual(first["test_hauler"]["scm"], 217)
        self.assertIn("ships", json.loads((self.cache / "ship-specs-LIVE.json").read_text(encoding="utf-8")))
        with mock.patch.object(ship_specs, "read_ship_specs") as read:
            self.assertEqual(load_ship_specs(self.live, self.cache), first)
        read.assert_not_called()
        (summary,) = game_data_summary(self.cache)
        self.assertEqual(summary["specs"], 1)


class StateTests(unittest.TestCase):
    """The state message carries the flown ship's specs only, and never waits for the game's files."""

    def setUp(self) -> None:
        from web_app import TelemetryWebApp

        self.app = TelemetryWebApp()
        self.app.ship_specs = lambda _folder: {"test_hauler": {"crew": 3, "scm": 217}}
        self.app.game_log.path = Path("StarCitizen") / "LIVE" / "Game.log"

    def test_the_flown_ship(self) -> None:
        self.app.latest_values = {"vehicle.state.class_name": "TEST_Hauler_12"}
        self.assertEqual(self.app._state()["shipSpecs"], {"ship": "TEST_Hauler_12", "crew": 3, "scm": 217})

    def test_no_ship_or_unknown_ship(self) -> None:
        self.app.latest_values = {}
        self.assertIsNone(self.app._state()["shipSpecs"])
        self.app.latest_values = {"vehicle.state.class_name": "TEST_Other"}
        self.assertIsNone(self.app._state()["shipSpecs"])

    def test_not_read_yet(self) -> None:
        self.app.ship_specs = GameTable(Path("unused"), lambda *_args, **_kwargs: None, "ship specs")
        with mock.patch("threading.Thread"):
            self.app.latest_values = {"vehicle.state.class_name": "TEST_Hauler"}
            self.assertIsNone(self.app._state()["shipSpecs"])


if __name__ == "__main__":
    unittest.main()
