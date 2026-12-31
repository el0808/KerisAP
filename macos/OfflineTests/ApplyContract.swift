import Foundation

extension Replay {
    func stagedRate() async throws -> JSONFields {
        let capabilities: JSONFields = ["editable": ["rate"], "writable": ["rate"], "rates": [125,250,500,1000]]
        try sample(["capabilities": capabilities])
        open()
        let initial = try await snapshot()
        let pending = try await draft(["rate": 500])
        guard pending["status"] as? String == "draft" else { throw Failure("cannot stage 500 Hz") }
        var changed = initial
        changed["rate"] = 500
        try receipt("saved", snapshot: changed, applied: ["rate"])
        return initial
    }

    func receipt(_ status: String, snapshot: JSONFields?, applied: [String] = [], pending: [String] = []) throws {
        var fields: JSONFields = ["v": 1, "status": status, "applied": applied, "pending": pending]
        fields["snapshot"] = snapshot
        try JSONSerialization.data(withJSONObject: fields)
            .write(to: directory.appendingPathComponent("sample.result"), options: .atomic)
    }
}

extension NativeContract {
    static func receiptIntegrity() async throws {
        for delta: JSONFields in [["id": "different"], ["profile": 2], ["model": "other"],
                                  ["replay": false], ["replay": 1], ["rate": 1000]] {
            let replay = try Replay()
            defer { replay.stop() }
            var misleading = try await replay.stagedRate()
            misleading["rate"] = 500
            misleading.merge(delta, uniquingKeysWith: { _, new in new })
            try replay.receipt("saved", snapshot: misleading, applied: ["rate"])
            let result = try await replay.apply(["rate": 500])
            guard result["status"] as? String == "unconfirmed",
                  result["uncertain"] as? [String] == ["rate"], result["snapshot"] == nil else {
                throw Failure("accepted mismatching save receipt")
            }
        }
        let wrongModel = try Replay()
        defer { wrongModel.stop() }
        try wrongModel.sample(["model": "unknown"])
        wrongModel.open()
        let rejected = try await wrongModel.snapshot()
        let ack = try await wrongModel.draft(["activeStage": 3])
        guard rejected["status"] as? String == "error", ack["status"] as? String == "conflict",
              !wrongModel.calls.contains("--apply") else { throw Failure("draft accepted for a different model") }
        print("PASS mismatching receipt source, instance, configuration, model or readback cannot imply a save")
    }

