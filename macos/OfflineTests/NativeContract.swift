import Foundation

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ description: String) { self.description = description }
}

/// The fixture captures each sample before waiting for release, so tests can
/// change device state while an older read is still in flight.
@MainActor
final class Replay {
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let monitor: DeviceMonitor
    var snapshots = [[String: Any]]()

    init(fixture: String? = nil, practice: Bool = false, fault: String? = nil,
         interval: TimeInterval = 90, observeStage: DeviceMonitor.StageSubscription? = nil) throws {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        let helper = directory.appendingPathComponent("probe")
        let sample = directory.appendingPathComponent("sample")
        if let fixture {
            let executable = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
            guard FileManager.default.isExecutableFile(atPath: executable.path) else {
                throw Failure("build the interactive probe via device/test-interactive.sh first")
            }
            try FileManager.default.copyItem(at: URL(fileURLWithPath: "../device/tests/fixtures/\(fixture).json"), to: sample)
            if let fault, var value = try JSONSerialization.jsonObject(with: Data(contentsOf: sample)) as? JSONFields {
                value["fault"] = fault
                try JSONSerialization.data(withJSONObject: value).write(to: sample, options: .atomic)
            }
            let session = practice ? try PracticeSession(source: sample) : nil
            monitor = DeviceMonitor(probe: Probe(executable: executable, replay: sample, practice: session))
            return
        }
        try """
            #!/bin/sh
            set -eu
            if [ "$1" = "--inspect" ]; then
                [ "$#" = 5 ] && [ "$3" = "--expected" ] && [ "$4" = "--replay" ] || exit 2
                /bin/cat > "$5.expected"
                echo "--inspect $2" >> "$5.calls"
                while [ -f "$5.wait" ]; do /bin/sleep 0.01; done
                echo '{"v":1,"status":"error","reason":"device-changed"}'
                exit 0
            fi
            if [ "$1" = "--apply" ]; then
                [ "$#" = 3 ] && [ "$2" = "--replay" ] || exit 2
                /bin/cat > "$3.request"
                echo "--apply" >> "$3.calls"
                while [ -f "$3.wait" ]; do /bin/sleep 0.01; done
                exec /bin/cat "$3.result"
            fi
            [ "$1" = "--replay" ] || exit 2
            value=$(/bin/cat "$2")
            echo "${3:---snapshot}" >> "$2.calls"
            while [ -f "$2.wait" ]; do /bin/sleep 0.01; done
            echo "$value"
            """.write(to: helper, atomically: true, encoding: .utf8)
        try FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: helper.path)
        monitor = DeviceMonitor(probe: Probe(executable: helper, replay: sample), refreshInterval: interval,
                                observeStage: observeStage)
        try sampleStage(2)
    }

    func open() { monitor.openWindow { [weak self] in self?.snapshots.append($0) } }

    func sampleStage(_ stage: Int) throws {
        try sample(["activeStage": stage])
    }

    func sample(_ overrides: [String: Any] = [:]) throws {
        let data = try Data(contentsOf: URL(fileURLWithPath: "../contracts/snapshot.json"))
        guard var fields = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw Failure("invalid contract sample")
        }
        fields["dpiXY"] = [[400, 400], [800, 800], [1600, 1600], [3200, 3200]]
        fields["dpiColors"] = ["#ff0000", "#c100ff", "#003dff", "#31ff00"]
        fields["capabilities"] = ["editable": ["activeStage", "dpi"], "writable": []]
        fields.merge(overrides, uniquingKeysWith: { _, new in new })
        try JSONSerialization.data(withJSONObject: fields)
            .write(to: directory.appendingPathComponent("sample"), options: .atomic)
    }

    func message(_ request: [String: Any]) async throws -> [String: Any] {
        var result: [String: Any]?
        guard monitor.receive(request, reply: { result = $0 }) else { throw Failure("unsupported request") }
        try await until { result != nil }
        guard let result else { throw Failure("missing bridge response") }
        return result
    }

    func draft(_ changes: [String: Any], revision: Int? = nil) async throws -> [String: Any] {
        let number = revision ?? snapshots.last?["revision"] as? Int ?? -1
        return try await message(["v": 1, "op": "draft", "revision": number, "changes": changes])
    }

    func apply(_ changes: [String: Any], revision: Int? = nil) async throws -> [String: Any] {
        let number = revision ?? snapshots.last?["revision"] as? Int ?? -1
        return try await message(["v": 1, "op": "apply", "revision": number, "changes": changes])
    }

    func snapshot(refresh: Bool = false) async throws -> [String: Any] {
        try await message(["v": 1, "op": refresh ? "refresh" : "snapshot"])
    }

    var calls: [String] {
        let log = directory.appendingPathComponent("sample.calls")
        let text = (try? String(contentsOf: log, encoding: .utf8)) ?? ""
        return text.split(separator: "\n").map(String.init)
    }

    func hold() throws { try Data().write(to: directory.appendingPathComponent("sample.wait")) }
    func release() throws { try FileManager.default.removeItem(at: directory.appendingPathComponent("sample.wait")) }
    func stop() {
        monitor.stop()
        try? FileManager.default.removeItem(at: directory)
    }

    func until(_ condition: () -> Bool) async throws {
        for _ in 0..<200 {
            if condition() { return }
            try await Task.sleep(for: .milliseconds(10))
        }
        throw Failure("timed out waiting for replay, calls \(calls)")
    }
}

