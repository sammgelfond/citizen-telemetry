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
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT.parent / "citizen_telemetry"
sys.path[:0] = [str(ORIGINAL / "app"), str(ORIGINAL / "tests")]

from mission_texts import DATABASE_ENTRY  # noqa: E402
from test_game_data import INI_NAME, packed, write_p4k  # noqa: E402
from test_mission_texts import Strings  # noqa: E402

NULL = 0xFFFFFFFF
BOOLEAN, INT32, INT64, STRING, SINGLE, LOCALE, GUID, ENUM, CLASS, STRONG, REFERENCE = 0x01, 0x04, 0x05, 0x0A, 0x0B, 0x0D, 0x0E, 0x0F, 0x10, 0x110, 0x310
SIZES = {BOOLEAN: 1, INT32: 4, INT64: 8, STRING: 4, SINGLE: 4, LOCALE: 4, GUID: 16, ENUM: 4, STRONG: 8, REFERENCE: 20}
STRONG_ARRAY, REFERENCE_ARRAY = 15, 17  # bool, int8, int16, int32, int64, uint8, uint16, uint32, uint64, single, double, guid, string, locale, enum, strong…

# (record, item type, name key)
ITEMS = [
    ("TEST_Helmet", "Char_Armor_Helmet", "@item_test_helmet"),
    ("TEST_Undersuit", "Char_Armor_Undersuit", "@item_test_undersuit"),
    ("TEST_Rifle", "WeaponPersonal", "@item_test_rifle"),
    ("TEST_Rifle_Blue", "WeaponPersonal", "@item_test_rifle"),  # another blueprint, the same name
    ("TEST_Odd", "Unheard_Of", "@item_test_odd"),
    ("TEST_Draft", "WeaponGun", "@LOC_PLACEHOLDER"),
    ("TEST_Scrip", "Misc", "@item_test_scrip"),
]
# (record, the item it makes or None, in a pool of the missions')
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
    "item_test_scrip=Test Scrip\n"
    "client_test=Test Guards\n"
    "client_other=Other Company\n"
    "rank_low=Beginner\n"
    "rank_high=Veteran\n"
    "title_patrol=<EM4>Patrol</EM4> at ~mission(Location)\n"
    "title_guard=Guard Duty\n"
    "title_made=~mission(Contractor|Title)\n"
    "client_guild=Test Guild\n"
    "rank_none=Newcomer\n"
    "rank_top=Legend\n"
    "mobiGlas_Reputation_Standing=Standing\n"
    "scope_haul=Hauling\n"
    "place_sun=Testar\n"
    "place_system=Testar System\n"
    "place_rock=Rocky\n"
    "place_ice=Icy\n"
    "place_hut=Lonely Hut\n"
)
# (name, type, parent)
PLACES = [
    ("sun", "Star", None),
    ("system", "SolarSystem", None),
    ("rock", "Planet", "sun"),
    ("ice", "Planet", "sun"),
    ("hut", "Outpost", "rock"),
]
LOCALITIES = {"Everywhere": ["sun", "system", "rock", "ice"], "Rock": ["hut", "rock"], "Ice": ["ice"]}
POOLS = {"Test": [name for name, _item, given in BLUEPRINTS if given], "Ice": ["BP_CRAFT_test_helmet"], "Draft": ["BP_CRAFT_test_draft"]}


def contract(number: int, title: str | None, pools: list[tuple[str, float]], rank: str | None = None, **more) -> dict:
    return {"number": number, "title": title, "pools": pools, "rank": rank, **more}


