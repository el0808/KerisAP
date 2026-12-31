import Foundation

extension NativeContract {
    static func logoModes() async throws {
        let replay = try Replay(fixture: "rate")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let valid: [JSONFields] = [
            ["mode": "static", "brightness": 0, "color": "#aa0000"],
            ["mode": "breathing", "brightness": 99, "color": "#01AACC"],
            ["mode": "react", "brightness": 100, "color": "#ffff00"],
            ["mode": "color-cycle", "brightness": 50],
            ["mode": "battery", "brightness": 40],
            ["mode": "off", "brightness": 0]
        ]
        for option in valid {
            let ack = try await replay.draft(["light": option])
            guard ack["status"] as? String == "draft" else { throw Failure("valid Logo preview rejected") }
        }
        let off = try await replay.apply(["light": ["mode": "off", "brightness": 0]])
        guard off["status"] as? String == "blocked", off["reason"] as? String == "capability" else {
            throw Failure("unverified off command must remain preview-only")
        }
        let invalid: [JSONFields] = [
            ["mode": "static", "brightness": 0], ["mode": "battery", "brightness": 50, "color": "#ff0000"],
            ["mode": "custom", "brightness": 30], ["mode": "react", "brightness": 45, "color": "#12345g"],
            ["mode": "off", "brightness": true], ["mode": "battery", "brightness": 101],
            ["mode": "color-cycle", "brightness": 0, "zone": "other"]
        ]
        for option in invalid {
            let ack = try await replay.draft(["light": option])
            guard ack["status"] as? String == "invalid" else { throw Failure("bad Logo option accepted") }
        }
        print("PASS Logo modes, brightness, color grammar, zone rejection and preview-only off")
    }

    static func sensorBounds() async throws {
        let replay = try Replay(fixture: "rate")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        for angle in [-20, -1, 0, 20] {
            let valid = try await replay.draft(["snap": true, "angle": angle])
            guard valid["status"] as? String == "draft" else { throw Failure("sensor angle \(angle) rejected") }
        }
        let bad: [JSONFields] = [["snap": 1], ["snap": "false"], ["angle": true], ["angle": 1.5],
                                 ["angle": -21], ["angle": 21], ["idle": 4], ["low": 0], ["low": false]]
        for patch in bad {
            let rejected = try await replay.draft(patch)
            guard rejected["status"] as? String == "invalid" else { throw Failure("invalid sensor or power edit accepted") }
        }
        let back = try await replay.snapshot()
        guard let pending = back["draft"] as? JSONFields, pending["snap"] as? Bool == true,
              pending["angle"] as? Int == 20, back["snap"] as? Bool == false, back["angle"] as? Int == 0 else {
            throw Failure("invalid edit replaced the last valid sensor draft")
        }
        print("PASS sensor range, exact booleans, invalid edits and power choices")
    }

