#!/bin/bash
set -euo pipefail
if [[ $# -lt 2 || $# -gt 3 || "$1" != /*.app || ! -f "$2/index.html" ]]; then
    echo 'usage: build.sh /absolute/path/KerisAP.app path/to/dist [path/to/keris-probe]' >&2; exit 2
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
cp -R "$dist" "$res/Web"
if [[ -n "${3:-}" ]]; then
    install -m755 "$3" "$bin/keris-probe"
    codesign --force --sign - "$bin/keris-probe"
fi
xcrun swiftc -parse-as-library -O -whole-module-optimization -target "$(uname -m)-apple-macosx13.0" \
    -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" "$base"/Sources/*.swift -o "$bin/KerisAP"
codesign --force --sign - "$candidate"
codesign --verify --strict --deep "$candidate"
mv "$candidate" "$app"
