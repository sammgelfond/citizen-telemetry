"""Mission briefs read from the game's database. Every database, archive and text here is made
up in the test: never the game's own files or data."""

import os
import struct
import tempfile
import threading
import time
import unittest
import uuid
from pathlib import Path
from unittest import mock

import mission_texts
from game_data import GameDataError
from mission_texts import (
    BOOLEAN, CLASS, ENUM, GUID_TYPE, LOCALE, STRING,
    DataForge, GameTable, branch_folders, clean_text, contract_keys, contract_values, fill_values, game_data_summary,
    guid_text,
    load_mission_texts, mission_texts as texts_of, reload_game_data,
)
from item_names import load_item_names
from test_game_data import INI_NAME, PROFILE, PROFILE_NAME, cryxml, packed, write_p4k
import xml.etree.ElementTree as ElementTree

CONTRACT_A = "0a1b2c3d-1111-2222-3333-444455556666"
CONTRACT_B = "9f8e7d6c-aaaa-bbbb-cccc-ddddeeeeffff"
SUB_A = "12345678-9abc-def0-1234-56789abcdef0"


def stored_guid(text: str) -> bytes:
    """A GUID as DataForge stores it: each half byte-reversed."""
    raw = uuid.UUID(text).bytes
    return raw[7::-1] + raw[:7:-1]


class Strings:
    """A null-separated string table."""

    def __init__(self) -> None:
        self.data = bytearray()
        self.offsets: dict[str, int] = {}

    def __call__(self, value: str) -> int:
        if value not in self.offsets:
            self.offsets[value] = len(self.data)
            self.data += value.encode("utf-8") + b"\x00"
        return self.offsets[value]


