"""Per-ship profiles for the cockpit panels and the automations.

A file holds one profile used by every ship (``default``) and, optionally, one per ship, keyed by
the ship class without its numbers (``DRAK_Marauder_200000304238`` -> ``drak_marauder``). A ship
with its own profile uses it; any other ship uses ``default``. Files from version 1 (a single
profile) load as ``default``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Callable

from ship_images import normalize_class_name
from sound_profiles import _write_json_atomically


PROFILES_FORMAT_VERSION = 2
DEFAULT_PROFILE = "default"
MAX_SHIP_PROFILES = 64

Validator = Callable[[object], dict[str, Any]]


def ship_key(class_name: object) -> str | None:
    """The profile key of a ship, or None when the game reports no usable class name."""
    return normalize_class_name(class_name)


def _valid_ship_key(key: object) -> bool:
    return isinstance(key, str) and key != DEFAULT_PROFILE and ship_key(key) == key


def validate_profiles(data: object, validate_one: Validator) -> dict[str, Any]:
    if not (isinstance(data, dict) and data.get("version") == PROFILES_FORMAT_VERSION):
        return {"version": PROFILES_FORMAT_VERSION, "default": validate_one(data), "ships": {}}
    ships = data.get("ships", {})
    if not isinstance(ships, dict):
        raise ValueError("Ship profiles are invalid.")
    if len(ships) > MAX_SHIP_PROFILES:
        raise ValueError(f"At most {MAX_SHIP_PROFILES} ship profiles are allowed.")
    cleaned = {}
    for key, profile in ships.items():
        if not _valid_ship_key(key):
            raise ValueError("A ship profile has an invalid name.")
        cleaned[key] = validate_one(profile)
    return {"version": PROFILES_FORMAT_VERSION, "default": validate_one(data.get("default")), "ships": cleaned}


def load_profiles(path: Path, validate_one: Validator, fallback: object) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        data = fallback
    except json.JSONDecodeError as error:
        raise ValueError(f"File is damaged: {error}") from error
    return validate_profiles(data, validate_one)


def active_profile(profiles: dict[str, Any], ship: str | None) -> str:
    return ship if ship is not None and ship in profiles["ships"] else DEFAULT_PROFILE


def get_profile(profiles: dict[str, Any], name: str) -> dict[str, Any] | None:
    return profiles["default"] if name == DEFAULT_PROFILE else profiles["ships"].get(name)


def save_profile(
    path: Path, validate_one: Validator, fallback: object, name: object, data: object
) -> dict[str, Any]:
    """Save one profile (``data=None`` deletes a ship profile) and return every profile."""
    if not isinstance(name, str) or not (name == DEFAULT_PROFILE or _valid_ship_key(name)):
        raise ValueError("Profile name is invalid.")
    profiles = load_profiles(path, validate_one, fallback)
    if data is None:
        if name == DEFAULT_PROFILE:
            raise ValueError("The profile for all ships cannot be deleted.")
        profiles["ships"].pop(name, None)
    elif name == DEFAULT_PROFILE:
        profiles["default"] = validate_one(data)
    else:
        if name not in profiles["ships"] and len(profiles["ships"]) >= MAX_SHIP_PROFILES:
            raise ValueError(f"At most {MAX_SHIP_PROFILES} ship profiles are allowed.")
        profiles["ships"][name] = validate_one(data)
    _write_json_atomically(path, profiles)
    return profiles
