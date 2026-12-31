import Foundation

extension NativeContract {
    static func logoWake() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        let caps: JSONFields = ["editable":["light"], "writable":["light"], "lightModes":["static","breathing","react"]]
        try replay.sample(["capabilities":caps])
        replay.open()
        _ = try await replay.snapshot()
        let draft: JSONFields = ["light":["mode":"react","brightness":65,"color":"#aa4433"]]
        let reply = try await replay.draft(draft)
        guard reply["status"] as? String == "draft" else { throw Failure("could not stage Logo change") }
        replay.monitor.handle(.sleep)
        let asleep = try await replay.snapshot()
        guard asleep["status"] as? String == "asleep" else { throw Failure("no sleeping state") }
        let newReading: JSONFields = ["mode":"breathing","brightness":40,"color":"#11ffee"]
        try replay.sample(["capabilities":caps, "light":newReading])
        replay.monitor.handle(.wake)
        let current = try await replay.snapshot(refresh:true)
        let loaded = current["light"] as? JSONFields
        guard loaded?["mode"] as? String == "breathing", loaded?["brightness"] as? Int == 40,
              loaded?["color"] as? String == "#11ffee", current["draft"] == nil,
              current["draftConflict"] != nil, !replay.calls.contains("--apply") else {
            throw Failure("wake retained an obsolete Logo draft or changed the device")
        }
        print("PASS Logo changes while asleep are reread on wake, obsolete preview cannot be sent")
    }

    /// A delayed receipt from the previous window must not hide the fact
    /// that the device may have accepted the setting before it disappeared.
    static func interruptedWarning() async throws {
        for event in [DeviceEvent.disconnect, .sleep] {
            let replay = try Replay()
            defer { replay.stop() }
            _ = try await replay.stagedRate()
            try replay.hold()
            var reply: JSONFields?
            replay.monitor.receive(["v": 1, "op": "apply", "revision": 1, "changes": ["rate": 500]]) { reply = $0 }
            try await replay.until { replay.calls.count == 2 }
            replay.monitor.handle(event)
            replay.monitor.closeWindow()
            try replay.release()
            try await replay.until { reply != nil }
            replay.monitor.handle(event == .sleep ? .wake : .connect)
            replay.open()
            let latest = try await replay.snapshot(refresh: true)
            guard latest["draft"] == nil, latest["draftConflict"] as? String == "uncertain",
                  latest["uncertain"] as? [String] == ["rate"],
                  replay.calls.filter({ $0 == "--apply" }).count == 1 else {
                throw Failure("interrupted apply lost its field warning after reopen: \(latest["draftConflict"] ?? "-")")
            }
            _ = try await replay.draft([:])
            let cleared = try await replay.snapshot()
            guard cleared["uncertain"] as? [String] == ["rate"], cleared["draft"] == nil else {
                throw Failure("discarding a draft incorrectly acknowledged a possible hardware change")
            }
            let reviewed = try await replay.snapshot(refresh: true)
            guard reviewed["uncertain"] == nil, reviewed["draftConflict"] == nil,
                  replay.calls.filter({ $0 == "--apply" }).count == 1 else {
                throw Failure("explicit refresh did not resolve previous result")
            }
        }
        print("PASS interrupted apply is visible on reconnect and reopen without retry")
    }

    static func recoverPendingFields() async throws {
        for missingReceipt in [false,true] {
            let replay = try Replay()
            defer { replay.stop() }
            let keys = ["rate","dpi","angle"]
            let caps: JSONFields = ["editable": keys, "writable": keys, "rates": [500,1000]]
            try replay.sample(["capabilities": caps])
            replay.open()
            var actual = try await replay.snapshot()
            let edits: JSONFields = ["rate":500, "dpi":["1":450], "angle":2]
            let ack = try await replay.draft(edits)
            guard ack["status"] as? String == "draft" else { throw Failure("cannot stage mixed request") }
            actual["rate"] = 500
            actual["angle"] = -1 // changed independently, unusable as a baseline
            try replay.sample(actual)
            try replay.receipt("partial",snapshot: missingReceipt ? nil : actual,applied:["rate"],pending:["dpi.1","angle"])
            _ = try await replay.apply(edits)
            let fresh = try await replay.snapshot(refresh: true)
            guard fresh["draft"] as? [String:[String:Int]] == ["dpi":["1":450]],
                  fresh["angle"] as? Int == -1, fresh["rate"] as? Int == 500,
                  replay.calls.filter({ $0 == "--apply" }).count == 1 else {
                throw Failure("safe pending slot lost when another field changed (missing receipt \(missingReceipt))")
            }
        }
        print("PASS recovery keeps only revalidated pending fields, with and without a receipt snapshot")
    }

    static func successiveSaves() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        let caps: JSONFields = ["editable":["rate","dpi"],"writable":["rate","dpi"],"rates":[500,1000]]
        try replay.sample(["capabilities":caps])
        replay.open()
        var actual = try await replay.snapshot()
        let first = ["rate":500]
        _ = try await replay.draft(first)
        actual["rate"] = 500
        try replay.receipt("saved",snapshot:actual,applied:["rate"])
        _ = try await replay.apply(first)
        let second = ["dpi":["1":450]]
        _ = try await replay.draft(second)
        actual["dpi"] = [450,800,1600,3200]
        actual["dpiXY"] = [[450,450],[800,800],[1600,1600],[3200,3200]]
        try replay.receipt("saved",snapshot:actual,applied:["dpi.1"])
        _ = try await replay.apply(second)
        replay.monitor.handle(.disconnect)
        actual["rate"] = 1000
        try replay.sample(actual)
        replay.monitor.handle(.connect)
        let fresh = try await replay.snapshot(refresh:true)
        guard fresh["persistenceWarning"] as? Bool == true, fresh["rate"] as? Int == 1000 else {
            throw Failure("later DPI save hid the reverted rate on reconnect")
        }
        print("PASS reconnected settings compared to all confirmed edits in this session")
    }
}
