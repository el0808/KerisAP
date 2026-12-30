#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d "${TMPDIR:-/tmp}/keris-native.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
sources=(Tests/*.swift)
for file in Sources/*.swift; do
    if [[ -f "$file" && "$file" != Sources/Main.swift ]]; then sources+=("$file"); fi
done
xcrun swiftc -parse-as-library -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" -o "$out/native-tests" "${sources[@]}"
"$out/native-tests"