def build_database(contracts: list[dict], version: int = 8, record_size: int = 36) -> bytes:
    """A small DataForge database: contracts with string overrides and sub-contracts, an
    unrelated class with other value types, and one record per contract.

    contracts: [{"id", "name", "params": [(param, key)], "tokens": [(token, [(value, variation)])],
    "subs": [{"id", "params", "tokens"}]}]. A token's options become a MissionPropertyValue_Integer."""
    names, texts = Strings(), Strings()
    structs: list[list[int]] = []
    properties: list[tuple[int, int, int, int]] = []
    sizes = {BOOLEAN: 1, STRING: 4, LOCALE: 4, ENUM: 4, GUID_TYPE: 16, 0x04: 4, 0x110: 8}

    def add_struct(name: str, parent: int | None, fields: list[tuple[str, int, int, int]]) -> int:
        size = structs[parent][4] if parent is not None else 0
        first = len(properties)
        for field_name, kind, array, field_struct in fields:
            properties.append((names(field_name), field_struct, kind, array))
            size += 8 if array else structs[field_struct][4] if kind == CLASS else sizes[kind]
        structs.append([names(name), 0xFFFFFFFF if parent is None else parent, len(fields), first, size])
        return len(structs) - 1

    param = add_struct("ContractStringParam", None, [("param", ENUM, 0, 0), ("value", LOCALE, 0, 0)])
    option = add_struct("MissionPropertyValueOption_Integer", None, [("value", 0x04, 0, 0), ("variation", 0x04, 0, 0)])
    integer = add_struct("MissionPropertyValue_Integer", None, [("options", CLASS, 1, option)])
    prop = add_struct("MissionProperty", None, [
        ("missionVariableName", STRING, 0, 0), ("extendedTextToken", STRING, 0, 0), ("value", 0x110, 0, 0),
    ])
    overrides = add_struct("ContractParamOverrides", None, [
        ("stringParamOverrides", CLASS, 1, param), ("propertyOverrides", CLASS, 1, prop),
    ])
    sub = add_struct("SubContract", None, [
        ("stringParamOverrides", CLASS, 1, param), ("propertyOverrides", CLASS, 1, prop), ("id", GUID_TYPE, 0, 0),
    ])
    base = add_struct("ContractBase", None, [
        ("id", GUID_TYPE, 0, 0), ("debugName", STRING, 0, 0),
        ("paramOverrides", CLASS, 0, overrides), ("subContracts", CLASS, 1, sub),
    ])
    contract = add_struct("Contract", base, [("notForRelease", BOOLEAN, 0, 0)])
    other = add_struct("Unrelated", None, [("count", 0x04, 0, 0), ("link", 0x110, 0, 0), ("id", GUID_TYPE, 0, 0)])

    param_rows = bytearray()
    param_count = 0

    def params(items: list[tuple[str, str]]) -> bytes:
        nonlocal param_count, param_rows
        first = param_count
        for name, key in items:
            param_rows += struct.pack("<II", texts(name), texts(key))
            param_count += 1
        return struct.pack("<II", len(items), first)

    prop_rows, integer_rows, option_rows = bytearray(), bytearray(), bytearray()
    counts = {"prop": 0, "integer": 0, "option": 0}

    def props(items: list[tuple[str, list[tuple[int, int]]]]) -> bytes:
        first = counts["prop"]
        for token, options in items:
            integer_rows.extend(struct.pack("<II", len(options), counts["option"]))
            for value, variation in options:
                option_rows.extend(struct.pack("<ii", value, variation))
                counts["option"] += 1
            prop_rows.extend(struct.pack("<IIII", texts(f"{token}_BP"), texts(token), integer, counts["integer"]))
            counts["integer"] += 1
            counts["prop"] += 1
        return struct.pack("<II", len(items), first)

    sub_rows = bytearray()
    sub_count = 0
    contract_rows = bytearray()
    for item in contracts:
        own = params(item.get("params", [])) + props(item.get("tokens", []))
        first_sub = sub_count
        for child in item.get("subs", []):
            sub_rows += params(child.get("params", [])) + props(child.get("tokens", [])) + stored_guid(child["id"])
            sub_count += 1
        contract_rows += (
            stored_guid(item["id"]) + struct.pack("<I", texts(item["name"])) + own
            + struct.pack("<II", len(item.get("subs", [])), first_sub) + b"\x00"
        )
    other_rows = struct.pack("<iII", 7, 0xFFFFFFFF, 0xFFFFFFFF) + stored_guid(CONTRACT_A)  # not a contract
    blocks = [
        (param, param_count, param_rows), (option, counts["option"], option_rows),
        (integer, counts["integer"], integer_rows), (prop, counts["prop"], prop_rows), (sub, sub_count, sub_rows), (contract, len(contracts), contract_rows), (other, 1, other_rows)]
    records = bytearray()
    for number, item in enumerate(contracts):
        record = struct.pack("<III", names(f"Contract.{item['name']}"), texts(f"libs/test/{item['name']}.xml"), 0)
        if record_size == 36:
            record += struct.pack("<I", contract)
        records += record + stored_guid(item["id"]) + struct.pack("<HH", number, 0)
    for index, entry in enumerate(structs):
        names(f"unused_{index}")  # names not used by anything are normal
    header = struct.pack("<II", 0, version) + b"\x00" * 8
    header += struct.pack("<5I", len(structs), len(properties), 0, len(blocks), len(contracts))
    header += struct.pack("<19I", *([0] * 19))
    header += struct.pack("<2I", len(texts.data), len(names.data))
    body = b"".join(struct.pack("<IIHHI", *entry) for entry in structs)
    body += b"".join(struct.pack("<IHHHH", name, field_struct, kind, array, 0) for name, field_struct, kind, array in properties)
    body += b"".join(struct.pack("<II", count, index) for index, count, _rows in blocks)
    body += bytes(records) + bytes(texts.data) + bytes(names.data)
    body += b"".join(bytes(rows) for _index, _count, rows in blocks)
    return header + body


CONTRACTS = [
    {
        "id": CONTRACT_A, "name": "Test_Patrol",
        "params": [("Title", "@test_patrol_title"), ("Description", "@Test_Patrol_Desc")],
        # A fixed scrip reward, a bonus the game picks among two values, a bounty around a value.
        "tokens": [("ScripAmount", [(4, 0)]), ("BonusAmount", [(1, 0), (2, 0)]), ("Bounty", [(1500, 100)])],
        "subs": [{"id": SUB_A, "params": [("Title", "@test_patrol_sub_title")], "tokens": [("scripamount", [(12500, 0)])]}],
    },
    {"id": CONTRACT_B, "name": "Test_Salvage", "params": [("Title", "@LOC_UNINITIALIZED")]},
]
GLOBAL_INI = (
    "﻿test_patrol_title=Patrol the ~mission(Location|Address) Area\n"
    "test_patrol_desc,P=Fly to <EM4>~mission(Location|Address)</EM4>.\\n\\n\\n\\nPayment: ~mission(ScripAmount) scrip, ~mission(BonusAmount) bonus.\\nDispatch\n"
    "test_patrol_sub_title=Patrol: Second Leg\n"
    "test_unused=Never asked\n"
)


