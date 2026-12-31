import Foundation

@MainActor
private final class PreferenceFixture: PreferenceSystem {
    var values = PreferenceValues()
    var loginCalls = [Bool?]()
    var registration = LoginState.off
    var permissionCalls = [Bool]()
    var authorization = NotificationAccess.granted
    var sent = [Int]()
    var hold = false
    var suspended: CheckedContinuation<NotificationAccess, Never>?
    var stops = 0
    var dialogs = 0

    func sendLowBattery(_ percent: Int) { sent.append(percent) }
    func stopNotifications() { stops += 1 }

    func notificationAccess(request: Bool) async -> NotificationAccess {
        permissionCalls.append(request)
        if hold {
            let result = await withCheckedContinuation { suspended = $0 }
            if request && !Task.isCancelled { dialogs += 1 }
            return result
        }
        return authorization
    }

    func login(_ enabled: Bool?) async -> LoginState {
        loginCalls.append(enabled)
        if let enabled { registration = enabled ? .on : .off }
        return registration
    }

    func session() -> LocalPreferences {
        LocalPreferences(values: values, system: self) { [weak self] values in self?.values = values }
    }
}

@MainActor
private func ask(_ session: LocalPreferences, _ body: JSONFields = ["v": 1, "op": "preferences"]) async throws -> JSONFields {
    var answer: JSONFields?
    guard session.receive(body, reply: { answer = $0 }) else { throw Failure("unexpected preference rejection") }
    for _ in 0..<200 {
        if let answer { return answer }
        try await Task.sleep(for: .milliseconds(5))
    }
    throw Failure("preference request timed out")
}

private func set(_ key: String, _ value: Bool) -> JSONFields {
    ["v": 1, "op": "setPreference", "key": key, "enabled": value]
}

extension NativeContract {
    private static func readAfterReopen() async throws {
        let fake = PreferenceFixture()
        fake.hold = true
        let session = fake.session()
        defer { session.stop() }
        var first: JSONFields?
        var reopened: JSONFields?
        guard session.receive(set("notifications", true), reply: { first = $0 }) else {
            throw Failure("missing preference edit")
        }
        for _ in 0..<100 where fake.suspended == nil { try await Task.sleep(for: .milliseconds(2)) }
        guard let callback = fake.suspended,
              session.receive(["v":1, "op":"preferences"], reply: { reopened = $0 }) else {
            throw Failure("unable to reopen during permission check")
        }
        fake.hold = false
        fake.suspended = nil
        callback.resume(returning: .granted)
        for _ in 0..<100 where reopened == nil || first == nil { try await Task.sleep(for: .milliseconds(2)) }
        guard reopened?["notifications"] as? Bool == true, reopened?["reason"] == nil,
              first?["notifications"] as? Bool == true, fake.permissionCalls == [true] else {
            throw Failure("a reopened window missed the in-flight preference result")
        }
        print("PASS reopening preferences during opt-in reflects the final result once")
    }

    static func independentPersistence() async throws {
        let f = PreferenceFixture()
        for revoked in ["login","notifications"] {
            var writes: [String] = []
            let login = revoked == "login"
            let stored = ["preferences.login":login,"preferences.lowBatteryNotifications":!login]
            f.registration = .off
            f.authorization = login ? .granted : .denied
            let session = LocalPreferences.persisted(domain:stored,system:f) { key,_ in writes.append(key) }
            _ = try await ask(session)
            let other = login ? "notifications" : "login"
            _ = try await ask(session,set(other,true))
            let expected = login ? "preferences.lowBatteryNotifications" : "preferences.login"
            guard writes == [expected] else { throw Failure("one switch rewrote a system-disabled preference: " + writes.joined()) }
            session.stop()
        }
        print("PASS reading an external permission change cannot overwrite the other preference")
    }

