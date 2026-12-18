"""HUD windows: small see-through windows that sit over the game and show values.

Each HUD is a one-page cockpit panel (same widgets, same checks as `controls.py`) that only
shows: displays, dashboard cards and decorations, never a key. It also has its window: size in
CSS pixels, background, opacity, whether it is shown, and where the player put it (physical
pixels; null until moved). Stored in `huds.json` beside the other settings.
"""

from __future__ import annotations

import copy
import json
import uuid
from pathlib import Path
from typing import Any

from cockpit_images import CockpitImages
from controls import DEFAULT_THEME, validate_controls
from dashboard import card_layout_path
from panel_packs import pack_pictures, store_pictures
from sound_profiles import _write_json_atomically
from user_templates import _pack_file_name


HUDS_FORMAT_VERSION = 1
# HUD files (EXPORT, then + NEW HUD → IMPORT FILE): same as huds.ts.
HUD_PACK_FORMAT = "citizen-telemetry-hud"
HUD_PACK_VERSION = 1
MAX_HUDS = 8
HUD_GRID = "48x27"
HUD_WIDGET_TYPES = ("display", "card", "decor")
BACKGROUNDS = ("none", "glass", "solid")
MIN_HUD_SIZE = (80, 40)
MAX_HUD_SIZE = (3840, 2160)
MIN_OPACITY = 30
MAX_COORDINATE = 100_000
# When a HUD shows over the game (same as HUD_SHOW in huds.ts): always, seated in a ship, on foot
# (or in EVA), or while a value is on (or equals `equals`).
SHOW_WHEN = ("always", "ship", "foot", "value")
ALWAYS: dict[str, Any] = {"when": "always", "field": None, "equals": None}
MAX_FIELD_LENGTH = 200

FLIGHT = "vehicle.state.flight.instruments"
# Same colours as the INSERT templates' LEVEL: red and blinking near empty, amber when low.
LEVEL = [
    {"from": 0, "color": "#ff5a4a", "label": "CRITICAL", "blink": True},
    {"from": 25, "color": "#ffb347", "label": "LOW", "blink": False},
    {"from": 50, "color": "#5dd39e", "label": "OK", "blink": False},
]
G_LOAD = [
    {"from": 0, "color": "#5dd39e", "label": "OK", "blink": False},
    {"from": 5, "color": "#ffb347", "label": "HIGH", "blink": False},
    {"from": 7.5, "color": "#ff5a4a", "label": "DANGER", "blink": True},
]


def _show(widget_id: str, label: str, field: str, x: int, display: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": widget_id,
        "type": "display",
        "label": label,
        "key": None,
        "state": {"field": field, "activeValue": None},
        "display": display,
        "pos": {"page": 0, "x": x, "y": 0, "w": 12, "h": 27},
    }


# The first HUD: one strip of values the game sends today (LIVE has no shields or quantum state).
DEFAULT_HUD: dict[str, Any] = {
    "id": "hud-flight",
    "name": "FLIGHT HUD",
    "shown": False,
    "width": 520,
    "height": 76,
    "background": "glass",
    "opacity": 90,
    "x": None,
    "y": None,
    "theme": DEFAULT_THEME,
    "buttons": [
        _show("hud-speed", "SPEED", f"{FLIGHT}.speed", 0, {"style": "number", "unit": "m/s"}),
        _show("hud-g", "G-FORCE", f"{FLIGHT}.g_meter.current", 12, {"style": "number", "unit": "G", "thresholds": G_LOAD}),
        _show("hud-hydrogen", "HYDROGEN", f"{FLIGHT}.hydrogen_fuel", 24, {"style": "bar", "min": 0, "max": 1, "unit": "%", "thresholds": LEVEL}),
        _show("hud-quantum", "QUANTUM FUEL", f"{FLIGHT}.quantum_fuel", 36, {"style": "bar", "min": 0, "max": 1, "unit": "%", "thresholds": LEVEL}),
    ],
}


def huds_path() -> Path:
    return card_layout_path().with_name("huds.json")


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _size(value: object, what: str, low: int, high: int) -> int:
    if not _is_int(value) or not low <= value <= high:  # type: ignore[operator]
        raise ValueError(f"{what} must be between {low} and {high}.")
    assert isinstance(value, int)
    return value


def _coordinate(value: object) -> int | None:
    if value is None:
        return None
    if not _is_int(value) or abs(value) > MAX_COORDINATE:  # type: ignore[arg-type]
        raise ValueError("HUD position is invalid.")
    assert isinstance(value, int)
    return value


