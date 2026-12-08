"""Star Citizen keybinds, so a COCKPIT button can use the key an action is bound to in the game.

The game only saves the binds the player changed (``actionmaps.xml``); its own defaults live in
``Data.p4k``, read by game_data.py and cached in the app's settings folder. When the archive
cannot be read, defaults for common ship actions come from a small table below instead. The
player's keyboard rebinds then replace the defaults. Game files are only read, never written.
"""

from __future__ import annotations

import json
import os
import re
import string
import uuid
import xml.etree.ElementTree as ElementTree
from pathlib import Path
from typing import Any

from game_data import GameDataError, load_game_defaults

GAME_DEFAULTS_VERSION = "4.10"
MAX_FILE_BYTES = 2 * 1024 * 1024
BRANCHES = ("LIVE", "PTU", "EPTU", "TECH-PREVIEW")
PROFILE_PATH = Path("user") / "client" / "0" / "Profiles" / "default" / "actionmaps.xml"
ACTION_PATTERN = re.compile(r"^[A-Za-z0-9_]{1,100}$")

# (action, label, key, press): only used when Data.p4k cannot be read. Checked against the game's
# own defaultProfile.xml for 4.10; CIG changes defaults between patches.
DEFAULT_BINDS: list[tuple[str, str, str, str]] = [
    ("v_flightready", "Flight ready", "ralt+r", "tap"),
    ("v_toggle_landing_system", "Landing mode / gear", "n", "tap"),
    ("v_vtol_toggle", "VTOL", "k", "tap"),
    ("v_lights", "Lights", "l", "tap"),
    ("v_power_toggle", "Power · all", "u", "tap"),
    ("v_power_toggle_thrusters", "Power · thrusters", "i", "tap"),
    ("v_power_toggle_shields", "Power · shields", "o", "tap"),
    ("v_power_toggle_weapons", "Power · weapons", "p", "tap"),
    ("v_weapon_countermeasure_decoy_launch", "Launch decoy", "h", "tap"),
    ("v_weapon_countermeasure_noise_launch", "Launch noise", "j", "tap"),
    ("v_ifcs_vector_decoupling_toggle", "Decoupled mode", "c", "tap"),
    ("v_toggle_scan_mode", "Scanning mode", "v", "tap"),
    ("v_cycle_industrial_mode", "Industrial modes", "m", "tap"),
    ("v_master_mode_cycle_long", "NAV / SCM mode (long press)", "b", "hold"),
    ("v_atc_request", "Request landing / takeoff", "lalt+n", "tap"),
    ("v_atc_loading_area_request", "Request cargo loading", "ralt+n", "tap"),
    ("v_ifcs_throttle_swap_mode", "Cruise mode", "lalt+c", "tap"),
    ("v_space_brake", "Spacebrake", "x", "tap"),
    ("v_starmap", "Star map", "f2", "tap"),
    ("v_toggle_all_portlocks", "Port locks", "ralt+k", "tap"),
    ("v_light_amplification_toggle", "Night vision", "ralt+l", "tap"),
    ("visor_wipe", "Wipe visor", "lalt+x", "tap"),
    ("v_eject", "Eject", "ralt+y", "tap"),
    ("v_emergency_exit", "Emergency exit", "lshift+u", "tap"),
    ("v_self_destruct", "Self-destruct (long press)", "backspace", "hold"),
    ("v_invoke_ping", "Scan ping", "tab", "tap"),
    ("v_target_hail", "Hail target", "9", "tap"),
    ("v_target_cycle_hostile_fwd", "Cycle hostiles", "5", "tap"),
    ("v_target_cycle_attacker_fwd", "Cycle attackers", "4", "tap"),
    ("v_target_cycle_friendly_fwd", "Cycle friendlies", "6", "tap"),
    ("v_target_cycle_all_fwd", "Cycle all targets", "7", "tap"),
    ("v_target_cycle_in_view_fwd", "Cycle targets in view", "t", "tap"),
    ("v_target_cycle_subitem_fwd", "Cycle sub-targets", "r", "tap"),
    ("v_target_toggle_lock_index_1", "Lock pinned target 1", "1", "tap"),
    ("v_target_toggle_lock_index_2", "Lock pinned target 2", "2", "tap"),
    ("v_target_toggle_lock_index_3", "Lock pinned target 3", "3", "tap"),
    ("v_target_toggle_pin_index_1", "Pin target 1", "lalt+1", "tap"),
    ("v_target_unlock", "Unlock target", "lalt+t", "tap"),
    ("v_target_remove_all_pins", "Remove all pins", "0", "tap"),
    ("v_weapon_gimbals_state_toggle", "Gimbal lock", "g", "tap"),
    ("v_weapon_aim_type_cycle", "Aim mode", "ralt+g", "tap"),
    ("v_weapon_increase_max_missiles", "Arm one more missile", "g", "tap"),
    ("v_weapon_reset_max_missiles", "Reset armed missiles", "lalt+g", "tap"),
    ("v_weapon_countermeasure_decoy_burst_increase", "Decoy burst bigger", "ralt+h", "tap"),
    ("v_weapon_countermeasure_decoy_burst_decrease", "Decoy burst smaller", "lalt+h", "tap"),
    ("v_engineering_assignment_weapons_increase", "Weapons power up", "f5", "tap"),
    ("v_engineering_assignment_weapons_decrease", "Weapons power down", "lalt+f5", "tap"),
    ("v_engineering_assignment_engine_increase", "Engines power up", "f6", "tap"),
    ("v_engineering_assignment_engine_decrease", "Engines power down", "lalt+f6", "tap"),
    ("v_engineering_assignment_shields_increase", "Shields power up", "f7", "tap"),
    ("v_engineering_assignment_shields_decrease", "Shields power down", "lalt+f7", "tap"),
    ("v_engineering_assignment_reset", "Reset power", "f8", "tap"),
    ("v_mining_use_consumable1", "Mining module 1", "lalt+1", "tap"),
    ("v_mining_use_consumable2", "Mining module 2", "lalt+2", "tap"),
    ("v_mining_use_consumable3", "Mining module 3", "lalt+3", "tap"),
    ("v_mining_use_permanent_modifier", "Mining beam high / low", "lalt+4", "tap"),
    ("v_salvage_toggle_fire_left", "Salvage left head", "ralt+a", "tap"),
    ("v_salvage_toggle_fire_right", "Salvage right head", "ralt+d", "tap"),
    ("v_salvage_toggle_fire_fracture", "Fracture tool", "ralt+w", "tap"),
    ("v_salvage_toggle_fire_disintegrate", "Disintegrate tool", "ralt+s", "tap"),
    ("v_salvage_toggle_gimbal_mode", "Salvage gimbal", "g", "tap"),
    ("v_salvage_reset_gimbal", "Reset salvage gimbal", "lalt+g", "tap"),
    ("v_salvage_focus_all_heads", "Focus all salvage heads", "lalt+s", "tap"),
    ("v_salvage_focus_left", "Focus left salvage head", "lalt+a", "tap"),
    ("v_salvage_focus_right", "Focus right salvage head", "lalt+d", "tap"),
    ("v_salvage_focus_fracture", "Focus fracture tool", "lalt+w", "tap"),
]

