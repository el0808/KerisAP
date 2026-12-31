#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
sources=(tests/WindowStudy.swift)
source ./macos/host-sources.sh
keris_append_host_sources macos/Sources
xcrun swiftc -swift-version 6 -warnings-as-errors -D KERIS_INTERACTIVE -parse-as-library \
    -O -whole-module-optimization -target "$(uname -m)-apple-macosx13.0" \
    -module-cache-path "$PWD/.build/Modules" -o .build/keris-study "${sources[@]}"