    static func persistedPreferences() async throws {
        try await readAfterReopen()
        try await independentPersistence()
        let fake = PreferenceFixture()
        var domain: JSONFields = ["another.setting": 19, "preferences.login": "true", "preferences.lowBatteryNotifications": 1]
        func launch() -> LocalPreferences {
            LocalPreferences.persisted(domain: domain, system: fake) { key, value in domain[key] = value }
        }
        let fresh = launch()
        let first = try await ask(fresh)
        guard first["login"] as? Bool == false, first["notifications"] as? Bool == false,
              fake.permissionCalls.isEmpty, fake.loginCalls.isEmpty else {
            throw Failure("unknown preference types caused implicit opt-in")
        }
        _ = try await ask(fresh,set("login",true))
        _ = try await ask(fresh,set("notifications",true))
        fresh.stop()
        let serialized = try PropertyListSerialization.data(fromPropertyList: domain, format:.binary, options:0)
        guard let reloaded = try PropertyListSerialization.propertyList(from:serialized,options:[],format:nil) as? JSONFields
            else { throw Failure("preference domain is not a property list") }
        domain = reloaded
        let upgraded = launch()
        let afterUpgrade = try await ask(upgraded)
        guard afterUpgrade["login"] as? Bool == true, afterUpgrade["notifications"] as? Bool == true,
              fake.permissionCalls.filter({ $0 }).count == 1, fake.loginCalls.compactMap({ $0 }) == [true] else {
            throw Failure("missing upgraded preferences or repeated permission request")
        }
        _ = try await ask(upgraded,set("login",false))
        _ = try await ask(upgraded,set("notifications",false))
        upgraded.stop()
        guard boolean(domain["preferences.login"]) == false,
              boolean(domain["preferences.lowBatteryNotifications"]) == false,
              domain["another.setting"] as? Int == 19, fake.registration == .off else {
            throw Failure("preference cleanup disturbed unrelated settings")
        }
        print("PASS isolated preference domain over binary plist upgrade and opt-out before removal")
    }

    static func preferences() async throws {
        try await persistedPreferences()
        let fake = PreferenceFixture()
        let session = fake.session()
        let initial = try await ask(session)
        guard initial["status"] as? String == "preferences", initial["v"] as? Int == 1,
              initial["notifications"] as? Bool == false, initial["login"] as? Bool == false,
              fake.loginCalls.isEmpty else { throw Failure("default preferences accessed login items") }
        let malformed: [JSONFields] = [
            ["v": 1, "op": "setPreference", "key": "login", "enabled": 1],
            ["v": 1, "op": "setPreference", "key": "login", "enabled": "true"],
            ["v": 1, "op": "setPreference", "key": "login", "enabled": true, "path": "other"],
            ["v": true, "op": "preferences"], ["v": 1, "op": "preferences", "key": "notifications"],
            set("low", true), set("action", false)
        ]
        for body in malformed {
            if session.receive(body, reply: { _ in }) { throw Failure("accepted malformed preference request") }
        }
        let enabled = try await ask(session, set("login", true))
        guard enabled["login"] as? Bool == true, enabled["notifications"] as? Bool == false,
              fake.loginCalls == [true] else { throw Failure("login edit affected another preference") }
        let reopened = fake.session()
        let restored = try await ask(reopened)
        guard restored["login"] as? Bool == true, fake.loginCalls == [true, nil] else {
            throw Failure("login preference did not survive a new session")
        }
        let disabled = try await ask(reopened, set("login", false))
        guard disabled["login"] as? Bool == false, fake.loginCalls == [true, nil, false] else {
            throw Failure("login item did not disable")
        }
        print("PASS preference whitelist, default isolation and independent login persistence")
        try await notificationPreference()
        try await lowBatteryAlerts()
        try await preferencesWhileStopping()
        try await replayIsolation()
        try await systemBoundaries()
        try await pendingLogin()
    }

