"""The player's own spoken lines, made with Citizen Telemetry Voices (a separate tool).

That tool's ADD TO CITIZEN TELEMETRY writes ``<name>.ogg`` (Opus) and ``<name>.json``
(``{"text": ..., "voice": ...}``) in ``%LOCALAPPDATA%\\CitizenTelemetry\\voices``. The app only
reads this folder: it lists the lines in ALERTS & SOUNDS (MY LINES) and serves their audio.
A name is lower-case letters, digits and dashes, so it can never point outside the folder.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from dashboard import card_layout_path


NAME_PATTERN = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
MAX_LINE_BYTES = 2 * 1024 * 1024
MAX_LINES = 500
MAX_TEXT = 200
MAX_VOICE = 40


def my_voices_directory() -> Path:
    return card_layout_path().with_name("voices")


def _short_text(value: Any, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    return text[:limit] if text else None


def _details(path: Path) -> dict[str, str | None]:
    """The line's text and voice from its .json beside it; missing or broken = none."""
    try:
        data = json.loads(path.with_suffix(".json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"text": None, "voice": None}
    if not isinstance(data, dict):
        return {"text": None, "voice": None}
    return {"text": _short_text(data.get("text"), MAX_TEXT), "voice": _short_text(data.get("voice"), MAX_VOICE)}


def list_lines(directory: Path) -> list[dict[str, str]]:
    """Every line in the folder, by text: {id, text, voice}. A line without text shows its name."""
    try:
        files = [path for path in directory.glob("*.ogg") if path.is_file() and NAME_PATTERN.match(path.stem)]
    except OSError:
        return []
    lines = []
    for path in files:
        details = _details(path)
        lines.append({"id": path.stem, "text": details["text"] or path.stem.replace("-", " "), "voice": details["voice"] or ""})
    lines.sort(key=lambda line: (line["text"].lower(), line["id"]))
    return lines[:MAX_LINES]


def read_line(directory: Path, name: Any) -> bytes | None:
    """The line's OGG file, or None when the name is not allowed, the file is missing or not OGG."""
    if not isinstance(name, str) or not NAME_PATTERN.match(name):
        return None
    path = directory / f"{name}.ogg"
    try:
        if not path.is_file() or path.stat().st_size > MAX_LINE_BYTES:
            return None
        data = path.read_bytes()
    except OSError:
        return None
    return data if data.startswith(b"OggS") else None
