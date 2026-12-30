#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
xcrun swiftc -parse-as-library -module-cache-path "$PWD/.build/Modules" -o .build/monitor-test \
    macos/Sources/{Probe,DeviceMonitor,DeviceEvents}.swift tests/MonitorContract.swift
.build/monitor-test