# A client's missions: the place they are offered in, unless a contract or a sub-contract says another.
HANDLERS = [
    {"client": "client_test", "place": ("locality", "Rock"), "contracts": [
        contract(1, "title_patrol", [("Test", 1.0)], "rank_high", most="rank_top"),  # the highest there is: no limit
        # The second sub-contract asks for more than its parent.
        contract(2, "title_guard", [("Test", 1.0)], "rank_low", most="rank_high", subs=[
            (3, None, ("locality", "Ice"), []), (4, "title_patrol", None, [("client_test", "usual", "rank_high", "rank_top", False)]),
        ]),
        # The same title gives less there. Two clients to please; the last two rules change nothing.
        contract(5, "title_patrol", [("Ice", 1.0)], "rank_high", place=("locality", "Ice"), asks=[
            ("client_guild", "usual", "rank_low", "rank_none", False), ("client_other", "usual", "rank_none", "rank_top", False), ("client_other", "usual", "rank_low", "rank_top", True),
        ]),
        contract(6, "title_guard", [("Test", 1.0)], unreleased=True),
        contract(7, "title_guard", []),
        contract(8, "title_guard", [("Draft", 1.0)]),  # its only blueprint has no name
    ]},
    {"client": None, "contractor": "client_other", "place": ("locality", "Everywhere"), "terminal": True, "contracts": [
        contract(10, "title_made", [("Ice", 0.25)], asks=[("client_guild", "haul", "rank_high", None, False)]),
        contract(11, "title_guard", [("Ice", 1.0)], place=("location", "hut"), event=True),
    ]},
    {"client": "client_test", "place": None, "unreleased": True, "contracts": [contract(20, "title_guard", [("Test", 1.0)])]},
    {"client": "client_other", "place": ("locality", "Rock"), "contracts": [contract(30, "title_guard", [("Ice", 1.0)], "rank_low")]},
    {"client": "client_other", "place": ("location", "system"), "contracts": [contract(31, "title_guard", [("Ice", 1.0)], "rank_low")]},
]
ANSWER = [
    ["Odd Thing", "Other", False],
    ["Test Helmet \"Rust\"", "Armor", True],
    ["Test Rifle", "Personal weapon", True],
    ["Test Undersuit", "Undersuit", False],
]


BOTH = ["Test Helmet \"Rust\"", "Test Rifle"]
HELMET = ["Test Helmet \"Rust\""]


def need(who: str, rank: str, least: int, to: str | None = None, kind: str | None = None) -> dict:
    return {"with": who, "kind": kind, "rank": rank, "from": least, "to": to}


def mission(title: str | None, needs: list[dict], elsewhere: bool = False, varies: bool = False) -> dict:
    return {"title": title, "needs": needs, "elsewhere": elsewhere, "varies": varies}


def source(client: str, areas: list[tuple[list[str], list[str]]], blueprints: list[str], missions: list[dict], chance: int = 100, event: bool = False, terminal: bool = False) -> dict:
    areas = [{"systems": systems, "places": places} for systems, places in areas]
    return {"client": client, "areas": areas, "blueprints": blueprints, "missions": missions, "chance": chance, "event": event, "terminal": terminal}


PATROL, GUARDS, OTHER = "Patrol at …", "Test Guards", "Other Company"
# By client, then system, place, event and terminal.
SOURCES = [
    # The same mission, with the same blueprint, in two places.
    source(OTHER, [(["Testar"], []), (["Testar"], ["Rocky"])], HELMET, [mission("Guard Duty", [need(OTHER, "Beginner", 1)])]),
    source(OTHER, [(["Testar"], [])], HELMET, [mission(None, [need("Test Guild", "Veteran", 5, kind="Hauling")])], 25, terminal=True),
    source(OTHER, [(["Testar"], ["Lonely Hut"])], HELMET, [mission("Guard Duty", [])], event=True, terminal=True),
    source(GUARDS, [(["Testar"], ["Icy"])], HELMET, [mission(PATROL, [need(GUARDS, "Veteran", 5), need("Test Guild", "Beginner", 1)], elsewhere=True)]),
    source(GUARDS, [(["Testar"], ["Icy"])], BOTH, [mission("Guard Duty", [need(GUARDS, "Beginner", 1, "Veteran")])]),
    source(GUARDS, [(["Testar"], ["Rocky"])], BOTH, [
        mission("Guard Duty", [need(GUARDS, "Beginner", 1, "Veteran")]),
        mission(PATROL, [need(GUARDS, "Veteran", 5)], elsewhere=True), mission(PATROL, [need(GUARDS, "Veteran", 5, "Veteran")], elsewhere=True),
    ]),
]
BY_CONTRACT = {10: [1], 30: [0], 31: [0], 11: [2], 5: [3], 3: [4], 1: [5], 2: [5], 4: [5]}


# The items a contract gives beside the money: one by one (item, amount, owner only), or by sets the game draws one of.
ITEMS_GIVEN = {
    1: [("TEST_Scrip", 4, False), ("TEST_Scrip", 2, False), ("TEST_Rifle", 1, True)],
    2: [("TEST_Scrip", 3, True), ("TEST_Draft", 1, False), ("TEST_Rifle", 0, False)],  # no name, none given
    7: [[[("TEST_Helmet", 1), ("TEST_Scrip", 20)]]],  # one set: known
    8: [[[("TEST_Helmet", 1)], [("TEST_Rifle", 1)]]],  # two: not known
}
GIFTS = {
    1: [["Test Scrip", 6, False], ["Test Rifle", 1, True]],
    2: [["Test Scrip", 3, True]], 3: [["Test Scrip", 3, True]], 4: [["Test Scrip", 3, True]],
    7: [["Test Helmet \"Rust\"", 1, True], ["Test Scrip", 20, True]],
}


