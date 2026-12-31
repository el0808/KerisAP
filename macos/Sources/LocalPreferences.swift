import Foundation

struct PreferenceValues: Equatable {
    var login = false
    var notifications = false
}

enum LoginState: Sendable { case off, on, requiresApproval, unavailable, failed }
enum NotificationAccess: Sendable { case granted, denied, unavailable, failed }

@MainActor
protocol PreferenceSystem: AnyObject {
    /// nil inspects an existing, previously enabled registration without changing it.
    func login(_ enabled: Bool?) async -> LoginState
    func notificationAccess(request: Bool) async -> NotificationAccess
    func sendLowBattery(_ percent: Int)
    func stopNotifications()
}

/// Replay has no reference to Service Management, user defaults or the
/// notification center. Its settings live exactly as long as its app delegate.
@MainActor
private final class ReplayPreferences: PreferenceSystem {
    private var enabled = false

    func login(_ enabled: Bool?) async -> LoginState {
        if let enabled { self.enabled = enabled }
        return self.enabled ? .on : .off
    }

    func notificationAccess(request: Bool) async -> NotificationAccess { .granted }
    func sendLowBattery(_ percent: Int) {}
    func stopNotifications() {}
}

@MainActor
final class LocalPreferences {
    static func isolated() -> LocalPreferences {
        LocalPreferences(values: PreferenceValues(), system: ReplayPreferences(), save: { _ in })
    }

    private enum Request {
        case read, login(Bool), notifications(Bool)

        var isEdit: Bool {
            if case .read = self { return false }
            return true
        }

        init?(_ body: JSONFields) {
            guard integer(body["v"]) == 1, let op = body["op"] as? String else { return nil }
            if op == "preferences", body.count == 2 { self = .read; return }
            guard op == "setPreference", body.count == 4, let enabled = boolean(body["enabled"]) else { return nil }
            switch body["key"] as? String {
            case "login": self = .login(enabled)
            case "notifications": self = .notifications(enabled)
            default: return nil
            }
        }
    }

    // The system can revoke an effective permission without changing what
    // the user requested. Never save that observation via a different toggle.
    private var preferred: PreferenceValues
    private var values: PreferenceValues
    // Report approval separately from the latest operation's reason. This
    // observation belongs to the OS and must never be persisted as a choice.
    private var loginPending = false
    private var readers: [(JSONFields) -> Void] = []
    private let system: PreferenceSystem
    private let save: (PreferenceValues) -> Void
    private var requestTask: Task<Void, Never>?
    private var stopped = false
    private var deviceID: String?
    private var threshold: Int?
    private var lowReading: Int?
    private var notified = false
    private var pendingAlert: Task<Void, Never>?

    init(values: PreferenceValues, system: PreferenceSystem, save: @escaping (PreferenceValues) -> Void) {
        self.preferred = values
        self.values = values
        self.system = system
        self.save = save
    }

    func receive(_ body: JSONFields, reply: @escaping (JSONFields) -> Void) -> Bool {
        guard let request = Request(body) else { return false }
        guard !stopped else { reply(response("unavailable")); return true }
        if requestTask != nil {
            if !request.isEdit, readers.count < 8 { readers.append(reply) }
            else { reply(response("busy")) }
            return true
        }
        if case .notifications(false) = request { cancelAlert() }
        requestTask = Task {
            @MainActor func finish(_ reason: String?) {
                requestTask = nil
                let replies = [reply] + readers
                readers.removeAll()
                let result = response(reason)
                for send in replies { send(result) }
            }
            guard !stopped else { finish("unavailable"); return }
            let previous = (values, loginPending)
            let reason: String?
            switch request {
            case .read:
                let registration = preferred.login ? await login(nil) : nil
                let authorization = preferred.notifications && !stopped ? await notifications(true) : nil
                reason = authorization ?? registration
            case .login(let enabled):
                reason = !enabled && !values.login ? nil : await login(enabled)
            case .notifications(let enabled):
                reason = await notifications(enabled, request: enabled && !values.notifications)
            }
            guard !stopped else {
                (values, loginPending) = previous
                finish("unavailable")
                return
            }
            let original = preferred
            if reason == nil || reason == "requiresApproval" {
                switch request {
                case .read: break
                case .login: preferred.login = values.login
                case .notifications: preferred.notifications = values.notifications
                }
            }
            if original != preferred { save(preferred) }
            finish(reason)
        }
        return true
    }

    private func notifications(_ enabled: Bool, request: Bool = false) async -> String? {
        guard enabled else {
            if values.notifications { cancelAlert(); system.stopNotifications() }
            values.notifications = false
            return nil
        }
        switch await system.notificationAccess(request: request) {
        case .granted: values.notifications = true
        case .denied:
            values.notifications = false
            return "denied"
        case .unavailable: return "unavailable"
        case .failed: return "failed"
        }
        return nil
    }

    /// Both full snapshots and menu reads carry the device's own low threshold.
    /// A missing field never turns the red battery display boundary into a preference.
    func observe(_ snapshot: DeviceSnapshot) {
        guard !stopped else { return }
        guard DeviceSnapshot.isWiredAP(snapshot.body), let id = snapshot.body["id"] as? String else {
            cancelAlert()
            return
        }
        if deviceID != id {
            cancelAlert()
            deviceID = id
            threshold = nil
            notified = false
        }
        if let low = integer(snapshot.body["low"]), (10...50).contains(low), low % 10 == 0 {
            threshold = low
        }
        guard let threshold, let level = snapshot.battery else { cancelAlert(); return }
        if level > threshold { notified = false }
        guard level <= threshold, snapshot.charging == false, values.notifications, !notified else {
            cancelAlert()
            return
        }
        lowReading = level
        guard pendingAlert == nil else { return }
        pendingAlert = Task { [weak self, system] in
            guard !Task.isCancelled else { return }
            let permission = await system.notificationAccess(request: false)
            guard let self, !Task.isCancelled else { return }
            self.pendingAlert = nil
            guard permission == .granted, self.values.notifications, let level = self.lowReading else { return }
            self.notified = true
            system.sendLowBattery(level)
        }
    }

    private func cancelAlert() {
        pendingAlert?.cancel()
        pendingAlert = nil
        lowReading = nil
    }

    func stop() {
        guard !stopped else { return }
        stopped = true
        requestTask?.cancel()
        cancelAlert()
        if values.notifications { system.stopNotifications() }
    }

    private func login(_ enabled: Bool?) async -> String? {
        switch await system.login(enabled) {
        case .off: values.login = false
        case .on: values.login = true
        case .requiresApproval:
            values.login = true
            loginPending = true
            return "requiresApproval"
        case .unavailable: return "unavailable"
        case .failed: return "failed"
        }
        loginPending = false
        return nil
    }

    private func response(_ reason: String?) -> JSONFields {
        var fields: JSONFields = ["v": 1, "status": "preferences", "login": values.login,
                                  "notifications": values.notifications]
        fields["reason"] = reason
        if loginPending { fields["loginPending"] = true }
        return fields
    }
}