    private static func pendingLogin() async throws {
        let fake = PreferenceFixture()
        fake.values.login = true
        fake.registration = .requiresApproval
        let session = fake.session()
        _ = try await ask(session)
        let switched = try await ask(session, set("notifications", true))
        guard switched["loginPending"] as? Bool == true, switched["login"] as? Bool == true,
              switched["notifications"] as? Bool == true, switched["reason"] == nil,
              fake.loginCalls == [nil] else { throw Failure("notification change hid pending login approval") }
        session.stop()
        fake.authorization = .denied
        let reopened = fake.session()
        defer { reopened.stop() }
        let both = try await ask(reopened)
        guard both["reason"] as? String == "denied", both["notifications"] as? Bool == false,
              both["loginPending"] as? Bool == true, both["login"] as? Bool == true else {
            throw Failure("notification denial masked pending login after reopening")
        }
        let cancelled = try await ask(reopened, set("login", false))
        guard cancelled["login"] as? Bool == false, cancelled["loginPending"] == nil,
              fake.loginCalls == [nil, nil, false], fake.permissionCalls == [true, false],
              !fake.values.login, fake.values.notifications else { throw Failure("pending login could not be cancelled independently") }
        print("PASS notification changes and denial retain pending login approval until cancelled")
    }

    private static func systemBoundaries() async throws {
        guard LocalPreferences.packaged() == nil else {
            throw Failure("unbundled test process was given system settings access")
        }
        let fake = PreferenceFixture()
        fake.values.login = true
        fake.registration = .requiresApproval
        let session = fake.session()
        let pending = try await ask(session)
        guard pending["reason"] as? String == "requiresApproval", pending["login"] as? Bool == true,
              fake.loginCalls == [nil], fake.permissionCalls.isEmpty else { throw Failure("login approval lost") }
        fake.registration = .unavailable
        let failure = try await ask(session)
        guard failure["reason"] as? String == "unavailable", fake.values.login else {
            throw Failure("unavailable service silently changed login preference")
        }
        fake.registration = .on
        let approved = try await ask(session)
        guard approved["loginPending"] == nil, approved["reason"] == nil, approved["login"] as? Bool == true else {
            throw Failure("system approval left a stale pending login warning")
        }
        session.stop()
        print("PASS unbundled process isolation and pending login approval")
    }

    private static func replayIsolation() async throws {
        let first = LocalPreferences.isolated()
        _ = try await ask(first, set("login", true))
        _ = try await ask(first, set("notifications", true))
        let reopened = try await ask(first)
        let other = LocalPreferences.isolated()
        let next = try await ask(other)
        guard reopened["login"] as? Bool == true, reopened["notifications"] as? Bool == true,
              next["login"] as? Bool == false, next["notifications"] as? Bool == false else {
            throw Failure("replay lost same-instance edits or reused another session's state")
        }
        first.stop()
        other.stop()
        print("PASS in-memory replay preferences survive a window and never cross app instances")
    }