# How long a long press of the table is held (the game's delayed press needs 0.25 s).
TABLE_HOLD_MS = 500

_MODIFIERS = {"lalt": "alt", "lctrl": "ctrl", "lshift": "shift"}
# The right-hand modifiers: sent as themselves (rightAlt…), never as the left ones.
_RIGHT_MODIFIERS = {"ralt": "alt", "rctrl": "ctrl", "rshift": "shift"}
_NAMED_KEYS = {
    "space": ("Space", "SPACE"), "enter": ("Enter", "ENTER"), "backspace": ("Backspace", "BKSP"),
    "tab": ("Tab", "TAB"), "escape": ("Escape", "ESC"), "insert": ("Insert", "INS"),
    "home": ("Home", "HOME"), "pgup": ("PageUp", "PG UP"), "pgdn": ("PageDown", "PG DN"),
    "delete": ("Delete", "DEL"), "end": ("End", "END"), "up": ("ArrowUp", "↑"),
    "down": ("ArrowDown", "↓"), "left": ("ArrowLeft", "←"), "right": ("ArrowRight", "→"),
    "minus": ("Minus", "-"), "equals": ("Equal", "="), "lbracket": ("BracketLeft", "["),
    "rbracket": ("BracketRight", "]"), "semicolon": ("Semicolon", ";"), "apostrophe": ("Quote", "'"),
    "grave": ("Backquote", "`"), "backslash": ("Backslash", "\\"), "comma": ("Comma", ","),
    "period": ("Period", "."), "slash": ("Slash", "/"), "capslock": ("CapsLock", "CAPS"),
    "scrolllock": ("ScrollLock", "SCRL"), "np_add": ("NumpadAdd", "NUM +"),
    "np_subtract": ("NumpadSubtract", "NUM −"), "np_multiply": ("NumpadMultiply", "NUM *"),
    "np_divide": ("NumpadDivide", "NUM /"), "np_period": ("NumpadDecimal", "NUM ."),
    "np_enter": ("NumpadEnter", "NUM ENTER"),
}


