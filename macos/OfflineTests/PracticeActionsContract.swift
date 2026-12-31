import Foundation

#if KERIS_INTERACTIVE
extension NativeContract {
    static func practiceActions() async throws {
        let session = try Replay(fixture: "advanced", practice: true)
        defer { session.stop() }
        session.open()
        let original = try await session.snapshot()
        let sample = session.directory.appendingPathComponent("sample")
        let originalFile = try Data(contentsOf: sample)
        var request: JSONFields = ["v": 1, "op": "practiceAction", "command": "enable", "position": 4,
                                   "revision": original["revision"] ?? 0, "action": "missionControl", "allow": true]
        let ordinary = try Replay(fixture: "advanced")
        defer { ordinary.stop() }
        ordinary.open()
        _ = try await ordinary.snapshot()
        guard !ordinary.monitor.receive(request, reply: { _ in }) else { throw Failure("Mac action outside practice") }
        for bad in [["source": 485], ["action": "quit"], ["allow": 1], ["command": "raw"]] as [JSONFields] {
            guard !session.monitor.receive(request.merging(bad, uniquingKeysWith: { _, next in next }), reply: { _ in }) else {
                throw Failure("accepted unsupported local action")
            }
        }
        let protected = try await session.message(request.merging(["position": 1], uniquingKeysWith: { _, next in next }))
        guard protected["status"] as? String == "unavailable" else { throw Failure("local action intercepted primary") }
        request["allow"] = false
        let denied = try await session.message(request)
        guard denied["status"] as? String == "denied" else { throw Failure("simulation permission denial ignored") }
        request["allow"] = true
        let enabled = try await session.message(request)
        guard enabled["status"] as? String == "enabled" else { throw Failure("not enabled on confirmed source") }
        session.monitor.closeWindow()
        session.open()
        let reloaded = try await session.snapshot()
        guard let actions = reloaded["practiceActions"] as? JSONFields, actions["4"] as? String == "missionControl" else {
            throw Failure("practice action failed to outlive the window")
        }
        let late = try await session.message(request)
        guard late["reason"] as? String == "staleRevision" else { throw Failure("late override reassigned") }
        func press(_ command: String, position: Int = 4) async throws -> String {
            let reply = try await session.message(["v": 1, "op": "practiceAction", "command": command, "position": position,
                                                   "revision": reloaded["revision"] ?? 0])
            return reply["status"] as? String ?? ""
        }
        guard try await press("press", position: 5) == "onboard",
              try await press("press") == "simulated",
              try await press("revoke") == "revoked", try await press("press") == "onboard" else {
            throw Failure("revocation, input source or simulated press invalid")
        }
        request["revision"] = reloaded["revision"]
        request["action"] = "screenshot"
        _ = try await session.message(request)
        guard try await press("restore") == "restored", try await press("press") == "onboard",
              try Data(contentsOf: sample) == originalFile else { throw Failure("restoration changed board") }
        let fresh = try await session.snapshot(refresh: true)
        guard integer(fresh["replayGeneration"]) == 1 else { throw Failure("local actions made board edits") }
        print("PASS practice actions simulate consent, event routing, restore, revocation and reopen without OS calls")
    }
}
#endif
