import Foundation

/// A single observation never becomes a settings snapshot. It cannot grant
/// edit rights, replace the menu source or reuse the wired persistence check.
enum Inspection: String, CaseIterable {
    case buttons, dongle, omni

    // The UI never supplies hardware selectors. Bind them before launch and
    // verify them again on receipt. A replacement must not even be queried.
    func expected(in baseline: JSONFields) -> JSONFields? {
        switch self {
        case .buttons:
            guard let target = SessionTarget(baseline), baseline["replayGeneration"] == nil,
                  baseline["buttons"] == nil, target.id.range(of: "^usb:[0-9a-f]{16}$", options: .regularExpression) != nil else { return nil }
            return ["v": 1, "id": target.id, "profile": target.profile, "activeStage": target.stage]
        case .dongle, .omni:
            guard let id = KerisAP.receiverID(baseline["receiverId"]), baseline["status"] as? String == "offline",
                  baseline["reason"] as? String == "receiver-only", baseline["receiver"] as? String == rawValue else { return nil }
            return ["v": 1, "receiverId": id]
        }
    }

    static func failure(_ reason: String) -> JSONFields {
        ["v": 1, "status": "error", "reason": reason]
    }

    func result(_ data: Data?, for baseline: JSONFields) -> JSONFields {
        guard let data, var reading = try? JSONSerialization.jsonObject(with: data) as? JSONFields,
              integer(reading["v"]) == 1, let state = reading["status"] as? String else {
            return Self.failure("invalid-reply")
        }
        if state != "online" { return Self.failure(reading["reason"] as? String ?? "invalid-reply") }
        guard reading["inspection"] as? String == rawValue,
              boolean(reading["replay"]) == boolean(baseline["replay"]),
              reading["model"] as? String == KerisAP.model,
              let id = reading["id"] as? String, !id.isEmpty, reading["replayGeneration"] == nil,
              let capabilities = reading["capabilities"] as? JSONFields,
              (capabilities["editable"] as? [String])?.isEmpty == true,
              (capabilities["writable"] as? [String])?.isEmpty == true else {
            return Self.failure("invalid-reply")
        }
        switch self {
        case .buttons:
            guard let initial = SessionTarget(baseline), SessionTarget(reading) == initial else {
                return Self.failure("device-changed")
            }
            guard ButtonReading.decode(reading["buttons"], verified: false) != nil else { return Self.failure("invalid-reply") }
        case .dongle, .omni:
            guard let expected = baseline["receiverId"] as? String, expected == reading["receiverId"] as? String,
                  reading["connection"] as? String == rawValue, reading["receiver"] as? String == rawValue,
                  id.hasPrefix(rawValue + ":usb:"), id.count > rawValue.count + 5 else { return Self.failure("wrong-route") }
        }
        reading["revision"] = baseline["revision"]
        return reading
    }
}

/// Never infer physical identity from a remappable action code.
struct ButtonReading: Equatable {
    let position, slot, source, code: Int
    let action: String?

    static func decode(_ raw: Any?, verified: Bool) -> [ButtonReading]? {
        guard let rows = raw as? [JSONFields], rows.count == 5 else { return nil }
        let slots = KerisAP.slots
        var positions = Set<Int>(), sources = Set<Int>()
        var buttons = [ButtonReading]()
        for row in rows {
            guard boolean(row["verified"]) == verified,
                  let position = integer(row["position"]), (1...5).contains(position),
                  let slot = integer(row["slot"]), slot == slots[position - 1],
                  let source = integer(row["source"]), (1...65535).contains(source),
                  let code = integer(row["code"]), (0...65535).contains(code),
                  row["action"] is String || row["action"] is NSNull,
                  positions.insert(position).inserted, sources.insert(source).inserted else { return nil }
            buttons.append(ButtonReading(position: position, slot: slot, source: source, code: code,
                                         action: row["action"] as? String))
        }
        return buttons.sorted { $0.position < $1.position }
    }
}
