#!/bin/bash
# Real menu-only startup with a local fixture executable. No hardware or network.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d "${TMPDIR:-/tmp}/keris-startup.XXXXXXXX")"
pid=
cleanup() {
    if [[ -n "$pid" ]]; then
        kill -TERM "$pid" 2>/dev/null || true
        wait "$pid" 2>/dev/null || true
    fi
    rm -rf "$tmp"
}
trap cleanup EXIT
mkdir "$tmp/dist"
echo '<meta charset=utf-8><body>未连接设备</body>' > "$tmp/dist/index.html"
cat > "$tmp/probe.swift" <<'SWIFT'
import Foundation
let args = CommandLine.arguments
guard args.count == 4 && args[1] == "--replay" && args[3] == "--battery" else { exit(2) }
try "battery".write(toFile: args[2] + ".proof", atomically: true, encoding: .utf8)
print(#"{"v":1,"status":"offline"}"#)
SWIFT
xcrun swiftc -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" "$tmp/probe.swift" -o "$tmp/fixture"
app="$tmp/KERIS AP 测试.app"
./build.sh "$app" "$tmp/dist" "$tmp/fixture"
"$app/Contents/MacOS/KerisAP" --replay "$tmp/sample" &
pid=$!
for _ in {1..100}; do
    if [[ -f "$tmp/sample.proof" ]]; then
        [[ "$(cat "$tmp/sample.proof")" == battery ]]
        echo 'PASS standalone launch resolves bundled helper and requests battery only'
        exit 0
    fi
    sleep 0.05
done
echo 'FAIL missing proof from menu-only startup' >&2
exit 1
