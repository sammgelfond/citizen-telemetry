"""Reading the game's default keys from Data.p4k. Every archive here is made up in the test:
never the game's own files or data."""

import os
import struct
import tempfile
import time
import unittest
import xml.etree.ElementTree as ElementTree
from pathlib import Path
from unittest import mock

from compression import zstd

import game_data
from game_data import (
    GameDataError,
    find_entries,
    load_game_defaults,
    parse_cryxml,
    profile_actions,
    read_entry,
    read_labels,
)
from sc_keybinds import PROFILE_PATH, load_keybinds

PROFILE = """<profile version="1">
  <ActivationModes>
    <ActivationMode name="tap" pressTriggerThreshold="-1" multiTap="1" />
    <ActivationMode name="press" pressTriggerThreshold="-1" multiTap="1" />
    <ActivationMode name="delayed_press" pressTriggerThreshold="0.25" multiTap="1" />
    <ActivationMode name="delayed_press_long" pressTriggerThreshold="1.5" multiTap="1" />
    <ActivationMode name="double_tap" pressTriggerThreshold="-1" multiTap="2" />
  </ActivationModes>
  <actionmap name="demo_ship" UILabel="@ui_demo_ship">
    <action name="v_demo_lights" activationMode="press" keyboard="l" UILabel="@ui_demo_lights" />
    <action name="v_demo_ready" activationMode="press" keyboard="ralt+r" UILabel="@ui_demo_ready" />
    <action name="v_demo_mode" activationMode="delayed_press" keyboard="b" UILabel="@ui_demo_mode" />
    <action name="v_demo_eject" activationMode="delayed_press_long" keyboard="lalt+y" />
    <action name="v_demo_throttle" activationMode="double_tap" keyboard="f9" UILabel="@ui_demo_throttle" />
    <action name="v_demo_unbound" activationMode="press" keyboard=" " />
    <action name="v_demo_boost" activationMode="delayed_press" keyboard=" " UILabel="@ui_demo_boost" />
    <action name="v_demo_decoy" onPress="1" onHold="1" keyboard="h" />
    <action name="v_demo_roll" UILabel="@ui_demo_roll">
      <keyboard activationMode="double_tap" input="q" />
    </action>
    <action name="v_demo_pitch" activationMode="tap" keyboard="down" />
  </actionmap>
  <actionmap name="demo_ground">
    <action name="v_demo_pitch" activationMode="tap" keyboard="" />
    <action name="v_demo_drive" activationMode="tap" keyboard="w" />
  </actionmap>
  <actionmap name="debug">
    <action name="v_demo_cheat" activationMode="tap" keyboard="f12" />
  </actionmap>
</profile>"""

GLOBAL_INI = "\ufeffui_demo_ship=Demo - Ship\nui_demo_boost=Demo Boost (Long Press)\nui_demo_lights=Demo Lights\nui_demo_ready,P=Demo Ready\nui_demo_mode=Demo Mode (Long Press)\nui_other=Never asked\n"
PROFILE_NAME = "Data\\Libs\\Config\\defaultProfile.xml"
INI_NAME = "Data\\Localization\\english\\global.ini"


