"""Ship and weapon names read from the game's database. Every database, archive and text here is
made up in the test: never the game's own files or data."""

import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import item_names
import mission_texts
from game_data import GameDataError
from item_names import item_name, item_names as names_of, load_item_names, name_keys, read_labels
from mission_texts import CLASS, ENUM, LOCALE, STRONG, DataForge, GameTable, game_data_summary, reload_game_data
from test_game_data import INI_NAME, packed, write_p4k
from test_mission_texts import Strings

NULL = 0xFFFFFFFF
# (class name, name key, short name key); None: no SAttachableComponentParams at all.
ENTITIES = [
    ("TEST_Blaster_S3", "@item_NameTEST_Blaster_S3", "@item_NameTEST_Blaster_S3_short"),
    ("TEST_Hauler", "@vehicle_NameTEST_Hauler_Deluxe", "@LOC_UNINITIALIZED"),  # not item_Name<class>
    ("TEST_Template", "@LOC_PLACEHOLDER", "@LOC_PLACEHOLDER"),
    ("TEST_Scenery", None, None),
    ("TEST_Draft", "@item_NameTEST_Draft", ""),
]
GLOBAL_INI = (
    "﻿item_NameTEST_Blaster_S3=Sparkler S3 Blaster\n"
    "item_nametest_blaster_s3_short=Sparkler\n"
    "vehicle_NameTEST_Hauler_Deluxe,P=Test Works Hauler Deluxe\n"
    "item_NameTEST_Draft=<= PLACEHOLDER =>\n"
    "item_NameTEST_Unused=Never asked\n"
)


