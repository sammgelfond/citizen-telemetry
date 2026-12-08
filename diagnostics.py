"""SETTINGS → BUG REPORT: one zip a tester attaches to a GitHub issue.

It holds what helps to understand a bug (the app's version and state, Windows' version, the app's
own log, the last telemetry schema report) and nothing about the player: the Windows user name,
the PC's name, e-mail addresses and network addresses are replaced, and the telemetry values, the
game's own Game.log, the phone list and the player's layouts are never added. Nothing is sent:
the file is written beside the app (`logs/diagnostics`) and shown in Explorer.
"""

from __future__ import annotations

import json
import os
import platform
import re
import sys
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Any, Mapping

DIAGNOSTIC_PREFIX = "CitizenTelemetry-diagnostic-"
# Only the end of a long log: the start of the session is rarely where the bug is.
MAX_LOG_BYTES = 2 * 1024 * 1024
KEEP_DIAGNOSTICS = 5

USER_PLACEHOLDER = "<user>"
PC_PLACEHOLDER = "<pc>"
_USERS_PATH = re.compile(r"([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\"'\s<>|]+", re.IGNORECASE)
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_IPV4 = re.compile(r"(?<![\d.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\d.])")
# Hex digits and colons: an IPv6 address only when written in full (7 colons) or with "::", so
# clock times such as 12:34:56 stay as they are.
_IPV6 = re.compile(r"(?<![0-9A-Za-z:])[0-9A-Fa-f:]*:[0-9A-Fa-f:]*(?:%\w+)?(?![0-9A-Za-z:])")
KEPT_ADDRESSES = {"127.0.0.1", "0.0.0.0", "::1", "::"}

README = """Citizen Telemetry diagnostic file

Attach this zip to your bug report on GitHub:
https://github.com/sammgelfond/citizen-telemetry/issues/new/choose

What is inside:
- summary.json: the app's version, Windows' version, the connection to the game, which telemetry
  values the game sends (their names, not their values), the game folders and game data found,
  the update and phone settings (on or off, how many phones).
- app.log: what the app wrote while running (only in the installed app).
- telemetry-schema-report.txt: the last report of verifier_telemetrie.bat, if you ran it.

What is not inside: your telemetry values, your Game.log, your layouts, panels and alerts, your
phones' names. Your Windows user name, your PC's name, e-mail addresses and network addresses are
replaced by <user>, <pc>, <email> and <ip>. Open the files to check before you send them.
"""


def _names() -> list[tuple[str, str]]:
    """The player's Windows user name and PC name, as found in the environment, longest first."""
    pairs = []
    for variable, placeholder in (("USERNAME", USER_PLACEHOLDER), ("COMPUTERNAME", PC_PLACEHOLDER)):
        value = (os.environ.get(variable) or "").strip()
        if len(value) >= 2:
            pairs.append((value, placeholder))
    return sorted(pairs, key=lambda pair: -len(pair[0]))


def _address(match: re.Match[str]) -> str:
    text = match.group(0)
    if text in KEPT_ADDRESSES or any(int(part) > 255 for part in match.groups()):
        return text
    return "<ip>"


def _address6(match: re.Match[str]) -> str:
    text = match.group(0)
    if text in KEPT_ADDRESSES or not ("::" in text or text.count(":") == 7):
        return text
    return "<ip>"


def scrub(text: str, names: list[tuple[str, str]] | None = None) -> str:
    """The text without the player's user name, PC name, e-mail and network addresses."""
    names = _names() if names is None else names
    text = _USERS_PATH.sub(lambda match: match.group(1) + USER_PLACEHOLDER, text)
    text = _EMAIL.sub("<email>", text)
    for value, placeholder in names:
        # A whole word only, so a short name never eats part of another word.
        pattern = r"(?<![A-Za-z0-9])" + re.escape(value) + r"(?![A-Za-z0-9])"
        text = re.sub(pattern, placeholder, text, flags=re.IGNORECASE)
    text = _IPV4.sub(_address, text)
    return _IPV6.sub(_address6, text)


def system_summary() -> dict[str, Any]:
    """Windows' and Python's versions: nothing that names the PC."""
    return {
        "windows": platform.platform(terse=False),
        "machine": platform.machine(),
        "python": platform.python_version(),
        "packaged": bool(getattr(sys, "frozen", False)),
    }


def _tail(path: Path, limit: int = MAX_LOG_BYTES) -> str | None:
    try:
        with path.open("rb") as file:
            file.seek(0, os.SEEK_END)
            size = file.tell()
            file.seek(max(0, size - limit))
            data = file.read()
    except OSError:
        return None
    text = data.decode("utf-8", errors="replace")
    if size > limit:
        text = f"[… the first {size - limit} bytes are left out …]\n" + text.split("\n", 1)[-1]
    return text


def _newest(folder: Path, pattern: str) -> Path | None:
    try:
        files = [path for path in folder.glob(pattern) if path.is_file()]
    except OSError:
        return None
    return max(files, key=lambda path: path.stat().st_mtime, default=None)


def _prune(folder: Path, keep: int) -> None:
    """Only the newest few diagnostic files stay: old ones are of no use."""
    try:
        files = sorted(folder.glob(f"{DIAGNOSTIC_PREFIX}*.zip"), key=lambda path: path.stat().st_mtime, reverse=True)
    except OSError:
        return
    for old in files[keep:]:
        try:
            old.unlink()
        except OSError:
            pass


def write_diagnostic(
    summary: Mapping[str, Any],
    logs_dir: Path,
    out_dir: Path,
    now: datetime | None = None,
    names: list[tuple[str, str]] | None = None,
) -> Path:
    """Write the zip in `out_dir` and return its path. Every text in it goes through scrub()."""
    now = now or datetime.now().astimezone()
    names = _names() if names is None else names
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{DIAGNOSTIC_PREFIX}{now.strftime('%Y%m%d-%H%M%S')}.zip"
    content = {"created": now.isoformat(timespec="seconds"), "system": system_summary(), **summary}
    files = {
        "README.txt": README,
        "summary.json": json.dumps(content, indent=2, ensure_ascii=False, default=str) + "\n",
    }
    log = _tail(logs_dir / "app.log")
    if log is not None:
        files["app.log"] = log
    report = _newest(logs_dir / "telemetry-schema", "report-*.txt")
    if report is not None and (text := _tail(report)) is not None:
        files["telemetry-schema-report.txt"] = text
    partial = path.with_name(path.name + ".part")
    with zipfile.ZipFile(partial, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, text in files.items():
            archive.writestr(name, scrub(text, names))
    os.replace(partial, path)
    _prune(out_dir, KEEP_DIAGNOSTICS)
    return path