class DatabaseTests(unittest.TestCase):
    def test_guids_read_like_the_game_log_writes_them(self) -> None:
        self.assertEqual(guid_text(stored_guid(CONTRACT_A)), CONTRACT_A)
        with self.assertRaises(GameDataError):
            guid_text(b"short")

    def test_contracts_and_sub_contracts_have_their_text_keys(self) -> None:
        keys = contract_keys(DataForge(build_database(CONTRACTS)))
        self.assertEqual(keys[CONTRACT_A], {"Title": "test_patrol_title", "Description": "Test_Patrol_Desc"})
        # A sub-contract keeps its parent's texts unless it has its own.
        self.assertEqual(keys[SUB_A], {"Title": "test_patrol_sub_title", "Description": "Test_Patrol_Desc"})
        self.assertEqual(keys[CONTRACT_B], {})  # LOC_UNINITIALIZED means no text
        self.assertEqual(set(keys), {CONTRACT_A, SUB_A, CONTRACT_B})

    def test_the_older_record_size_is_read_too(self) -> None:
        keys = contract_keys(DataForge(build_database(CONTRACTS, record_size=32)))
        self.assertIn(SUB_A, keys)

    def test_an_unknown_version_or_a_damaged_file_is_refused(self) -> None:
        with self.assertRaisesRegex(GameDataError, "version"):
            DataForge(build_database(CONTRACTS, version=9))
        with self.assertRaisesRegex(GameDataError, "layout"):
            DataForge(build_database(CONTRACTS)[:-3])
        with self.assertRaises(GameDataError):
            DataForge(b"\x00\x00\x00\x00\x08\x00\x00\x00")


    def test_contracts_fix_the_numbers_their_brief_quotes(self) -> None:
        values = contract_values(DataForge(build_database(CONTRACTS)))
        # One option and no variation only: the game picks the others when the mission starts.
        self.assertEqual(values[CONTRACT_A], {"scripamount": "4"})
        # A sub-contract keeps its parent's numbers unless it sets its own.
        self.assertEqual(values[SUB_A], {"scripamount": "12,500"})
        self.assertNotIn(CONTRACT_B, values)


class TextTests(unittest.TestCase):
    def test_fixed_numbers_fill_their_placeholder_only(self) -> None:
        values = {"scripamount": "4"}
        self.assertEqual(
            fill_values("Pay ~mission(ScripAmount) or ~MISSION(scripAmount|Number), at ~mission(Location|Address).", values),
            "Pay 4 or 4, at ~mission(Location|Address).",
        )
        self.assertEqual(clean_text(fill_values("~mission(Amount) left", values)), "[Amount] left")

    def test_texts_are_made_plain(self) -> None:
        self.assertEqual(
            clean_text("Hi <EM4>pilot</EM4>,\\n\\n\\n\\nmeet at ~mission(Location|Address)  near ~mission(TargetName|First).\\n"),
            "Hi pilot,\n\nmeet at [Location] near [Target Name].",
        )
        self.assertEqual(clean_text("~mission(Item1|SerialNumber) and ~mission()"), "[Item 1] and […]")
        self.assertEqual(clean_text("x" * 50, limit=10), "x" * 9 + "…")

    def test_only_contracts_with_a_text_are_kept(self) -> None:
        keys = contract_keys(DataForge(build_database(CONTRACTS)))
        labels = {"TEST_PATROL_TITLE": "Patrol", "test_patrol_desc": "Go\\nnow", "test_patrol_sub_title": "  "}
        texts = texts_of(keys, labels)
        self.assertEqual(texts[CONTRACT_A], {"title": "Patrol", "description": "Go\nnow"})
        self.assertEqual(texts[SUB_A], {"description": "Go\nnow"})
        self.assertNotIn(CONTRACT_B, texts)


class CacheTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.branch = root / "StarCitizen" / "LIVE"
        self.branch.mkdir(parents=True)
        self.cache = root / "cache"
        write_p4k(self.branch / "Data.p4k", [
            ("Data\\Objects\\filler.bin", 0, b"x" * 100, 100),
            (mission_texts.DATABASE_ENTRY, *packed(build_database(CONTRACTS))),
            (mission_texts.LOCALIZATION_ENTRY, *packed(GLOBAL_INI.encode("utf-8"))),
        ])

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_reads_the_archive_once_then_the_cache(self) -> None:
        texts = load_mission_texts(self.branch, self.cache)
        self.assertEqual(texts[CONTRACT_A], {
            "title": "Patrol the [Location] Area",
            "description": "Fly to [Location].\n\nPayment: 4 scrip, [Bonus Amount] bonus.\nDispatch",
        })
        self.assertEqual(texts[SUB_A]["title"], "Patrol: Second Leg")
        self.assertIn("Payment: 12,500 scrip,", texts[SUB_A]["description"])
        self.assertTrue((self.cache / "mission-texts-LIVE.json").is_file())
        with mock.patch.object(mission_texts, "read_mission_texts", side_effect=AssertionError("read again")):
            self.assertEqual(load_mission_texts(self.branch, self.cache), texts)

    def test_a_patched_archive_is_read_again(self) -> None:
        load_mission_texts(self.branch, self.cache)
        p4k = self.branch / "Data.p4k"
        later = time.time() + 100
        os.utime(p4k, (later, later))
        with mock.patch.object(mission_texts, "read_mission_texts", return_value={}) as read:
            self.assertEqual(load_mission_texts(self.branch, self.cache), {})
        read.assert_called_once()

    def test_a_branch_without_archive_has_no_texts(self) -> None:
        self.assertIsNone(load_mission_texts(self.branch.parent / "PTU", self.cache))

    def test_an_archive_without_a_database_is_an_error(self) -> None:
        write_p4k(self.branch / "Data.p4k", [("Data\\Objects\\filler.bin", 0, b"x", 1)])
        with self.assertRaises(GameDataError):
            load_mission_texts(self.branch, self.cache)


class MissionTextsTests(unittest.TestCase):
    def wait(self, texts: GameTable, folder: Path) -> dict:
        for _ in range(200):
            table = texts(folder)
            if table is not None:
                return table
            time.sleep(0.01)
        self.fail("the texts never arrived")

    def test_the_first_ask_never_waits_and_the_archive_is_read_once(self) -> None:
        release = threading.Event()
        calls = []

        def loader(folder: Path, cache: Path) -> dict:
            calls.append(folder)
            release.wait(5)
            return {CONTRACT_A: {"description": "Brief"}}

        texts = GameTable(Path("cache"), loader)
        self.assertIsNone(texts(Path("LIVE")))
        self.assertIsNone(texts(Path("LIVE")))  # still reading
        release.set()
        self.assertEqual(self.wait(texts, Path("LIVE")), {CONTRACT_A: {"description": "Brief"}})
        self.assertEqual(calls, [Path("LIVE")])

    def test_a_failed_read_gives_no_texts_and_says_why(self) -> None:
        def loader(folder: Path, cache: Path) -> dict:
            raise GameDataError("Unknown game database version 9.")

        texts = GameTable(Path("cache"), loader)
        texts(Path("LIVE"))
        self.assertEqual(self.wait(texts, Path("LIVE")), {})
        self.assertIn("version 9", texts.error)


