"""Local storage for named sound-alert profiles."""

from __future__ import annotations

import json
import re
import uuid
from pathlib import Path
from typing import Any


PROFILE_FORMAT = "citizen-telemetry-sound-profile"
PROFILE_VERSION = 1
PROFILE_ID_PATTERN = re.compile(r"^[a-z0-9]+(?:--[a-z0-9]+|[-.][a-z0-9]+)*$")
WINDOWS_RESERVED_NAMES = {"CON", "PRN", "AUX", "NUL"} | {
    f"{prefix}{number}" for prefix in ("COM", "LPT") for number in range(1, 10)
}


def _write_json_atomically(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.stem}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
        )
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


class CurrentSoundAlertsStore:
    """The alert rules and sounds currently in use, kept on disk between launches."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> dict[str, Any] | None:
        try:
            text = self.path.read_text(encoding="utf-8")
        except FileNotFoundError:
            return None
        try:
            profile = json.loads(text)
        except json.JSONDecodeError as error:
            raise ValueError(f"Saved sound alerts are invalid: {self.path.name}") from error
        return SoundProfileStore._validate_profile(profile)

    def save(self, profile: object) -> None:
        _write_json_atomically(self.path, SoundProfileStore._validate_profile(profile))


class SoundProfileStore:
    def __init__(self, directory: Path) -> None:
        self.directory = directory

    def list_profiles(self) -> list[dict[str, str]]:
        self.directory.mkdir(parents=True, exist_ok=True)
        profiles = []
        for path in self.directory.glob("*.json"):
            profile = self._read_profile(path)
            profiles.append({"id": path.stem, "name": profile["name"]})
        return sorted(profiles, key=lambda profile: profile["name"].casefold())

    def load_profile(self, profile_id: str) -> dict[str, Any]:
        path = self._profile_path(profile_id)
        return self._read_profile(path)

    def save_profile(self, profile: object, profile_id: str | None = None) -> dict[str, str]:
        validated = self._validate_profile(profile)
        saved_id = profile_id if profile_id is not None else self._new_profile_id(validated["name"])
        _write_json_atomically(self._profile_path(saved_id), validated)
        return {"id": saved_id, "name": validated["name"]}

    def _profile_path(self, profile_id: str) -> Path:
        windows_name = profile_id.split(".", 1)[0].upper()
        if (
            len(profile_id) > 120
            or not PROFILE_ID_PATTERN.fullmatch(profile_id)
            or windows_name in WINDOWS_RESERVED_NAMES
        ):
            raise ValueError("Invalid sound profile identifier.")
        return self.directory / f"{profile_id}.json"

    @staticmethod
    def _new_profile_id(name: str) -> str:
        slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")[:48].rstrip("-")
        return f"{slug or 'sound-profile'}--{uuid.uuid4().hex}"

    def _read_profile(self, path: Path) -> dict[str, Any]:
        try:
            profile = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise ValueError(f"Saved sound profile is invalid: {path.name}") from error
        return self._validate_profile(profile)

    @staticmethod
    def _validate_profile(profile: object) -> dict[str, Any]:
        if (
            not isinstance(profile, dict)
            or profile.get("format") != PROFILE_FORMAT
            or profile.get("version") != PROFILE_VERSION
            or not isinstance(profile.get("name"), str)
            or not profile["name"].strip()
            or len(profile["name"].strip()) > 60
            or not isinstance(profile.get("alerts"), list)
            or any(not isinstance(alert, dict) for alert in profile["alerts"])
        ):
            raise ValueError("Sound profile format is invalid or unsupported.")
        try:
            json.dumps(profile, ensure_ascii=False, allow_nan=False)
        except (TypeError, ValueError) as error:
            raise ValueError("Sound profile contains data that cannot be saved.") from error
        return {**profile, "name": profile["name"].strip()}
