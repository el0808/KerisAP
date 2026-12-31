import Foundation

extension NativeContract {
    static func launchSafety() throws {
        let path = URL(fileURLWithPath: "../device/tests/fixtures/advanced.json").standardizedFileURL
        let normal = try LaunchMode(["--show"], bundledFixture: path)
        guard !normal.demo, normal.replay == nil, normal.practice == nil else { throw Failure("unexpected startup mode") }
        let samples = [
            ["--replay-session"], ["--replay-session", "--show"], ["--practice", "--demo"],
            ["--replay-session", "../contracts/snapshot.json"], ["--practice=sample"],
            ["--replay-session=missing"], ["--practice", "--replay", path.path], ["--demo", "--demo"]
        ]
        for arguments in samples where (try? LaunchMode(arguments, bundledFixture: path)) != nil {
            throw Failure("invalid launch options can fall back to USB \(arguments.first ?? "")")
        }
        guard (try? LaunchMode(["--practice"], bundledFixture: nil)) == nil else { throw Failure("missing sample") }
        #if KERIS_INTERACTIVE
        let one = try LaunchMode(["--practice", "--show"], bundledFixture: path)
        let two = try LaunchMode(["--replay-session", path.path], bundledFixture: nil)
        guard let a = one.practice, let b = two.practice, a.file != b.file, a.file == one.replay, b.file == two.replay,
              a.file != path, b.file != path else { throw Failure("reused the input path") }
        let monitor = DeviceMonitor(probe: Probe(executable: nil, replay: nil, practice: a))
        monitor.stop()
        guard !FileManager.default.fileExists(atPath: a.file.path), FileManager.default.fileExists(atPath: b.file.path),
              FileManager.default.fileExists(atPath: path.path) else { throw Failure("stop failed to clean only its own copy") }
        #else
        guard (try? LaunchMode(["--practice"], bundledFixture: path)) == nil else { throw Failure("read-only accepted practice") }
        #endif
        print("PASS invalid launch parameters fail closed and practice sessions have independent lifetimes")
    }

    static func pairedPowerOptions() throws {
        let data = try Data(contentsOf: URL(fileURLWithPath: "../contracts/practice-1.json"))
        guard var original = try JSONSerialization.jsonObject(with: data) as? JSONFields,
              var capabilities = original["capabilities"] as? JSONFields else { throw Failure("power fixture") }
        for (key, patch) in [("powerIdle", ["low": 20]), ("powerLow", ["idle": 5])] {
            let previous = capabilities[key]
            capabilities[key] = [42]
            original["capabilities"] = capabilities
            guard SettingsChanges(patch)?.rejection(in: original) == "capability" else {
                throw Failure("accepted a missing companion \(key)")
            }
            capabilities.removeValue(forKey: key)
            original["capabilities"] = capabilities
            guard SettingsChanges(patch)?.rejection(in: original) == "capability" else {
                throw Failure("accepted a missing power option list")
            }
            capabilities[key] = previous
        }
        print("PASS no unsupported paired power value sneaks into a single-field change")
    }
}
