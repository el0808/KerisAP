#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d "${TMPDIR:-/tmp}/keris-offline.XXXXXXXX")"
trap 'rm -rf "$out"' EXIT
sources=(OfflineTests/*.swift)
options=(-swift-version 6 -warnings-as-errors -parse-as-library)
if [[ "${1:-}" == "--readonly" ]]; then
    shift
else
    options+=(-D KERIS_INTERACTIVE)
fi
source ./host-sources.sh
keris_append_host_sources Sources
xcrun swiftc "${options[@]}" \
    -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" -o "$out/host-tests" "${sources[@]}"
"$out/host-tests" "${1:-../device/target/interactive/debug/keris-probe}"
