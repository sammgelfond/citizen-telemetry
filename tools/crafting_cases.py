"""A made-up Data.p4k with recipes and rocks, and what the app must read in it, for the Rust tests (crafting.rs).

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/crafting_cases.py
It writes src-tauri/tests/data/crafting.json. The Python app reads none of it: the answer is written here, by hand. It
never reads the player's game: the archive is made here, with the original app's test helpers.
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

from mission_texts import CLASS, DATABASE_ENTRY, ENUM, INT32, LOCALE, REFERENCE, SINGLE, STRING, STRONG  # noqa: E402
from test_game_data import INI_NAME, packed, write_p4k  # noqa: E402
from test_ship_specs import NULL, Forge  # noqa: E402

GLOBAL_INI = (
    "\ufeffgoods_tin=Made-up Tin\ngoods_ice=X<font size=\"%d\">2</font> Ice\nitem_drive=Test Drive\nitem_legs=Test Legs\nitem_gem=Test Gem\n"
    "item_gun=Test Gun\npart_case=Case\npart_core=Core\nstat_solid=Integrity\nstat_pips=Power Pips\nbody_moon=Test Moon\n"
    "LOC_PLACEHOLDER=<= PLACEHOLDER =>\n"
)
NOTHING = struct.pack("<II", NULL, NULL)


def guid(number: int) -> bytes:
    return struct.pack("<IIII", 0xC4AF7, number, 5, number * 3 + 1)


def refer(stored: bytes | None) -> bytes:
    return struct.pack("<I", 0) + (stored or bytes(16))


def build_database() -> bytes:
    f = Forge()
    # Items.
    localization = f.add_struct("SCItemLocalization", [("Name", LOCALE), ("ShortName", LOCALE)])
    definition = f.add_struct("SItemDefinition", [("Type", ENUM), ("Size", INT32), ("Localization", CLASS, 0, localization)])
    attachable = f.add_struct("SAttachableComponentParams", [("AttachDef", CLASS, 0, definition)])
    entity = f.add_struct("EntityClassDefinition", [("Components", STRONG, 1, 0)])
    goods = f.add_struct("ResourceType", [("displayName", LOCALE), ("refinedVersion", REFERENCE)])
    # Recipes.
    scu = f.add_struct("SStandardCargoUnit", [("standardCargoUnits", SINGLE)])
    centi = f.add_struct("SCentiCargoUnit", [("centiSCU", INT32)])
    time = f.add_struct("TimeValue_Partitioned", [("days", INT32), ("hours", INT32), ("minutes", INT32), ("seconds", SINGLE)])
    stat = f.add_struct("CraftingGameplayPropertyDef", [("propertyName", LOCALE)])
    linear = f.add_struct("CraftingGameplayPropertyModifierValueRange_Linear", [("startQuality", INT32), ("endQuality", INT32), ("modifierAtStart", SINGLE), ("modifierAtEnd", SINGLE)])
    adds = f.add_struct("CraftingGameplayPropertyModifierValueRange_LinearIntegerAdditive", [("startQuality", INT32), ("endQuality", INT32), ("additiveModifierAtStart", INT32), ("additiveModifierAtEnd", INT32)])
    change = f.add_struct("CraftingGameplayPropertyModifierCommon", [("gameplayPropertyRecord", REFERENCE), ("valueRanges", STRONG, 1, 0)])
    changes = f.add_struct("CraftingGameplayPropertyModifiers_List", [("gameplayPropertyModifiers", STRONG, 1, 0)])
    context = f.add_struct("CraftingCostContext_ResultGameplayPropertyModifiers", [("gameplayPropertyModifiers", STRONG)])
    other_context = f.add_struct("CraftingCostContext_ResultCompositionInclusion", [("option", ENUM)])
    resource = f.add_struct("CraftingCost_Resource", [("context", STRONG, 1, 0), ("resource", REFERENCE), ("quantity", STRONG), ("minQuality", INT32)])
    piece = f.add_struct("CraftingCost_Item", [("context", STRONG, 1, 0), ("entityClass", REFERENCE), ("quantity", INT32), ("minQuality", INT32)])
    words = f.add_struct("CraftingNameInfo", [("debugName", STRING), ("displayName", LOCALE)])
    select = f.add_struct("CraftingCost_Select", [("context", STRONG, 1, 0), ("nameInfo", CLASS, 0, words), ("count", INT32), ("options", STRONG, 1, 0)])
    costs = f.add_struct("CraftingRecipeCosts", [("craftTime", STRONG), ("mandatoryCost", STRONG)])
    recipe = f.add_struct("CraftingRecipe", [("costs", STRONG)])
    tier = f.add_struct("CraftingBlueprintTier", [("recipe", STRONG)])
    process = f.add_struct("CraftingProcess_Creation", [("entityClass", REFERENCE)])
    blueprint = f.add_struct("CraftingBlueprint", [("processSpecificData", STRONG), ("tiers", STRONG, 1, 0)])
    record = f.add_struct("CraftingBlueprintRecord", [("blueprint", STRONG)])
    chosen = f.add_struct("DefaultBlueprintSelection_Whitelist", [("blueprintRecords", STRONG, 1, 0)])
    params = f.add_struct("CraftingGlobalParams", [("defaultBlueprintSelection", STRONG)])
    # Rocks.
    element = f.add_struct("MineableElement", [("resourceType", REFERENCE)])
    share = f.add_struct("MineableCompositionPart", [("mineableElement", REFERENCE), ("maxPercentage", SINGLE)])
    composition = f.add_struct("MineableComposition", [("compositionArray", CLASS, 1, share)])
    mineable = f.add_struct("MineableParams", [("composition", REFERENCE)])
    preset = f.add_struct("HarvestablePreset", [("entityClass", REFERENCE)])
    deposit = f.add_struct("HarvestableElement", [("harvestable", REFERENCE), ("harvestableEntityClass", REFERENCE), ("relativeProbability", SINGLE)])
    group = f.add_struct("HarvestableElementGroup", [("groupName", STRING), ("harvestables", CLASS, 1, deposit)])
    provider = f.add_struct("HarvestableProviderPreset", [("harvestableGroups", CLASS, 1, group)])
    star_map = f.add_struct("StarMapObject", [("name", LOCALE)])

    made = iter(range(1, 200))

    def keep(name: str, kind: int, row: bytes) -> bytes:
        stored = guid(next(made))
        f.record(name, kind, f.add(kind, row), stored)
        return stored

    def pointer(kind: int, row: bytes) -> bytes:
        return struct.pack("<II", kind, f.add(kind, row))

    def item(name: str, kind: str, size: int, label: str) -> bytes:
        part = f.add(attachable, f.text(kind) + struct.pack("<i", size) + f.text(label) + f.text(""))
        return keep(f"EntityClassDefinition.{name}", entity, f.pointers([(attachable, part)]))

    drive, legs, gem, gun = item("TEST_Drive", "QuantumDrive", 2, "@item_drive"), item("TEST_Legs", "Char_Armor_Legs", 1, "@item_legs"), item("TEST_Gem", "Misc", 1, "@item_gem"), item("TEST_Gun", "WeaponGun", 3, "@item_gun")
    tin = keep("ResourceType.Tin", goods, f.text("@goods_tin") + refer(None))
    raw_tin = keep("ResourceType.Tin_Raw", goods, f.text("@LOC_PLACEHOLDER") + refer(tin))
    ice = keep("ResourceType.Ice", goods, f.text("@goods_ice") + refer(None))
    solid, pips = keep("CraftingGameplayPropertyDef.Solid", stat, f.text("@stat_solid")), keep("CraftingGameplayPropertyDef.Pips", stat, f.text("@stat_pips"))

    def contexts(found: list[tuple[bytes, int, list[bytes]]]) -> bytes:
        """What a cost's quality changes: (stat, kind of range, ranges)."""
        rows = []
        for which, kind, ranges in found:
            rows.append((change, f.add(change, refer(which) + f.pointers([(kind, f.add(kind, one)) for one in ranges]))))
        several = [(other_context, f.add(other_context, f.text("None")))]
        if rows:
            several.append((context, f.add(context, struct.pack("<II", changes, f.add(changes, f.pointers(rows))))))
        return f.pointers(several)

    def of(what: bytes, unit: bytes, least: int) -> tuple[int, int]:
        return resource, f.add(resource, contexts([]) + refer(what) + unit + struct.pack("<i", least))

    def pieces(what: bytes, count: int, least: int) -> tuple[int, int]:
        return piece, f.add(piece, contexts([]) + refer(what) + struct.pack("<ii", count, least))

    def choice(label: str, count: int, options: list[tuple[int, int]], effects: list = ()) -> tuple[int, int]:
        return select, f.add(select, contexts(list(effects)) + f.text("Debug") + f.text(label) + struct.pack("<i", count) + f.pointers(options))

    def craft(name: str, thing: bytes, cost: tuple[int, int] | None, long: tuple = (0, 0, 14, 30.0)) -> tuple[int, int]:
        tiers = []
        if cost:
            paid = pointer(costs, pointer(time, struct.pack("<iiif", *long)) + struct.pack("<II", *cost))
            tiers = [(tier, f.add(tier, pointer(recipe, paid)))]
        inner = pointer(blueprint, pointer(process, refer(thing)) + f.pointers(tiers))
        number = f.add(record, inner)
        f.record(f"CraftingBlueprintRecord.{name}", record, number, guid(next(made)))
        return record, number

    def standard(amount: float) -> bytes:
        return pointer(scu, struct.pack("<f", amount))

    two = [struct.pack("<iiff", 0, 500, 0.8, 1.0), struct.pack("<iiff", 501, 1000, 1.0, 1.2)]
    # A stat without a range changes nothing.
    craft("BP_drive", drive, choice("@LOC_PLACEHOLDER", 2, [
        choice("@part_case", 1, [of(tin, standard(0.35), 1)], [(solid, linear, two), (pips, linear, [])]),
        choice("@part_core", 1, [pieces(gem, 3, 0)], [(pips, adds, [struct.pack("<iiii", 0, 1000, -1, 1)])]),
    ]))
    # The same name, and it takes more.
    craft("BP_drive_2", drive, choice("@LOC_PLACEHOLDER", 1, [choice("@part_case", 1, [of(tin, standard(9.0), 1)])]))
    # Two parts of three; one of two materials; both materials of one part. Everyone has it.
    given = craft("BP_legs", legs, choice("@LOC_PLACEHOLDER", 2, [
        choice("@part_case", 1, [of(tin, standard(0.02), 0), pieces(gem, 1, 700)]),
        choice("@part_core", 2, [of(ice, pointer(centi, struct.pack("<i", 4)), 0), pieces(gem, 2, 0)], [(solid, linear, two[:1])]),
    ]), (1, 1, 1, 1.5))
    craft("BP_gun", gun, of(ice, standard(1.0), 0))
    craft("BP_nothing", legs, None)
    keep("CraftingGlobalParams.Test", params, pointer(chosen, f.pointers([given])))

    def rock(name: str, held: list[tuple[bytes, float]]) -> bytes:
        rows = [refer(keep(f"MineableElement.{name}_{at}", element, refer(what))) + struct.pack("<f", most) for at, (what, most) in enumerate(held)]
        made_of = keep(f"MineableComposition.{name}", composition, f.array(share, rows))
        return keep(f"EntityClassDefinition.{name}", entity, f.pointers([(mineable, f.add(mineable, refer(made_of)))]))

    tin_rock, ice_rock = rock("Rock_Tin", [(raw_tin, 80.0), (ice, 5.0)]), rock("Rock_Ice", [(ice, 60.0)])
    ice_preset = keep("HarvestablePreset.Ice", preset, refer(ice_rock))

    def mined(name: str, groups: list[tuple[str, list[tuple[bytes | None, bytes | None, float]]]]) -> None:
        rows = [f.text(which) + f.array(deposit, [refer(one) + refer(thing) + struct.pack("<f", odds) for one, thing, odds in held]) for which, held in groups]
        keep(f"HarvestableProviderPreset.HPP_{name}", provider, f.array(group, rows))

    keep("StarMapObject.Stanton9a", star_map, f.text("@body_moon"))
    both = [(None, tin_rock, 3.0), (ice_preset, None, 1.0)]
    mined("Stanton9a", [("SpaceShip_Mineables", both), ("FPS_Mineables", [(None, tin_rock, 1.0)]), ("Salvage_FreshDerelicts", [(None, tin_rock, 1.0)])])
    mined("Stanton9a_Belt", [("SpaceShip_Mineables", [(None, tin_rock, 1.0), (None, None, 1.0)])])
    mined("Nyx_KeegerBelt", [("GroundVehicle_Mineables", [(ice_preset, None, 2.0)])])
    mined("Lagrange_A", [("SpaceShip_Mineables", [(None, tin_rock, 1.0)])])
    mined("ShipGraveyard_001", [("SpaceShip_Mineables", both)])  # nobody knows where
    mined("Stanton9b", [("SpaceShip_Mineables", both)])  # not on the star map
    return f.build()


