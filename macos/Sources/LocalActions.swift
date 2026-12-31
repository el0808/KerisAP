import Foundation

enum LocalAction: String { case missionControl, showDesktop, screenshot }

/// Only explicit action selection may request access. A failed delivery must
/// leave the original click alone. No system target or input hook is installed.
@MainActor
protocol LocalActionTarget: AnyObject {
    func authorized(_ action: LocalAction) -> Bool
    func request(_ action: LocalAction) async
    func perform(_ action: LocalAction) -> Bool
}

@MainActor
final class LocalActions {
    struct Press: Hashable {
        let device: String
        let profile: Int
        let source: UInt16
    }
    enum Activation { case enabled, unavailable, denied }
    enum Disposition { case passThrough, handled }

    private let target: LocalActionTarget
    private var sources = [Press: ButtonReading]()
    private var bindings = [Press: LocalAction]()
    private var generation = 0
    private var stopped = false

    init(target: LocalActionTarget) { self.target = target }

    func observe(_ snapshot: DeviceSnapshot, query: Query = .snapshot) {
        guard !stopped else { return }
        let body = snapshot.body
        // A menu refresh can keep an existing route but cannot establish one.
        // Each injected press must still carry its own device, profile and source.
        if query == .battery, let previous = sources.keys.first, DeviceSnapshot.isWiredAP(body),
           boolean(body["replay"]) == true, body["id"] as? String == previous.device,
           body["profile"] == nil || integer(body["profile"]) == previous.profile,
           body["buttons"] == nil { return }
        let next = query == .snapshot ? Self.confirmedSources(body) : [:]
        if next != sources {
            generation += 1
            // Keep only actions whose complete physical identity and original
            // onboard mapping still match. An unrelated edit is not a detach.
            bindings = bindings.filter { next[$0.key] != nil && next[$0.key] == sources[$0.key] }
            sources = next
        }
    }

    // The AP's real source mapping is unverified. Never treat a selected
    // UI row or the *current* action code as an event's physical origin.
    private static func confirmedSources(_ body: JSONFields) -> [Press: ButtonReading] {
        guard DeviceSnapshot.isWiredAP(body), boolean(body["replay"]) == true,
              let device = body["id"] as? String, device.hasPrefix("usb:"), device.count > 4,
              let profile = integer(body["profile"]), (1...5).contains(profile),
              let buttons = ButtonReading.decode(body["buttons"], verified: true) else { return [:] }
        var result = [Press: ButtonReading]()
        for row in buttons {
            guard let action = row.action,
                  ["secondary", "middle", "back", "forward", "dpiCycle", "mute"].contains(action) else { continue }
            let key = Press(device: device, profile: profile, source: UInt16(row.source))
            result[key] = row
        }
        return result
    }

    func confirmedPress(at position: Int) -> Press? {
        sources.first { $0.value.position == position }?.key
    }

    var bindingsByPosition: [String: String] {
        var result = [String: String]()
        for (key, action) in bindings {
            if let button = sources[key] { result[String(button.position)] = action.rawValue }
        }
        return result
    }

    func enable(_ action: LocalAction, for button: Press) async -> Activation {
        guard sources[button] != nil, !Task.isCancelled else { return .unavailable }
        // While a replacement is pending (or if denied), use the onboard click.
        restore(button)
        let request = generation
        if !target.authorized(action) { await target.request(action) }
        guard request == generation, !Task.isCancelled else { return .unavailable }
        guard target.authorized(action) else { return .denied }
        bindings[button] = action
        return .enabled
    }

    /// Only an in-memory override exists. There is no onboard change to undo.
    func restore(_ button: Press) {
        generation += 1
        bindings.removeValue(forKey: button)
    }

    func permissionsChanged() {
        generation += 1
        bindings = bindings.filter { target.authorized($0.value) }
    }

    func stop() {
        stopped = true
        generation += 1
        sources.removeAll()
        bindings.removeAll()
    }

    func press(_ button: Press) -> Disposition {
        guard sources[button] != nil, let action = bindings[button] else { return .passThrough }
        guard target.authorized(action) else {
            permissionsChanged()
            return .passThrough
        }
        return target.perform(action) ? .handled : .passThrough
    }
}
