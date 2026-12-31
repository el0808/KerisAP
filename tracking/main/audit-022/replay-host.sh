#!/bin/bash
# Read-only review of v0.2.2. Isolated fixtures, no physical device.
cd "$(dirname "$0")/../../.." || exit 1
set -eu
mkdir -p .build/audit-022
cd macos
scratch=../.build/audit-022
sed '/^@main /,$d' OfflineTests/NativeContract.swift >"$scratch/Scenarios.swift"
sed '/^extension NativeContract/,$d' OfflineTests/ApplyContract.swift >>"$scratch/Scenarios.swift"
cat <<'SWIFT' >>"$scratch/Scenarios.swift"
@main @MainActor enum Audit {
    static func main() async throws {
        for changedID in [false,true] {
            let r = try Replay()
            defer { r.stop() }
            let original = try await r.stagedRate()
            try r.hold()
            var done:JSONFields?
            r.monitor.receive(["v":1,"op":"apply","revision":1,"changes":["rate":500]]) { done = $0 }
            try await r.until { r.calls.count == 2 }
            r.monitor.handle(.disconnect)
            r.monitor.closeWindow()
            try r.release()
            try await r.until { done != nil }
            var now = original
            now["rate"] = 500
            if changedID { now["id"] = "usb:transport2" }
            try r.sample(now)
            r.monitor.handle(.connect)
            r.open()
            let initial = try await r.snapshot()
            let cleared = try await r.draft([:])
            let a = try await r.snapshot(refresh:true)
            let b = try await r.snapshot(refresh:true)
            r.monitor.closeWindow()
            r.open()
            let last = try await r.snapshot()
            let next = try await r.draft(["rate":250])
            print("transport",changedID ? "new" : "same", "receipt",done?["status"] ?? "-", "warning", initial["draftConflict"] ?? "-", "clear",cleared["status"] ?? "-", "refresh1",a["draftConflict"] ?? "-", "refresh2",b["draftConflict"] ?? "-", "reopen",last["draftConflict"] ?? "-", "newDraft",next["status"] ?? "-",next["reason"] ?? "-", "sends",r.calls.filter{$0=="--apply"}.count)
        }
        let r = try Replay(interval: 0.1)
        defer { r.stop() }
        r.open()
        _ = try await r.snapshot()
        try r.sample(["status":"error","reason":"timeout"])
        let stopped = try await r.snapshot(refresh: true)
        let before = r.calls.count
        try r.sampleStage(2)
        try await Task.sleep(for:.milliseconds(600))
        let tick = r.calls.count - before
        let manual = try await r.snapshot(refresh: true)
        print("status",stopped["status"] ?? "-", "no event / 6 periods extra requests",tick,"manual refresh", manual["status"] ?? "-")
    }
}
SWIFT
sources=("$scratch/Scenarios.swift")
source ./host-sources.sh
keris_append_host_sources Sources
xcrun swiftc -swift-version 6 -warnings-as-errors -D KERIS_INTERACTIVE -parse-as-library -module-cache-path "$PWD/../.build/Modules" -o "$scratch/audit" "${sources[@]}"
"$scratch/audit"
