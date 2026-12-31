import Foundation

typealias JSONFields = [String: Any]

/// JS booleans and numbers both bridge to NSNumber. Never coerce one to the other.
func integer(_ value: Any?) -> Int? {
    guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
    return number as? Int
}

func boolean(_ value: Any?) -> Bool? {
    guard let number = value as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID() else { return nil }
    return number.boolValue
}

private func rgb(_ value: Any?) -> String? {
    guard let color = value as? String, color.utf8.count == 7, color.first == "#",
          color.dropFirst().allSatisfy({ $0.isASCII && $0.isHexDigit }) else { return nil }
    return color.lowercased()
}

private struct Logo: Equatable {
    let mode: String
    let brightness: Int
    let color: String?

    init?(_ raw: Any?, reading: Bool = false) {
        guard let value = raw as? JSONFields, let mode = value["mode"] as? String,
              ["static", "react", "breathing", "battery", "color-cycle", "off"].contains(mode),
              let brightness = integer(value["brightness"]), (0...100).contains(brightness) else { return nil }
        let colored = ["static", "react", "breathing"].contains(mode)
        guard reading || value.count == (colored ? 3 : 2) else { return nil }
        self.mode = mode
        self.brightness = brightness
        color = colored ? rgb(value["color"]) : nil
        if colored && color == nil { return nil }
    }

    var fields: JSONFields {
        var result: JSONFields = ["mode": mode, "brightness": brightness]
        result["color"] = color
        return result
    }
}

struct SettingsChanges: Equatable {
    private static let idleOptions = [0, 1, 2, 3, 5, 10]
    private static let lowOptions = [10, 20, 30, 40, 50]
    let rate: Int?
    let activeStage: Int?
    let dpi: [String: Int]
    let idle: Int?
    let low: Int?
    let snap: Bool?
    let angle: Int?
    private let light: Logo?
    let practice: PracticeEdit?

    init?(_ fields: JSONFields) {
        let supported = ["rate", "activeStage", "dpi", "idle", "low", "snap", "angle", "light"]
        practice = PracticeEdit(fields)
        guard practice != nil || fields.keys.allSatisfy(supported.contains) else { return nil }
        idle = integer(fields["idle"])
        low = integer(fields["low"])
        snap = boolean(fields["snap"])
        angle = integer(fields["angle"])
        light = Logo(fields["light"])
        guard fields["idle"] == nil || idle.map(Self.idleOptions.contains) == true,
              fields["light"] == nil || light != nil,
              fields["snap"] == nil || snap != nil,
              fields["angle"] == nil || angle.map((-20...20).contains) == true,
              fields["low"] == nil || low.map(Self.lowOptions.contains) == true else { return nil }
        if let raw = fields["rate"] {
            guard let value = integer(raw), [125, 250, 500, 1000].contains(value) else { return nil }
            rate = value
        } else { rate = nil }
        if let raw = fields["activeStage"] {
            guard let stage = integer(raw), (1...4).contains(stage) else { return nil }
            activeStage = stage
        } else { activeStage = nil }
        var values = [String: Int]()
        if let raw = fields["dpi"] {
            guard let slots = raw as? JSONFields, (1...4).contains(slots.count) else { return nil }
            for (slot, value) in slots {
                guard ["1", "2", "3", "4"].contains(slot), let dpi = integer(value),
                      (100...36000).contains(dpi), dpi % 50 == 0 else { return nil }
                values[slot] = dpi
            }
        }
        dpi = values
    }

    var fields: JSONFields {
        if let practice { return practice.fields }
        var values = JSONFields()
        values["rate"] = rate
        values["idle"] = idle
        values["low"] = low
        values["snap"] = snap
        values["angle"] = angle
        values["light"] = light?.fields
        values["activeStage"] = activeStage
        if !dpi.isEmpty { values["dpi"] = dpi }
        return values
    }

    var names: [String] {
        if let practice { return [practice.name] }
        let single = fields.keys.filter { $0 != "dpi" }
        return (single + dpi.keys.map { "dpi.\($0)" }).sorted()
    }

    func subset(_ names: [String]) -> SettingsChanges? {
        if let practice { return names.contains(practice.name) ? self : nil }
        var filtered = fields.filter { names.contains($0.key) }
        let remaining = dpi.filter { names.contains("dpi.\($0.key)") }
        if !remaining.isEmpty { filtered["dpi"] = remaining }
        return filtered.isEmpty ? nil : SettingsChanges(filtered)
    }

    /// A saved receipt lists actual writes, not unchanged entries that might
    /// accompany them in a client request.
    func differences(from baseline: JSONFields) -> SettingsChanges? {
        subset(names.filter { subset([$0])?.matches(baseline) != true })
    }