def cryxml(element: ElementTree.Element) -> bytes:
    """Encode an element as the game's binary XML (CryXmlB)."""
    nodes: list[ElementTree.Element] = []

    def walk(node: ElementTree.Element) -> None:
        nodes.append(node)
        for child in node:
            walk(child)

    walk(element)
    index = {id(node): number for number, node in enumerate(nodes)}
    parents = {id(child): index[id(node)] for node in nodes for child in node}
    strings = bytearray()
    offsets: dict[str, int] = {}

    def text(value: str) -> int:
        if value not in offsets:
            offsets[value] = len(strings)
            strings.extend(value.encode("utf-8") + b"\x00")
        return offsets[value]

    node_table, attribute_table, child_table = bytearray(), bytearray(), bytearray()
    attributes = children = 0
    for node in nodes:
        node_table += struct.pack(
            "<IIHHiIII", text(node.tag), text(node.text or ""), len(node.attrib), len(node),
            parents.get(id(node), -1), attributes, children, 0,
        )
        for key, value in node.attrib.items():
            attribute_table += struct.pack("<II", text(key), text(value))
            attributes += 1
        for child in node:
            child_table += struct.pack("<I", index[id(child)])
            children += 1
    node_at = 44
    attribute_at = node_at + len(node_table)
    child_at = attribute_at + len(attribute_table)
    text_at = child_at + len(child_table)
    header = b"CryXmlB\x00" + struct.pack(
        "<9I", text_at + len(strings), node_at, len(nodes), attribute_at, attributes, child_at, children, text_at, len(strings)
    )
    return header + bytes(node_table + attribute_table + child_table + strings)


def write_p4k(path: Path, files: list[tuple[str, int, bytes, int]]) -> None:
    """A zip64 archive like Data.p4k: sizes and offsets in the zip64 extra field, an unknown extra
    field after it, a zip64 end record and locator. files: (name, method, stored bytes, real size)."""
    body = bytearray()
    directory = bytearray()
    for name, method, data, size in files:
        offset = len(body)
        encoded = name.encode("utf-8")
        body += struct.pack("<4sHHHHHIIIHH", b"PK\x03\x04", 45, 0, method, 0, 0, 0, len(data), size, len(encoded), 0)
        body += encoded + data
        extra = struct.pack("<HHQQQ", 0x0001, 24, size, len(data), offset) + struct.pack("<HH", 0xA379, 16) + os.urandom(16)
        directory += struct.pack(
            "<4sHHHHHHIIIHHHHHII", b"PK\x01\x02", 45, 45, 0, method, 0, 0, 0,
            0xFFFFFFFF, 0xFFFFFFFF, len(encoded), len(extra), 0, 0, 0, 0, 0xFFFFFFFF,
        )
        directory += encoded + extra
    directory_offset = len(body)
    end64_offset = directory_offset + len(directory)
    end64 = struct.pack("<4sQHHIIQQQQ", b"PK\x06\x06", 44, 45, 45, 0, 0, len(files), len(files), len(directory), directory_offset)
    locator = struct.pack("<4sIQI", b"PK\x06\x07", 0, end64_offset, 1)
    end = struct.pack("<4sHHHHIIH", b"PK\x05\x06", 0, 0, 0xFFFF, 0xFFFF, 0xFFFFFFFF, 0xFFFFFFFF, 0)
    path.write_bytes(bytes(body + directory + end64 + locator + end))


def packed(data: bytes) -> tuple[int, bytes, int]:
    return game_data.ZSTD, zstd.compress(data), len(data)


def demo_p4k(path: Path, profile: str = PROFILE) -> None:
    profile_bytes = cryxml(ElementTree.fromstring(profile))
    write_p4k(path, [
        ("Data\\Objects\\filler.bin", 0, b"x" * 300, 300),
        (PROFILE_NAME, *packed(profile_bytes)),
        ("Data\\Objects\\stored.txt", 0, b"plain text", 10),
        (INI_NAME, *packed(GLOBAL_INI.encode("utf-8"))),
    ])


class ArchiveTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.p4k = Path(self.directory.name) / "Data.p4k"
        demo_p4k(self.p4k)

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_finds_and_reads_entries_across_small_chunks(self) -> None:
        with mock.patch.object(game_data, "CHUNK", 37):
            entries = find_entries(self.p4k, [PROFILE_NAME, "data\\objects\\STORED.txt", "Data\\missing"])
        self.assertEqual(set(entries), {PROFILE_NAME.lower(), "data\\objects\\stored.txt"})
        self.assertEqual(read_entry(self.p4k, entries["data\\objects\\stored.txt"]), b"plain text")
        self.assertTrue(read_entry(self.p4k, entries[PROFILE_NAME.lower()]).startswith(b"CryXmlB\x00"))

    def test_an_encrypted_entry_is_refused_with_a_reason(self) -> None:
        write_p4k(self.p4k, [(PROFILE_NAME, game_data.ZSTD, b"\x01\x02\x03\x04 not zstd", 99)])
        entry = find_entries(self.p4k, [PROFILE_NAME])[PROFILE_NAME.lower()]
        with self.assertRaisesRegex(GameDataError, "encrypted"):
            read_entry(self.p4k, entry)

    def test_a_file_that_is_not_an_archive_is_refused(self) -> None:
        self.p4k.write_bytes(b"not a zip at all" * 10)
        with self.assertRaises(GameDataError):
            find_entries(self.p4k, [PROFILE_NAME])


class BinaryXmlTests(unittest.TestCase):
    def test_binary_xml_reads_back_as_the_same_tree(self) -> None:
        source = ElementTree.fromstring(PROFILE)
        read = ElementTree.tostring(parse_cryxml(cryxml(source)), encoding="unicode")
        # The binary form keeps no whitespace between tags: compare without it.
        same = lambda xml: ElementTree.canonicalize(xml, strip_text=True)  # noqa: E731
        self.assertEqual(same(read), same(PROFILE))

    def test_plain_xml_is_read_too(self) -> None:
        self.assertEqual(parse_cryxml(PROFILE.encode("utf-8")).tag, "profile")

    def test_broken_binary_xml_raises_a_game_data_error(self) -> None:
        data = cryxml(ElementTree.fromstring(PROFILE))
        for broken in (data[:60], b"CryXmlB\x00" + b"\xff" * 40, b"nonsense"):
            with self.subTest(length=len(broken)), self.assertRaises(GameDataError):
                parse_cryxml(broken)


class ProfileTests(unittest.TestCase):
    def test_actions_with_their_press_hold_time_and_double_taps(self) -> None:
        actions = profile_actions(ElementTree.fromstring(PROFILE))
        by_name = {}
        for action in actions:
            by_name.setdefault(action["action"], action)
        self.assertNotIn("v_demo_cheat", by_name)  # debug map hidden
        self.assertEqual((by_name["v_demo_lights"]["press"], by_name["v_demo_lights"]["holdMs"]), ("tap", None))
        self.assertEqual((by_name["v_demo_mode"]["press"], by_name["v_demo_mode"]["holdMs"]), ("hold", 500))
        self.assertEqual(by_name["v_demo_eject"]["holdMs"], 1750)
        self.assertTrue(by_name["v_demo_throttle"]["doubleTap"])
        self.assertEqual((by_name["v_demo_roll"]["keyboard"], by_name["v_demo_roll"]["doubleTap"]), ("q", True))
        self.assertEqual(by_name["v_demo_unbound"]["keyboard"], "")
        self.assertEqual(by_name["v_demo_decoy"]["press"], "tap")
        self.assertEqual(sum(1 for action in actions if action["action"] == "v_demo_pitch"), 2)

    def test_labels_read_only_the_keys_asked(self) -> None:
        labels = read_labels(GLOBAL_INI, {"ui_demo_lights", "ui_demo_ready", "ui_missing"})
        self.assertEqual(labels, {"ui_demo_lights": "Demo Lights", "ui_demo_ready": "Demo Ready"})


