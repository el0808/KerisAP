import Foundation

extension NativeContract {
    static func reviewBoundaries() async throws {
        var errors: [String] = []
        for (name,check) in [("unsent",unsent),("review",refreshReview),("temporary",closedPartial),
                             ("power",pairedPower),("active",noActiveStage),("discard",discardTemporary),
                             ("overridden",overriddenSavedValue),("launch",failedLaunch),("reverted",saveReverted)] as [(String,@MainActor () async throws -> Void)] {
            do { try await check() }
            catch { errors.append(name + ": " + String(describing:error)) }
        }
        guard errors.isEmpty else { throw Failure(errors.joined(separator:" / ")) }
        print("PASS unsent drafts, explicit field-level review, partial receipt across windows, later physical overrides")
    }

    private static func noActiveStage() async throws {
        let r = try Replay()
        defer { r.stop() }
        let caps: JSONFields = ["editable":["rate"],"writable":["rate"],"rates":[500,1000]]
        try r.sample(["capabilities":caps, "activeStage":NSNull()])
        r.open()
        _ = try await r.snapshot()
        let ack = try await r.draft(["rate":500])
        let result = try await r.apply(["rate":500])
        guard ack["status"] as? String == "draft", result["status"] as? String == "blocked",
              result["reason"] as? String == "missingOriginal", !r.calls.contains("--apply") else {
            throw Failure("missing active stage should permit a local preview only")
        }
    }

    private static func discardTemporary() async throws {
        let r = try Replay()
        defer { r.stop() }
        let caps: JSONFields = ["editable":["rate","dpi"],"writable":["rate","dpi"],"rates":[500,1000]]
        try r.sample(["capabilities":caps])
        r.open()
        var next = try await r.snapshot()
        let edits: JSONFields = ["rate":500,"dpi":["1":450]]
        _ = try await r.draft(edits)
        next["rate"] = 500
        try r.sample(next)
        try r.receipt("partial",snapshot:next,applied:["rate"],pending:["dpi.1"])
        _ = try await r.apply(edits)
        _ = try await r.draft([:])
        r.monitor.closeWindow()
        r.open()
        let reopened = try await r.snapshot()
        let attempted = try await r.draft(["rate":1000])
        guard reopened["temporary"] as? [String] == ["rate"], reopened["draft"] == nil,
              attempted["status"] as? String == "conflict" else {
            throw Failure("discarding a draft unlocked an unreviewed temporary result")
        }
        let reviewed = try await r.snapshot(refresh:true)
        guard reviewed["draft"] == nil, reviewed["temporary"] == nil, reviewed["rate"] as? Int == 500,
              r.calls.filter({$0=="--apply"}).count == 1 else { throw Failure("discard changed the device") }
    }

    private static func pairedPower() async throws {
        let caps: JSONFields = ["editable":["idle","low"],"writable":["idle","low"],"power":true,
                                "powerIdle":[1,2,3,5,10,0],"powerLow":[10,20,30,40,50]]
        let edits = ["idle":5, "low":20]
        for (applied, pending) in [("idle","low"),("low","idle")] {
            for variant in ["observed","later","external","unknown"] {
                let r = try Replay()
                defer { r.stop() }
                try r.sample(["capabilities":caps])
                r.open()
                var next = try await r.snapshot()
                _ = try await r.draft(edits)
                next[applied] = edits[applied]
                if variant == "external" { next[applied] = applied == "idle" ? 10 : 30 }
                if variant == "unknown" { next[applied] = NSNull() }
                try r.sample(next)
                try r.receipt("partial",snapshot:variant == "later" ? nil : next,applied:[applied],pending:[pending])
                _ = try await r.apply(edits)
                let fresh = try await r.snapshot(refresh:true)
                if variant == "observed" || variant == "later" {
                    let expected = edits.filter { $0.key == pending }
                    guard fresh["draft"] as? [String:Int] == expected, fresh["draftConflict"] == nil else {
                        throw Failure("validated companion value lost its pending power edit")
                    }
                } else if fresh["draft"] != nil || fresh["draftConflict"] == nil {
                    throw Failure("unverified companion value was used to approve a retry")
                }
                guard r.calls.filter({$0=="--apply"}).count == 1 else { throw Failure("automatic retry") }
            }
        }
    }

    private static func failedLaunch() async throws {
        let r = try Replay()
        defer { r.stop() }
        _ = try await r.stagedRate()
        try FileManager.default.moveItem(at: r.directory.appendingPathComponent("probe"),
                                         to: r.directory.appendingPathComponent("moved"))
        let response = try await r.apply(["rate":500])
        guard response["status"] as? String == "failed", response["reason"] as? String == "launch",
              response["uncertain"] == nil, response["pending"] as? [String] == ["rate"],
              !r.calls.contains("--apply") else {
            throw Failure("unlaunched helper reported transmission")
        }
    }

