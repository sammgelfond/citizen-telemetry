#!/bin/bash
# Build the app for players: the .exe with its licences, the zip and the installer.
#
#   tools/build_app.sh OUT_DIR          (OUT_DIR outside the repository; Git Bash)
#   → OUT_DIR/CitizenTelemetry/CitizenTelemetry.exe
#     OUT_DIR/CitizenTelemetry-VERSION-windows.zip   installed copies look for exactly this name
#     OUT_DIR/CitizenTelemetry-VERSION-setup.exe     with Inno Setup 6 (winget install JRSoftware.InnoSetup)
#
# The version is the one of web/package.json: npm.cmd version X --no-git-tag-version, in web/.
set -euo pipefail
OUT="${1:?usage: build_app.sh OUT_DIR}"
cd "$(dirname "$0")/.."
mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd -W)"
ROOT="$(pwd -W)"
VERSION="$(node -p 'require("./web/package.json").version')"

(cd web && npm.cmd ci && npm.cmd run build)
node stream-deck/build.mjs

# The C runtime goes in the .exe: a new Windows does not have it. The builder's folders stay out of it.
SEP=$'\x1f'
CARGO_DIR="$(cygpath -w "${CARGO_HOME:-$HOME/.cargo}")"
FLAGS="-Ctarget-feature=+crt-static$SEP--remap-path-prefix=$CARGO_DIR=cargo$SEP--remap-path-prefix=$(cygpath -w "$ROOT")=app"
(cd src-tauri && CARGO_ENCODED_RUSTFLAGS="$FLAGS" CARGO_TARGET_DIR="$OUT/work" cargo build --release --locked --features players)

APP="$OUT/CitizenTelemetry"
rm -rf "$APP"
mkdir "$APP"
cp "$OUT/work/release/CitizenTelemetry.exe" LICENSE THIRD_PARTY_NOTICES.md "$APP/"
node tools/collect_licenses.mjs "$APP"

node tools/check_names.mjs "$APP"

ZIP="$OUT/CitizenTelemetry-$VERSION-windows.zip"
rm -f "$ZIP"
# Windows' own tar: Compress-Archive may write "\" in the names, which the updater refuses.
(cd "$OUT" && /c/Windows/System32/tar.exe -a -c -f "$ZIP" CitizenTelemetry)
echo "→ $ZIP"

ISCC="${ISCC:-}"
for candidate in "$LOCALAPPDATA/Programs/Inno Setup 6/ISCC.exe" "/c/Program Files (x86)/Inno Setup 6/ISCC.exe" "/c/Program Files/Inno Setup 6/ISCC.exe"; do
  if [ -z "$ISCC" ] && [ -f "$candidate" ]; then ISCC="$candidate"; fi
done
if [ -z "$ISCC" ]; then
  echo "Inno Setup 6 not found: no installer" >&2
  exit 1
fi
# Git Bash would turn the /D… options into paths.
MSYS2_ARG_CONV_EXCL="*" "$ISCC" /Q "/DAppVersion=$VERSION" "/DAppDir=$OUT/CitizenTelemetry" "/DOutDir=$OUT" "/DRepoRoot=$ROOT" tools/installer.iss
echo "→ $OUT/CitizenTelemetry-$VERSION-setup.exe"