def guid(number: int) -> bytes:
    return struct.pack("<IIII", 0x51E7, number, 0, number * 7 + 1)


def shown(number: int) -> str:
    """The GUID as the game's log writes it: each half is stored byte-reversed."""
    raw = guid(1000 + number)
    return str(uuid.UUID(bytes=raw[7::-1] + raw[:7:-1]))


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

    text_param = add("ContractStringParam", [("param", ENUM, 0, 0), ("value", STRING, 0, 0)])
    overrides = add("ContractParamOverrides", [("stringParamOverrides", CLASS, 1, text_param)])
    kind_of_place = add("StarMapObjectType", [("name", STRING, 0, 0)])
    star_map = add("StarMapObject", [("name", LOCALE, 0, 0), ("type", REFERENCE, 0, kind_of_place), ("parent", REFERENCE, 0, 0)])
    locality = add("MissionLocality", [("availableLocations", REFERENCE, 1, star_map)])
    in_locality = add("ContractPrerequisite_Locality", [("localityAvailable", REFERENCE, 0, locality)])
    in_location = add("ContractPrerequisite_Location", [("locationAvailable", REFERENCE, 0, star_map)])
    other_rule = add("ContractPrerequisite_CrimeStat", [("minCrimeStat", SINGLE, 0, 0)])
    client_record = add("FactionReputation", [("displayName", LOCALE, 0, 0)])
    standing = add("SReputationStandingParams", [("displayName", LOCALE, 0, 0), ("minReputation", INT64, 0, 0)])
    ladder = add("SReputationStandingMapParams", [("standings", REFERENCE, 1, standing)])
    scope = add("SReputationScopeParams", [("displayName", LOCALE, 0, 0), ("standingMap", CLASS, 0, ladder)])
    asks_for = add("ContractPrerequisite_Reputation", [
        ("factionReputation", REFERENCE, 0, client_record), ("scope", REFERENCE, 0, scope), ("exclude", BOOLEAN, 0, 0),
        ("minStanding", REFERENCE, 0, standing), ("maxStanding", REFERENCE, 0, standing),
    ])
    scenario = add("MissionScenario", [("enabled", BOOLEAN, 0, 0)])
    gives = add("BlueprintRewards", [("chance", SINGLE, 0, 0), ("blueprintPool", REFERENCE, 0, pool)])
    pays = add("ContractResult_Reward", [("amount", SINGLE, 0, 0)])
    hands = add("ContractResult_Item", [("amount", INT32, 0, 0), ("entityClass", REFERENCE, 0, entity), ("awardOnlyToMissionOwner", BOOLEAN, 0, 0)])
    award = add("ItemAwardEntityClass", [("entityClass", REFERENCE, 0, entity), ("amountToAward", INT32, 0, 0)])
    award_set = add("ItemAwardWeightings", [("weighting", SINGLE, 0, 0), ("awards", CLASS, 1, award)])
    draws = add("ContractResult_ItemsWeighting", [("itemAwardStructure", CLASS, 1, award_set), ("awardOnlyToMissionOwner", BOOLEAN, 0, 0)])
    results = add("ContractResults", [("contractResults", STRONG, 1, 0)])
    sub_contract = add("SubContract", [("stringParamOverrides", CLASS, 1, text_param), ("id", GUID, 0, 0), ("additionalPrerequisites", STRONG, 1, 0)])
    career = add("CareerContract", [
        ("id", GUID, 0, 0), ("notForRelease", BOOLEAN, 0, 0), ("workInProgress", BOOLEAN, 0, 0), ("required_active_scenarios", REFERENCE, 1, scenario),
        ("paramOverrides", CLASS, 0, overrides), ("subContracts", CLASS, 1, sub_contract), ("additionalPrerequisites", STRONG, 1, 0),
        ("contractResults", CLASS, 0, results), ("minStanding", REFERENCE, 0, standing), ("maxStanding", REFERENCE, 0, standing),
    ])
    availability = add("ContractAvailability", [("prerequisites", STRONG, 1, 0), ("hideInMobiGlas", BOOLEAN, 0, 0), ("missionBoardAvailability", ENUM, 0, 0)])
    handler = add("ContractGeneratorHandler_Career", [
        ("notForRelease", BOOLEAN, 0, 0), ("defaultAvailability", CLASS, 0, availability), ("contractParams", CLASS, 0, overrides),
        ("factionReputation", REFERENCE, 0, client_record), ("reputationScope", REFERENCE, 0, scope), ("contracts", CLASS, 1, career),
    ])
    generator = add("ContractGenerator", [("generators", STRONG, 1, 0), ("required_active_scenarios", REFERENCE, 1, scenario)])

    rows = {index: bytearray() for index in range(len(structs))}
    counts = {index: 0 for index in range(len(structs))}
    strong, references = bytearray(), bytearray()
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
    pool_guids = {}
    for number, (name, held) in enumerate(POOLS.items()):
        first = counts[reward]
        for blueprint_name in held:
            instance(reward, struct.pack("<f", 1.0) + struct.pack("<I", 0) + record_guids[blueprint_name])
        pool_guids[name] = guid(310 + number)
        records.append((f"BlueprintPoolRecord.BP_MISSIONREWARD_{name}", pool, instance(pool, struct.pack("<?II", False, len(held), first)), pool_guids[name]))
    # An empty pool, and one whose reward points nowhere.
    records.append(("BlueprintPoolRecord.BP_REWARDS_Empty", pool, instance(pool, struct.pack("<?II", False, 0, 0)), guid(301)))
    lost = instance(reward, struct.pack("<f", 1.0) + struct.pack("<I", 0) + guid(999))
    records.append(("BlueprintPoolRecord.BP_REWARDS_Lost", pool, instance(pool, struct.pack("<?II", False, 1, lost)), guid(302)))

    def refer(stored: bytes | None) -> bytes:
        return struct.pack("<I", 0) + (stored or bytes(16))

    def pointers(found: list[tuple[int, int]]) -> bytes:
        first = len(strong) // 8
        for kind, number in found:
            strong.extend(struct.pack("<II", kind, number))
        return struct.pack("<II", len(found), first)

    def referred(found: list[bytes]) -> bytes:
        first = len(references) // 20
        for stored in found:
            references.extend(refer(stored))
        return struct.pack("<II", len(found), first)

    def params(**said: str | None) -> bytes:
        first, count = counts[text_param], 0
        for param, key in said.items():
            if key:
                instance(text_param, struct.pack("<II", texts(param), texts("@" + key)))
                count += 1
        return struct.pack("<II", count, first)

    def record_of(kind: int, name: str, data: bytes, number: int) -> bytes:
        records.append((name, kind, instance(kind, data), guid(number)))
        return guid(number)

    kinds = {kind: record_of(kind_of_place, f"StarMapObjectType.{kind}", struct.pack("<I", texts(kind)), 400 + number) for number, kind in enumerate(sorted({kind for _n, kind, _p in PLACES}))}
    placed: dict[str, bytes] = {}
    for number, (name, kind, parent) in enumerate(PLACES):
        data = struct.pack("<I", texts(f"@place_{name}")) + refer(kinds[kind]) + refer(placed.get(parent))
        placed[name] = record_of(star_map, f"StarMapObject.{name}", data, 420 + number)
    localities = {name: record_of(locality, f"MissionLocality.{name}", referred([placed[one] for one in held]), 440 + number) for number, (name, held) in enumerate(LOCALITIES.items())}
    clients = {name: record_of(client_record, f"FactionReputation.{name}", struct.pack("<I", texts("@" + name)), 460 + number) for number, name in enumerate(["client_test", "client_other", "client_guild"])}
    ranks = {name: record_of(standing, f"SReputationStandingParams.{name}", struct.pack("<Iq", texts("@" + name), least), 470 + least) for name, least in (("rank_none", 0), ("rank_low", 1), ("rank_high", 5), ("rank_top", 9))}
    scopes = {name: record_of(scope, f"SReputationScopeParams.{name}", struct.pack("<I", texts("@" + key)) + referred(list(ranks.values())), 485 + number) for number, (name, key) in enumerate({"usual": "mobiGlas_Reputation_Standing", "haul": "scope_haul"}.items())}
    opened = record_of(scenario, "MissionScenario.Test", struct.pack("<?", True), 480)

    def rules(place: tuple[str, str] | None, asks: list[tuple] = ()) -> bytes:
        found = [(other_rule, instance(other_rule, struct.pack("<f", 0)))]
        if place and place[0] == "locality":
            found.append((in_locality, instance(in_locality, refer(localities[place[1]]))))
        elif place:
            found.append((in_location, instance(in_location, refer(placed[place[1]]))))
        for who, where, least, most, exclude in asks:
            data = refer(clients[who]) + refer(scopes[where]) + struct.pack("<?", exclude) + refer(ranks[least]) + refer(ranks.get(most))
            found.append((asks_for, instance(asks_for, data)))
        return pointers(found)

    handlers = []
    for held in HANDLERS:
        made = []
        for one in held["contracts"]:
            subs = [params(Title=title) + guid(1000 + number) + rules(place, asks) for number, title, place, asks in one.get("subs", [])]
            first = counts[sub_contract]
            for sub in subs:
                instance(sub_contract, sub)
            rewards = [(pays, instance(pays, struct.pack("<f", 100)))]
            rewards += [(gives, instance(gives, struct.pack("<f", chance) + refer(pool_guids[name]))) for name, chance in one["pools"]]
            for given in ITEMS_GIVEN.get(one["number"], []):
                if isinstance(given, tuple):
                    item, amount, owner = given
                    rewards.append((hands, instance(hands, struct.pack("<i", amount) + refer(item_guids[item]) + struct.pack("<?", owner))))
                    continue
                sets = b""
                for awards in given:
                    start = counts[award]
                    for item, amount in awards:
                        instance(award, refer(item_guids[item]) + struct.pack("<i", amount))
                    sets += struct.pack("<fII", 1.0, len(awards), start)
                start = counts[award_set]
                for at in range(0, len(sets), 12):
                    instance(award_set, sets[at:at + 12])
                rewards.append((draws, instance(draws, struct.pack("<II?", len(given), start, True))))
            made.append(
                guid(1000 + one["number"]) + struct.pack("<??", one.get("unreleased", False), False) + referred([opened] if one.get("event") else [])
                + params(Title=one["title"]) + struct.pack("<II", len(subs), first) + rules(one.get("place"), one.get("asks", ())) + pointers(rewards)
                + refer(ranks.get(one["rank"])) + refer(ranks.get(one.get("most")))
            )
        first = counts[career]
        for data in made:
            instance(career, data)
        data = struct.pack("<?", held.get("unreleased", False)) + rules(held["place"]) + struct.pack("<?I", held.get("terminal", False), texts("Career" if held.get("terminal") else "None")) + params(Contractor=held.get("contractor"))
        handlers.append((handler, instance(handler, data + refer(clients.get(held["client"])) + refer(scopes["usual"]) + struct.pack("<II", len(made), first))))
    record_of(generator, "ContractGenerator.Test", pointers(handlers) + referred([]), 490)

    blocks = [(kind, counts[kind], rows[kind]) for kind in range(len(structs)) if counts[kind]]
    table = bytearray()
    for name, kind, number, stored in records:
        table += struct.pack("<IIII", names(name), texts(f"libs/test/{name}.xml"), 0, kind) + stored + struct.pack("<HH", number, 0)
    arrays = [0] * 19
    arrays[STRONG_ARRAY] = len(strong) // 8
    arrays[REFERENCE_ARRAY] = len(references) // 20
    header = struct.pack("<II", 0, 8) + b"\x00" * 8
    header += struct.pack("<5I", len(structs), len(properties), 0, len(blocks), len(records))
    header += struct.pack("<19I", *arrays)
    header += struct.pack("<2I", len(texts.data), len(names.data))
    body = b"".join(struct.pack("<IIHHI", *entry) for entry in structs)
    body += b"".join(struct.pack("<IHHHH", name, target, kind, array, 0) for name, target, kind, array in properties)
    body += b"".join(struct.pack("<II", count, kind) for kind, count, _rows in blocks)
    body += bytes(table) + bytes(strong) + bytes(references) + bytes(texts.data) + bytes(names.data)
    body += b"".join(bytes(data) for _kind, _count, data in blocks)
    return header + body


with tempfile.TemporaryDirectory() as directory:
    path = Path(directory) / "Data.p4k"
    write_p4k(path, [("Data\\filler.bin", 0, b"x" * 100, 100), (DATABASE_ENTRY, *packed(build_database())), (INI_NAME, *packed(GLOBAL_INI.encode("utf-8")))])
    archive = base64.b64encode(path.read_bytes()).decode()
out = ROOT / "src-tauri" / "tests" / "data" / "blueprints.json"
by_contract = {shown(number): found for number, found in BY_CONTRACT.items()}
answer = {"archive": archive, "blueprints": ANSWER, "sources": SOURCES, "byContract": by_contract, "gifts": {shown(number): found for number, found in GIFTS.items()}}
out.write_text(json.dumps(answer, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(out, out.stat().st_size, "bytes")
