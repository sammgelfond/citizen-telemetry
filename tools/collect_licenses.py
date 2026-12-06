"""Copy the licence files of everything the packaged app bundles into APP/licenses.

    .venv/Scripts/python.exe tools/collect_licenses.py APP_DIR

Run by tools/build_exe.sh. The list must follow THIRD_PARTY_NOTICES.md ("Included in
CitizenTelemetry.exe"); a package without a licence file stops the build.
"""

from __future__ import annotations

import shutil
import sys
from importlib import metadata
from pathlib import Path

# The Python packages PyInstaller puts in _internal (requirements.txt and what they pull in).
PACKAGES = (
    "aiohttp", "aiohappyeyeballs", "aiosignal", "attrs", "frozenlist", "multidict", "propcache", "yarl", "idna",
    "pywebview", "bottle", "pythonnet", "clr_loader", "cffi", "pycparser", "typing_extensions",
    "grpcio", "protobuf",
)
# Packages whose wheel ships no licence file: the notices file names their licence.
WITHOUT_FILE = ("proxy_tools",)
MARKERS = ("LICENSE", "LICENCE", "COPYING", "NOTICE", "AUTHORS")


def main() -> None:
    app = Path(sys.argv[1])
    target = app / "licenses"
    shutil.rmtree(target, ignore_errors=True)
    for name in PACKAGES:
        dist = metadata.distribution(name)
        files = [f for f in dist.files or [] if any(marker in f.name.upper() for marker in MARKERS)]
        if not files:
            raise SystemExit(f"No licence file found for {name}.")
        for file in files:
            source = Path(dist.locate_file(file))
            # Keep the path below dist-info/licenses (aiohttp has vendor/llhttp/LICENSE).
            parts = file.parts[file.parts.index("licenses") + 1 :] if "licenses" in file.parts else (file.name,)
            destination = target / f"{name}-{dist.version}" / Path(*parts)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
    python = Path(sys.base_prefix) / "LICENSE.txt"
    destination = target / f"python-{sys.version.split()[0]}" / "LICENSE.txt"
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(python, destination)
    print(f"→ {target} ({len(PACKAGES) + 1} licences; no file: {', '.join(WITHOUT_FILE)})")


if __name__ == "__main__":
    main()
