"""A made-up Data.p4k and made-up keybinds, with the Python app's answers, for the Rust tests.

Run it with the original app's Python, from this project's folder:
    ../citizen_telemetry/.venv/Scripts/python.exe -B tools/keybinds_cases.py
It writes src-tauri/tests/data/keybinds.json. It never reads the player's game: its archive is made here,
by the original app's own test helpers.
"""

import base64
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORIGINAL = ROOT.parent / "citizen_telemetry"
sys.path[:0] = [str(ORIGINAL / "app"), str(ORIGINAL / "tests")]

from sc_keybinds import PROFILE_PATH, load_keybinds, parse_input  # noqa: E402
from test_game_data import GLOBAL_INI, INI_NAME, PROFILE, PROFILE_NAME, cryxml, demo_p4k, packed, write_p4k  # noqa: E402

KEYS = ["", " ", "lalt+x", "rctrl+rshift+f12", "np_5", "np_add", "lctrl+lalt+lshift+pgup", "mouse1", "lalt+mwheel_up", "ralt", "f13", "nope+a",
        "mouse2+a", "B", "comma", "up"]
REBINDS = "".join(
    f'<action name="v_made_up_{number}"><rebind input="kb1_{key}"/></action>' for number, key in enumerate(KEYS)
)
KEYBINDS = f"""<ActionMaps><ActionProfiles profileName="default">
<actionmap name="demo_ship">
  <action name="v_demo_lights"><rebind input="kb1_lalt+l"/></action>
  <action name="v_demo_ready"><rebind input="js1_button3"/><rebind input="kb1_ "/></action>
  <action name="v_demo_mode"><rebind input="kb1_j"/></action>
  <action name="v_demo_throttle"><rebind input="kb1_f10"/></action>
  <action name="v_demo_roll"><rebind input="kb1_e" multiTap="1"/></action>
  <action name="v_demo_unbound"><rebind input="kb1_ralt+u"/></action>
  <action name="v_lights"><rebind input="kb1_k"/><rebind input="kb1_m"/></action>
  <action name="v_eject"><rebind input="kb1_y" multiTap="2"/></action>
  <action name="bad name"><rebind input="kb1_y"/></action>
  <action name="ui_hud_vtol_x"><rebind input="kb1_y"/></action>
  {REBINDS}
</actionmap></ActionProfiles></ActionMaps>"""


def broken_archive(path: Path) -> None:
    write_p4k(path, [("Data\\other.txt", 0, b"x", 1)])


def encrypted_archive(path: Path) -> None:
    write_p4k(path, [(PROFILE_NAME, 100, b"\x01\x02\x03\x04 not zstd", 99)])


def nameless_archive(path: Path) -> None:
    import xml.etree.ElementTree as ElementTree

    write_p4k(path, [(PROFILE_NAME.upper(), *packed(cryxml(ElementTree.fromstring(PROFILE)))), (INI_NAME, 8, b"?", 1)])


def case(name: str, archive, keybinds: str | None, branch: str | None = None) -> dict:
    with tempfile.TemporaryDirectory() as directory:
        game = Path(directory) / "StarCitizen"
        live = game / "LIVE"
        (live / PROFILE_PATH).parent.mkdir(parents=True)
        data = None
        if archive is not None:
            archive(live / "Data.p4k")
            data = base64.b64encode((live / "Data.p4k").read_bytes()).decode()
            (live / "build_manifest.id").write_text('{"Data": {"Version": "9.9.1.123"}}', encoding="utf-8")
        if keybinds is not None:
            (live / PROFILE_PATH).write_text(keybinds, encoding="utf-8")
        answer = load_keybinds(branch, [game], Path(directory) / "cache")
    return {"name": name, "archive": data, "keybinds": keybinds, "branch": branch, "answer": {**answer, "file": None}}


assert GLOBAL_INI
cases = [
    case("the game's defaults alone", demo_p4k, None),
    case("the game's defaults and the player's keys", demo_p4k, KEYBINDS, "LIVE"),
    case("the table alone", None, None, "PTU"),
    case("the table and the player's keys", None, "\ufeff" + KEYBINDS),
    case("no profile in the archive", broken_archive, KEYBINDS),
    case("an encrypted profile", encrypted_archive, None),
    case("no readable names", nameless_archive, None),
]
# Since 2.1.0 the table also has JETTISON CARGO, after the decoy burst: the Python app's does not.
for item in cases:
    actions = item["answer"]["actions"]
    at = next((i for i, action in enumerate(actions) if action["action"] == "v_weapon_countermeasure_decoy_burst_decrease"), None)
    if at is not None:
        key = {**actions[at]["key"], "code": "KeyJ", "label": "J"}
        actions.insert(at + 1, {**actions[at], "action": "v_jettison_volatile_cargo", "label": "Jettison cargo", "key": key})
# Since 2.2.0 the app sends double taps, marked on their key: the Python app refuses them.
DEFAULTS = {"v_demo_throttle": "kb1_f9", "v_demo_roll": "kb1_q"}
YOURS = {"v_demo_throttle": "kb1_f10", "v_eject": "kb1_y"}
for item in cases:
    for action in item["answer"]["actions"]:
        if (action["problem"] or "").startswith("Double tap"):
            text = (YOURS if action["source"] == "yours" else DEFAULTS)[action["action"]]
            action.update(key={**parse_input(text)[0], "doubleTap": True}, problem=None)
path = ROOT / "src-tauri" / "tests" / "data" / "keybinds.json"
path.write_text(json.dumps({"cases": cases}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
for item in cases:
    print(item["name"], "·", item["answer"]["defaultsSource"], len(item["answer"]["actions"]), item["answer"]["error"])