    static func restrictedDraft() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        try replay.sample(["draft": ["activeStage": 4], "draftConflict": "poison", "replay": false])
        replay.open()
        let initial = try await replay.snapshot()
        guard initial["replay"] as? Bool == true, initial["draft"] == nil, initial["draftConflict"] == nil else {
            throw Failure("helper dictated host-only metadata")
        }
        let bad: [[String: Any]] = [
            ["activeStage": true], ["activeStage": "2"], ["activeStage": 2.5], ["activeStage": 0],
            ["dpi": ["01": 850]], ["dpi": ["5": 100]], ["dpi": ["1": 125]], ["dpi": ["1": 36050]],
            ["dpi": ["1": NSNull()]], ["dpi": ["1": true]], ["packet": [18, 1]],
            ["path": "someFile"], ["activeStage": 3, "command": "write"], ["firmware": 1]
        ]
        for changes in bad {
            let rejected = try await replay.draft(changes)
            guard rejected["status"] as? String == "invalid" else { throw Failure("untyped change accepted") }
        }
        let readonly: [String: Any] = ["rates": [125,250,500,1000], "power": true]
        try replay.sample(["capabilities": readonly])
        _ = try await replay.snapshot(refresh: true)
        let unavailable = try await replay.draft(["activeStage": 3])
        guard unavailable["reason"] as? String == "capability" else { throw Failure("old snapshot accepted draft") }
        try replay.sample()
        _ = try await replay.snapshot(refresh: true)
        let confirmed = try await replay.draft(["activeStage": 3])
        guard confirmed["status"] as? String == "draft" else { throw Failure("valid stage selection rejected") }
        try replay.sampleStage(4)
        let conflict = try await replay.snapshot(refresh: true)
        guard conflict["draftConflict"] as? String == "changedValue", conflict["draft"] == nil,
              replay.calls.count == 4, replay.calls.allSatisfy({ $0 == "--snapshot" }) else {
            throw Failure("pending stage selection overrides physical stage change")
        }
        print("PASS bridge types, readonly capabilities, host metadata, local stage conflict and no writes")
    }

    static func staleDraft() async throws {
        let revoked: [String: Any] = ["editable": ["activeStage"], "writable": []]
        let cases: [(String, [String: Any])] = [
            ("changedDevice", ["id": "other"]),
            ("changedProfile", ["profile": 2]),
            ("ambiguous", ["status": "ambiguous"]),
            ("disconnected", ["status": "offline"]),
            ("missingOriginal", ["profile": NSNull()]),
            ("missingOriginal", ["dpiColors": [NSNull(), "#c100ff", "#003dff", "#31ff00"] as [Any]]),
            ("missingOriginal", ["dpiXY": [[400, 450], [800, 800], [1600, 1600], [3200, 3200]]]),
            ("changedValue", ["dpiColors": ["#ffeedd", "#c100ff", "#003dff", "#31ff00"]]),
            ("changedValue", ["dpi": [450,800,1600,3200], "dpiXY": [[450,450],[800,800],[1600,1600],[3200,3200]]]),
            ("capability", ["capabilities": revoked])
        ]
        for (reason, changed) in cases {
            let replay = try Replay()
            defer { replay.stop() }
            replay.open()
            let initial = try await replay.snapshot()
            let patch = ["dpi": ["1": 850]]
            let ack = try await replay.draft(patch)
            guard ack["status"] as? String == "draft" else { throw Failure("initial draft rejected") }
            replay.monitor.closeWindow()
            try replay.sample(changed)
            replay.open()
            let actual = try await replay.snapshot()
            guard actual["draft"] == nil, actual["draftConflict"] as? String == reason else {
                throw Failure("draft conflict expected \(reason), got \(String(describing: actual["draftConflict"]))")
            }
            let stale = try await replay.draft(patch, revision: initial["revision"] as? Int)
            guard stale["status"] as? String == "conflict", stale["reason"] as? String == "staleRevision"
            else { throw Failure("old revision accepted") }
            try replay.sample()
            let restored = try await replay.snapshot(refresh: true)
            guard restored["draft"] == nil, restored["draftConflict"] as? String == reason,
                  replay.calls.count == 3 else { throw Failure("refresh replayed a stale draft") }
            _ = try await replay.draft([:])
            let clean = try await replay.snapshot()
            guard clean["draftConflict"] == nil else { throw Failure("cannot clear stale draft") }
        }
        print("PASS stale drafts rejected for instance, profile, disconnection, ambiguity, value, XY, color and capability")
    }

    static func reopenDraft() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let ack = try await replay.draft(["dpi": ["1": 850]])
        guard ack["status"] as? String == "draft" else { throw Failure("DPI draft not acknowledged") }
        replay.monitor.closeWindow()
        try replay.sample(["battery": 20, "activeStage": 3])
        replay.open()
        let fresh = try await replay.snapshot()
        let restored = fresh["draft"] as? [String: [String: Int]]
        guard restored == ["dpi": ["1": 850]], fresh["activeStage"] as? Int == 3,
              fresh["battery"] as? Int == 20, fresh["draftConflict"] == nil else {
            throw Failure("valid draft lost or overlay changed the fresh hardware values")
        }
        _ = try await replay.draft([:])
        let cleared = try await replay.snapshot()
        guard cleared["draft"] == nil, replay.calls == ["--snapshot", "--snapshot"] else {
            throw Failure("revert must clear the local draft without touching the probe")
        }
        print("PASS confirmed local draft survives reopen and unrelated changes, revert stays local")
    }
}
