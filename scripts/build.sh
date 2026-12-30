#!/bin/bash
# Isolated build. All diagnostics here use file replay, never a real device.
set -euo pipefail
cd "$(dirname "$0")/.."
root="$PWD"
mkdir -p .build
out="$(mktemp -d "$root/.build/candidate.XXXXXXXX")"
if [[ ! -d frontend/node_modules ]]; then
  npm --prefix frontend ci --ignore-scripts --no-audit --no-fund
fi
npm --prefix frontend run build
./bridge/build.sh "$out/keris-probe"
python3 tests/check_bridge.py "$out/keris-probe"
python3 scripts/notices.py
./macos/build.sh "$out/KerisAP.app" "$root/frontend/dist" "$out/keris-probe"
python3 tests/verify_package.py "$out/KerisAP.app"
python3 device/tests/probe.py "$out/KerisAP.app/Contents/MacOS/keris-probe"
ln -sfn "$(basename "$out")/KerisAP.app" "$root/.build/KerisAP.app"
printf 'Built %s\n' "$out/KerisAP.app"
