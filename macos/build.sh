#!/bin/bash
set -euo pipefail
if [[ $# -lt 2 || $# -gt 4 || "$1" != /*.app || ! -f "$2/index.html" ||
      ( $# -eq 4 && ( "$4" != --interactive || ! -f "$3" ) ) ]]; then
    echo 'usage: build.sh /absolute/path/KerisAP.app path/to/dist [path/to/keris-probe [--interactive]]' >&2; exit 2
fi
app="$1"
dist="$2"
base="$(cd "$(dirname "$0")" && pwd)"
if [[ -e "$app" || -L "$app" ]]; then
    echo "Destination must be new: $app" >&2; exit 2
fi
mkdir -p "$(dirname "$app")"
tmp="$(mktemp -d "$(dirname "$app")/.keris-build.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
candidate="$tmp/KerisAP.app"
bin="$candidate/Contents/MacOS"
res="$candidate/Contents/Resources"
mkdir -p "$bin" "$res"
cp "$base/Info.plist" "$candidate/Contents/Info.plist"
install -m644 "$base/Resources/KerisAP.icns" "$res/KerisAP.icns"
cp -R "$dist" "$res/Web"
if [[ -n "${3:-}" ]]; then
    install -m755 "$3" "$bin/keris-probe"
    codesign --force --sign - "$bin/keris-probe"
fi
options=(-parse-as-library -O -whole-module-optimization)
if [[ "${4:-}" == --interactive ]]; then
    options+=(-D KERIS_INTERACTIVE)
    install -m644 "$base/../device/tests/fixtures/advanced.json" "$res/advanced.json"
fi
xcrun swiftc "${options[@]}" -target "$(uname -m)-apple-macosx13.0" \
    -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" "$base"/Sources/*.swift -o "$bin/KerisAP"
codesign --force --sign - "$candidate"
codesign --verify --strict --deep "$candidate"
mv "$candidate" "$app"
