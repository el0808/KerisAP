import Foundation

#if KERIS_INTERACTIVE
extension NativeContract {
    static func profileRecovery() async throws {
        let change: JSONFields = ["profile": ["number": 2, "discardDraft": true]]
        for fault in ["reject", "mismatch", "disconnect"] {
            let device = try Replay(fixture: "advanced", practice: true, fault: fault)
            defer { device.stop() }
            device.open()
            _ = try await device.snapshot()
            _ = try await device.draft(["angle": 1])
            _ = try await device.draft(change)
            let response = try await device.apply(change)
            guard response["status"] as? String != "switched" else { throw Failure("false profile success") }
            let checked = try await device.snapshot(refresh: true)
            guard integer(checked["profile"]) == 1, checked["draft"] == nil, checked["draftConflict"] == nil,
                  checked["uncertain"] == nil, integer(checked["replayGeneration"]) == 1 else {
                let reason = checked["draftConflict"] ?? checked["uncertain"] ?? checked["draft"] ?? checked["status"] ?? "-"
                throw Failure("profile recovery after \(fault) returned \(reason), status \(response["status"] ?? "-")")
            }
            let again = try await device.apply(change)
            let stage = try await device.draft(["angle": 1])
            guard again["status"] as? String == "blocked", stage["status"] as? String == "draft" else {
                throw Failure("switch auto-retried or new drafts still blocked")
            }
        }
        print("PASS failed profile switches cannot become regular retry drafts, explicit review unblocks editing")
    }

    static func practice() async throws {
        let staticReplay = try Replay(fixture: "advanced")
        defer { staticReplay.stop() }
        staticReplay.open()
        let plain = try await staticReplay.snapshot()
        let rejected = try await staticReplay.draft(["debounce": 16])
        guard plain["replayGeneration"] == nil, rejected["status"] as? String != "draft" else {
            throw Failure("a static replay offered stateful controls")
        }

        let device = try Replay(fixture: "advanced", practice: true)
        defer { device.stop() }
        let sample = device.directory.appendingPathComponent("sample")
        let original = try Data(contentsOf: sample)
        device.open()
        let first = try await device.snapshot()
        guard integer(first["profile"]) == 1, integer(first["replayGeneration"]) == 1 else { throw Failure("invalid practice") }
        let invalid: [JSONFields] = [
            ["button": ["position": 1, "code": 484]], ["button": ["position": 0, "code": 484]],
            ["button": ["position": 5, "code": 1234]], ["button": ["position": 5, "code": 484, "slot": 4]],
            ["debounce": 13], ["debounce": true], ["debounce": 16, "rate": 500],
            ["profile": ["number": 2, "discardDraft": false]], ["profile": ["number": 2]],
            ["profile": ["number": 2, "discardDraft": true], "angle": 1]
        ]
        for change in invalid {
            let result = try await device.draft(change)
            guard result["status"] as? String != "draft" else { throw Failure("invalid practice accepted \(change)") }
        }

        func commit(_ change: JSONFields, _ field: String, _ status: String = "saved") async throws -> JSONFields {
            let previous = integer(device.snapshots.last?["replayGeneration"]) ?? 0
            let stage = try await device.draft(change)
            guard stage["status"] as? String == "draft" else { throw Failure("declined \(field) \(stage)") }
            let result = try await device.apply(change)
            guard result["status"] as? String == status, result["applied"] as? [String] == [field],
                  let current = result["snapshot"] as? JSONFields, integer(current["replayGeneration"]) == previous + 1,
                  current["draft"] == nil, current["persistenceWarning"] == nil else {
                throw Failure("\(field) expected \(status), saw \(result["status"] ?? "?") \(result["reason"] ?? "?")")
            }
            return current
        }
        let edited = try await commit(["button": ["position": 4, "code": 484]], "buttons.4")
        guard let keys = edited["buttons"] as? [JSONFields], integer(keys[3]["source"]) == 485,
              integer(keys[3]["code"]) == 484, integer(keys[4]["code"]) == 484 else { throw Failure("physical target changed") }
        _ = try await commit(["debounce": 16], "debounce")
        let staged = try await device.draft(["rate": 500])
        guard staged["status"] as? String == "draft" else { throw Failure("missing old draft") }
        let second = try await commit(["profile": ["number": 2, "discardDraft": true]], "profile", "switched")
        guard integer(second["profile"]) == 2, integer(second["rate"]) != 500 || integer(second["activeStage"]) != 2,
              second["light"] != nil, second["idle"] != nil, second["buttons"] != nil else { throw Failure("profile not reloaded") }
        let restored = try await commit(["profile": ["number": 1, "discardDraft": true]], "profile", "switched")
        guard integer(restored["debounce"]) == 16, integer(restored["rate"]) == 1000,
              let restoredKeys = restored["buttons"] as? [JSONFields],
              integer(restoredKeys[3]["code"]) == 484 else { throw Failure("profile settings mixed") }
        _ = try await commit(["button": ["position": 4, "code": 485]], "buttons.4")
        _ = try await commit(["debounce": 12], "debounce")
        let fresh = try await device.snapshot(refresh: true)
        guard integer(fresh["debounce"]) == 12, try Data(contentsOf: sample) == original else {
            throw Failure("fixture overwritten or replay not persisted")
        }
        print("PASS practice edits / restores five-button state, debounce and profiles in a private copy")
    }
}
#endif
