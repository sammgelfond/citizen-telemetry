"""A made-up Data.p4k with goods and a ship with a quantum drive and two engines, and what the app must read in it, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/goods_cases.py
It writes src-tauri/tests/data/goods.json. The Python app reads neither: the answer is written here, by hand. It never
reads the player's game: the archive is made here, with the original app's test helpers.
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

from mission_texts import CLASS, DATABASE_ENTRY, ENUM, INT32, LOCALE, REFERENCE, SINGLE, STRING, STRONG  # noqa: E402
from test_game_data import INI_NAME, packed, write_p4k  # noqa: E402
from test_ship_specs import NULL, Forge  # noqa: E402

# (record, name key)
GOODS = [("Tin", "@goods_tin"), ("Gas", "@goods_gas"), ("Draft", "@LOC_PLACEHOLDER"), ("Lost", "@goods_lost")]
GLOBAL_INI = "\ufeffgoods_tin=Made-up Tin\ngoods_gas=X<font size=\"%d\">2</font>\nLOC_PLACEHOLDER=<= PLACEHOLDER =>\n"


def guid(number: int) -> bytes:
    return struct.pack("<IIII", 0x600D5, number, 7, number * 3 + 1)


def shown(number: int) -> str:
    """The GUID as the game's log writes it: each half is stored byte-reversed."""
    raw = guid(number)
    return str(uuid.UUID(bytes=raw[7::-1] + raw[:7:-1]))


def build_database() -> bytes:
    f = Forge()
    definition = f.add_struct("SItemDefinition", [("Type", ENUM)])
    attachable = f.add_struct("SAttachableComponentParams", [("AttachDef", CLASS, 0, definition)])
    centi = f.add_struct("SCentiCargoUnit", [("centiSCU", SINGLE)])
    container = f.add_struct("ResourceContainer", [("capacity", STRONG)])
    drive = f.add_struct("SCItemQuantumDriveParams", [("quantumFuelRequirement", SINGLE), ("jumpRange", SINGLE)])
    rate = f.add_struct("SStandardResourceUnit", [("standardResourceUnits", SINGLE)])
    engine = f.add_struct("SCItemThrusterParams", [("thrustCapacity", SINGLE), ("fuelBurnRatePer10KNewtonRN", STRONG)])
    vehicle = f.add_struct("VehicleComponentParams", [("crewSize", INT32), ("vehicleCareer", LOCALE), ("vehicleRole", LOCALE)])
    entry = f.add_struct("SItemPortLoadoutEntryParams", [("entityClassName", STRING), ("entityClassReference", REFERENCE), ("loadout", STRONG)])
    manual = f.add_struct("SItemPortLoadoutManualParams", [("entries", CLASS, 1, entry)])
    default = f.add_struct("SEntityComponentDefaultLoadoutParams", [("loadout", STRONG)])
    entity = f.add_struct("EntityClassDefinition", [("Components", STRONG, 1, 0)])
    goods = f.add_struct("ResourceType", [("displayName", LOCALE), ("density", SINGLE)])

    def item(name: str, kind: str, part: tuple[int, int], number: int) -> None:
        attach = f.add(attachable, f.text(kind))
        f.record(f"EntityClassDefinition.{name}", entity, f.add(entity, f.pointers([(attachable, attach), part])), guid(number))

    item("TEST_Tank_Q", "QuantumFuelTank", (container, f.add(container, struct.pack("<II", centi, f.add(centi, struct.pack("<f", 60.0))))), 1)
    item("TEST_Drive", "QuantumDrive", (drive, f.add(drive, struct.pack("<2f", 0.0098, 3.4e38))), 2)

    burn = struct.pack("<f", 1e6) + struct.pack("<II", rate, f.add(rate, struct.pack("<f", 1e-6)))
    item("TEST_Engine", "MainThruster", (engine, f.add(engine, burn)), 5)
    item("TEST_Brake", "ManneuverThruster", (engine, f.add(engine, burn)), 6)

    def ship(name: str, items: list[str], number: int) -> None:
        rows = [f.text(one) + struct.pack("<I", 0) + bytes(16) + struct.pack("<II", NULL, NULL) for one in items]
        loadout = f.add(manual, f.array(entry, rows))
        parts = [(vehicle, f.add(vehicle, struct.pack("<i", 1) + f.text("") + f.text(""))), (default, f.add(default, struct.pack("<II", manual, loadout)))]
        f.record(f"EntityClassDefinition.{name}", entity, f.add(entity, f.pointers(parts)), guid(number))

    ship("TEST_Runner", ["TEST_Drive", "TEST_Tank_Q", "TEST_Engine", "TEST_Engine", "TEST_Brake"], 3)
    ship("TEST_Snub", ["TEST_Missing"], 4)
    for number, (name, key) in enumerate(GOODS):
        f.record(f"ResourceType.{name}", goods, f.add(goods, f.text(key) + struct.pack("<f", 1.5)), guid(10 + number))
    return f.build()


with tempfile.TemporaryDirectory() as directory:
    archive = Path(directory) / "Data.p4k"
    write_p4k(archive, [(DATABASE_ENTRY, *packed(build_database())), (INI_NAME, *packed(GLOBAL_INI.encode("utf-8")))])
    data = base64.b64encode(archive.read_bytes()).decode()
path = ROOT / "src-tauri" / "tests" / "data" / "goods.json"
path.write_text(json.dumps({
    "archive": data,
    "goods": {shown(10): "Made-up Tin", shown(11): "X2"},
    "specs": {"test_runner": {"crew": 1, "quantum": 0.6, "quantumUse": 0.0098, "hydrogenUse": 0.012}, "test_snub": {"crew": 1}},
}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(path.stat().st_size, "bytes")
