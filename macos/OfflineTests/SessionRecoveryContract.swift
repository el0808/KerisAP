import Foundation

extension NativeContract {
    static func sessionRecovery() async throws {
        try await replacementRequiresConfirmation()
        try await replacementIsBoundToOneRead()
        try await replacementCancelledByClose()
        let r = try Replay()
        defer { r.stop() }
        let target = try await interruptedRate(r)
        _ = try await r.draft([:])
        let oldReview = try await r.snapshot(refresh:true)
        guard oldReview["draftConflict"] as? String == "previousTarget",
              boolean(oldReview["canStartNewSession"]) == true else {
            throw Failure("ordinary refresh acknowledged a write on a different instance")
        }
        var changed = target
        changed["rate"] = 125
        try r.sample(changed)
        let reads = r.calls.count
        let active = try await r.message(newSession(oldReview))
        guard active["rate"] as? Int == 125, active["draft"] == nil, active["draftConflict"] == nil,
              active["revision"] as? Int != oldReview["revision"] as? Int,
              active["status"] as? String == "online", active["uncertain"] == nil,
              active["canStartNewSession"] == nil,
              r.calls.count == reads + 1, r.calls.last == "--snapshot" else {
            throw Failure("new session did not start empty on a new confirmed read")
        }
        let draft = try await r.draft(["rate":250])
        guard draft["status"] as? String == "draft", r.calls.filter({$0 == "--apply"}).count == 1 else {
            throw Failure("new target still locked or previous write replayed")
        }
        print("PASS confirmed new instance starts empty after fresh read, no carried writes")
    }

    private static func replacementRequiresConfirmation() async throws {
        let r = try Replay()
        defer { r.stop() }
        var sample = try await interruptedRate(r)
        let target = try await r.snapshot()
        let initialCalls = r.calls
        for malformed: JSONFields in [["confirm":false],["confirm":1],["confirm":NSNull()],
                                      ["revision":true],["changes":["rate":125]]] {
            let invalid = newSession(target).merging(malformed) { _, value in value }
            guard !r.monitor.receive(invalid,reply:{_ in}) else { throw Failure("bad confirmation accepted") }
        }
        _ = try await r.message(["v":1, "op":"startNewSession", "revision":1, "confirm":true])
        guard r.calls == initialCalls else { throw Failure("bad confirmation reached the helper") }
        sample["id"] = "usb:sample"
        sample["profile"] = 2
        sample["canStartNewSession"] = true
        let variants: [JSONFields] = [[:],["profile":1],["id":"usb:new","activeStage":0],
                                       ["id":"usb:new","profile":NSNull()],["status":"ambiguous"]]
        for variant in variants {
            try r.sample(sample.merging(variant) { _, value in value })
            let state = try await r.snapshot(refresh:false) // read the cached state before a push
            let count = r.calls.count
            r.monitor.refresh()
            try await r.until { integer(r.snapshots.last?["revision"]) != integer(state["revision"]) }
            let pushed = try await r.snapshot()
            let refused = try await r.message(newSession(pushed))
            guard pushed["canStartNewSession"] == nil, refused["draftConflict"] != nil,
                  r.calls.count == count + 1 else { throw Failure("invalid device offered a new session") }
        }
        print("PASS rejected stale and malformed confirmations, no bypass for original AP or bad selectors")
    }

    private static func replacementIsBoundToOneRead() async throws {
        let r = try Replay()
        defer { r.stop() }
        let target = try await interruptedRate(r)
        let variants: [JSONFields] = [["id":"usb:third"],["profile":3],["activeStage":4],["status":"ambiguous"],
                                       ["status":"error","reason":"timeout"],["activeStage":NSNull()]]
        for variant in variants {
            try r.sample(target)
            let offered = try await r.snapshot(refresh:true)
            try r.sample(target.merging(variant) { _, value in value })
            let before = r.calls.count
            let rejected = try await r.message(newSession(offered))
            guard rejected["draftConflict"] != nil, rejected["draft"] == nil,
                  r.calls.count == before + 1, r.calls.last == "--snapshot" else {
                throw Failure("invalid or switched reread cleared old result")
            }
        }
        try r.sample(target)
        let active = try await r.snapshot(refresh:true)
        let fresh = try await r.draft(["rate":250])
        guard active["draftConflict"] as? String == "previousTarget",
              fresh["status"] as? String == "conflict" else { throw Failure("late snapshot unlocked a failed request") }
        print("PASS replacement aborts on target, profile, stage, transport or partial read change")
    }

    private static func replacementCancelledByClose() async throws {
        let r = try Replay()
        defer { r.stop() }
        _ = try await interruptedRate(r)
        let offer = try await r.snapshot()
        let before = r.calls.count
        try r.hold()
        var result: JSONFields?
        r.monitor.receive(newSession(offer)) { result = $0 }
        try await r.until { r.calls.count > before }
        let busy = try await r.message(newSession(offer))
        guard busy["draftConflict"] as? String == "previousTarget", r.calls.count == before + 1 else {
            throw Failure("duplicate startNewSession authorized a second read")
        }
        r.monitor.closeWindow()
        try r.release()
        r.open()
        let after = try await r.snapshot()
        guard result?["status"] as? String == "error", after["draftConflict"] as? String == "previousTarget",
              r.calls.filter({$0 == "--apply"}).count == 1 else { throw Failure("abandoned window acknowledged new session") }
        print("PASS replacement is single-flight and cancelled by closing the requesting window")
    }

    private static func newSession(_ snapshot: JSONFields) -> JSONFields {
        ["v":1, "op":"startNewSession", "revision":integer(snapshot["revision"]) ?? -1, "confirm":true]
    }

    private static func interruptedRate(_ r: Replay) async throws -> JSONFields {
        var sample = try await r.stagedRate()
        try r.hold()
        var response: JSONFields?
        r.monitor.receive(["v":1,"op":"apply","revision":1,"changes":["rate":500]]) { response = $0 }
        try await r.until { r.calls.count == 2 }
        r.monitor.handle(.disconnect)
        r.monitor.closeWindow()
        try r.release()
        try await r.until { response != nil }
        sample["id"] = "usb:new"
        sample["rate"] = 500
        try r.sample(sample)
        r.monitor.handle(.connect)
        r.open()
        let current = try await r.snapshot()
        guard response?["status"] as? String == "unconfirmed",
              current["draftConflict"] as? String == "previousTarget" else {
            throw Failure("interrupted transfer did not retain risk on new instance")
        }
        return sample
    }
}
