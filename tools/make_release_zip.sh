#!/bin/bash
# The zip testers download: only what runs the app, taken from a commit (default HEAD).
#
#   tools/make_release_zip.sh VERSION OUT_DIR [COMMIT]
#   e.g. tools/make_release_zip.sh 0.1.5-alpha "$TEMP" → OUT_DIR/CitizenTelemetry-0.1.5-alpha.zip
#
# Left out: tests, web sources, screenshots, tools, dev requirements, the .proto file.
set -eu
VERSION="${1:?usage: make_release_zip.sh VERSION OUT_DIR [COMMIT]}"
OUT_DIR="${2:?usage: make_release_zip.sh VERSION OUT_DIR [COMMIT]}"
COMMIT="${3:-HEAD}"
cd "$(dirname "$0")/.."
NAME="CitizenTelemetry-$VERSION"
mapfile -t FILES < <(git ls-tree -r --name-only "$COMMIT" | grep -v \
  -e '^tests/' -e '^web/src/' -e '^web/test/' -e '^screenshots/' -e '^tools/' -e '^\.' \
  -e '^requirements-dev' -e '\.proto$' -e '^web/[^/]*$' -e '^CLAUDE\.md$')
mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR/$NAME.zip"
git archive --format=zip --prefix="$NAME/" -o "$OUT_DIR/$NAME.zip" "$COMMIT" "${FILES[@]}"
printf '%s\n' "${FILES[@]}"
echo "→ $OUT_DIR/$NAME.zip"
