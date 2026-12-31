#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
probe="${1:-.build/KerisAP.app/Contents/MacOS/keris-probe}"
python3 tests/stage_stream.py "$probe"
sources=(tests/StageMonitor.swift)
source ./macos/host-sources.sh
keris_append_host_sources macos/Sources
xcrun swiftc -swift-version 6 -warnings-as-errors -parse-as-library -D KERIS_INTERACTIVE \
    -module-cache-path "$PWD/.build/Modules" -o .build/stage-test "${sources[@]}"
.build/stage-test "$probe"
