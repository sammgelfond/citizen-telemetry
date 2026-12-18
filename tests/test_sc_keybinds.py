import tempfile
import unittest
from pathlib import Path

from aiohttp.test_utils import TestClient, TestServer

from game_input import SCAN_CODES
from sc_keybinds import DEFAULT_BINDS, PROFILE_PATH, keybind_list, load_keybinds, parse_input, readable_action, read_rebinds
from web_app import TelemetryWebApp

# Same structure as the game's file, made up for the tests.
ACTIONMAPS = """<ActionMaps>
 <ActionProfiles version="1" optionsVersion="2" rebindVersion="2" profileName="default">
  <options type="keyboard" instance="1" Product="Keyboard"/>
  <modifiers />
  <actionmap name="spaceship_general">
   <action name="v_toggle_landing_system"><rebind input="kb1_np_1"/></action>
   <action name="v_lights"><rebind input="kb1_ "/></action>
   <action name="v_power_toggle"><rebind input="js1_button3"/></action>
  </actionmap>
  <actionmap name="spaceship_movement">
   <action name="v_ifcs_vector_decoupling_toggle"><rebind input="kb1_c" multiTap="2"/></action>
   <action name="v_ifcs_speed_limiter_up"><rebind input="kb1_mouse5"/></action>
   <action name="v_enter_remote_turret_2"><rebind input="kb1_lshift+f2"/></action>
   <action name="v_eject"><rebind input="kb1_ralt+y"/></action>
  </actionmap>
 </ActionProfiles>
</ActionMaps>
"""


class ParseTests(unittest.TestCase):
    def test_keyboard_inputs(self) -> None:
        self.assertEqual(parse_input("kb1_n")[0], {"code": "KeyN", "label": "N", "ctrl": False, "shift": False, "alt": False})
        self.assertEqual(parse_input("kb1_lalt+c")[0]["alt"], True)
        self.assertEqual(parse_input("kb1_np_7")[0]["code"], "Numpad7")
        self.assertEqual(parse_input("kb1_up")[0]["code"], "ArrowUp")
        self.assertEqual(parse_input("kb1_f12")[0]["code"], "F12")
        self.assertEqual(parse_input("kb1_ "), (None, "Unbound in the game."))
        # Right Alt stays Right Alt (never sent as the left one); alone it is no key.
        self.assertEqual(
            parse_input("kb1_ralt+y"),
            ({"code": "KeyY", "label": "Y", "ctrl": False, "shift": False, "alt": True, "rightAlt": True}, None),
        )
        self.assertEqual(parse_input("kb1_rctrl+lshift+f1")[0], {"code": "F1", "label": "F1", "ctrl": True, "shift": True, "alt": False, "rightCtrl": True})
        self.assertIn("modifier alone", parse_input("kb1_ralt")[1])
        self.assertIn("Mouse", parse_input("kb1_mouse4")[1])
        self.assertIn("Unknown", parse_input("kb1_zz")[1])
        self.assertIn("Unknown", parse_input("kb1_hyper+n")[1])
        self.assertIsNone(parse_input("js1_button3")[0])

    def test_every_fallback_default_is_a_key_the_app_can_send(self) -> None:
        for action, _label, default, _press in DEFAULT_BINDS:
            with self.subTest(action=action):
                key, problem = parse_input(f"kb1_{default}")
                self.assertIsNone(problem)
                self.assertIn(key["code"], SCAN_CODES)

    def test_readable_names(self) -> None:
        self.assertEqual(readable_action("v_enter_remote_turret_1"), "Enter remote turret 1")
        self.assertEqual(readable_action("v_ifcs_speed_limiter_up"), "IFCS speed limiter up")


class OverlayTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.game = Path(self.directory.name) / "StarCitizen"
        self.file = self.game / "LIVE" / PROFILE_PATH
        self.file.parent.mkdir(parents=True)
        self.file.write_text(ACTIONMAPS, encoding="utf-8")

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_rebinds_replace_defaults_and_unsendable_binds_say_why(self) -> None:
        entries = {entry["action"]: entry for entry in keybind_list(read_rebinds(self.file))}
        self.assertEqual((entries["v_toggle_landing_system"]["key"]["code"], entries["v_toggle_landing_system"]["source"]), ("Numpad1", "yours"))
        # Removed in the game: unbound, not the default L.
        self.assertEqual((entries["v_lights"]["key"], entries["v_lights"]["problem"]), (None, "Unbound in the game."))
        # A joystick bind leaves the keyboard default alone.
        self.assertEqual((entries["v_power_toggle"]["key"]["code"], entries["v_power_toggle"]["source"]), ("KeyU", "default"))
        self.assertIn("Double tap", entries["v_ifcs_vector_decoupling_toggle"]["problem"])
        self.assertIn("Mouse", entries["v_ifcs_speed_limiter_up"]["problem"])
        self.assertEqual((entries["v_eject"]["key"]["code"], entries["v_eject"]["key"]["rightAlt"]), ("KeyY", True))
        turret = entries["v_enter_remote_turret_2"]
        self.assertEqual((turret["label"], turret["key"]["code"], turret["key"]["shift"]), ("Enter remote turret 2", "F2", True))

    def test_branches_and_missing_files(self) -> None:
        (self.game / "PTU").mkdir()
        result = load_keybinds("PTU", [self.game])
        self.assertEqual((result["branches"], result["branch"], result["error"]), (["LIVE", "PTU"], "PTU", None))
        self.assertEqual(next(e for e in result["actions"] if e["action"] == "v_lights")["key"]["code"], "KeyL")
        result = load_keybinds("LIVE", [self.game])
        self.assertTrue(result["file"].endswith("actionmaps.xml"))
        self.assertIsNone(next(e for e in result["actions"] if e["action"] == "v_lights")["key"])
        self.file.write_text("<ActionMaps><broken", encoding="utf-8")
        self.assertIn("Could not read", load_keybinds("LIVE", [self.game])["error"])
        nothing = load_keybinds(None, [])
        self.assertIsNone(nothing["branch"])
        self.assertTrue(nothing["actions"])  # defaults still offered


class RouteTests(unittest.IsolatedAsyncioTestCase):
    async def test_only_the_pc_app_serves_keybinds(self) -> None:
        app = TelemetryWebApp()
        app.game_folders = []  # never the player's own game files
        local = TestClient(TestServer(app._create_http_app()))
        remote = TestClient(TestServer(app._create_remote_app()))
        await local.start_server()
        await remote.start_server()
        try:
            self.assertEqual((await local.get("/api/keybinds")).status, 200)
            self.assertNotEqual((await remote.get("/api/keybinds")).status, 200)
        finally:
            await local.close()
            await remote.close()


if __name__ == "__main__":
    unittest.main()
