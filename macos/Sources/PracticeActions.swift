import Foundation

/// The exercise target has no system event source, hooks or permission APIs.
/// It uses the same source resolution and lifetime as the local action service.
@MainActor
final class PracticeActions {
    private final class Simulation: LocalActionTarget {
        var granted = false
        func authorized(_ action: LocalAction) -> Bool { granted }
        func request(_ action: LocalAction) async {}
        func perform(_ action: LocalAction) -> Bool { granted }
    }

    enum Command {
        case enable(LocalAction, Bool)
        case press, restore, revoke

        init?(_ fields: JSONFields) {
            switch fields["command"] as? String {
            case "enable":
                guard fields.count == 7, let allow = boolean(fields["allow"]),
                      let name = fields["action"] as? String, let action = LocalAction(rawValue: name) else { return nil }
                self = .enable(action, allow)
            case "press" where fields.count == 5: self = .press
            case "restore" where fields.count == 5: self = .restore
            case "revoke" where fields.count == 5: self = .revoke
            default: return nil
            }
        }
    }

    private let target: Simulation
    private let manager: LocalActions
    private(set) var busy = false
    var bindings: [String: String] { manager.bindingsByPosition }

    init() {
        let simulation = Simulation()
        target = simulation
        manager = LocalActions(target: simulation)
    }

    func observe(_ reading: DeviceSnapshot, query: Query) {
        let unavailable = query == .snapshot &&
            (SessionTarget(reading.body) == nil || integer(reading.body["replayGeneration"]) == nil)
        manager.observe(unavailable ? DeviceSnapshot(.offline) : reading, query: query)
    }

    func execute(_ command: Command, position: Int) async -> String {
        guard !busy, let key = manager.confirmedPress(at: position) else { return "unavailable" }
        busy = true
        defer { busy = false }
        switch command {
        case .enable(let action, let allow):
            target.granted = allow
            if !allow { manager.permissionsChanged() }
            switch await manager.enable(action, for: key) {
            case .enabled: return "enabled"
            case .denied: return "denied"
            case .unavailable: return "unavailable"
            }
        case .press: return manager.press(key) == .handled ? "simulated" : "onboard"
        case .restore:
            manager.restore(key)
            return "restored"
        case .revoke:
            target.granted = false
            manager.permissionsChanged()
            return "revoked"
        }
    }

    func stop() {
        manager.stop()
    }
}