def build_database(entities=ENTITIES, record_size: int = 36) -> bytes:
    """A small DataForge database: entity classes whose Components (strong pointers) hold an
    SAttachableComponentParams with a localized name, another component, and an unrelated record."""
    names, texts = Strings(), Strings()
    structs: list[list[int]] = []
    properties: list[tuple[int, int, int, int]] = []
    sizes = {LOCALE: 4, ENUM: 4, 0x04: 4}

    def add_struct(name: str, fields: list[tuple[str, int, int, int]]) -> int:
        first, size = len(properties), 0
        for field_name, kind, array, field_struct in fields:
            properties.append((names(field_name), field_struct, kind, array))
            size += 8 if array else structs[field_struct][4] if kind == CLASS else sizes[kind]
        structs.append([names(name), NULL, len(fields), first, size])
        return len(structs) - 1

    localization = add_struct("SCItemLocalization", [("Name", LOCALE, 0, 0), ("ShortName", LOCALE, 0, 0)])
    definition = add_struct("SItemDefinition", [("Type", ENUM, 0, 0), ("Localization", CLASS, 0, localization)])
    attachable = add_struct("SAttachableComponentParams", [("AttachDef", CLASS, 0, definition)])
    other = add_struct("SOtherParams", [("count", 0x04, 0, 0)])
    entity = add_struct("EntityClassDefinition", [("Components", STRONG, 1, 0)])

    strong = bytearray()
    attach_rows, other_rows, entity_rows = bytearray(), bytearray(), bytearray()
    attach_count = 0
    for number, (_class_name, name_key, short_key) in enumerate(entities):
        pointers = [(other, number), (NULL, NULL)]  # another component and an empty pointer first
        if name_key is not None:
            attach_rows += struct.pack("<III", texts("WeaponGun"), texts(name_key), texts(short_key or ""))
            pointers.append((attachable, attach_count))
            attach_count += 1
        entity_rows += struct.pack("<II", len(pointers), len(strong) // 8)
        strong += b"".join(struct.pack("<II", *pointer) for pointer in pointers)
        other_rows += struct.pack("<i", number)
    blocks = [(attachable, attach_count, attach_rows), (other, len(entities), other_rows), (entity, len(entities), entity_rows)]

    records = bytearray()
    rows = [(f"EntityClassDefinition.{name}", entity, number) for number, (name, _n, _s) in enumerate(entities)]
    rows.append(("SOtherParams.TEST_Blaster_S3", other, 0))  # same name, not an entity class
    for name, index, number in rows:
        record = struct.pack("<II", names(name), texts(f"libs/test/{name}.xml"))
        record += struct.pack("<II", 0, index) if record_size == 36 else struct.pack("<I", index)
        records += record + b"\x00" * 16 + struct.pack("<HH", number, 0)
    counts = [0] * 19
    counts[15] = len(strong) // 8  # the strong pointer array
    header = struct.pack("<II", 0, 8) + b"\x00" * 8
    header += struct.pack("<5I", len(structs), len(properties), 0, len(blocks), len(rows))
    header += struct.pack("<19I", *counts)
    header += struct.pack("<2I", len(texts.data), len(names.data))
    body = b"".join(struct.pack("<IIHHI", *entry) for entry in structs)
    body += b"".join(struct.pack("<IHHHH", name, field_struct, kind, array, 0) for name, field_struct, kind, array in properties)
    body += b"".join(struct.pack("<II", count, index) for index, count, _rows in blocks)
    body += bytes(records) + bytes(strong) + bytes(texts.data) + bytes(names.data)
    body += b"".join(bytes(rows) for _index, _count, rows in blocks)
    return header + body


def keys_of(database: bytes) -> dict:
    return name_keys(DataForge(database))


class NameKeyTests(unittest.TestCase):
    def test_the_key_comes_from_the_record_not_the_class_name(self) -> None:
        self.assertEqual(keys_of(build_database()), {
            "test_blaster_s3": ("item_NameTEST_Blaster_S3", "item_NameTEST_Blaster_S3_short"),
            "test_hauler": ("vehicle_NameTEST_Hauler_Deluxe", None),
            "test_draft": ("item_NameTEST_Draft", None),
        })

    def test_older_record_layout(self) -> None:
        self.assertEqual(set(keys_of(build_database(record_size=32))), {"test_blaster_s3", "test_hauler", "test_draft"})

    def test_a_database_without_item_classes_is_refused(self) -> None:
        from test_mission_texts import CONTRACTS, build_database as contracts_database

        with self.assertRaises(GameDataError):
            keys_of(contracts_database(CONTRACTS))


class NameTests(unittest.TestCase):
    def setUp(self) -> None:
        keys = keys_of(build_database())
        wanted = {key.lower() for pair in keys.values() for key in pair if key}
        self.names = names_of(keys, read_labels(GLOBAL_INI, wanted))

    def test_english_names_with_a_short_one_when_it_differs(self) -> None:
        self.assertEqual(self.names, {
            "test_blaster_s3": {"name": "Sparkler S3 Blaster", "short": "Sparkler"},
            "test_hauler": {"name": "Test Works Hauler Deluxe"},
        })

    def test_telemetry_names_are_matched_without_case_or_instance_number(self) -> None:
        self.assertEqual(item_name(self.names, "TEST_Blaster_S3_200000305711")["short"], "Sparkler")
        self.assertEqual(item_name(self.names, "Test_Hauler")["name"], "Test Works Hauler Deluxe")
        self.assertIsNone(item_name(self.names, "TEST_Unknown_12"))
        self.assertIsNone(item_name(self.names, None))
        self.assertIsNone(item_name(self.names, "200000305711"))

    def test_long_names_are_cut(self) -> None:
        names = names_of({"x": ("k", None)}, {"k": "A" * 200})
        self.assertEqual(len(names["x"]["name"]), item_names.MAX_NAME)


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
        first = load_item_names(self.live, self.cache)
        self.assertEqual(first["test_blaster_s3"]["name"], "Sparkler S3 Blaster")
        self.assertIn("names", json.loads((self.cache / "item-names-LIVE.json").read_text(encoding="utf-8")))
        with mock.patch.object(item_names, "read_item_names") as read:
            self.assertEqual(load_item_names(self.live, self.cache), first)
        read.assert_not_called()

    def test_reload_and_summary_count_the_names(self) -> None:
        tables = {"missions": GameTable(self.cache), "names": GameTable(self.cache, load_item_names, "item names")}
        (result,) = reload_game_data([self.live.parent], self.cache, tables)
        self.assertEqual(result["names"], 2)
        self.assertEqual(result["missions"], 0)  # no contracts in this archive
        self.assertIn("defaultProfile", result["error"])  # nor keys: said, and the names are still read
        (summary,) = game_data_summary(self.cache)
        self.assertEqual(summary["names"], 2)

    def test_no_archive_no_names(self) -> None:
        self.assertIsNone(load_item_names(self.live.parent / "PTU", self.cache))


class StateTests(unittest.TestCase):
    """The state message names only what is on screen, and never waits for the game's files."""

    def setUp(self) -> None:
        from web_app import TelemetryWebApp

        self.app = TelemetryWebApp()
        self.asked: list[Path] = []
        table = {"test_blaster_s3": {"name": "Sparkler S3 Blaster", "short": "Sparkler"}, "test_hauler": {"name": "Hauler"}}

        def names(folder: Path) -> dict:
            self.asked.append(folder)
            return table

        self.app.item_names = names
        self.app.game_log.path = Path("StarCitizen") / "LIVE" / "Game.log"

    def test_the_ship_and_weapons_on_screen_get_their_names(self) -> None:
        self.app.latest_values = {
            "vehicle.state.class_name": "TEST_Hauler",
            "weapons.weapons.0.name": "TEST_Blaster_S3_200000305711",
            "weapons.weapons.1.name": "TEST_Unknown_S1_200000305712",
            "weapons.weapons.0.is_powered": True,
            "actor.state.seat_name": "TEST_Blaster_S3",
        }
        self.assertEqual(self.app._state()["itemNames"], {
            "TEST_Blaster_S3_200000305711": {"name": "Sparkler S3 Blaster", "short": "Sparkler"},
            "TEST_Hauler": {"name": "Hauler"},
        })
        self.assertEqual(self.asked, [Path("StarCitizen") / "LIVE"])

    def test_nothing_to_name_reads_nothing(self) -> None:
        self.app.latest_values = {"actor.vitals.heart_rate": 70}
        self.assertEqual(self.app._state()["itemNames"], {})
        self.assertEqual(self.asked, [])

    def test_no_game_log_no_names(self) -> None:
        self.app.game_log.path = None
        self.app.latest_values = {"vehicle.state.class_name": "TEST_Hauler"}
        self.assertEqual(self.app._state()["itemNames"], {})


if __name__ == "__main__":
    unittest.main()
