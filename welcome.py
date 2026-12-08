"""The first-start screen (WELCOME): shown once on the PC, until the player closes it.

Stored in `%LOCALAPPDATA%\\CitizenTelemetry\\welcome.json` as {"done": true}. A player who
already has settings there (an older version ran) never sees it unasked: SETTINGS opens it again.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

from dashboard import card_layout_path


def welcome_path() -> Path:
    return card_layout_path().with_name("welcome.json")


def load_welcome_done(path: Path) -> bool:
    """True once the screen was closed, or when the settings folder already holds other settings."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        try:
            return any(item.name != path.name for item in path.parent.glob("*.json"))
        except OSError:
            return False
    except (OSError, json.JSONDecodeError):
        return True
    return not (isinstance(data, dict) and data.get("done") is False)


def save_welcome_done(path: Path, done: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"done": done}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()
