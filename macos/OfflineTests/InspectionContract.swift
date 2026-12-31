import Foundation

extension NativeContract {
    static func receiverEvents() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        replay.open()
        _ = try await replay.snapshot()
        _ = try await replay.draft(["activeStage": 3])
        replay.monitor.handle(.receiversChanged)
        try await Task.sleep(for: .milliseconds(530))
        let wired = try await replay.snapshot()
        guard replay.calls == ["--snapshot"], wired["draft"] != nil, wired["draftConflict"] == nil else {
            throw Failure("a receiver interrupted a wired draft")
        }
        try replay.sample(["status": "offline", "reason": "receiver-only", "receiver": "dongle"])
        _ = try await replay.snapshot(refresh: true)
        try replay.sample(["status": "offline", "reason": "receiver-only", "receiver": "omni"])
        for _ in 0..<4 { replay.monitor.handle(.receiversChanged) }
        try await replay.until { replay.snapshots.last?["receiver"] as? String == "omni" }
        guard replay.calls == Array(repeating: "--snapshot", count: 3) else { throw Failure("receiver event storm") }
        print("PASS receiver events coalesce and do not invalidate wired edits")
    }

    #if KERIS_INTERACTIVE
    static func boundInspection() async throws {
        for route in ["buttons", "dongle", "omni"] {
            let replay = try Replay()
            defer { replay.stop() }
            let receiver = "receiver:usb:1234567890abcdef"
            let wired = "usb:1234567890abcdef"
            let expected: JSONFields
            if route == "buttons" {
                try replay.sample(["id": wired, "profile": 3, "activeStage": 4])
                expected = ["v": 1, "id": wired, "profile": 3, "activeStage": 4]
            } else {
                try replay.sample(["status": "offline", "reason": "receiver-only", "receiver": route,
                                   "receiverId": receiver])
                expected = ["v": 1, "receiverId": receiver]
            }
            replay.open()
            let baseline = try await replay.snapshot()
            let request: JSONFields = ["v": 1, "op": "inspect", "route": route,
                                       "revision": baseline["revision"] ?? 0, "confirm": true]
            let result = try await replay.message(request)
            guard result["reason"] as? String == "device-changed",
                  replay.calls == ["--snapshot", "--inspect " + route] else {
                throw Failure("inspection not bound to the confirmed \(route) before querying")
            }
            let sent = try Data(contentsOf: replay.directory.appendingPathComponent("sample.expected"))
            guard let transmitted = try JSONSerialization.jsonObject(with: sent) as? NSDictionary, transmitted.isEqual(to: expected) else {
                throw Failure("inspection sent wrong selectors")
            }
            try replay.hold()
            var replies = [JSONFields]()
            _ = replay.monitor.receive(request) { replies.append($0) }
            try await replay.until { replay.calls.count == 3 }
            let busy = try await replay.message(request)
            guard busy["reason"] as? String == "busy" else { throw Failure("overlapping inspection permitted") }
            replay.monitor.handle(route == "buttons" ? .disconnect : .receiversChanged)
            try replay.release()
            guard replies.count == 1, replies.first?["reason"] as? String == "device-changed" else {
                throw Failure("inspection not cancelled by connection change")
            }
        }
        print("PASS inspection sends the original selectors through stdin and cancels on connection change")
    }

    static func inspection() async throws {
        for route in ["buttons", "dongle", "omni"] {
            let device = try Replay(fixture: "inspect-" + route)
            defer { device.stop() }
            device.open()
            let normal = try await device.snapshot()
            guard normal["inspectionRoute"] as? String == route else { throw Failure("no offered route for \(route)") }
            let revision = integer(normal["revision"]) ?? 0
            var request: JSONFields = ["v": 1, "op": "inspect", "route": route, "revision": revision, "confirm": true]
            for malformed in [["confirm": false], ["confirm": 1], ["route": "raw"], ["payload": "x"]] as [JSONFields] {
                guard !device.monitor.receive(request.merging(malformed, uniquingKeysWith: { _, new in new }), reply: { _ in }) else {
                    throw Failure("accepted untrusted inspection \(malformed)")
                }
            }
            let reply = try await device.message(request)
            guard reply["status"] as? String == "online", reply["inspection"] as? String == route,
                  integer(reply["revision"]) == revision, boolean(reply["replay"]) == true,
                  let caps = reply["capabilities"] as? JSONFields,
                  (caps["writable"] as? [String])?.isEmpty == true,
                  (caps["editable"] as? [String])?.isEmpty == true else {
                throw Failure("inspect \(route) response \(String(describing: reply["reason"]))")
            }
            if route == "buttons" {
                guard let keys = reply["buttons"] as? [JSONFields], keys.count == 5,
                      integer(keys[3]["code"]) == 484, integer(keys[3]["source"]) == 485,
                      keys.allSatisfy({ boolean($0["verified"]) == false }) else { throw Failure("button source changed") }
            } else if normal["status"] as? String != "offline" || reply["receiver"] as? String != route {
                throw Failure("inspection changed device route")
            }
            let current = try await device.snapshot()
            guard device.snapshots.count == 1, current["inspection"] == nil, integer(current["revision"]) == revision else {
                throw Failure("inspection promoted to the active editing session")
            }
            request["revision"] = revision + 1
            let stale = try await device.message(request)
            guard stale["reason"] as? String == "staleRevision" else { throw Failure("accepted stale inspection") }
            request["revision"] = revision
            request["route"] = route == "buttons" ? "omni" : "buttons"
            let different = try await device.message(request)
            guard different["reason"] as? String == "wrong-route" else { throw Failure("read another route") }
        }
        print("PASS inspect requires confirmation, exposes only candidate bindings and does not replace the snapshot")
    }
    #endif
}