def _show_rule(raw: object) -> dict[str, Any]:
    """When the HUD shows; a HUD saved before this setting existed shows always."""
    if raw is None:
        return dict(ALWAYS)
    if not isinstance(raw, dict) or raw.get("when") not in SHOW_WHEN:
        raise ValueError("HUD show condition is not supported.")
    if raw["when"] != "value":
        return {"when": raw["when"], "field": None, "equals": None}
    field, equals = raw.get("field"), raw.get("equals")
    if not isinstance(field, str) or not field.strip() or len(field) > MAX_FIELD_LENGTH:
        raise ValueError("Pick the value that shows the HUD.")
    if equals is not None and (not isinstance(equals, str) or len(equals) > MAX_FIELD_LENGTH):
        raise ValueError("HUD show value is invalid.")
    return {"when": "value", "field": field.strip(), "equals": (equals or "").strip() or None}


def _validate_hud(hud: object) -> dict[str, Any]:
    if not isinstance(hud, dict) or not isinstance(hud.get("buttons"), list):
        raise ValueError("A HUD is invalid.")
    # The widgets go through the cockpit's own checks, as one panel on the fine grid.
    panel = validate_controls(
        {"panels": [{
            "id": hud.get("id"),
            "title": hud.get("name"),
            "grid": HUD_GRID,
            "theme": hud.get("theme", DEFAULT_THEME),
            "buttons": hud["buttons"],
        }]}
    )["panels"][0]
    for button in panel["buttons"]:
        if button["type"] not in HUD_WIDGET_TYPES:
            raise ValueError("A HUD only shows values: displays, cards and decorations.")
        if button["pos"] is None or button["pos"]["page"] != 0:
            raise ValueError("Every HUD widget needs a place on its one page.")
        button["actions"] = []  # a HUD never presses: cards keep no zones
    shown = hud.get("shown", False)
    if not isinstance(shown, bool):
        raise ValueError("HUD shown must be true or false.")
    background = hud.get("background", "glass")
    if background not in BACKGROUNDS:
        raise ValueError("HUD background is not supported.")
    return {
        "id": panel["id"],
        "name": panel["title"],
        "shown": shown,
        "width": _size(hud.get("width"), "HUD width", MIN_HUD_SIZE[0], MAX_HUD_SIZE[0]),
        "height": _size(hud.get("height"), "HUD height", MIN_HUD_SIZE[1], MAX_HUD_SIZE[1]),
        "background": background,
        "opacity": _size(hud.get("opacity", 100), "HUD opacity", MIN_OPACITY, 100),
        "x": _coordinate(hud.get("x")),
        "y": _coordinate(hud.get("y")),
        "theme": panel["theme"],
        "show": _show_rule(hud.get("show")),
        "buttons": panel["buttons"],
    }


def validate_huds(data: object) -> dict[str, Any]:
    """A clean copy of the HUD file, or ValueError."""
    if not isinstance(data, dict) or not isinstance(data.get("huds"), list):
        raise ValueError("HUD settings are invalid.")
    if len(data["huds"]) > MAX_HUDS:
        raise ValueError(f"At most {MAX_HUDS} HUDs are allowed.")
    huds = [_validate_hud(hud) for hud in data["huds"]]
    ids = [hud["id"] for hud in huds]
    if len(set(ids)) != len(ids):
        raise ValueError("Two HUDs share the same identifier.")
    widget_ids = [button["id"] for hud in huds for button in hud["buttons"]]
    if len(set(widget_ids)) != len(widget_ids):
        raise ValueError("Two HUD widgets share the same identifier.")
    return {"version": HUDS_FORMAT_VERSION, "huds": huds}


def default_huds() -> dict[str, Any]:
    return validate_huds({"huds": [DEFAULT_HUD]})