def _key_code(token: str) -> tuple[str, str] | None:
    """Game key name -> (KeyboardEvent.code, label). The game names keys by position."""
    if len(token) == 1 and token in string.ascii_lowercase:
        return f"Key{token.upper()}", token.upper()
    if len(token) == 1 and token in string.digits:
        return f"Digit{token}", token
    if re.fullmatch(r"f([1-9]|1[0-2])", token):
        return token.upper(), token.upper()
    if re.fullmatch(r"np_[0-9]", token):
        return f"Numpad{token[-1]}", f"NUM {token[-1]}"
    return _NAMED_KEYS.get(token)


def parse_input(text: str) -> tuple[dict[str, Any] | None, str | None]:
    """``kb1_lalt+n`` -> (key, None); a bind the app cannot send -> (None, reason)."""
    if not text.startswith("kb1_"):
        return None, "Not a keyboard bind."
    body = text[4:].strip().lower()
    if not body:
        return None, "Unbound in the game."
    parts = body.split("+")
    *modifier_names, main = parts
    if main.startswith("mouse") or any(name.startswith("mouse") for name in modifier_names):
        return None, "Mouse button: cannot be sent."
    modifiers = {"ctrl": False, "shift": False, "alt": False}
    right: dict[str, bool] = {}
    for name in modifier_names:
        if name in _RIGHT_MODIFIERS:
            modifier = _RIGHT_MODIFIERS[name]
            modifiers[modifier] = True
            right[f"right{modifier.capitalize()}"] = True
        elif name in _MODIFIERS:
            modifiers[_MODIFIERS[name]] = True
        else:
            return None, f"Unknown key '{name}'."
    if main in _RIGHT_MODIFIERS or main in _MODIFIERS:
        return None, "A modifier alone cannot be sent."
    found = _key_code(main)
    if found is None:
        return None, f"Unknown key '{main}'."
    code, label = found
    return {"code": code, "label": label, **modifiers, **right}, None


def readable_action(action: str) -> str:
    """``v_enter_remote_turret_1`` -> ``Enter remote turret 1``."""
    text = re.sub(r"^(v|pc|ui|foip|mining|salvage)_", "", action).replace("_", " ").strip()
    text = re.sub(r"\b(ifcs|esp|atc|vtol|qt|mfd|hud|emp|qed|ui)\b", lambda match: match.group(0).upper(), text)
    return text[:1].upper() + text[1:] if text else action


