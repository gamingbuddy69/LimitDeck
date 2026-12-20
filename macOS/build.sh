#!/bin/bash
set -euo pipefail

# Build the distributable macOS app bundle from a clean checkout.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MACOS="$ROOT/macOS"
DIST="$ROOT/dist"
APP="$DIST/LimitDeck.app"
CONTENTS="$APP/Contents"
RESOURCES="$CONTENTS/Resources"
HELPERS="$CONTENTS/Helpers"
NODE_VERSION=22.24.0
TMP="$(mktemp -d "${TMPDIR:-/tmp}/limitdeck-build.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT

die() { echo "build.sh: $*" >&2; exit 1; }
for tool in xcrun curl shasum tar ditto codesign; do
  command -v "$tool" >/dev/null 2>&1 || die "required macOS tool not found: $tool"
done
[[ "$(uname -s)" == Darwin ]] || die "run this script on macOS"
[[ -d "$ROOT/node_modules" ]] || die "node_modules is missing; run npm ci from the repository root first"
[[ -d "$ROOT/public" && -d "$ROOT/licenses" ]] || die "expected public/ and licenses/ in repository root"

mkdir -p "$DIST"
rm -rf "$APP"
mkdir -p "$CONTENTS/MacOS" "$HELPERS" "$RESOURCES/macOS" "$RESOURCES/licenses"
cp "$MACOS/Info.plist" "$CONTENTS/Info.plist"
cp "$MACOS/LimitDeck.icns" "$RESOURCES/LimitDeck.icns"
cp "$MACOS/iPhone.js" "$RESOURCES/macOS/iPhone.js"

# One universal executable, targeting the minimum OS declared in Info.plist.
xcrun clang -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 \
  -framework Cocoa -framework WebKit "$MACOS/LimitDeck.m" \
  -o "$CONTENTS/MacOS/LimitDeck"

# These are the fixed SHA-256 values published in Node's official v22.24.0
# SHASUMS256.txt. Verify each archive before extracting either runtime.
fetch_node() {
  local arch="$1" digest="$2" archive="node-v${NODE_VERSION}-darwin-${1}.tar.gz"
  local url="https://nodejs.org/dist/v${NODE_VERSION}/${archive}"
  curl --fail --location --silent --show-error "$url" -o "$TMP/$archive"
  echo "$digest  $TMP/$archive" | shasum -a 256 -c - >/dev/null || die "checksum failed for $archive"
  mkdir -p "$TMP/$arch"
  tar -xzf "$TMP/$archive" -C "$TMP/$arch" --strip-components=1
}
fetch_node arm64 3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b
fetch_node x64 c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741

# Helpers must contain signed executable code. Merge the official architecture
# slices into a universal binary so macOS selects the right one at launch.
xcrun lipo -create "$TMP/arm64/bin/node" "$TMP/x64/bin/node" -output "$HELPERS/node"
chmod 755 "$HELPERS/node"
xcrun lipo "$HELPERS/node" -verify_arch arm64 x86_64
if ! codesign --verify --all-architectures "$HELPERS/node"; then
  codesign --force --sign - "$HELPERS/node"
fi
codesign --verify --all-architectures "$HELPERS/node"

cp "$TMP/arm64/LICENSE" "$RESOURCES/licenses/node.txt"
cp -R "$ROOT/public" "$RESOURCES/public"
cp -R "$ROOT/licenses/." "$RESOURCES/licenses/"
cp -R "$ROOT/generated" "$RESOURCES/generated"
cp -R "$ROOT/mobile" "$RESOURCES/mobile"
cp "$ROOT/LICENSE" "$RESOURCES/LICENSE"
while IFS= read -r -d '' file; do cp "$file" "$RESOURCES/"; done < <(find "$ROOT" -maxdepth 1 -type f -name '*.mjs' ! -name 'tests*.mjs' -print0)
mkdir -p "$RESOURCES/providers"
while IFS= read -r -d '' file; do cp "$file" "$RESOURCES/providers/"; done < <(find "$ROOT/providers" -maxdepth 1 -type f -name '*.mjs' ! -name '*.test.mjs' -print0)

codesign --force --sign - "$APP"
codesign --verify --deep --strict "$APP"
(cd "$DIST" && ditto -c -k --sequesterRsrc --keepParent LimitDeck.app LimitDeck-Mac.zip)
echo "Built $DIST/LimitDeck-Mac.zip"
