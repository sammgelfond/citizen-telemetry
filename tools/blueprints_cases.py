"""A made-up Data.p4k whose game database has blueprints, and what the app must read in it, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/blueprints_cases.py
It writes src-tauri/tests/data/blueprints.json. The Python app reads no blueprints: the answer is written here, by
hand. It never reads the player's game: the archive is made here, with the original app's test helpers.
"""

import base64
import json
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT.parent / "citizen_telemetry"
sys.path[:0] = [str(ORIGINAL / "app"), str(ORIGINAL / "tests")]

from mission_texts import DATABASE_ENTRY  # noqa: E402
from test_game_data import INI_NAME, packed, write_p4k  # noqa: E402
from test_mission_texts import Strings  # noqa: E402

NULL = 0xFFFFFFFF
BOOLEAN, SINGLE, LOCALE, ENUM, CLASS, STRONG, REFERENCE = 0x01, 0x0B, 0x0D, 0x0F, 0x10, 0x110, 0x310
SIZES = {BOOLEAN: 1, SINGLE: 4, LOCALE: 4, ENUM: 4, STRONG: 8, REFERENCE: 20}
STRONG_ARRAY = 15  # bool, int8, int16, int32, int64, uint8, uint16, uint32, uint64, single, double, guid, string, locale, enum, strong…

# (record, item type, name key)
ITEMS = [
    ("TEST_Helmet", "Char_Armor_Helmet", "@item_test_helmet"),
    ("TEST_Undersuit", "Char_Armor_Undersuit", "@item_test_undersuit"),
    ("TEST_Rifle", "WeaponPersonal", "@item_test_rifle"),
    ("TEST_Rifle_Blue", "WeaponPersonal", "@item_test_rifle"),  # another blueprint, the same name
    ("TEST_Odd", "Unheard_Of", "@item_test_odd"),
    ("TEST_Draft", "WeaponGun", "@LOC_PLACEHOLDER"),
]
# (record, the item it makes or None, given by a mission)
BLUEPRINTS = [
    ("BP_CRAFT_test_helmet", "TEST_Helmet", True),
    ("BP_CRAFT_test_undersuit", "TEST_Undersuit", False),
    ("BP_CRAFT_test_rifle", "TEST_Rifle", False),
    ("BP_CRAFT_test_rifle_blue", "TEST_Rifle_Blue", True),
    ("BP_CRAFT_test_odd", "TEST_Odd", False),
    ("BP_CRAFT_test_draft", "TEST_Draft", True),  # no name in English: left out
    ("GlobalGenericDismantle", None, False),  # makes nothing
]
GLOBAL_INI = (
    "\ufeffitem_test_helmet=Test Helmet \"Rust\"\n"
    "item_Test_Undersuit,P=Test Undersuit\n"
    "item_test_rifle=Test Rifle\n"
    "item_test_odd=Odd Thing\n"
)
ANSWER = [
    ["Odd Thing", "Other", False],
    ["Test Helmet \"Rust\"", "Armor", True],
    ["Test Rifle", "Personal weapon", True],
    ["Test Undersuit", "Undersuit", False],
]


def guid(number: int) -> bytes:
    return struct.pack("<IIII", 0x51E7, number, 0, number * 7 + 1)