class CacheAndKeybindTests(unittest.TestCase):
    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        root = Path(self.directory.name)
        self.game = root / "StarCitizen"
        self.live = self.game / "LIVE"
        self.live.mkdir(parents=True)
        self.cache = root / "cache"
        demo_p4k(self.live / "Data.p4k")
        (self.live / "build_manifest.id").write_text('{"Data": {"Version": "9.9.1.123"}}', encoding="utf-8")

    def tearDown(self) -> None:
        self.directory.cleanup()

    def test_defaults_are_cached_until_the_archive_changes(self) -> None:
        first = load_game_defaults(self.live, self.cache)
        self.assertEqual(first["version"], "9.9.1.123")
        self.assertTrue((self.cache / "default-keybinds-LIVE.json").is_file())
        with mock.patch.object(game_data, "read_game_defaults", side_effect=AssertionError("read again")):
            self.assertEqual(load_game_defaults(self.live, self.cache), first)
        later = time.time() + 60
        os.utime(self.live / "Data.p4k", (later, later))  # a patch
        with mock.patch.object(game_data, "read_game_defaults", return_value=[]) as read:
            self.assertEqual(load_game_defaults(self.live, self.cache)["actions"], [])
        read.assert_called_once()

    def test_no_archive_means_no_game_defaults(self) -> None:
        (self.live / "Data.p4k").unlink()
        self.assertIsNone(load_game_defaults(self.live, self.cache))

    def test_the_picker_gets_the_game_defaults_with_names_and_the_players_rebinds(self) -> None:
        profile = self.live / PROFILE_PATH
        profile.parent.mkdir(parents=True)
        profile.write_text(
            '<ActionMaps><actionmap name="demo_ship"><action name="v_demo_lights"><rebind input="kb1_ "/></action>'
            '<action name="v_demo_drive"><rebind input="kb1_np_8"/></action>'
            '<action name="v_demo_boost"><rebind input="kb1_g"/></action></actionmap></ActionMaps>',
            encoding="utf-8",
        )
        result = load_keybinds("LIVE", [self.game], self.cache)
        self.assertEqual((result["defaultsSource"], result["defaultsVersion"], result["error"]), ("game", "9.9.1.123", None))
        entries = {entry["action"]: entry for entry in result["actions"]}
        self.assertNotIn("v_demo_unbound", entries)  # no default key, no rebind: nothing to use
        lights = entries["v_demo_lights"]
        self.assertEqual((lights["label"], lights["group"], lights["source"], lights["key"]), ("Demo Lights", "Demo - Ship", "yours", None))
        self.assertEqual(entries["v_demo_drive"]["key"]["code"], "Numpad8")
        self.assertEqual(entries["v_demo_drive"]["group"], "Demo ground")  # no name in global.ini
        self.assertEqual((entries["v_demo_ready"]["key"]["code"], entries["v_demo_ready"]["key"]["rightAlt"]), ("KeyR", True))
        self.assertEqual(entries["v_demo_ready"]["label"], "Demo Ready")
        mode = entries["v_demo_mode"]
        self.assertEqual((mode["press"], mode["holdMs"], mode["key"]["code"]), ("hold", 500, "KeyB"))
        self.assertIn("Double tap", entries["v_demo_throttle"]["problem"])
        self.assertEqual(entries["v_demo_pitch"]["key"]["code"], "ArrowDown")  # the map with a key wins
        self.assertEqual(entries["v_demo_eject"]["label"], "Demo eject")  # no UILabel: readable name
        # No default key, bound by the player: still the game's long press, name and group.
        boost = entries["v_demo_boost"]
        self.assertEqual(
            (boost["source"], boost["key"]["code"], boost["press"], boost["holdMs"], boost["label"], boost["group"]),
            ("yours", "KeyG", "hold", 500, "Demo Boost (Long Press)", "Demo - Ship"),
        )

    def test_an_unreadable_archive_falls_back_to_the_apps_list_and_says_why(self) -> None:
        (self.live / "Data.p4k").write_bytes(b"broken")
        result = load_keybinds("LIVE", [self.game], self.cache)
        self.assertEqual(result["defaultsSource"], "table")
        self.assertIn("Could not read the game's default keys", result["error"])
        self.assertTrue(any(entry["action"] == "v_toggle_landing_system" for entry in result["actions"]))


if __name__ == "__main__":
    unittest.main()
