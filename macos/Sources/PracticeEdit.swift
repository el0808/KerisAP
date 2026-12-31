import Foundation

/// These operations use the same draft and receipt checks as ordinary edits,
/// but each is a separate transaction on an explicitly mutable replay.
enum PracticeEdit: Equatable {
    case button(position: Int, code: Int)
    case debounce(Int)
    case profile(Int)

    static let keys: Set<String> = ["button", "debounce", "profile"]

    init?(_ fields: JSONFields) {
        guard fields.count == 1 else { return nil }
        if let button = fields["button"] as? JSONFields, button.count == 2,
           let position = integer(button["position"]), (1...5).contains(position),
           let code = integer(button["code"]), (0...65535).contains(code) {
            self = .button(position: position, code: code)
        } else if let value = integer(fields["debounce"]), (12...32).contains(value) {
            self = .debounce(value)
        } else if let profile = fields["profile"] as? JSONFields, profile.count == 2,
                  boolean(profile["discardDraft"]) == true,
                  let number = integer(profile["number"]), (1...5).contains(number) {
            self = .profile(number)
        } else { return nil }
    }

    var fields: JSONFields {
        switch self {
        case .button(let position, let code): ["button": ["position": position, "code": code]]
        case .debounce(let value): ["debounce": value]
        case .profile(let number): ["profile": ["number": number, "discardDraft": true]]
        }
    }

    var name: String {
        switch self {
        case .button(let position, _): "buttons.\(position)"
        case .debounce: "debounce"
        case .profile: "profile"
        }
    }

    var targetProfile: Int? {
        if case .profile(let number) = self { return number }
        return nil
    }

    func matches(_ reading: JSONFields) -> Bool {
        switch self {
        case .button(let position, let code):
            return ButtonReading.decode(reading["buttons"], verified: true)?[position - 1].code == code
        case .debounce(let value): return integer(reading["debounce"]) == value
        case .profile(let number): return integer(reading["profile"]) == number
        }
    }

    func rejection(in current: JSONFields, original: JSONFields, capabilities: JSONFields) -> String? {
        guard boolean(current["replay"]) == true, let generation = integer(current["replayGeneration"]),
              generation > 0 else { return "capability" }
        guard generation == integer(original["replayGeneration"]) else { return "changedValue" }
        switch self {
        case .debounce(let value):
            guard let sensor = capabilities["sensor"] as? JSONFields, sensor["debounce"] as? String == "verified",
                  let values = (sensor["debounceValues"] as? [Any])?.compactMap(integer),
                  let observed = integer(current["debounce"]), values.contains(observed),
                  values.contains(value) else { return "capability" }
            guard observed == integer(original["debounce"]) else { return "changedValue" }
        case .profile(let target):
            guard let offered = (capabilities["profiles"] as? [Any])?.compactMap(integer),
                  let number = integer(current["profile"]), offered.contains(number), offered.contains(target),
                  Self.hasProfileReadback(current) else { return "capability" }
        case .button(let position, let code):
            guard let buttons = ButtonReading.decode(current["buttons"], verified: true),
                  let actions = capabilities["buttonActions"] as? JSONFields,
                  let primary = integer(actions["primary"]), let action = buttons[position - 1].action,
                  integer(actions[action]) == buttons[position - 1].code,
                  actions.values.compactMap(integer).contains(code),
                  code == primary || buttons.contains(where: { $0.position != position && $0.code == primary })
            else { return "capability" }
            guard buttons == ButtonReading.decode(original["buttons"], verified: true) else { return "changedValue" }
        }
        return nil
    }

    static func hasProfileReadback(_ reading: JSONFields) -> Bool {
        guard SessionTarget(reading) != nil, ButtonReading.decode(reading["buttons"], verified: true) != nil,
              reading["light"] is JSONFields, integer(reading["idle"]) != nil, integer(reading["low"]) != nil,
              integer(reading["rate"]) != nil, integer(reading["angle"]) != nil, boolean(reading["snap"]) != nil,
              (reading["dpiColors"] as? [String])?.count == 4, (reading["dpiXY"] as? [[Int]])?.count == 4,
              (reading["dpi"] as? [Int])?.count == 4 else { return false }
        return true
    }

    func preservesOtherButtons(from baseline: JSONFields, in reading: JSONFields) -> Bool {
        guard case .button(let position, _) = self else { return true }
        guard let prior = ButtonReading.decode(baseline["buttons"], verified: true),
              let now = ButtonReading.decode(reading["buttons"], verified: true) else { return false }
        return zip(prior, now).allSatisfy { original, current in
            current.position == position ? current.source == original.source : current == original
        }
    }
}