    static func quitDuringApply() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        _ = try await replay.stagedRate()
        var finished = [String]()
        guard !replay.monitor.deferQuitIfApplying({ finished.append("unexpected") }) else {
            throw Failure("idle quit was delayed")
        }
        try replay.hold()
        let command: JSONFields = ["v": 1, "op": "apply", "revision": 1, "changes": ["rate": 500]]
        replay.monitor.receive(command) { finished.append($0["status"] as? String ?? "missing") }
        try await replay.until { replay.calls.count == 2 }
        guard replay.monitor.deferQuitIfApplying({ finished.append("quit") }), finished.isEmpty else {
            throw Failure("app quit while its helper was applying")
        }
        replay.monitor.refresh()
        try replay.release()
        try await replay.until { finished.count == 2 }
        guard finished == ["saved", "quit"], replay.calls.count == 2 else {
            throw Failure("quit lost the apply result or started another operation")
        }
        print("PASS normal quit waits for a pending bounded apply and skips more work")
    }

    static func reopenDuringApply() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        _ = try await replay.stagedRate()
        try replay.hold()
        var response: JSONFields?
        let request: JSONFields = ["v": 1, "op": "apply", "revision": 1, "changes": ["rate": 500]]
        replay.monitor.receive(request) { response = $0 }
        try await replay.until { replay.calls.count == 2 }
        replay.monitor.closeWindow()
        try replay.sample(["rate": 250])
        replay.open()
        var fresh: JSONFields?
        replay.monitor.read(refresh: false) { fresh = $0 }
        try replay.release()
        try await replay.until { fresh != nil && response != nil }
        let rates = replay.snapshots.compactMap { $0["rate"] as? Int }
        guard response?["status"] as? String == "saved", fresh?["rate"] as? Int == 250,
              rates == [1000, 250], replay.calls == ["--snapshot", "--apply", "--snapshot"] else {
            throw Failure("previous window applied result leaked into a new window, saw \(rates)")
        }
        print("PASS closing during apply preserves the job and reopening receives only a fresh read")
    }

    static func unchangedFields() async throws {
        let replay = try Replay(fixture: "rate")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let edits: JSONFields = ["snap": false, "rate": 500, "dpi": ["1": 400]]
        _ = try await replay.draft(edits)
        let receipt = try await replay.apply(edits)
        guard receipt["status"] as? String == "saved", receipt["applied"] as? [String] == ["rate"] else {
            throw Failure("unchanged fields should not turn an acknowledged save into \(receipt["status"] ?? "-")")
        }
        print("PASS unchanged scalar and DPI slot omitted from a mixed submission")
    }

    static func persistenceCheck() async throws {
        for (after, expected) in [
            (["rate": 1000] as JSONFields, "different"),
            (["rate": 500], "same"),
            (["id": "another AP"], "unverified"),
            (["profile": 2], "unverified"),
            (["rate": NSNull()], "unverified")
        ] {
            let replay = try Replay()
            defer { replay.stop() }
            var sample = try await replay.stagedRate()
            let result = try await replay.apply(["rate": 500])
            guard result["status"] as? String == "saved" else { throw Failure("save fixture failed") }
            replay.monitor.handle(.disconnect)
            sample.merge(after, uniquingKeysWith: { _, new in new })
            try replay.sample(sample)
            replay.monitor.handle(.connect)
            let fresh = try await replay.snapshot(refresh: true)
            let warning = fresh["persistenceWarning"]
            let state = warning as? String ?? (warning as? Bool == true ? "different" : "same")
            guard state == expected, fresh["rate"] as? Int == sample["rate"] as? Int,
                  fresh["draft"] == nil, replay.calls == ["--snapshot", "--apply", "--snapshot"] else {
                throw Failure("after reconnect expected \(expected), observed \(state)")
            }
        }
        print("PASS reconnect uses fresh values, distinguishes different from unverified, never reapplies")
    }

    static func uncertainApply() async throws {
        let replay = try Replay(fixture: "unconfirmed")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        _ = try await replay.draft(["rate": 500])
        let lostAck = try await replay.apply(["rate": 500])
        guard lostAck["status"] as? String == "unconfirmed", lostAck["applied"] as? [String] == ["rate"],
              let actual = lostAck["snapshot"] as? JSONFields, actual["rate"] as? Int == 500,
              actual["draft"] == nil else { throw Failure("missing save acknowledgement shown as saved") }

        let unplug = try Replay()
        defer { unplug.stop() }
        _ = try await unplug.stagedRate()
        try unplug.hold()
        var reply: JSONFields?
        unplug.monitor.receive(["v": 1, "op": "apply", "revision": 1, "changes": ["rate": 500]]) { reply = $0 }
        try await unplug.until { unplug.calls.count == 2 }
        unplug.monitor.handle(.disconnect)
        try unplug.release()
        try await unplug.until { reply != nil }
        guard reply?["status"] as? String == "unconfirmed", reply?["uncertain"] as? [String] == ["rate"],
              reply?["pending"] as? [String] == [], reply?["snapshot"] == nil,
              unplug.snapshots.last?["status"] as? String == "offline", unplug.calls.count == 2 else {
            throw Failure("interrupted apply must not accept a late save or report sent settings as pending")
        }
        print("PASS lost save acknowledgement and disconnect while writing remain unconfirmed")
    }

    static func powerRoundtrip() async throws {
        let replay = try Replay(fixture: "power")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let never = try await replay.draft(["idle": 0])
        guard never["status"] as? String == "draft" else { throw Failure("idle 0 should mean never") }
        let changes = ["idle": 5]
        _ = try await replay.draft(changes)
        let receipt = try await replay.apply(changes)
        guard receipt["status"] as? String == "saved", let next = receipt["snapshot"] as? JSONFields,
              next["idle"] as? Int == 5, next["low"] as? Int == 10 else {
            throw Failure("idle 5 should preserve low 10, got \(receipt["status"] ?? "-")")
        }
        let low = try await replay.draft(["low": 20])
        guard low["status"] as? String == "draft" else { throw Failure("low battery draft rejected") }
        let refresh = try await replay.snapshot(refresh: true)
        guard refresh["draftConflict"] as? String == "changedValue" else {
            throw Failure("changed idle original allowed a stale low battery edit")
        }
        print("PASS never, idle 5, low 10 and stale coupled power values")
    }

    static func menuAfterApply() async throws {
        let replay = try Replay(interval: 0.25)
        defer { replay.stop() }
        _ = try await replay.stagedRate()
        let result = try await replay.apply(["rate": 500])
        guard result["status"] as? String == "saved" else { throw Failure("test rate failed") }
        replay.monitor.closeWindow()
        try replay.sample(["battery": 20])
        var menu: Int?
        replay.monitor.onChange = { menu = $0.battery }
        try await replay.until { menu == 20 }
        guard replay.calls == ["--snapshot", "--apply", "--battery"] else {
            throw Failure("menu must resume low-frequency battery reads after applying")
        }
        print("PASS successful apply resumes menu-only battery monitoring after close")
    }

    static func stageRoundtrip() async throws {
        let replay = try Replay(fixture: "stage")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let changes = ["activeStage": 3]
        _ = try await replay.draft(changes)
        let receipt = try await replay.apply(changes)
        guard receipt["status"] as? String == "saved", let next = receipt["snapshot"] as? JSONFields,
              next["activeStage"] as? Int == 3, next["dpi"] as? [Int] == [400, 800, 1600, 3200] else {
            throw Failure("stage change did not preserve other slots, got \(receipt["status"] ?? "-")")
        }
        print("PASS isolated stage selection preserves four DPI values")
    }

    static func partiallyApplied() async throws {
        let replay = try Replay(fixture: "mixed")
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        let changes: JSONFields = ["rate": 500, "dpi": ["1": 450]]
        _ = try await replay.draft(changes)
        let receipt = try await replay.apply(changes)
        guard receipt["status"] as? String == "partial", receipt["pending"] as? [String] == ["dpi.1"],
              receipt["applied"] as? [String] == ["rate"], let next = receipt["snapshot"] as? JSONFields,
              next["rate"] as? Int == 500, next["dpi"] as? [Int] == [400, 800, 1600, 3200] else {
            throw Failure("lost partial result \(receipt["status"] ?? "-")")
        }
        let draft = next["draft"] as? [String: [String: Int]]
        guard draft == ["dpi": ["1": 450]], next["draftConflict"] == nil else {
            throw Failure("partially applied changes should keep only the unconfirmed DPI slot")
        }
        print("PASS partial 500 Hz plus failed DPI retains only the pending slot")
    }

    static func serializedApply() async throws {
        var canScan: (@MainActor () -> Bool)?
        let replay = try Replay { shouldRead, _ in
            canScan = shouldRead
            return { canScan = nil }
        }
        defer { replay.stop() }
        _ = try await replay.stagedRate()
        let ignored = try await replay.apply(["rate": 250])
        guard ignored["status"] as? String == "blocked", replay.calls.count == 1 else {
            throw Failure("draft can be substituted during apply")
        }
        try replay.hold()
        let command: JSONFields = ["v": 1, "op": "apply", "revision": 1, "changes": ["rate": 500]]
        var result: JSONFields?
        replay.monitor.receive(command) { result = $0 }
        try await replay.until { replay.calls.count == 2 }
        guard canScan == nil else { throw Failure("stage polling continued while writing") }
        let duplicate = try await replay.message(command)
        guard duplicate["status"] as? String == "blocked", duplicate["reason"] as? String == "busy" else {
            throw Failure("duplicate apply was not blocked")
        }
        let submitted = try Data(contentsOf: replay.directory.appendingPathComponent("sample.request"))
        guard let payload = try JSONSerialization.jsonObject(with: submitted) as? JSONFields,
              payload.keys.sorted() == ["baseline", "changes", "v"],
              let original = payload["baseline"] as? JSONFields, original["rate"] as? Int == 1000,
              original["draft"] == nil, original["replay"] as? Bool == true,
              payload["changes"] as? [String: Int] == ["rate": 500] else {
            throw Failure("helper received an untrusted baseline or command")
        }
        var followUp: JSONFields?
        replay.monitor.read(refresh: true) { followUp = $0 }
        for _ in 0..<8 { replay.monitor.refresh() }
        try replay.sample(["rate": 500])
        try replay.release()
        try await replay.until { result != nil && followUp != nil }
        guard result?["status"] as? String == "saved", followUp?["revision"] as? Int == 3,
              canScan?() == true, replay.calls == ["--snapshot", "--apply", "--snapshot"] else {
            throw Failure("expected one trailing refresh after a completed apply, calls \(replay.calls)")
        }
        let old = try await replay.message(command)
        guard old["reason"] as? String == "staleRevision", replay.calls.count == 3 else {
            throw Failure("stale command repeated")
        }
        print("PASS duplicate submissions, stale revisions, helper input and serial reads during writes")
    }

    static func rateRoundtrip() async throws {
        let replay = try Replay(fixture: "rate")
        defer { replay.stop() }
        replay.open()
        let initial = try await replay.snapshot()
        guard initial["rate"] as? Int == 1000, initial["replay"] as? Bool == true else {
            throw Failure("missing 1000 Hz input fixture, got \(initial["status"] ?? "-")")
        }
        let changes = ["rate": 500]
        let draft = try await replay.draft(changes)
        guard draft["status"] as? String == "draft" else { throw Failure("valid 500 Hz draft not accepted") }
        let result = try await replay.apply(changes)
        #if KERIS_INTERACTIVE
        guard result["status"] as? String == "saved",
              let fresh = result["snapshot"] as? [String: Any], fresh["rate"] as? Int == 500,
              fresh["draft"] == nil, fresh["draftConflict"] == nil, fresh["replay"] as? Bool == true,
              let revision = fresh["revision"] as? Int, revision == 2,
              replay.snapshots.last?["revision"] as? Int == revision, replay.snapshots.count == 2 else {
            throw Failure("expected confirmed 500 Hz snapshot in reply and push, got \(result["status"] ?? "-")")
        }
        print("PASS isolated 1000 → 500 Hz through native bridge and Rust replay")
        #else
        let capabilities = initial["capabilities"] as? [String: Any]
        guard (capabilities?["writable"] as? [String] ?? []).isEmpty else {
            throw Failure("read-only host advertised writable controls")
        }
        guard result["status"] as? String == "blocked", replay.snapshots.count == 1 else {
            throw Failure("read-only host accepted a write-capable helper")
        }
        print("PASS read-only host blocks apply even with an interactive replay helper")
        #endif
    }
}