    func matches(_ snapshot: JSONFields) -> Bool {
        if let practice { return practice.matches(snapshot) }
        if let rate, rate != integer(snapshot["rate"]) { return false }
        if let idle, idle != integer(snapshot["idle"]) { return false }
        if let low, low != integer(snapshot["low"]) { return false }
        if let angle, angle != integer(snapshot["angle"]) { return false }
        if let snap, snap != boolean(snapshot["snap"]) { return false }
        if let light, light != Logo(snapshot["light"], reading: true) { return false }
        if let activeStage, activeStage != integer(snapshot["activeStage"]) { return false }
        for (slot, value) in dpi {
            guard let stage = Int(slot), Slot(stage, in: snapshot)?.value == value else { return false }
        }
        return true
    }

    /// Validate only the values an edit depends on. A physical stage change
    /// must not invalidate edits to a different slot or a battery refresh.
    func rejection(in snapshot: JSONFields, comparedTo previous: JSONFields? = nil, writing: Bool = false) -> String? {
        switch snapshot["status"] as? String {
        case "online": break
        case "offline": return "disconnected"
        case "ambiguous": return "ambiguous"
        case "asleep": return "disconnected"
        default: return "missingOriginal"
        }
        let original = previous ?? snapshot
        guard DeviceSnapshot.isWiredAP(snapshot),
              let id = snapshot["id"] as? String, id == original["id"] as? String,
              boolean(snapshot["replay"]) == boolean(original["replay"]) else { return "changedDevice" }
        guard let profile = integer(snapshot["profile"]), (1...5).contains(profile) else { return "missingOriginal" }
        guard profile == integer(original["profile"]) else { return "changedProfile" }
        guard let capabilities = snapshot["capabilities"] as? JSONFields,
              let editable = capabilities["editable"] as? [String],
              fields.keys.allSatisfy(editable.contains) else { return "capability" }
        let prior = original["capabilities"] as? JSONFields
        let allowed = capabilities["writable"] as? [String] ?? []
        let originallyAllowed = prior?["writable"] as? [String] ?? []
        if fields.keys.contains(where: { (writing || originallyAllowed.contains($0)) && !allowed.contains($0) }) {
            return "capability"
        }
        if let reason = practice?.rejection(in: snapshot, original: original, capabilities: capabilities) { return reason }
        if let rate {
            guard let reading = integer(snapshot["rate"]) else { return "missingOriginal" }
            guard reading == integer(original["rate"]) else { return "changedValue" }
            let options = (capabilities["rates"] as? [Any])?.compactMap(integer) ?? []
            guard options.contains(rate), options.contains(reading) else { return "capability" }
        }
        if idle != nil || low != nil {
            guard boolean(capabilities["power"]) == true else { return "capability" }
            guard let idleValue = integer(snapshot["idle"]), Self.idleOptions.contains(idleValue),
                  let lowValue = integer(snapshot["low"]), Self.lowOptions.contains(lowValue) else {
                return "missingOriginal"
            }
            for (key, prior, target) in [("powerIdle", idleValue, idle), ("powerLow", lowValue, low)] {
                guard let values = (capabilities[key] as? [Any])?.compactMap(integer),
                      values.contains(prior), values.contains(target ?? prior) else { return "capability" }
            }
            guard idleValue == integer(original["idle"]), lowValue == integer(original["low"]) else {
                return "changedValue"
            }
        }
        if angle != nil {
            guard let value = integer(snapshot["angle"]), (-20...20).contains(value) else { return "missingOriginal" }
            guard value == integer(original["angle"]) else { return "changedValue" }
        }
        if snap != nil {
            guard let value = boolean(snapshot["snap"]) else { return "missingOriginal" }
            guard value == boolean(original["snap"]) else { return "changedValue" }
        }
        if let light {
            guard let current = Logo(snapshot["light"], reading: true) else { return "missingOriginal" }
            guard current == Logo(original["light"], reading: true) else { return "changedValue" }
            guard let offered = capabilities["lightModes"] as? [String], offered.contains(light.mode),
                  offered.contains(current.mode) else { return "capability" }
            if writing && (current.mode == "off" || light.mode == "off") { return "capability" }
        }
        if writing || activeStage != nil || !dpi.isEmpty {
            guard let stage = integer(snapshot["activeStage"]), (1...4).contains(stage) else { return "missingOriginal" }
            if activeStage != nil, stage != integer(original["activeStage"]) { return "changedValue" }
        }
        for slot in dpi.keys {
            guard let stage = Int(slot), let now = Slot(stage, in: snapshot) else { return "missingOriginal" }
            if now != Slot(stage, in: original) { return "changedValue" }
        }
        return nil
    }

    private struct Slot: Equatable {
        let value: Int
        let color: String

        init?(_ stage: Int, in snapshot: JSONFields) {
            let index = stage - 1
            guard (0..<4).contains(index),
                  let values = snapshot["dpi"] as? [Any], values.count == 4,
                  let value = integer(values[index]), (100...36000).contains(value), value % 50 == 0,
                  let pairs = snapshot["dpiXY"] as? [Any], pairs.count == 4,
                  let pair = pairs[index] as? [Any], pair.count == 2,
                  integer(pair[0]) == value, integer(pair[1]) == value,
                  let colors = snapshot["dpiColors"] as? [Any], colors.count == 4,
                  let color = rgb(colors[index]) else { return nil }
            self.value = value
            self.color = color
        }
    }
}
