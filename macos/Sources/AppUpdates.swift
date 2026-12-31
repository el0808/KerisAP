import AppKit

/// One user-initiated lookup at a time across the menu and the settings page.
/// No periodic work, executable downloads, or references to a connected device.
@MainActor
final class AppUpdates: NSObject, NSMenuItemValidation {
    typealias Lookup = @Sendable (String) async throws -> GitHubReleases.Result
    let version: String
    let build: String
    private let lookup: Lookup
    private var task: Task<Void, Never>?
    private weak var item: NSMenuItem?

    static func bundled() -> AppUpdates? {
        guard let info = Bundle.main.infoDictionary,
              let version = info["CFBundleShortVersionString"] as? String,
              let build = info["CFBundleVersion"] as? String else { return nil }
        return AppUpdates(version: version, build: build) { await GitHubReleases.latest(installed: $0) }
    }

    init(version: String, build: String, lookup: @escaping Lookup) {
        self.version = version
        self.build = build
        self.lookup = lookup
    }

    func install(in menu: NSMenu) {
        let action = menu.addItem(withTitle: "检查更新…", action: #selector(fromMenu), keyEquivalent: "")
        action.target = self
        item = action
    }

    func validateMenuItem(_ menuItem: NSMenuItem) -> Bool { task == nil }

    private func check(_ completion: @escaping @MainActor (GitHubReleases.Result) -> Void) {
        item?.title = "正在检查更新…"
        task = Task { [weak self, version, lookup] in
            let result = try? await lookup(version)
            self?.task = nil
            self?.item?.title = "检查更新…"
            completion(Task.isCancelled ? .unavailable : result ?? .unavailable)
        }
    }

    func receive(_ body: JSONFields, reply: @escaping (JSONFields) -> Void) -> Bool {
        guard body.count == 2, integer(body["v"]) == 1, body["op"] as? String == "checkForUpdates" else {
            return false
        }
        var message: JSONFields = ["v": 1, "status": "appUpdate"]
        guard task == nil else {
            message["result"] = "busy"
            reply(message)
            return true
        }
        check { result in
            switch result {
            case .available(let version):
                message["result"] = "available"
                message["version"] = version
            case .current: message["result"] = "current"
            case .missing: message["result"] = "missing"
            case .limited: message["result"] = "limited"
            case .unavailable: message["result"] = "unavailable"
            }
            reply(message)
        }
        return true
    }

    @objc private func fromMenu() {
        guard task == nil else { return }
        check { [weak self] result in
            guard !Task.isCancelled else { return }
            self?.present(result)
        }
    }

    private func present(_ result: GitHubReleases.Result) {
        let alert = NSAlert()
        let installed = "当前版本 v\(version)（构建 \(build)）"
        alert.informativeText = installed
        switch result {
        case .available(let latest):
            alert.messageText = "发现 KERIS AP v\(latest)"
            alert.informativeText = installed + "。前往 GitHub 查看更新内容和安装包。"
            alert.addButton(withTitle: "打开下载页")
            alert.addButton(withTitle: "稍后")
        case .current: alert.messageText = "KERIS AP 已是最新版本"
        case .missing: alert.messageText = "尚无公开的正式版本"
        case .limited: alert.messageText = "GitHub 请求次数已达上限，请稍后重试"
        case .unavailable: alert.messageText = "未能检查更新，请检查网络后重试"
        }
        if alert.buttons.isEmpty { alert.addButton(withTitle: "好") }
        NSApp.activate(ignoringOtherApps: true)
        if alert.runModal() == .alertFirstButtonReturn, case .available = result {
            NSWorkspace.shared.open(GitHubReleases.page)
        }
    }

    func stop() { task?.cancel() }
}
