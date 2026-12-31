#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d "${TMPDIR:-/tmp}/keris-app-test.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/dist"
echo '<meta charset=utf-8><body>未连接设备</body>' > "$tmp/dist/index.html"
./build.sh "$tmp/Keris AP.app" "$tmp/dist"
app="$tmp/Keris AP.app"
test -x "$app/Contents/MacOS/KerisAP"
cmp "$tmp/dist/index.html" "$app/Contents/Resources/Web/index.html"
test "$(plutil -extract LSUIElement raw "$app/Contents/Info.plist")" = "true"
test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "0.3.2"
test "$(plutil -extract CFBundleVersion raw "$app/Contents/Info.plist")" = "7"
codesign --verify --strict --deep "$app"
echo 'PASS menu-only application bundle, relative web assets and ad-hoc signature'