@main @MainActor
enum NativeContract {
    static func main() async {
        do {
            try await appUpdates()
            try launchSafety()
            try pairedPowerOptions()
            try await receiverEvents()
            try await preferences()
            try await receiverIsolation()
            try await localActions()
            try await rateRoundtrip()
            try await sensorBounds()
            try await logoModes()
            try await readRecovery()
            #if KERIS_INTERACTIVE
            try await profileRecovery()
            try await boundInspection()
            try await practiceActions()
            try await practice()
            try await inspection()
            try await sessionRecovery()
            try await reviewBoundaries()
            try await interruptedWarning()
            try await recoverPendingFields()
            try await successiveSaves()
            try await logoWake()
            try await receiptIntegrity()
            try await quitDuringApply()
            try await reopenDuringApply()
            try await unchangedFields()
            try await uncertainApply()
            try await persistenceCheck()
            try await powerRoundtrip()
            try await stageRoundtrip()
            try await partiallyApplied()
            try await menuAfterApply()
            try await serializedApply()
            #endif
            try await reopenDuringRead()
            try await stageDuringRead()
            try await stageLifetime()
            try await reopenDraft()
            try await staleDraft()
            try await restrictedDraft()
        } catch {
            print("FAIL \(error)")
            exit(1)
        }
    }

    static func stageLifetime() async throws {
        var signal: (@MainActor (Int, Int) -> Void)?
        let replay = try Replay { _, change in
            signal = change
            return { signal = nil }
        }
        defer { replay.stop() }
        replay.open()
        replay.monitor.setWindowVisible(false)
        replay.monitor.refresh()
        try await replay.until { replay.snapshots.count == 1 }
        guard signal == nil else { throw Failure("hidden window should not watch DPI events") }
        replay.monitor.setWindowVisible(true)
        try await replay.until { replay.snapshots.count == 2 }
        guard let oldSignal = signal else { throw Failure("visible window must resume DPI events") }
        replay.monitor.setWindowVisible(false)
        guard signal == nil else { throw Failure("occlusion must stop DPI events") }
        replay.monitor.setWindowVisible(true)
        try await replay.until { replay.snapshots.count == 3 }
        oldSignal(1, 4)
        replay.monitor.closeWindow()
        guard signal == nil else { throw Failure("close must stop DPI events") }
        replay.open()
        replay.monitor.refresh()
        try await replay.until { replay.snapshots.count == 4 }
        guard signal != nil, replay.calls.count == 4 else { throw Failure("late DPI callback leaked across subscriptions") }
        replay.monitor.handle(.sleep)
        guard signal == nil else { throw Failure("sleep must stop DPI events") }
        replay.monitor.handle(.wake)
        try await replay.until { signal != nil }
        replay.monitor.handle(.disconnect)
        guard signal == nil else { throw Failure("disconnect must stop DPI events") }
        try replay.sample(["activeStage": NSNull(), "profile": NSNull()])
        let next = try await replay.snapshot(refresh: true)
        guard next["status"] as? String == "online", signal == nil else {
            throw Failure("cannot monitor when neither profile nor active stage is available")
        }
        print("PASS stage listeners follow visibility, close, sleep, wake and disconnection")
    }

    static func stageDuringRead() async throws {
        var signal: (@MainActor (Int, Int) -> Void)?
        var shouldRead: (@MainActor () -> Bool)?
        let replay = try Replay { canRead, change in
            shouldRead = canRead
            signal = change
            return { signal = nil }
        }
        defer { replay.stop() }
        replay.open()
        replay.monitor.refresh()
        try await replay.until { !replay.snapshots.isEmpty }
        guard let change = signal, shouldRead?() == true else { throw Failure("no subscription for visible online mouse") }
        try replay.hold()
        var stage: Int?
        replay.monitor.read(refresh: true) { stage = $0["activeStage"] as? Int }
        try await replay.until { replay.calls.count == 2 }
        guard shouldRead?() == false else { throw Failure("stage scan collides with active read") }
        try replay.sampleStage(3)
        for _ in 0..<8 { change(1, 3) }
        try replay.release()
        try await replay.until { stage != nil }
        let received = replay.snapshots.compactMap { $0["activeStage"] as? Int }
        guard received == [2, 3], stage == 3, replay.calls.count == 3 else {
            throw Failure("stage change during read must refresh once, observed \(received), calls \(replay.calls)")
        }
        for _ in 0..<8 { change(1, 3) }
        let current = try await replay.snapshot()
        guard replay.calls.count == 3, current["activeStage"] as? Int == 3 else {
            throw Failure("same profile and stage triggered a full read")
        }
        try replay.hold()
        try replay.sampleStage(4)
        change(1, 4)
        try await replay.until { replay.calls.count == 4 }
        try replay.sampleStage(3)
        change(1, 3)
        try replay.release()
        try await replay.until { replay.snapshots.count == 3 }
        guard replay.snapshots.last?["activeStage"] as? Int == 3, replay.calls.count == 5 else {
            throw Failure("switching back during read exposed the transient stage")
        }
        try replay.sample(["profile": 2, "activeStage": 3])
        change(2, 3)
        try await replay.until { replay.snapshots.count == 4 }
        guard replay.snapshots.last?["profile"] as? Int == 2 else { throw Failure("profile change ignored") }
        print("PASS stage changes coalesce behind a running read and discard old replies")
    }

    static func reopenDuringRead() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        try replay.hold()
        replay.open()
        replay.monitor.refresh()
        try await replay.until { !replay.calls.isEmpty }
        replay.monitor.closeWindow()
        try replay.sampleStage(3)
        replay.open()
        var stage: Int?
        replay.monitor.read(refresh: false) { stage = $0["activeStage"] as? Int }
        try replay.release()
        try await replay.until { stage != nil }
        let received = replay.snapshots.compactMap { $0["activeStage"] as? Int }
        guard received == [3], stage == 3, replay.calls == ["--snapshot", "--snapshot"] else {
            throw Failure("reopened window should receive stage 3, observed \(received), calls \(replay.calls)")
        }
        print("PASS reopening waits for a fresh snapshot")
    }
}
