#!/bin/bash
# Native integration, no browser automation. Offline by default.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
sources=(tests/ApplicationSmoke.swift)
for src in macos/Sources/*.swift; do
  if [[ "$src" != macos/Sources/Main.swift ]]; then sources+=("$src"); fi
done
xcrun swiftc -parse-as-library -module-cache-path "$PWD/.build/Modules" -o .build/smoke "${sources[@]}"
if [[ "${1:-}" != "--compile-only" ]]; then
  .build/smoke "$@"
  if [[ "${1:-}" == "--replug" || "${1:-}" == "--stage" ]]; then exit 0; fi
  folder=replay
  if [[ "${1:-}" == "--live" ]]; then folder=live; fi
  node frontend/tests/native-frames.mjs ".build/$folder"
fi
