#!/bin/bash
# Build the packaged app (no Python needed to run it) and zip it for testers.
#
#   tools/build_exe.sh OUT_DIR
#   → OUT_DIR/CitizenTelemetry/CitizenTelemetry.exe and OUT_DIR/CitizenTelemetry-VERSION-windows.zip
#
# Needs the dev requirements in .venv (PyInstaller): .venv/Scripts/python.exe -m pip install -r requirements-dev.txt
# Builds web/dist first. Work files go to OUT_DIR/work, never into the repository.
set -eu
OUT_DIR="${1:?usage: build_exe.sh OUT_DIR}"
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
PY="$ROOT/.venv/Scripts/python.exe"
VERSION="$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' web/package.json | head -1)"
NUMBERS="$(echo "$VERSION" | sed 's/[^0-9.].*//')"
IFS=. read -r MAJOR MINOR PATCH <<<"$NUMBERS"

(cd web && npm.cmd run build)

mkdir -p "$OUT_DIR/work"
OUT_DIR="$(cd "$OUT_DIR" && pwd -W 2>/dev/null || pwd)"
VERSION_FILE="$OUT_DIR/work/version_info.txt"
cat > "$VERSION_FILE" <<EOF
VSVersionInfo(
  ffi=FixedFileInfo(filevers=($MAJOR, $MINOR, $PATCH, 0), prodvers=($MAJOR, $MINOR, $PATCH, 0)),
  kids=[
    StringFileInfo([StringTable('040904B0', [
      StringStruct('ProductName', 'Citizen Telemetry'),
      StringStruct('FileDescription', 'Citizen Telemetry'),
      StringStruct('FileVersion', '$VERSION'),
      StringStruct('ProductVersion', '$VERSION'),
      StringStruct('OriginalFilename', 'CitizenTelemetry.exe'),
      StringStruct('LegalCopyright', 'See LICENSE')])]),
    VarFileInfo([VarStruct('Translation', [1033, 1200])])
  ]
)
EOF

rm -rf "$OUT_DIR/CitizenTelemetry"
CT_VERSION_FILE="$VERSION_FILE" "$PY" -m PyInstaller --noconfirm --clean \
  --distpath "$OUT_DIR" --workpath "$OUT_DIR/work" tools/CitizenTelemetry.spec

# What the player reads or fills in beside the .exe.
APP="$OUT_DIR/CitizenTelemetry"
cp LICENSE THIRD_PARTY_NOTICES.md README.md README.fr.md "$APP/"
mkdir -p "$APP/config/saves"
"$PY" tools/collect_licenses.py "$APP"

ZIP="$OUT_DIR/CitizenTelemetry-$VERSION-windows.zip"
rm -f "$ZIP"
# Python's zip keeps empty folders (config/saves), which Compress-Archive drops.
"$PY" -c "import shutil, sys; shutil.make_archive(sys.argv[1], 'zip', root_dir=sys.argv[2], base_dir='CitizenTelemetry')" \
  "${ZIP%.zip}" "$OUT_DIR"
echo "→ $APP/CitizenTelemetry.exe"
echo "→ $ZIP"