def load_huds(path: Path) -> dict[str, Any]:
    """The saved HUDs; the default one (hidden) when there is no file or it cannot be read."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return validate_huds(data)
    except (OSError, ValueError):  # json.JSONDecodeError is a ValueError
        return default_huds()


def save_huds(path: Path, data: object) -> dict[str, Any]:
    cleaned = validate_huds(data)
    _write_json_atomically(path, cleaned)
    return cleaned


def set_shown(data: dict[str, Any], hud_id: str, shown: bool) -> dict[str, Any]:
    """A copy with one HUD shown or hidden; LookupError when there is no such HUD."""
    if not any(hud["id"] == hud_id for hud in data["huds"]):
        raise LookupError("There is no such HUD.")
    return {**data, "huds": [{**hud, "shown": shown} if hud["id"] == hud_id else hud for hud in data["huds"]]}


def set_size(data: dict[str, Any], hud_id: str, width: object, height: object) -> dict[str, Any]:
    """A copy with one HUD's window size (CSS pixels), as the player dragged its corner;
    ValueError when out of bounds, LookupError when there is no such HUD."""
    width = _size(width, "HUD width", MIN_HUD_SIZE[0], MAX_HUD_SIZE[0])
    height = _size(height, "HUD height", MIN_HUD_SIZE[1], MAX_HUD_SIZE[1])
    if not any(hud["id"] == hud_id for hud in data["huds"]):
        raise LookupError("There is no such HUD.")
    return {**data, "huds": [{**hud, "width": width, "height": height} if hud["id"] == hud_id else hud for hud in data["huds"]]}


def set_places(data: dict[str, Any], places: dict[str, tuple[int, int]]) -> dict[str, Any]:
    """A copy with the windows' new spots (physical pixels), as the player dragged them."""
    return {
        **data,
        "huds": [
            {**hud, "x": places[hud["id"]][0], "y": places[hud["id"]][1]} if hud["id"] in places else hud
            for hud in data["huds"]
        ],
    }



def keep_places(current: dict[str, Any], incoming: object) -> object:
    """The HUD list a window sends, with the spots the HUDs already have here: only MOVE HUDS
    moves them, and the list on screen may be older than the last move."""
    if not isinstance(incoming, dict) or not isinstance(incoming.get("huds"), list):
        return incoming
    places = {hud["id"]: (hud["x"], hud["y"]) for hud in current["huds"]}
    huds = []
    for hud in incoming["huds"]:
        if isinstance(hud, dict) and isinstance(hud.get("id"), str) and hud["id"] in places:
            hud = {**hud, "x": places[hud["id"]][0], "y": places[hud["id"]][1]}
        huds.append(hud)
    return {**incoming, "huds": huds}


def _one(hud: object) -> dict[str, Any]:
    return validate_huds({"huds": [hud]})["huds"][0]


def export_hud(hud: object, images: CockpitImages, directory: Path) -> Path:
    """Write a file with this HUD and the pictures it uses; returns its path."""
    cleaned = _one(hud)
    if not cleaned["buttons"]:
        raise ValueError("This HUD is empty: add widgets before exporting it.")
    pictures = pack_pictures(cleaned, images)
    # Where it sits and whether it is shown belong to this PC, not to the file.
    shared = {**cleaned, "shown": False, "x": None, "y": None}
    pack = {"format": HUD_PACK_FORMAT, "version": HUD_PACK_VERSION, "name": cleaned["name"], "hud": shared, "pictures": pictures}
    path = directory / _pack_file_name(cleaned["name"], "hud")
    _write_json_atomically(path, pack)
    return path


def import_hud(pack: object, images: CockpitImages) -> dict[str, Any]:
    """The HUD of a HUD file: checked, hidden, not placed yet, with new identifiers and its
    pictures stored on this PC."""
    if not isinstance(pack, dict) or pack.get("format") != HUD_PACK_FORMAT:
        raise ValueError("This file is not a Citizen Telemetry HUD.")
    if pack.get("version") != HUD_PACK_VERSION:
        raise ValueError("This HUD was made by a newer version of Citizen Telemetry.")
    # Check the whole HUD before storing any picture.
    hud = _one(pack.get("hud"))
    if not hud["buttons"]:
        raise ValueError("This HUD file is empty.")
    store_pictures(hud, pack.get("pictures", {}), images)
    fresh = copy.deepcopy(hud)
    fresh.update({"id": f"hud-{uuid.uuid4().hex[:10]}", "shown": False, "x": None, "y": None})
    for button in fresh["buttons"]:
        button["id"] = f"button-{uuid.uuid4().hex[:10]}"
    return _one(fresh)


def add_hud(data: dict[str, Any], hud: dict[str, Any]) -> dict[str, Any]:
    """A copy with one more HUD; ValueError when there are already as many as allowed."""
    if len(data["huds"]) >= MAX_HUDS:
        raise ValueError(f"At most {MAX_HUDS} HUDs are allowed: delete one first.")
    return validate_huds({**data, "huds": [*data["huds"], hud]})
