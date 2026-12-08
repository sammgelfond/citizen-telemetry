"""HUD windows: small see-through windows that sit over the game and show values.

Each HUD is a one-page cockpit panel (same widgets, same checks as `controls.py`) that only
shows: displays, dashboard cards and decorations, never a key. It also has its window: size in
CSS pixels, background, opacity, whether it is shown, and where the player put it (physical
pixels; null until moved). Stored in `huds.json` beside the other settings.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from controls import DEFAULT_THEME, validate_controls
from dashboard import card_layout_path
from sound_profiles import _write_json_atomically


HUDS_FORMAT_VERSION = 1
MAX_HUDS = 8
HUD_GRID = "48x27"
HUD_WIDGET_TYPES = ("display", "card", "decor")
BACKGROUNDS = ("none", "glass", "solid")
MIN_HUD_SIZE = (80, 40)
MAX_HUD_SIZE = (3840, 2160)
MIN_OPACITY = 30
MAX_COORDINATE = 100_000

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


def set_places(data: dict[str, Any], places: dict[str, tuple[int, int]]) -> dict[str, Any]:
    """A copy with the windows' new spots (physical pixels), as the player dragged them."""
    return {
        **data,
        "huds": [
            {**hud, "x": places[hud["id"]][0], "y": places[hud["id"]][1]} if hud["id"] in places else hud
            for hud in data["huds"]
        ],
    }

