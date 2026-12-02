"""Persist the dashboard's free-placement card grid (position and size per card)."""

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


def grid_layout_path() -> Path:
    return card_layout_path().with_name("dashboard-grid.json")


def _is_int(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def validate_grid(items: object) -> list[dict[str, Any]]:
    """Return a clean copy of the grid or raise ValueError."""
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


def load_grid_layout(path: Path) -> list[dict[str, Any]] | None:
    """Return the saved grid, or None when the user has never saved one."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except json.JSONDecodeError as error:
        raise ValueError(f"Invalid grid layout file: {error}") from error
    if not isinstance(data, dict) or data.get("version") != GRID_FORMAT_VERSION:
        raise ValueError("Grid layout file format is not supported.")
    return validate_grid(data.get("cards"))


def save_grid_layout(path: Path, items: object) -> list[dict[str, Any]]:
    cleaned = validate_grid(items)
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
