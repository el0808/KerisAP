import Foundation

extension NativeContract {
    static func readRecovery() async throws {
        try await boundedTimeouts()
        try await pauseRecovery()
        try await menuRecovery()
        let r = try Replay(interval:0.1)
        defer { r.stop() }
        r.open()
        _ = try await r.snapshot()
        try r.sample(["status":"error","reason":"timeout"])
        let timedOut = try await r.snapshot(refresh:true)
        guard timedOut["reason"] as? String == "timeout" else { throw Failure("missing initial timeout") }
        try r.sampleStage(3)
        try await r.until { r.snapshots.last?["activeStage"] as? Int == 3 }
        guard r.calls.allSatisfy({ $0 == "--snapshot" }) else { throw Failure("read retry emitted another command") }
        print("PASS transient timeout recovers without user or USB event")
    }

    private static func boundedTimeouts() async throws {
        let r = try Replay(interval:0.04)
        defer { r.stop() }
        var completed: [ContinuousClock.Instant] = []
        r.monitor.onChange = { _ in completed.append(.now) }
        r.open()
        try r.sample(["status":"error","reason":"timeout"])
        _ = try await r.snapshot()
        try await r.until { r.snapshots.count >= 4 }
        // Measure at the public result boundary. Allow a small timer margin
        // and no ceiling on helper scheduling beyond the suite's own deadline.
        let minimums: [Duration] = [.milliseconds(30), .milliseconds(100), .milliseconds(300)]
        for (index, minimum) in minimums.enumerated() {
            guard completed[index].duration(to: completed[index + 1]) >= minimum else {
                throw Failure("timeout retry did not back off on attempt \(index + 1)")
            }
        }
        try await Task.sleep(for:.milliseconds(500))
        guard r.calls == Array(repeating:"--snapshot",count:4) else { throw Failure("unbounded timeout retries") }
        try r.sampleStage(3)
        let manual = try await r.snapshot(refresh:true)
        guard manual["activeStage"] as? Int == 3 else { throw Failure("cannot recover after retry budget") }
        try r.sample(["status":"error","reason":"timeout"])
        _ = try await r.snapshot(refresh:true)
        try r.sampleStage(4)
        try await r.until { r.snapshots.last?["activeStage"] as? Int == 4 }
        print("PASS three retries with increasing delays, manual success restores the budget")
    }

    private static func pauseRecovery() async throws {
        let r = try Replay(interval:0.05)
        defer { r.stop() }
        r.open()
        for state in [["status":"offline"],["status":"asleep"],["status":"ambiguous"],
                      ["status":"error"],["status":"error","reason":"io"],
                      ["status":"error","reason":"rejected"],["status":"error","reason":"invalid-reply"]] {
            try r.sample(state)
            _ = try await r.snapshot(refresh:true)
            let before = r.calls.count
            try await Task.sleep(for:.milliseconds(130))
            guard before == r.calls.count else { throw Failure("unwanted probe in \(state)") }
        }
        try r.sample(["status":"error","reason":"timeout"])
        _ = try await r.snapshot(refresh:true)
        let count = r.calls.count
        r.monitor.handle(.sleep)
        try await Task.sleep(for:.milliseconds(150))
        guard r.calls.count == count else { throw Failure("sleep failed to cancel a timeout retry") }
        r.monitor.handle(.wake)
        _ = try await r.snapshot(refresh:true)
        r.monitor.handle(.disconnect)
        let disconnected = r.calls.count
        try await Task.sleep(for:.milliseconds(150))
        guard disconnected == r.calls.count else { throw Failure("retry raced with disconnect") }
        r.monitor.handle(.connect)
        _ = try await r.snapshot(refresh:true)
        let stopped = r.calls.count
        r.monitor.stop()
        try await Task.sleep(for:.milliseconds(150))
        guard stopped == r.calls.count else { throw Failure("post-stop retry") }
        print("PASS no polling offline, asleep, rejected or ambiguous, pending retry stops on sleep, disconnect and quit")
    }

    private static func menuRecovery() async throws {
        let r = try Replay(interval:0.1)
        defer { r.stop() }
        r.open()
        try r.sample(["status":"error","reason":"timeout"])
        _ = try await r.snapshot()
        r.monitor.closeWindow()
        try r.sampleStage(2)
        try await r.until { r.calls.count >= 2 }
        guard r.calls[1] == "--battery" else { throw Failure("full probe continued while window closed") }
        print("PASS scheduled retry uses battery-only request after window close")
    }
}
