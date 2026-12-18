"""Where the app's own files are, run from the sources or as the packaged CitizenTelemetry.exe.

From the sources both are the project folder. In the packaged app (PyInstaller, one folder) the
web interface sits in its `_internal` folder, while what the player writes or looks for
(`config/saves`, `logs`) sits next to the .exe, where it was in the source folder.
"""

from __future__ import annotations

import sys
from pathlib import Path

SOURCE_DIR = Path(__file__).resolve().parent.parent  # the project folder: this file is in app/


def is_packaged() -> bool:
    return bool(getattr(sys, "frozen", False))


def resource_dir() -> Path:
    """Read-only files shipped with the app (the built web interface)."""
    bundle = getattr(sys, "_MEIPASS", None)
    return Path(bundle) if is_packaged() and bundle else SOURCE_DIR


def data_dir() -> Path:
    """The player's exported files and telemetry logs: beside the .exe when packaged."""
    return Path(sys.executable).resolve().parent if is_packaged() else SOURCE_DIR


ZONE_STREAM = ":Zone.Identifier"


def unblock_libraries(folder: Path) -> int:
    """Remove Windows' "downloaded from the internet" mark from the .dll files under `folder`.

    Unzipped with Explorer, every file of the downloaded zip keeps that mark (an NTFS stream named
    Zone.Identifier), and .NET Framework then refuses to load pythonnet's Python.Runtime.dll: the
    window never opens. The app's own files are trusted, so the mark is dropped before pywebview
    loads them. Returns how many were unblocked; a file that cannot be changed is left as it is.
    """
    unblocked = 0
    for library in folder.rglob("*.dll"):
        try:
            Path(str(library) + ZONE_STREAM).unlink()
        except OSError:  # no mark, a read-only folder, or a drive without NTFS streams
            continue
        unblocked += 1
    return unblocked
