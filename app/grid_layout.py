"""Persist the dashboard's free-placement card grids (position and size per card).

The DASHBOARD has two views: SHIP (every card) and ON FOOT (only the cards that matter out of a
seat). Each has its own file in the same format, so older versions never see the ON FOOT one.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from dashboard import CARD_CATALOG, card_layout_path


GRID_COLUMNS = 12
GRID_MAX_ROWS = 400
GRID_MAX_HEIGHT = 60
GRID_FORMAT_VERSION = 1
GRID_VIEWS = ("ship", "foot")
# Keep in step with FOOT_CARDS in web/src/dashboardViews.ts.
FOOT_CARDS = ("vitals", "environment", "events", "missions", "foot_status")


def grid_layout_path() -> Path:
    return card_layout_path().with_name("dashboard-grid.json")


def foot_grid_layout_path() -> Path:
    return card_layout_path().with_name("dashboard-grid-foot.json")


def dashboard_views_path() -> Path:
    return card_layout_path().with_name("dashboard-views.json")


def allowed_cards(view: str) -> frozenset[str]:
    return frozenset(FOOT_CARDS) if view == "foot" else frozenset(CARD_CATALOG)


def load_auto_switch(path: Path) -> bool:
    """AUTO: the dashboard follows the player (ON FOOT out of a seat, SHIP in one). On by default."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return True
    return not (isinstance(data, dict) and data.get("autoSwitch") is False)


def save_auto_switch(path: Path, enabled: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"autoSwitch": enabled}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def validate_grid(items: object, allowed: frozenset[str] | None = None) -> list[dict[str, Any]]:
    """Return a clean copy of the grid or raise ValueError. `allowed`: the cards this view may show."""
    if not isinstance(items, list):
        raise ValueError("Grid layout must be a list of cards.")
    seen: set[str] = set()
    cleaned: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Grid layout contains an invalid card.")
        card_id = item.get("id")
        x, y, w, h = (item.get(key) for key in ("x", "y", "w", "h"))
        if not isinstance(card_id, str) or card_id not in CARD_CATALOG:
            raise ValueError("Grid layout contains an unknown card.")
        if allowed is not None and card_id not in allowed:
            raise ValueError("This card cannot go on the ON FOOT dashboard.")
        if card_id in seen:
            raise ValueError("Grid layout contains a duplicate card.")
        if not all(_is_int(value) for value in (x, y, w, h)):
            raise ValueError("Grid positions and sizes must be whole numbers.")
        assert isinstance(x, int) and isinstance(y, int) and isinstance(w, int) and isinstance(h, int)
        if not (0 <= x and 1 <= w and x + w <= GRID_COLUMNS):
            raise ValueError("Grid card is outside the grid columns.")
        if not (0 <= y and 1 <= h <= GRID_MAX_HEIGHT and y + h <= GRID_MAX_ROWS):
            raise ValueError("Grid card is outside the grid rows.")
        seen.add(card_id)
        cleaned.append({"id": card_id, "x": x, "y": y, "w": w, "h": h})
    return cleaned


def load_grid_layout(path: Path, allowed: frozenset[str] | None = None) -> list[dict[str, Any]] | None:
    """Return the saved grid, or None when the user has never saved one."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid grid layout file: {error}") from error
    if not isinstance(data, dict) or data.get("version") != GRID_FORMAT_VERSION:
        raise ValueError("Grid layout file format is not supported.")
    return validate_grid(data.get("cards"), allowed)


def save_grid_layout(path: Path, items: object, allowed: frozenset[str] | None = None) -> list[dict[str, Any]]:
    cleaned = validate_grid(items, allowed)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(
            json.dumps({"version": GRID_FORMAT_VERSION, "cards": cleaned}, indent=2) + "\n",
            encoding="utf-8",
        )
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()
    return cleaned