def material(name: str, amount: float, scu: bool = True, least: int = 0) -> dict:
    return {"name": name, "amount": amount, "scu": scu, "least": least}


def part(name: str | None, materials: list[dict], effects: list[dict] = ()) -> dict:
    return {"name": name, "materials": materials, "effects": list(effects)}


def effect(stat: str, ranges: list[list[float]], adds: bool = False) -> dict:
    return {"stat": stat, "adds": adds, "ranges": ranges}


def made(name: str, parts: list[dict], seconds: float, **more) -> dict:
    return {"name": name, "detail": None, "size": None, "seconds": seconds, "given": False, "pick": None, "twins": False, "parts": parts, **more}


TIN, ICE, GEM = "Made-up Tin", "X2 Ice", "Test Gem"
ANSWER = {
    "recipes": [
        made("Test Drive", [
            part("Case", [material(TIN, 0.35, least=1)], [effect("Integrity", [[0.0, 500.0, 0.8, 1.0], [501.0, 1000.0, 1.0, 1.2]])]),
            part("Core", [material(GEM, 3.0, False)], [effect("Power Pips", [[0.0, 1000.0, -1.0, 1.0]], True)]),
        ], 870.0, detail="Quantum drive", size=2, twins=True),
        made("Test Gun", [part(None, [material(ICE, 1.0)])], 870.0, size=3),
        made("Test Legs", [
            part("Case", [material(TIN, 0.02), material(GEM, 1.0, False, 700)]),
            part("Core", [material(ICE, 0.04)], [effect("Integrity", [[0.0, 500.0, 0.8, 1.0]])]),
            part("Core", [material(GEM, 2.0, False)]),
        ], 90061.5, given=True),
    ],
    "places": [
        {"name": "Test Moon", "system": "Stanton", "rocks": [[TIN, "hand", 100.0], [TIN, "ship", 75.0], [ICE, "hand", 0.0], [ICE, "ship", 25.0]]},
        {"name": "Test Moon's belt", "system": "Stanton", "rocks": [[TIN, "ship", 50.0], [ICE, "ship", 0.0]]},
        {"name": "Keeger Belt", "system": "Nyx", "rocks": [[ICE, "vehicle", 100.0]]},
    ],
    "lagrange": [ICE, TIN],
}

with tempfile.TemporaryDirectory() as directory:
    archive = Path(directory) / "Data.p4k"
    write_p4k(archive, [(DATABASE_ENTRY, *packed(build_database())), (INI_NAME, *packed(GLOBAL_INI.encode("utf-8")))])
    data = base64.b64encode(archive.read_bytes()).decode()
path = ROOT / "src-tauri" / "tests" / "data" / "crafting.json"
path.write_text(json.dumps({"archive": data, **ANSWER}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(path.stat().st_size, "bytes")
