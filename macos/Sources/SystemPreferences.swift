import Foundation
import ServiceManagement
import UserNotifications

extension LocalPreferences {
    /// Command-line tests and unbundled previews must never request OS access.
    static func packaged() -> LocalPreferences? {
        guard Bundle.main.bundleURL.pathExtension == "app",
              let id = Bundle.main.bundleIdentifier, id == "local.kerisap.manager.studio" else { return nil }
        let defaults = UserDefaults.standard
        return persisted(domain: defaults.persistentDomain(forName: id) ?? [:], system: MacPreferences()) {
            defaults.set($1, forKey: $0)
        }
    }

    /// Use only values persisted by this app. Never inherit command-line
    /// defaults, shared suite values or preferences owned by Squire.
    static func persisted(domain: JSONFields, system: PreferenceSystem,
                          write: @escaping (String, Bool) -> Void) -> LocalPreferences {
        let loginKey = "preferences.login"
        let notificationKey = "preferences.lowBatteryNotifications"
        var stored = PreferenceValues(login: boolean(domain[loginKey]) == true,
                                      notifications: boolean(domain[notificationKey]) == true)
        return LocalPreferences(values: stored, system: system) { next in
            if stored.login != next.login { write(loginKey, next.login) }
            if stored.notifications != next.notifications { write(notificationKey, next.notifications) }
            stored = next
        }
    }
}

@MainActor
private final class MacPreferences: NSObject, PreferenceSystem, UNUserNotificationCenterDelegate {
    private let alertID = "keris.lowBattery"
    private var center: UNUserNotificationCenter?

    func login(_ enabled: Bool?) async -> LoginState {
        await Task.detached(priority: .userInitiated) { Self.registration(enabled) }.value
    }

    private nonisolated static func registration(_ enabled: Bool?) -> LoginState {
        let service = SMAppService.mainApp
        do {
            if let enabled {
                switch service.status {
                case .notRegistered where enabled: try service.register()
                case .enabled where !enabled, .requiresApproval where !enabled: try service.unregister()
                default: break
                }
            }
        } catch {
            if service.status == .requiresApproval { return .requiresApproval }
            return .failed
        }
        switch service.status {
        case .enabled: return enabled == false ? .failed : .on
        case .notRegistered: return enabled == true ? .failed : .off
        case .requiresApproval: return .requiresApproval
        default: return .unavailable
        }
    }

    func notificationAccess(request: Bool) async -> NotificationAccess {
        let center = UNUserNotificationCenter.current()
        self.center = center
        let access: NotificationAccess? = await withCheckedContinuation { continuation in
            center.getNotificationSettings { settings in
                switch settings.authorizationStatus {
                case .authorized, .provisional: continuation.resume(returning: .granted)
                case .denied: continuation.resume(returning: .denied)
                case .notDetermined: continuation.resume(returning: nil)
                default: continuation.resume(returning: .unavailable)
                }
            }
        }
        if let access { return access }
        guard request else { return .denied }
        guard !Task.isCancelled else { return .unavailable }
        do { return try await center.requestAuthorization(options: [.alert]) ? .granted : .denied }
        catch { return .failed }
    }

    func sendLowBattery(_ percent: Int) {
        guard let center else { return }
        center.delegate = self
        let content = UNMutableNotificationContent()
        content.title = "KERIS AP 电量低"
        content.body = "鼠标剩余电量 \(percent)%，请及时充电。"
        let request = UNNotificationRequest(identifier: alertID, content: content, trigger: nil)
        center.add(request, withCompletionHandler: nil)
    }

    func stopNotifications() {
        center?.removePendingNotificationRequests(withIdentifiers: [alertID])
        center?.delegate = nil
        center = nil
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter,
                                            willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping @Sendable
                                                (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner])
    }
}