def read_rebinds(path: Path) -> dict[str, dict[str, Any]]:
    """{action: {"input", "multiTap", "map"}} for every keyboard rebind in the file."""
    if path.stat().st_size > MAX_FILE_BYTES:
        raise ValueError("The keybinds file is too large.")
    root = ElementTree.fromstring(path.read_bytes())
    found: dict[str, dict[str, Any]] = {}
    for actionmap in root.iter("actionmap"):
        for action in actionmap.iter("action"):
            name = action.get("name", "")
            if not ACTION_PATTERN.match(name):
                continue
            for rebind in action.iter("rebind"):
                text = rebind.get("input", "")
                if text.startswith("kb1_"):
                    found[name] = {
                        "input": text,
                        "multiTap": rebind.get("multiTap"),
                        "map": actionmap.get("name", ""),
                    }
    return found


def _entry(
    action: str,
    label: str,
    text: str,
    press: str,
    source: str,
    multi_tap: str | None = None,
    group: str | None = None,
    hold_ms: int | None = None,
) -> dict[str, Any]:
    key, problem = parse_input(text)
    if key is not None and multi_tap not in (None, "", "1"):
        key, problem = None, "Double tap: cannot be sent as one press."
    return {
        "action": action,
        "label": label,
        "key": key,
        "press": press,
        "holdMs": hold_ms if press == "hold" else None,
        "group": group,
        "source": source,
        "problem": problem,
    }


Default = tuple[str, str, str, str, str | None, int | None, bool]


def _game_defaults(actions: list[dict[str, Any]]) -> dict[str, Default]:
    """{action: (action, label, key, press, group, holdMs, double tap)} for every game action, in the
    game's order; key is "" when the game binds none. An action in several action maps keeps its
    first entry that has a key (else its first)."""
    chosen: dict[str, Default] = {}
    for item in actions:
        action, keyboard = item.get("action"), item.get("keyboard")
        if not isinstance(action, str) or not ACTION_PATTERN.match(action) or not isinstance(keyboard, str):
            continue
        if action in chosen and (chosen[action][2] or not keyboard.strip()):
            continue
        label = item.get("label") if isinstance(item.get("label"), str) else readable_action(action)
        group = item.get("group") if isinstance(item.get("group"), str) else readable_action(str(item.get("map", "")))
        hold = item.get("holdMs") if isinstance(item.get("holdMs"), int) else None
        press = "hold" if item.get("press") == "hold" and hold is not None else "tap"
        chosen[action] = (action, label, keyboard.strip(), press, group or None, hold, item.get("doubleTap") is True)
    return chosen


def keybind_list(rebinds: dict[str, dict[str, Any]], game_defaults: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    """The defaults (the game's own, else the app's table) with the player's rebinds applied, then
    the player's other rebinds. A rebind replaces the default, even one that unbinds the action."""
    if game_defaults is not None:
        every = _game_defaults(game_defaults)
    else:
        every = {
            action: (action, label, key, press, None, TABLE_HOLD_MS if press == "hold" else None, False)
            for action, label, key, press in DEFAULT_BINDS
        }
    entries = []
    known = set()
    for action, label, default, press, group, hold_ms, double_tap in every.values():
        rebind = rebinds.get(action)
        if not default and rebind is None:
            continue  # no key in the game and none of the player's: nothing to pick
        known.add(action)
        if rebind is None:
            entries.append(_entry(action, label, f"kb1_{default}", press, "default", "2" if double_tap else None, group, hold_ms))
        else:
            # The press (tap, long press, double tap) belongs to the action, whatever its key.
            taps = rebind["multiTap"] or ("2" if double_tap else None)
            entries.append(_entry(action, label, rebind["input"], press, "yours", taps, group, hold_ms))
    for action in sorted(set(rebinds) - known):
        rebind = rebinds[action]
        entries.append(_entry(action, readable_action(action), rebind["input"], "tap", "yours", rebind["multiTap"]))
    return entries


def game_folder_path() -> Path:
    """Where SETTINGS → GAME FOLDER keeps the folder the player picked."""
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    return base / "CitizenTelemetry" / "game-folder.json"


def _has_branch(folder: Path) -> bool:
    return any((folder / branch).is_dir() for branch in BRANCHES)


def game_root(folder: Path) -> Path | None:
    """The StarCitizen folder (the one holding LIVE, PTU…) for a folder the player picked: that
    folder itself, the branch folder inside it, or the Roberts Space Industries folder above it."""
    candidates = [folder, folder / "StarCitizen"]
    if folder.name.upper() in BRANCHES:
        candidates.append(folder.parent)
    try:
        return next((candidate for candidate in candidates if _has_branch(candidate)), None)
    except OSError:
        return None


def load_game_folder(path: Path) -> Path | None:
    """The saved game folder; None (search every drive) when there is none or it is unreadable."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    folder = data.get("folder") if isinstance(data, dict) else None
    return Path(folder) if isinstance(folder, str) and folder else None


def save_game_folder(path: Path, folder: Path | None) -> None:
    """Keep the picked folder (None goes back to searching every drive)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"folder": str(folder) if folder else None}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


