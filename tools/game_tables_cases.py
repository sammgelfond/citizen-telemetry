"""Made-up Data.p4k archives with a made-up game database, and the Python app's answers, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/game_tables_cases.py
It writes src-tauri/tests/data/game_tables.json. It never reads the player's game: its archives are made here, by
the original app's own test helpers.
"""

import base64
import json
import random
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT.parent / "citizen_telemetry"
sys.path[:0] = [str(ORIGINAL / "app"), str(ORIGINAL / "tests")]

import test_item_names  # noqa: E402
import test_mission_texts  # noqa: E402
import test_ship_specs  # noqa: E402
from game_data import GameDataError  # noqa: E402
from item_names import _label, read_item_names  # noqa: E402
from mission_texts import DATABASE_ENTRY, clean_text, read_mission_texts  # noqa: E402
from ship_specs import read_ship_specs  # noqa: E402
from test_game_data import INI_NAME, packed, write_p4k  # noqa: E402

random.seed(8)


def case(name: str, database: bytes, texts: str) -> dict:
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "Data.p4k"
        write_p4k(path, [("Data\\filler.bin", 0, b"x" * 100, 100), (DATABASE_ENTRY, *packed(database)), (INI_NAME, *packed(texts.encode("utf-8")))])
        tables, problem = {}, False
        for field, read in (("missions", read_mission_texts), ("names", read_item_names), ("specs", read_ship_specs)):
            try:
                tables[field] = read(path)
            except (GameDataError, struct.error):
                tables[field], problem = {}, True
        return {"name": name, "archive": base64.b64encode(path.read_bytes()).decode(), "tables": tables, "problem": problem}


def many_contracts() -> tuple[list[dict], str]:
    pick = random.choice

    def guid() -> str:
        raw = "%032x" % random.getrandbits(128)
        return "-".join((raw[:8], raw[8:12], raw[12:16], raw[16:20], raw[20:]))

    def content() -> dict:
        keys = ["@made_up_1", "@MADE_UP_2", "made_up_3", "@missing", "@LOC_EMPTY", "", "@loc_uninitialized"]
        params = [(param, pick(keys)) for param in ("Title", "Description", "Other") if random.random() < 0.7]
        options = lambda: [(pick([0, 4, -12500, 1234567]), pick([0, 0, 0, 5])) for _ in range(pick([0, 1, 1, 1, 2]))]
        return {"params": params, "tokens": [(pick(["ScripAmount", " scripamount", "Bonus", " "]), options()) for _ in range(pick([0, 1, 3]))]}

    contracts = [
        {"id": guid(), "name": f"Made_Up_{n}", **content(), "subs": [{"id": guid(), **content()} for _ in range(pick([0, 1, 3]))]} for n in range(40)
    ]
    texts = "made_up_1=One ~mission(ScripAmount) for ~mission(bonus|Number)\nMade_Up_2,P=Two\\n\\n\\n<EM4>~mission(Item_one2Two)</EM4> = ~MISSION(SCRIPAMOUNT)\nno line\nmade_up_3= \n"
    return contracts, texts


def more_entities() -> bytes:
    pick = random.choice
    keys = ["@item_a", "@ITEM_B", " @item_c ", "@LOC_PLACEHOLDER", "", "@missing", "@item_draft", None]
    return test_item_names.build_database([(f"TEST_Thing_{n}", pick(keys), pick(keys)) for n in range(60)], record_size=32)


def texts() -> list[dict]:
    parts = ["~mission(Location|Address)", "~mission()", "~mission(Item1|X)", "~mission(_a_bC_)", "~mission(éTé9)", "<EM4>", "</EM4>", "<=", "a < b > c", "\\n", "\\n\\n\\n\\n",
             "\\t", "  ", "Placeholder", "word", "Été", "~x(y", "x" * 30, "\\n \\n \\n", "~action(a|b)", "…"]
    made = ["", " ", "<= PLACEHOLDER =>", "<br> x", "x" * 60, "x" * 61, "x" * 58 + "  yz", "y" * 79 + " z", *("".join(random.choices(parts, k=random.randint(1, 7))) for _ in range(300))]
    return [{"text": text, "clean": clean_text(text, limit=60), "label": _label(text)} for text in made]


def damaged() -> bytes:
    """A database whose header is right and whose last instance points nowhere."""
    database = bytearray(test_item_names.build_database())
    database[-8:] = struct.pack("<II", 3, 0x7FFFFFF0)
    return bytes(database)


contracts, contract_texts = many_contracts()
item_texts = "item_a=Thing A\nitem_b=" + "Very Long Thing " * 9 + "\nitem_c=Thing\\nC\nitem_draft=<= PLACEHOLDER =>\n"
archives = [
    case("contracts", test_mission_texts.build_database(test_mission_texts.CONTRACTS), test_mission_texts.GLOBAL_INI),
    case("the older record size", test_mission_texts.build_database(test_mission_texts.CONTRACTS, record_size=32), test_mission_texts.GLOBAL_INI),
    case("many contracts", test_mission_texts.build_database(contracts), contract_texts),
    case("names", test_item_names.build_database(), test_item_names.GLOBAL_INI),
    case("many names", more_entities(), item_texts),
    case("specs", test_ship_specs.build_database(), test_ship_specs.GLOBAL_INI),
    case("a damaged item", damaged(), test_item_names.GLOBAL_INI),
]
path = ROOT / "src-tauri" / "tests" / "data" / "game_tables.json"
path.write_text(json.dumps({"archives": archives, "texts": texts()}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
for item in archives:
    print(item["name"], {field: len(table) for field, table in item["tables"].items()}, item["problem"])
print(path.stat().st_size, "bytes")