    private static func saveReverted() async throws {
        let r = try Replay()
        defer { r.stop() }
        let original = try await r.stagedRate()
        try r.receipt("unconfirmed",snapshot:original,pending:["rate"])
        let response = try await r.apply(["rate":500])
        guard response["pending"] as? [String] == ["rate"], response["uncertain"] == nil else {
            throw Failure("readback was not preserved")
        }
        r.monitor.closeWindow()
        r.open()
        let current = try await r.snapshot()
        guard current["saveUnconfirmed"] as? Bool == true, current["uncertain"] == nil,
              current["draft"] == nil, current["rate"] as? Int == 1000 else {
            throw Failure("actual rate hidden by an uncertain or pending field")
        }
        let confirmed = try await r.snapshot(refresh:true)
        guard confirmed["saveUnconfirmed"] == nil, confirmed["uncertain"] == nil,
              confirmed["draft"] as? [String:Int] == ["rate":500], r.calls.filter({$0=="--apply"}).count == 1 else {
            throw Failure("valid pending retry was discarded or sent automatically")
        }
    }

    private static func unsent() async throws {
        let r = try Replay()
        defer { r.stop() }
        _ = try await r.stagedRate()
        r.monitor.handle(.sleep)
        r.monitor.handle(.wake)
        let body = try await r.snapshot(refresh:true)
        guard body["draftConflict"] as? String != "uncertain", body["uncertain"] == nil, body["draft"] == nil,
              !r.calls.contains("--apply") else { throw Failure("draft that never left the Mac was reported as sent") }
    }

    private static func refreshReview() async throws {
        for change: JSONFields in [["status":"error"],["rate":NSNull()],["profile":2],["id":"new-device"]] {
            let r = try Replay()
            defer { r.stop() }
            var state = try await r.stagedRate()
            state["rate"] = 500
            try r.receipt("unconfirmed",snapshot:state,applied:["rate"])
            _ = try await r.apply(["rate":500])
            var bad = state
            bad.merge(change) { _, new in new }
            try r.sample(bad)
            let failed = try await r.snapshot(refresh:true)
            if change["id"] != nil || change["profile"] != nil {
                guard failed["draftConflict"] as? String == "previousTarget", failed["uncertain"] == nil else {
                    throw Failure("risk was attributed to another device or profile")
                }
            } else {
                guard failed["uncertain"] as? [String] == ["rate"] else { throw Failure("incomplete refresh acknowledged a write") }
            }
            try r.sample(state)
            r.monitor.closeWindow()
            r.open()
            let observed = try await r.snapshot()
            guard observed["uncertain"] as? [String] == ["rate"] else { throw Failure("automatic reread acknowledged a failed refresh") }
            let reviewed = try await r.snapshot(refresh:true)
            guard reviewed["uncertain"] == nil, reviewed["draftConflict"] == nil,
                  r.calls.filter({ $0 == "--apply" }).count == 1 else { throw Failure("explicit review could not unlock the original AP") }
        }
    }

    private static func closedPartial() async throws {
        let r = try Replay()
        defer { r.stop() }
        let caps: JSONFields = ["editable":["rate","dpi"],"writable":["rate","dpi"],"rates":[500,1000]]
        try r.sample(["capabilities":caps])
        r.open()
        var latest = try await r.snapshot()
        let remaining = ["dpi":["1":450]]
        let edits: JSONFields = ["rate":500,"dpi":["1":450]]
        _ = try await r.draft(edits)
        latest["rate"] = 500
        try r.sample(latest)
        try r.receipt("partial",snapshot:latest,applied:["rate"],pending:["dpi.1"])
        try r.hold()
        var response: JSONFields?
        r.monitor.receive(["v":1,"op":"apply","revision":1,"changes":edits]) { response = $0 }
        try await r.until { r.calls.count == 2 }
        r.monitor.closeWindow()
        try r.release()
        try await r.until { response != nil }
        r.open()
        let reopened = try await r.snapshot()
        guard reopened["temporary"] as? [String] == ["rate"],
              reopened["draft"] as? [String:[String:Int]] == remaining else {
            throw Failure("temporary rate or pending DPI lost across window close")
        }
        let blocked = try await r.apply(remaining)
        guard blocked["status"] as? String == "blocked", r.calls.filter({$0=="--apply"}).count == 1 else {
            throw Failure("another submit ran before temporary result was reviewed")
        }
        let fresh = try await r.snapshot(refresh:true)
        guard fresh["temporary"] == nil, fresh["draft"] as? [String:[String:Int]] == remaining,
              fresh["draftConflict"] == nil else { throw Failure("explicit review discarded safe DPI edits") }
    }

    private static func overriddenSavedValue() async throws {
        let r = try Replay()
        defer { r.stop() }
        let caps: JSONFields = ["editable":["rate","activeStage"],"writable":["rate","activeStage"],"rates":[500,1000]]
        try r.sample(["capabilities":caps])
        r.open()
        var next = try await r.snapshot()
        let stage = ["activeStage":3]
        _ = try await r.draft(stage)
        next["activeStage"] = 3
        try r.receipt("saved",snapshot:next,applied:["activeStage"])
        _ = try await r.apply(stage)
        next["activeStage"] = 2
        try r.sample(next)
        _ = try await r.snapshot(refresh:true)
        _ = try await r.draft(["rate":500])
        next["rate"] = 500
        try r.sample(next)
        try r.receipt("saved",snapshot:next,applied:["rate"])
        _ = try await r.apply(["rate":500])
        r.monitor.handle(.disconnect)
        let reopened = try await r.snapshot(refresh:true)
        guard reopened["persistenceWarning"] == nil, r.calls.filter({ $0 == "--apply" }).count == 2 else {
            throw Failure("superseded stage is still treated as the last saved value")
        }
    }
}