def game_folders(chosen: Path | None = None) -> list[Path]:
    """Star Citizen install folders: the one the player picked first, then those found in the
    usual places on every drive."""
    found = []
    try:
        if chosen is not None and chosen.is_dir():  # a moved game or an unplugged drive is skipped
            found.append(chosen)
    except OSError:
        pass
    for letter in string.ascii_uppercase:
        for base in (
            Path(f"{letter}:/Program Files/Roberts Space Industries/StarCitizen"),
            Path(f"{letter}:/Roberts Space Industries/StarCitizen"),
            Path(f"{letter}:/Games/Roberts Space Industries/StarCitizen"),
        ):
            try:
                if base.is_dir() and base not in found:
                    found.append(base)
            except OSError:
                continue
    return found


def find_profiles(folders: list[Path] | None = None) -> dict[str, Path]:
    """{branch: actionmaps.xml} for each installed branch (LIVE, PTU…), first found wins."""
    profiles: dict[str, Path] = {}
    for folder in game_folders() if folders is None else folders:
        for branch in BRANCHES:
            path = folder / branch / PROFILE_PATH
            if branch not in profiles and (folder / branch).is_dir():
                profiles[branch] = path
    return profiles


def game_data_dir() -> Path:
    """Where the game's default keys are cached (never the game folder)."""
    base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    return base / "CitizenTelemetry" / "game-data"


def load_keybinds(branch: str | None, folders: list[Path] | None = None, cache_dir: Path | None = None) -> dict[str, Any]:
    profiles = find_profiles(folders)
    chosen = branch if branch in profiles else next(iter(profiles), None)
    result: dict[str, Any] = {
        "branches": list(profiles),
        "branch": chosen,
        "file": None,
        "defaultsVersion": GAME_DEFAULTS_VERSION,
        "defaultsSource": "table",
        "error": None,
    }
    rebinds: dict[str, dict[str, Any]] = {}
    game_defaults: list[dict[str, Any]] | None = None
    if chosen is None:
        result["error"] = "Star Citizen was not found: showing the default keys only."
    else:
        path = profiles[chosen]
        result["file"] = str(path)
        branch_folder = path
        for _ in PROFILE_PATH.parts:
            branch_folder = branch_folder.parent
        try:
            defaults = load_game_defaults(branch_folder, cache_dir or game_data_dir())
        except GameDataError as error:
            result["error"] = f"Could not read the game's default keys ({error}): showing the app's own list."
        else:
            if defaults is not None:
                game_defaults = defaults["actions"]
                result["defaultsSource"] = "game"
                result["defaultsVersion"] = defaults.get("version") or chosen
        try:
            rebinds = read_rebinds(path)
        except FileNotFoundError:
            pass  # nothing changed in the game yet: the defaults apply
        except (OSError, ValueError, ElementTree.ParseError) as error:
            result["error"] = f"Could not read your keybinds: {error}"
    result["actions"] = keybind_list(rebinds, game_defaults)
    return result