    private static func preferencesWhileStopping() async throws {
        let fake = PreferenceFixture()
        fake.hold = true
        let session = fake.session()
        var reply: JSONFields?
        guard session.receive(set("notifications", true), reply: { reply = $0 }) else {
            throw Failure("expected notification request")
        }
        let pending = try await ask(session, set("login", true))
        guard pending["reason"] as? String == "busy", fake.loginCalls.isEmpty else {
            throw Failure("concurrent preference update was not isolated")
        }
        for _ in 0..<100 where fake.suspended == nil { try await Task.sleep(for: .milliseconds(2)) }
        session.stop()
        fake.suspended?.resume(returning: .granted)
        fake.suspended = nil
        for _ in 0..<100 where reply == nil { try await Task.sleep(for: .milliseconds(2)) }
        guard reply?["reason"] as? String == "unavailable", fake.values.notifications == false, fake.dialogs == 0 else {
            throw Failure("pending permission dialog continued after shutdown")
        }
        fake.values.notifications = true
        let active = fake.session()
        let data = Data(#"{"v":1,"status":"online","model":"keris-wireless-aimpoint","connection":"wired","id":"ap","low":10,"battery":5,"charging":false}"#.utf8)
        active.observe(DeviceSnapshot(data: data))
        for _ in 0..<100 where fake.suspended == nil { try await Task.sleep(for: .milliseconds(2)) }
        guard let delayed = fake.suspended else { throw Failure("permission check missing on relaunch") }
        active.stop()
        delayed.resume(returning: .granted)
        fake.suspended = nil
        active.observe(DeviceSnapshot(data: data))
        try await Task.sleep(for: .milliseconds(10))
        guard fake.sent.isEmpty, fake.suspended == nil, fake.stops == 1 else {
            throw Failure("late low-battery notification after quit")
        }
        print("PASS busy changes and late notification or authorization after termination")
    }

    private static func lowBatteryAlerts() async throws {
        let fake = PreferenceFixture()
        let session = fake.session()
        func observe(_ battery: Int?, low: Int? = nil, charging: Bool = false, device: String = "ap") throws {
            var body: JSONFields = ["v": 1, "status": "online", "connection": "wired",
                                    "id": device, "charging": charging, "model": "keris-wireless-aimpoint"]
            body["battery"] = battery
            body["low"] = low
            session.observe(DeviceSnapshot(data: try JSONSerialization.data(withJSONObject: body)))
        }
        func sent(_ expected: [Int]) async throws {
            for _ in 0..<100 {
                if fake.sent.count >= expected.count { break }
                try await Task.sleep(for: .milliseconds(2))
            }
            guard fake.sent == expected else {
                throw Failure("expected low battery alerts \(expected), observed \(fake.sent)")
            }
        }
        try observe(1)
        guard fake.permissionCalls.isEmpty else { throw Failure("disabled alert inspected system permission") }
        _ = try await ask(session, set("notifications", true))
        try observe(9)
        try await Task.sleep(for: .milliseconds(10))
        guard fake.sent.isEmpty, fake.permissionCalls == [true] else { throw Failure("unknown threshold inferred") }
        try observe(19, low: 10)
        try observe(9, charging: true)
        try await Task.sleep(for: .milliseconds(10))
        try await sent([])
        try observe(10)
        try await sent([10])
        try observe(8)
        try observe(nil)
        session.observe(DeviceSnapshot(.offline))
        try observe(1)
        try observe(11)
        try observe(0)
        try await sent([10, 0])
        try observe(1, device: "second")
        try observe(30, low: 30, device: "second")
        try await sent([10, 0, 30])
        _ = try await ask(session, set("notifications", false))
        try observe(80)
        try observe(10, low: 20)
        try await Task.sleep(for: .milliseconds(10))
        try await sent([10, 0, 30])
        guard fake.permissionCalls == [true, false, false, false] else {
            throw Failure("unexpected authorization requests for low battery observations")
        }
        print("PASS actual device threshold, same-device fallback, charging, sustained low and recovery")
    }

    private static func notificationPreference() async throws {
        let fake = PreferenceFixture()
        fake.authorization = .denied
        let session = fake.session()
        _ = try await ask(session)
        _ = try await ask(session, set("notifications", false))
        guard fake.permissionCalls.isEmpty else { throw Failure("permission inspected before opt-in") }
        let denied = try await ask(session, set("notifications", true))
        guard denied["reason"] as? String == "denied", denied["notifications"] as? Bool == false,
              fake.permissionCalls == [true], fake.loginCalls.isEmpty else { throw Failure("notification denial lost") }
        fake.authorization = .granted
        _ = try await ask(session, set("notifications", true))
        let reloaded = fake.session()
        let restored = try await ask(reloaded)
        guard restored["notifications"] as? Bool == true, fake.permissionCalls == [true, true, false],
              fake.loginCalls.isEmpty else { throw Failure("notification preference or permission behavior changed") }
        let login = try await ask(reloaded, set("login", true))
        guard login["notifications"] as? Bool == true, fake.permissionCalls.count == 3 else {
            throw Failure("login operation queried notification authorization")
        }
        let disabled = try await ask(reloaded, set("notifications", false))
        guard disabled["login"] as? Bool == true, disabled["notifications"] as? Bool == false,
              fake.values.notifications == false, fake.loginCalls == [true] else {
            throw Failure("notification operation changed login registration")
        }
        print("PASS opt-in only, notification denial and independent local state")
    }
}