class ReloadTests(unittest.TestCase):
    """SETTINGS → RELOAD GAME DATA."""

    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.game = root / "StarCitizen"
        self.live = self.game / "LIVE"
        self.live.mkdir(parents=True)
        (self.game / "PTU").mkdir()  # installed once, archive gone: nothing to read there
        self.cache = root / "cache"
        write_p4k(self.live / "Data.p4k", [
            (PROFILE_NAME, *packed(cryxml(ElementTree.fromstring(PROFILE)))),
            (mission_texts.DATABASE_ENTRY, *packed(build_database(CONTRACTS))),
            (INI_NAME, *packed(GLOBAL_INI.encode("utf-8"))),
        ])
        (self.live / "build_manifest.id").write_text('{"Data": {"Version": "9.9.1.2"}}', encoding="utf-8")

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_only_branches_with_an_archive_are_read(self) -> None:
        self.assertEqual(branch_folders([self.game, self.game / "missing"]), [self.live])

    def test_reload_reads_the_archive_again_even_with_a_cache(self) -> None:
        texts = GameTable(self.cache)
        first = reload_game_data([self.game], self.cache, {"missions": texts})
        self.assertEqual(first, [{"branch": "LIVE", "version": "9.9.1.2", "keys": first[0]["keys"], "missions": 2, "error": None}])
        self.assertGreater(first[0]["keys"], 0)
        self.assertEqual(texts(self.live)[SUB_A]["title"], "Patrol: Second Leg")  # handed out at once
        with mock.patch.object(mission_texts, "read_mission_texts", return_value={}) as read:
            again = reload_game_data([self.game], self.cache, {"missions": texts})
        read.assert_called_once()
        self.assertEqual(again[0]["missions"], 0)
        self.assertEqual(texts(self.live), {})

    def test_a_reload_that_fails_says_why_per_branch(self) -> None:
        texts = GameTable(self.cache)
        with mock.patch.object(mission_texts, "read_mission_texts", side_effect=GameDataError("Unknown game database version 9.")):
            result = reload_game_data([self.game], self.cache, {"missions": texts})
        self.assertEqual(result[0]["missions"], None)
        self.assertIn("version 9", result[0]["error"])

    def test_the_summary_tells_what_each_branch_cache_holds(self) -> None:
        self.assertEqual(game_data_summary(self.cache), [])
        reload_game_data([self.game], self.cache, {"missions": GameTable(self.cache)})
        (self.cache / "mission-texts-PTU.json").write_text("not json", encoding="utf-8")
        summary = game_data_summary(self.cache)
        self.assertEqual(len(summary), 1)
        self.assertEqual(summary[0]["branch"], "LIVE")
        self.assertEqual(summary[0]["version"], "9.9.1.2")
        self.assertEqual(summary[0]["missions"], 2)  # the contract without text is not kept
        self.assertGreater(summary[0]["keys"], 0)


class GameDataRouteTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        from aiohttp.test_utils import TestClient, TestServer
        from web_app import TelemetryWebApp

        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.app = TelemetryWebApp()
        self.app.game_folders = [root / "StarCitizen"]
        self.app.game_data_dir = root / "cache"
        self.app.mission_texts = GameTable(self.app.game_data_dir)
        self.app.item_names = GameTable(self.app.game_data_dir, load_item_names, "item names")
        live = root / "StarCitizen" / "LIVE"
        live.mkdir(parents=True)
        write_p4k(live / "Data.p4k", [
            (mission_texts.DATABASE_ENTRY, *packed(build_database(CONTRACTS))),
            (INI_NAME, *packed(GLOBAL_INI.encode("utf-8"))),
        ])
        self.client = TestClient(TestServer(self.app._create_http_app()))
        await self.client.start_server()

    async def asyncTearDown(self) -> None:
        await self.client.close()
        self.directory.cleanup()

    async def test_reload_then_summary(self) -> None:
        response = await self.client.get("/api/game-data")
        self.assertEqual(await response.json(), {"branches": []})
        response = await self.client.post("/api/game-data/reload", json={})
        self.assertEqual(response.status, 200)
        (branch,) = (await response.json())["branches"]
        self.assertEqual((branch["branch"], branch["keys"], branch["missions"]), ("LIVE", None, 2))
        self.assertIn("defaultProfile", branch["error"])  # this archive has no keys, the briefs are still read
        summary = (await (await self.client.get("/api/game-data")).json())["branches"]
        self.assertEqual(summary[0]["missions"], 2)

    async def test_no_game_found_is_said(self) -> None:
        self.app.game_folders = []
        response = await self.client.post("/api/game-data/reload", json={})
        self.assertEqual(response.status, 404)
        self.assertIn("not found", (await response.json())["error"])

    def test_the_phone_cannot_reload(self) -> None:
        routes = {resource.canonical for resource in self.app._create_remote_app().router.resources()}
        self.assertNotIn("/api/game-data/reload", routes)


if __name__ == "__main__":
    unittest.main()
