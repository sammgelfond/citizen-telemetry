"""SETTINGS → ANIMATIONS: the app's decorative motion (panels, tabs, power-up, event flashes).

Stored in `%LOCALAPPDATA%\\CitizenTelemetry\\animations.json` as {"enabled": bool}; on by default.
Warning lights that carry information keep blinking either way.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path

from dashboard import card_layout_path


def animations_path() -> Path:
    return card_layout_path().with_name("animations.json")


def load_animations(path: Path) -> bool:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return True
    return not (isinstance(data, dict) and data.get("enabled") is False)


def save_animations(path: Path, enabled: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"enabled": enabled}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()
