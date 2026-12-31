#!/bin/bash
# Native integration, no browser automation. Offline by default.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
python3 tests/window_fixtures.py
sources=(tests/ApplicationSmoke.swift tests/PracticeSmoke.swift)
source ./macos/host-sources.sh
keris_append_host_sources macos/Sources
xcrun swiftc -D KERIS_INTERACTIVE -parse-as-library -module-cache-path "$PWD/.build/Modules" -o .build/smoke "${sources[@]}"
if [[ "${1:-}" != "--compile-only" ]]; then
  .build/smoke "$@"
  if [[ -n "${1:-}" && "${1:-}" != "--live" ]]; then exit 0; fi
  folder=replay
  if [[ "${1:-}" == "--live" ]]; then folder=live; fi
  node frontend/tests/native-frames.mjs ".build/$folder"
fi
