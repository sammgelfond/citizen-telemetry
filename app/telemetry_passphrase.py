"""The passphrase Star Citizen 5.0 asks of telemetry apps: `authorization: Bearer <passphrase>`.

The game makes one when Game Telemetry is turned on and saves it in the branch's profile
(`<branch>\\user\\client\\0\\Profiles\\default\\attributes.xml`, attribute `GameTelemetryPassphrase`),
which the app reads (read only) at each connection: the branch whose Game.log is followed first,
then every branch, LIVE first. A passphrase typed in SETTINGS wins over it; it is kept in
`%LOCALAPPDATA%\\CitizenTelemetry\\telemetry-passphrase.json`. The passphrase is a secret: it never
goes into the state message, the logs, the diagnostic file or the phone.
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from xml.etree import ElementTree

from dashboard import card_layout_path

PROFILE = Path("user") / "client" / "0" / "Profiles" / "default" / "attributes.xml"
ATTRIBUTE = "GameTelemetryPassphrase"
# The game's own rule (server.game.telemetry.passphrase): up to 128 printable ASCII characters,
# with no space at either end.
MAX_LENGTH = 128
MAX_PROFILE_BYTES = 4 * 1024 * 1024


def sendable(text: str) -> bool:
    return 0 < len(text) <= MAX_LENGTH and text == text.strip() and all(" " <= char <= "~" for char in text)


def profile_passphrase(branch: Path) -> str | None:
    """The passphrase saved in a branch's profile, or None (no file, no telemetry, unreadable)."""
    path = branch / PROFILE
    try:
        if path.stat().st_size > MAX_PROFILE_BYTES:
            return None
        root = ElementTree.fromstring(path.read_bytes())
    except (OSError, ElementTree.ParseError):
        return None
    for element in root.iter("Attr"):
        if element.get("name") == ATTRIBUTE:
            value = element.get("value") or ""
            return value if sendable(value) else None
    return None


def branches(log_path: Path | None, folders: list[Path]) -> list[Path]:
    """Branch folders to look in, best first: the followed Game.log's, then every branch, LIVE first."""
    found: list[Path] = []
    if log_path is not None:
        found.append(log_path.parent)
    for folder in folders:
        try:
            listed = sorted((path for path in folder.iterdir() if path.is_dir()), key=lambda path: (path.name != "LIVE", path.name))
        except OSError:
            continue
        found.extend(branch for branch in listed if branch not in found)
    return found


def game_passphrase(log_path: Path | None, folders: list[Path]) -> tuple[str, str] | None:
    """(passphrase, branch name) from the first branch whose profile holds one."""
    for branch in branches(log_path, folders):
        passphrase = profile_passphrase(branch)
        if passphrase is not None:
            return passphrase, branch.name
    return None


def passphrase_path() -> Path:
    return card_layout_path().with_name("telemetry-passphrase.json")


def load_typed_passphrase(path: Path) -> str | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    value = data.get("passphrase") if isinstance(data, dict) else None
    return value if isinstance(value, str) and sendable(value) else None


def save_typed_passphrase(path: Path, passphrase: str | None) -> None:
    """Keep the passphrase typed in SETTINGS; None forgets it (back to the game's)."""
    if passphrase is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        temporary_path.write_text(json.dumps({"passphrase": passphrase}) + "\n", encoding="utf-8")
        temporary_path.replace(path)
    finally:
        if temporary_path.exists():
            temporary_path.unlink()


def auth_problem(detail: str) -> str | None:
    """What the game's refusal means, from its own messages (CGameTelemetryServer), or None."""
    text = detail.lower()
    if "passphrase changed" in text:
        return "changed"
    if "too many wrong" in text:
        return "too-many"
    if "no passphrase yet" in text:
        return "not-yet"
    if "passphrase" in text or "authorization" in text or "bearer" in text:
        return "wrong"
    return None
