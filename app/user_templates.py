"""The player's own widget templates (SAVE AS TEMPLATE), and template packs to share them.

Templates live in ``templates.json`` next to the other settings. Each one is a widget, checked like
any cockpit widget, plus a name and a size in 8×5 cells (fractional: a template saved from a fine
grid keeps its proportions). A pack is a file with some templates and the pictures their looks use,
so it can be imported on another PC. Picture names in a pack are never trusted: each picture is
stored again and the looks point to the name the store gives it.
"""

from __future__ import annotations

import base64
import binascii
import json
import re
import uuid
from pathlib import Path
from typing import Any

from cockpit_images import CockpitImages
from controls import ID_PATTERN, IMAGE_NAME_PATTERN, PAGE_COLUMNS, PAGE_ROWS, _validate_button
from dashboard import card_layout_path
from sound_profiles import WINDOWS_RESERVED_NAMES, _write_json_atomically


TEMPLATES_VERSION = 1
MAX_TEMPLATES = 100
MAX_NAME_LENGTH = 40
PACK_FORMAT = "citizen-telemetry-cockpit-templates"
PACK_VERSION = 1
LOOK_STATES = ("idle", "active")


def templates_path() -> Path:
    return card_layout_path().with_name("templates.json")


def _size(value: object, limit: int, what: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or not 0 < value <= limit:
        raise ValueError(f"Template {what} must be a number above 0 and at most {limit}.")
    return round(float(value), 3)


def validate_template(template: object) -> dict[str, Any]:
    if not isinstance(template, dict):
        raise ValueError("A template is invalid.")
    template_id = template.get("id")
    if not isinstance(template_id, str) or not ID_PATTERN.fullmatch(template_id):
        raise ValueError("Template identifier is invalid.")
    name = template.get("name")
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > MAX_NAME_LENGTH:
        raise ValueError(f"A template name must be 1 to {MAX_NAME_LENGTH} characters.")
    size = template.get("size")
    if not isinstance(size, dict):
        raise ValueError("Template size is invalid.")
    widget = template.get("widget")
    if not isinstance(widget, dict):
        raise ValueError("Template widget is invalid.")
    # Checked like a widget on a panel; a template has no place, and is never hidden or locked.
    cleaned = _validate_button({**widget, "id": "template", "pos": None})
    del cleaned["id"], cleaned["pos"]
    cleaned["hidden"] = False
    cleaned["locked"] = False
    return {
        "id": template_id,
        "name": name.strip(),
        "size": {"w": _size(size.get("w"), PAGE_COLUMNS, "width"), "h": _size(size.get("h"), PAGE_ROWS, "height")},
        "widget": cleaned,
    }


def validate_templates(templates: object) -> list[dict[str, Any]]:
    if not isinstance(templates, list):
        raise ValueError("Templates must be a list.")
    if len(templates) > MAX_TEMPLATES:
        raise ValueError(f"At most {MAX_TEMPLATES} templates can be saved.")
    cleaned = [validate_template(template) for template in templates]
    if len({template["id"] for template in cleaned}) != len(cleaned):
        raise ValueError("Two templates share the same identifier.")
    return cleaned


def new_template_id() -> str:
    return f"tpl-{uuid.uuid4().hex[:12]}"


def pictures_of(template: dict[str, Any]) -> set[str]:
    look = template["widget"].get("look") or {}
    return {
        image
        for state in LOOK_STATES
        if isinstance(image := ((look.get(state) or {}).get("background") or {}).get("image"), str)
    }


def _with_pictures(template: dict[str, Any], names: dict[str, str | None]) -> dict[str, Any]:
    """The template with each look picture renamed (or dropped when it maps to None)."""
    copy = json.loads(json.dumps(template))
    look = copy["widget"].get("look") or {}
    for state in LOOK_STATES:
        background = (look.get(state) or {}).get("background")
        if isinstance(background, dict) and isinstance(background.get("image"), str):
            background["image"] = names.get(background["image"])
    return copy


class TemplateStore:
    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> list[dict[str, Any]]:
        try:
            text = self.path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return []
        try:
            data = json.loads(text)
        except json.JSONDecodeError as error:
            raise ValueError(f"Saved templates are invalid: {self.path.name}") from error
        if not isinstance(data, dict):
            raise ValueError(f"Saved templates are invalid: {self.path.name}")
        return validate_templates(data.get("templates"))

    def save(self, templates: object) -> list[dict[str, Any]]:
        cleaned = validate_templates(templates)
        _write_json_atomically(self.path, {"version": TEMPLATES_VERSION, "templates": cleaned})
        return cleaned


def _pack_file_name(name: str, fallback: str = "templates") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:48].rstrip("-") or fallback
    if slug.split(".", 1)[0].upper() in WINDOWS_RESERVED_NAMES:
        slug = f"{fallback}-{slug}"
    return f"{slug}--{uuid.uuid4().hex[:8]}.json"


def export_pack(templates: list[dict[str, Any]], name: str, images: CockpitImages, directory: Path) -> Path:
    """Write a pack with these templates and the pictures they use; returns its path."""
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 60:
        raise ValueError("A pack name must be 1 to 60 characters.")
    if not templates:
        raise ValueError("There is no template to export.")
    pictures: dict[str, str] = {}
    for picture in sorted(set().union(*(pictures_of(template) for template in templates))):
        found = images.read(picture)
        if found is not None:
            pictures[picture] = base64.b64encode(found[0]).decode("ascii")
    pack = {
        "format": PACK_FORMAT,
        "version": PACK_VERSION,
        "name": name.strip(),
        # A picture that is no longer on this PC is left out: the look falls back to its colours.
        "templates": [_with_pictures(template, {picture: picture for picture in pictures}) for template in templates],
        "pictures": pictures,
    }
    path = directory / _pack_file_name(name)
    _write_json_atomically(path, pack)
    return path


def import_pack(pack: object, existing: list[dict[str, Any]], images: CockpitImages) -> tuple[list[dict[str, Any]], int]:
    """Templates after adding a pack's (with new ids), and how many were added."""
    if not isinstance(pack, dict) or pack.get("format") != PACK_FORMAT or pack.get("version") != PACK_VERSION:
        raise ValueError("This file is not a Citizen Telemetry template pack.")
    templates = pack.get("templates")
    pictures = pack.get("pictures", {})
    if not isinstance(templates, list) or not templates or not isinstance(pictures, dict):
        raise ValueError("This template pack is empty or damaged.")
    if len(existing) + len(templates) > MAX_TEMPLATES:
        raise ValueError(f"At most {MAX_TEMPLATES} templates can be saved: delete some first.")
    # Check every template before storing any picture.
    checked = [validate_template({**template, "id": "pack"}) if isinstance(template, dict) else validate_template(template) for template in templates]
    names: dict[str, str | None] = {}
    for picture in set().union(*(pictures_of(template) for template in checked)):
        encoded = pictures.get(picture)
        if not isinstance(encoded, str) or not IMAGE_NAME_PATTERN.fullmatch(picture):
            names[picture] = None
            continue
        try:
            names[picture] = images.save(base64.b64decode(encoded, validate=True))
        except (binascii.Error, ValueError) as error:
            raise ValueError(f"A picture in this pack is invalid: {error}") from error
    added = [{**_with_pictures(template, names), "id": new_template_id()} for template in checked]
    return validate_templates([*existing, *added]), len(added)
