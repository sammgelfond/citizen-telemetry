"""Where the app's own files are, run from the sources or as the packaged CitizenTelemetry.exe.

From the sources both are the project folder. In the packaged app (PyInstaller, one folder) the
web interface sits in its `_internal` folder, while what the player writes or looks for
(`config/saves`, `logs`) sits next to the .exe, where it was in the source folder.
"""

from __future__ import annotations

import sys
from pathlib import Path

SOURCE_DIR = Path(__file__).resolve().parent


def is_packaged() -> bool:
    return bool(getattr(sys, "frozen", False))


def resource_dir() -> Path:
    """Read-only files shipped with the app (the built web interface)."""
    bundle = getattr(sys, "_MEIPASS", None)
    return Path(bundle) if is_packaged() and bundle else SOURCE_DIR


def data_dir() -> Path:
    """The player's exported files and telemetry logs: beside the .exe when packaged."""
    return Path(sys.executable).resolve().parent if is_packaged() else SOURCE_DIR
