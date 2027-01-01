import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private(set) var statusItem: NSStatusItem?
    private var primary: SettingsWindow?
    private var exercise: SettingsWindow?
    private let helper: URL?
    private let fixture: URL?
    private let entry: URL
    private let demo: Bool
    private let monitor: DeviceMonitor?
    private let preferences: LocalPreferences?
    private let updates: AppUpdates?

    init(entry: URL, demo: Bool = false, probe: URL? = nil, replay: URL? = nil, practice: PracticeSession? = nil,
         updates: AppUpdates? = nil) {
        let replay = practice?.file ?? replay
        self.entry = entry
        self.updates = !demo && replay == nil ? updates : nil
        helper = probe
        let path = entry.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("advanced.json")
        fixture = !demo && practice == nil && probe != nil && FileManager.default.fileExists(atPath: path.path) ? path : nil
        self.demo = demo
        if demo { preferences = nil }
        else if replay != nil { preferences = .isolated() }
        else { preferences = .packaged() }
        var observeStage: DeviceMonitor.StageSubscription?
        if !demo, replay == nil, let probe {
            observeStage = { shouldRead, change in
                let stream = StageChanges(executable: probe, shouldRead: shouldRead, onChange: change)
                stream.start()
                return { stream.stop() }
            }
        }
        monitor = demo ? nil : DeviceMonitor(probe: Probe(executable: probe, replay: replay, practice: practice),
                                              observeStage: observeStage)
    }

    private func updateStatus(_ snapshot: DeviceSnapshot? = nil) {
        guard let button = statusItem?.button else { return }
        let source = monitor?.isPractice == true ? "离线体验 · " : monitor?.isReplay == true ? "回放 · " : ""
        let state = snapshot?.menuTitle ?? (demo ? "演示" : "读取中")
        let description = source + (snapshot?.toolTip ?? "KERIS AP · \(state)")
        button.title = source + state
        button.toolTip = description
        button.setAccessibilityLabel(description)
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            button.image = NSImage(systemSymbolName: "computermouse", accessibilityDescription: "KERIS AP")?
                .withSymbolConfiguration(.init(pointSize: 15, weight: .medium))
            button.imagePosition = .imageLeading
        }
        let menu = NSMenu()
        let open = menu.addItem(withTitle: "打开设置…", action: #selector(openSettings), keyEquivalent: ",")
        open.target = self
        if let monitor {
            let refresh = menu.addItem(withTitle: "刷新设备", action: #selector(refreshDevice), keyEquivalent: "r")
            refresh.target = self
            #if KERIS_INTERACTIVE
            if fixture != nil {
                let item = menu.addItem(withTitle: "打开离线体验…", action: #selector(openPractice), keyEquivalent: "")
                item.target = self
            }
            #endif
            monitor.onChange = { [weak self] snapshot in
                self?.updateStatus(snapshot)
                self?.preferences?.observe(snapshot)
            }
        }
        updates?.install(in: menu)
        menu.addItem(.separator())
        menu.addItem(withTitle: "退出 KERIS AP", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        statusItem.menu = menu
        self.statusItem = statusItem
        updateStatus()
        monitor?.start()
        if demo || CommandLine.arguments.contains("--show") { openSettings() }
    }

    @objc func refreshDevice() {
        if let exercise, exercise.isKey { exercise.refreshDevice() }
        else if let primary { primary.refreshDevice() }
        else { monitor?.refresh() }
    }

    @objc func openSettings() {
        if primary == nil {
            let window = SettingsWindow(entry: entry, monitor: monitor, preferences: preferences, updates: updates)
            window.didClose = { [weak self] in self?.primary = nil }
            primary = window
        }
        primary?.open(activate: NSApp.delegate === self)
    }

    #if KERIS_INTERACTIVE
    @objc private func openPractice() {
        guard let fixture, let helper else { return }
        if exercise == nil {
            do {
                let session = try PracticeSession(source: fixture)
                let isolated = DeviceMonitor(probe: Probe(executable: helper, replay: session.file, practice: session))
                let preferences = LocalPreferences.isolated()
                let window = SettingsWindow(entry: entry, monitor: isolated, preferences: preferences,
                                            title: "KERIS AP · 离线体验")
                window.didClose = { [weak self] in
                    isolated.stop()
                    preferences.stop()
                    self?.exercise = nil
                }
                exercise = window
            } catch {
                let alert = NSAlert()
                alert.messageText = "离线体验无法启动"
                alert.informativeText = "请检查体验样本或重新解压应用。"
                alert.runModal()
                return
            }
        }
        exercise?.open(activate: NSApp.delegate === self)
    }
    #endif

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        let deferred = monitor?.deferQuitIfApplying { sender.reply(toApplicationShouldTerminate: true) }
        return deferred == true ? .terminateLater : .terminateNow
    }

    func applicationWillTerminate(_ notification: Notification) {
        updates?.stop()
        preferences?.stop()
        monitor?.stop()
        exercise?.close()
        primary?.close()
        if let statusItem { NSStatusBar.system.removeStatusItem(statusItem) }
        statusItem = nil
    }
}
