#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
sources=(tests/MonitorContract.swift)
source ./macos/host-sources.sh
keris_append_host_sources macos/Sources
xcrun swiftc -parse-as-library -module-cache-path "$PWD/.build/Modules" -o .build/monitor-test "${sources[@]}"
.build/monitor-test