def build_database() -> bytes:
    names, texts = Strings(), Strings()
    structs, properties = [], []

    def add(name: str, fields: list[tuple[str, int, int, int]]) -> int:
        first, size = len(properties), 0
        for field, kind, array, target in fields:
            properties.append((names(field), target, kind, array))
            size += 8 if array else structs[target][4] if kind == CLASS else SIZES[kind]
        structs.append([names(name), NULL, len(fields), first, size])
        return len(structs) - 1

    localization = add("SCItemLocalization", [("Name", LOCALE, 0, 0), ("ShortName", LOCALE, 0, 0)])
    definition = add("SItemDefinition", [("Type", ENUM, 0, 0), ("Localization", CLASS, 0, localization)])
    attachable = add("SAttachableComponentParams", [("AttachDef", CLASS, 0, definition)])
    entity = add("EntityClassDefinition", [("Components", STRONG, 1, 0)])
    process = add("CraftingProcess_Creation", [("entityClass", REFERENCE, 0, entity)])
    blueprint = add("CraftingBlueprint", [("blueprintName", LOCALE, 0, 0), ("processSpecificData", STRONG, 0, 0)])
    record = add("CraftingBlueprintRecord", [("blueprint", STRONG, 0, 0)])
    reward = add("BlueprintReward", [("weight", SINGLE, 0, 0), ("blueprintRecord", REFERENCE, 0, record)])
    pool = add("BlueprintPoolRecord", [("useFirstElementAsDisplayName", BOOLEAN, 0, 0), ("blueprintRewards", CLASS, 1, reward)])

    rows = {index: bytearray() for index in range(len(structs))}
    counts = {index: 0 for index in range(len(structs))}
    strong = bytearray()
    records = []  # (name, struct, instance, guid)

    def instance(kind: int, data: bytes) -> int:
        rows[kind].extend(data)
        counts[kind] += 1
        return counts[kind] - 1

    item_guids = {}
    for number, (name, item_type, key) in enumerate(ITEMS):
        attach = instance(attachable, struct.pack("<III", texts(item_type), texts(key), texts("")))
        first = len(strong) // 8
        strong += struct.pack("<II", NULL, NULL) + struct.pack("<II", attachable, attach)  # an empty pointer first
        item_guids[name] = guid(100 + number)
        records.append((f"EntityClassDefinition.{name}", entity, instance(entity, struct.pack("<II", 2, first)), item_guids[name]))
    record_guids = {}
    for number, (name, item, _given) in enumerate(BLUEPRINTS):
        made = struct.pack("<II", NULL, NULL)
        if item:
            made = struct.pack("<II", process, instance(process, struct.pack("<I", 0) + item_guids[item]))
        inner = instance(blueprint, struct.pack("<I", texts("@LOC_PLACEHOLDER")) + made)
        record_guids[name] = guid(200 + number)
        records.append((f"CraftingBlueprintRecord.{name}", record, instance(record, struct.pack("<II", blueprint, inner)), record_guids[name]))
    given = [name for name, _item, given in BLUEPRINTS if given]
    first = counts[reward]
    for name in given:
        instance(reward, struct.pack("<f", 1.0) + struct.pack("<I", 0) + record_guids[name])
    records.append(("BlueprintPoolRecord.BP_MISSIONREWARD_Test", pool, instance(pool, struct.pack("<?II", False, len(given), first)), guid(300)))
    # An empty pool, and one whose reward points nowhere.
    records.append(("BlueprintPoolRecord.BP_REWARDS_Empty", pool, instance(pool, struct.pack("<?II", False, 0, 0)), guid(301)))
    lost = instance(reward, struct.pack("<f", 1.0) + struct.pack("<I", 0) + guid(999))
    records.append(("BlueprintPoolRecord.BP_REWARDS_Lost", pool, instance(pool, struct.pack("<?II", False, 1, lost)), guid(302)))

    blocks = [(kind, counts[kind], rows[kind]) for kind in range(len(structs)) if counts[kind]]
    table = bytearray()
    for name, kind, number, stored in records:
        table += struct.pack("<IIII", names(name), texts(f"libs/test/{name}.xml"), 0, kind) + stored + struct.pack("<HH", number, 0)
    arrays = [0] * 19
    arrays[STRONG_ARRAY] = len(strong) // 8
    header = struct.pack("<II", 0, 8) + b"\x00" * 8
    header += struct.pack("<5I", len(structs), len(properties), 0, len(blocks), len(records))
    header += struct.pack("<19I", *arrays)
    header += struct.pack("<2I", len(texts.data), len(names.data))
    body = b"".join(struct.pack("<IIHHI", *entry) for entry in structs)
    body += b"".join(struct.pack("<IHHHH", name, target, kind, array, 0) for name, target, kind, array in properties)
    body += b"".join(struct.pack("<II", count, kind) for kind, count, _rows in blocks)
    body += bytes(table) + bytes(strong) + bytes(texts.data) + bytes(names.data)
    body += b"".join(bytes(data) for _kind, _count, data in blocks)
    return header + body


with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "Data.p4k"
    write_p4k(path, [("Data\\filler.bin", 0, b"x" * 100, 100), (DATABASE_ENTRY, *packed(build_database())), (INI_NAME, *packed(GLOBAL_INI.encode("utf-8")))])
    archive = base64.b64encode(path.read_bytes()).decode()
out = ROOT / "src-tauri" / "tests" / "data" / "blueprints.json"
out.write_text(json.dumps({"archive": archive, "blueprints": ANSWER}, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(out, out.stat().st_size, "bytes")
