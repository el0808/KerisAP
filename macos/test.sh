#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d "${TMPDIR:-/tmp}/keris-native.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
sources=(Tests/*.swift)
source ./host-sources.sh
keris_append_host_sources Sources
xcrun swiftc -parse-as-library -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" -o "$out/native-tests" "${sources[@]}"
"$out/native-tests"
