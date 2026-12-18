"""Pictures the player adds to cockpit widgets (backgrounds), kept next to the other settings.

Each picture is stored once, named after a hash of its content (``<32 hex>.png``), so a name in
a widget's look can never point outside this folder and the same picture is never stored twice.
Only PNG, JPEG and WebP are accepted: no SVG, which could carry scripts.
"""

from __future__ import annotations

import hashlib
import uuid
from pathlib import Path

from controls import IMAGE_NAME_PATTERN
from dashboard import card_layout_path
from ship_images import image_type


MAX_COCKPIT_IMAGE_BYTES = 2 * 1024 * 1024
EXTENSIONS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


def cockpit_images_directory() -> Path:
    return card_layout_path().with_name("images")


class CockpitImages:
    def __init__(self, directory: Path) -> None:
        self.directory = directory

    def save(self, data: bytes) -> str:
        """Store a picture and return its name. Raises ValueError for anything but a small image."""
        if not data:
            raise ValueError("The picture is empty.")
        if len(data) > MAX_COCKPIT_IMAGE_BYTES:
            raise ValueError(f"Pictures can be at most {MAX_COCKPIT_IMAGE_BYTES // (1024 * 1024)} MB.")
        kind = image_type(data)
        if kind is None:
            raise ValueError("Only PNG, JPEG and WebP pictures are supported.")
        name = f"{hashlib.sha256(data).hexdigest()[:32]}.{EXTENSIONS[kind]}"
        path = self.directory / name
        if not path.is_file():
            self.directory.mkdir(parents=True, exist_ok=True)
            temporary = path.with_name(f".{uuid.uuid4().hex}.tmp")
            try:
                temporary.write_bytes(data)
                temporary.replace(path)
            finally:
                if temporary.exists():
                    temporary.unlink()
        return name

    def read(self, name: object) -> tuple[bytes, str] | None:
        """The picture and its content type, or None for an unknown or invalid name."""
        if not isinstance(name, str) or not IMAGE_NAME_PATTERN.fullmatch(name):
            return None
        try:
            data = (self.directory / name).read_bytes()
        except OSError:
            return None
        kind = image_type(data)
        return (data, kind) if kind else None
