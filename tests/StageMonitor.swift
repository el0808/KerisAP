import Foundation

/// Replay the original symptom without tapping refresh. Substitute the same
/// changing HID response at both the hint and full snapshot boundaries.
@main @MainActor
struct AutoStage {
    static func main() async throws {
        let helper = URL(fileURLWithPath: CommandLine.arguments[1])
        let fixture = URL(fileURLWithPath: "device/tests/fixtures/online.json")
        let original = try String(contentsOf: fixture, encoding: .utf8)
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: file) }
        func physicalStage(_ n: Int) throws {
            let header = "12 00 00 00 00 00 00 00 00 00 00 "
            let edited = original.replacingOccurrences(of: header + "02", with: header + "0" + String(n))
            try edited.write(to: file, atomically: true, encoding: .utf8)
        }
        try physicalStage(2)
        let monitor = DeviceMonitor(probe: Probe(executable: helper, replay: file)) { ready, changed in
            let feed = StageChanges(executable: helper, replay: file, shouldRead: ready, onChange: changed)
            feed.start()
            return { feed.stop() }
        }
        defer { monitor.stop() }
        var observed = [Int]()
        monitor.openWindow { observed.append($0["activeStage"] as? Int ?? 0) }
        monitor.refresh()
        func expect(_ stages: [Int]) async throws {
            for _ in 0..<150 where observed.count < stages.count {
                try await Task.sleep(for: .milliseconds(20))
            }
            guard observed == stages else {
                print("FAIL expected", stages, "observed", observed)
                monitor.stop()
                exit(1)
            }
        }
        try await expect([2])
        try physicalStage(3)
        try await expect([2, 3])
        try await Task.sleep(for: .milliseconds(1050))
        try await expect([2, 3])
        monitor.setWindowVisible(false)
        try physicalStage(2)
        try await Task.sleep(for: .milliseconds(1050))
        try await expect([2, 3])
        monitor.setWindowVisible(true)
        try await expect([2, 3, 2])
        monitor.closeWindow()
        // Simulate a helper which exits immediately, followed by a usable one.
        // The source owns its retry budget. The view must not have to reopen.
        let link = file.appendingPathExtension("probe")
        let fm = FileManager.default
        try fm.createSymbolicLink(at: link, withDestinationURL: URL(fileURLWithPath: "/usr/bin/false"))
        defer { try? fm.removeItem(at: link) }
        var recovered: Int?
        let stream = StageChanges(executable: link, replay: file) { _, stage in recovered = stage }
        stream.start()
        defer { stream.stop() }
        try await Task.sleep(for: .milliseconds(150))
        try fm.removeItem(at: link)
        try fm.createSymbolicLink(at: link, withDestinationURL: helper)
        for _ in 0..<250 where recovered == nil { try await Task.sleep(for: .milliseconds(20)) }
        guard recovered == 2 else {
            print("FAIL the helper stopped permanently after an unexpected exit")
            exit(1)
        }
        print("PASS stage feed recovers after a helper exit")
        print("PASS automatic 800 → 1600 → 800, no duplicate snapshots, pauses while hidden")
    }
}
