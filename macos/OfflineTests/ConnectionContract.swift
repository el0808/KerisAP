import Foundation

extension NativeContract {
    static func receiverIsolation() async throws {
        let replay = try Replay()
        defer { replay.stop() }
        replay.open()
        try replay.sample(["receiver":"dongle"])
        let mixed = try await replay.snapshot()
        guard mixed["status"] as? String == "error" else { throw Failure("receiver claimed a writable USB identity") }
        for delta: JSONFields in [["model":"not-an-ap"], ["id":"omni:mislabelled"], ["id":"dongle:mislabelled"]] {
            try replay.sample(delta)
            let wrong = try await replay.snapshot(refresh:true)
            guard wrong["status"] as? String == "error" else { throw Failure("inconsistent wired identity was displayed") }
        }
        let capabilities: JSONFields = ["editable":["rate"], "writable":["rate"], "rates":[500,1000]]
        for path in ["dongle", "omni"] {
            let sample: JSONFields = ["v":1, "connection":path, "id":path+":example", "replay":true,
                                      "status":"online", "model":"keris-wireless-aimpoint", "battery":86,
                                      "receiverFirmware":"3.4.5", "capabilities":capabilities]
            let untrusted = DeviceSnapshot(data: try JSONSerialization.data(withJSONObject: sample))
            guard untrusted.status == .error else { throw Failure("wireless impersonated a live AP") }
            try replay.sample(sample)
            let reading = try await replay.snapshot(refresh:true)
            let caps = reading["capabilities"] as? JSONFields
            guard reading["connection"] as? String == path, reading["status"] as? String == "online",
                  reading["replay"] as? Bool == true, reading["firmware"] is NSNull,
                  reading["receiverFirmware"] as? String == "3.4.5",
                  (caps?["editable"] as? [String] ?? []).isEmpty,
                  (caps?["writable"] as? [String] ?? []).isEmpty else {
                throw Failure("missing or editable receiver replay: "+path)
            }
            let draft = try await replay.draft(["rate":500])
            let result = try await replay.apply(["rate":500])
            guard draft["status"] as? String != "draft", result["status"] as? String != "saved",
                  !replay.calls.contains("--apply") else { throw Failure("wireless replay became writable") }
            try replay.sample(["status":"offline","reason":"receiver-only","receiver":path])
            let offline = try await replay.snapshot(refresh:true)
            guard offline["receiver"] as? String == path, offline["battery"] == nil, offline["id"] == nil else {
                throw Failure("receiver-only retained a mouse")
            }
            try replay.sample(["connection":path,"id":"usb:other","replay":true])
            let ambiguous = try await replay.snapshot(refresh:true)
            guard ambiguous["status"] as? String == "error" else { throw Failure("accepted mismatched transport") }
        }
        print("PASS receiver-only identity, isolated read-only wireless replay, version provenance, no USB fallback")
    }
}
