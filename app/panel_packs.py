"""Whole cockpit panels in a file, to share them: EXPORT PANEL writes one, IMPORT FROM FILE reads one.

A panel file holds one panel, checked like any cockpit panel, and the pictures its looks use, so it
can be imported on another PC. As in template packs, picture names in a file are never trusted:
each picture is stored again and the looks point to the name the store gives it. An imported panel
gets new identifiers (the panel and each widget), so it never clashes with the player's own.
"""

from __future__ import annotations

import base64
import binascii
import json
import subprocess
import uuid
from pathlib import Path
from typing import Any

from cockpit_images import CockpitImages
from controls import CONTROLS_FORMAT_VERSION, IMAGE_NAME_PATTERN, validate_controls
from sound_profiles import _write_json_atomically
from user_templates import LOOK_STATES, _pack_file_name


PANEL_PACK_FORMAT = "citizen-telemetry-cockpit-panel"
PANEL_PACK_VERSION = 1


def _checked(panel: object) -> dict[str, Any]:
    """The panel, cleaned like any saved cockpit panel, or ValueError."""
    if not isinstance(panel, dict):
        raise ValueError("This panel is damaged.")
    return validate_controls({"version": CONTROLS_FORMAT_VERSION, "panels": [panel]})["panels"][0]


def _backgrounds(panel: dict[str, Any]) -> list[dict[str, Any]]:
    """Every look background of the panel's widgets that names a picture."""
    found = []
    for button in panel["buttons"]:
        look = button.get("look") or {}
        for state in LOOK_STATES:
            background = (look.get(state) or {}).get("background")
            if isinstance(background, dict) and isinstance(background.get("image"), str):
                found.append(background)
    return found


def pack_pictures(panel: dict[str, Any], images: CockpitImages) -> dict[str, str]:
    """The pictures the widgets' looks use, as base64 by name, for a file. A picture no longer on
    this PC is dropped from the look (it falls back to its colours). Changes `panel` in place."""
    pictures: dict[str, str] = {}
    for background in _backgrounds(panel):
        name = background["image"]
        if name not in pictures:
            found = images.read(name)
            if found is not None:
                pictures[name] = base64.b64encode(found[0]).decode("ascii")
        # A picture that is no longer on this PC is left out: the look falls back to its colours.
        if name not in pictures:
            background["image"] = None
    return pictures


def store_pictures(panel: dict[str, Any], pictures: object, images: CockpitImages) -> None:
    """Store a file's pictures on this PC and point the looks at the names the store gives them;
    a missing or unnamed picture is dropped. Changes `panel` in place; ValueError when one is invalid."""
    if not isinstance(pictures, dict):
        raise ValueError("This file is damaged.")
    names: dict[str, str | None] = {}
    for background in _backgrounds(panel):
        name = background["image"]
        if name not in names:
            encoded = pictures.get(name)
            if not isinstance(encoded, str) or not IMAGE_NAME_PATTERN.fullmatch(name):
                names[name] = None
            else:
                try:
                    names[name] = images.save(base64.b64decode(encoded, validate=True))
                except (binascii.Error, ValueError) as error:
                    raise ValueError(f"A picture in this file is invalid: {error}") from error
        background["image"] = names[name]


def export_panel(panel: object, images: CockpitImages, directory: Path) -> Path:
    """Write a file with this panel and the pictures it uses; returns its path."""
    cleaned = _checked(panel)
    if not cleaned["buttons"]:
        raise ValueError("This panel is empty: add widgets before exporting it.")
    pictures = pack_pictures(cleaned, images)
    pack = {
        "format": PANEL_PACK_FORMAT,
        "version": PANEL_PACK_VERSION,
        "name": cleaned["title"],
        "panel": cleaned,
        "pictures": pictures,
    }
    path = directory / _pack_file_name(cleaned["title"], "panel")
    _write_json_atomically(path, pack)
    return path


def reveal_file(path: Path) -> None:
    """Open Windows Explorer on the folder holding path, with the file selected (SHOW FILE after EXPORT)."""
    # One string: explorer reads "/select," and the quoted path as a whole, spaces included.
    subprocess.Popen(f'explorer /select,"{path}"')


def import_panel(pack: object, images: CockpitImages) -> dict[str, Any]:
    """The panel of a panel file, with new identifiers and its pictures stored on this PC."""
    if not isinstance(pack, dict) or pack.get("format") != PANEL_PACK_FORMAT:
        raise ValueError("This file is not a Citizen Telemetry panel.")
    if pack.get("version") != PANEL_PACK_VERSION:
        raise ValueError("This panel was made by a newer version of Citizen Telemetry.")
    pictures = pack.get("pictures", {})
    if not isinstance(pictures, dict):
        raise ValueError("This panel file is damaged.")
    # Check the whole panel before storing any picture.
    panel = _checked(pack.get("panel"))
    if not panel["buttons"]:
        raise ValueError("This panel file is empty.")
    store_pictures(panel, pictures, images)
    copy = json.loads(json.dumps(panel))
    copy["id"] = f"panel-{uuid.uuid4().hex[:10]}"
    for button in copy["buttons"]:
        button["id"] = f"button-{uuid.uuid4().hex[:10]}"
    return _checked(copy)
