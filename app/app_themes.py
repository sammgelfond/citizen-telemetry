"""The app theme the player picked in SETTINGS (colours and fonts of the whole app).

Stored on the PC in app-theme.json beside the other settings and sent in the state as
"appTheme", so the phone and every window follow the PC. The themes themselves live in
web/src/appThemes.ts; only their ids are needed here.
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path

from dashboard import card_layout_path

# Keep in step with APP_THEMES in web/src/appThemes.ts (test_app_themes.py checks it).
APP_THEMES = ("brass", "salvage", "frontline", "strike", "explorer", "hauler", "prestige", "starliner")
DEFAULT_APP_THEME = "brass"


def app_theme_path() -> Path:
    return card_layout_path().with_name("app-theme.json")


def load_app_theme(path: Path) -> str:
    """The saved theme; BRASS when there is none or it is not a known one."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return DEFAULT_APP_THEME
    theme = data.get("theme") if isinstance(data, dict) else None
    return theme if theme in APP_THEMES else DEFAULT_APP_THEME


def save_app_theme(path: Path, theme: str) -> None:
    if theme not in APP_THEMES:
        raise ValueError(f"Unknown app theme: {theme!r}.")
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"theme": theme}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()
