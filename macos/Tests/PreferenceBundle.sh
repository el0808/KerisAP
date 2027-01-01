#!/bin/bash
# Check the actual bundle identity at the settings boundary without enabling login or notifications.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d "${TMPDIR:-/tmp}/keris-prefs.XXXXXXXX")"
trap 'rm -rf "$tmp"' EXIT
app="$tmp/KerisAP.app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
cat > "$tmp/Check.swift" <<'SWIFT'
import Foundation
@main @MainActor enum Check {
    static func main() {
        let expected = CommandLine.arguments.contains("--packaged")
        let ready = LocalPreferences.packaged() != nil
        guard ready == expected else {
            print("FAIL preferences availability for",Bundle.main.bundleIdentifier ?? "unbundled")
            exit(1)
        }
    }
}
SWIFT
sources=("$tmp/Check.swift")
source ./host-sources.sh
keris_append_host_sources Sources
xcrun swiftc -parse-as-library -module-cache-path "${TMPDIR:-/tmp}/keris-build-$UID/cache" -o "$tmp/KerisAP" "${sources[@]}"
"$tmp/KerisAP"
cp "$tmp/KerisAP" "$app/Contents/MacOS/KerisAP"
"$app/Contents/MacOS/KerisAP" --packaged
plutil -replace CFBundleIdentifier -string local.kerisap.manager.studio "$app/Contents/Info.plist"
"$app/Contents/MacOS/KerisAP"
echo 'PASS production preferences available to the release bundle only'
