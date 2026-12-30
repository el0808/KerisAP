import AppKit
import WebKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private(set) var statusItem: NSStatusItem?
    private var settingsWindow: NSWindow?

    private var page: SettingsPage?
    private let entry: URL
    private let demo: Bool
    private let monitor: DeviceMonitor?

    init(entry: URL, demo: Bool = false, probe: URL? = nil, replay: URL? = nil) {
        self.entry = entry
        self.demo = demo
        monitor = demo ? nil : DeviceMonitor(probe: Probe(executable: probe, replay: replay))
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        let source = monitor?.isReplay == true ? "回放 · " : ""
        statusItem.button?.title = demo ? "KERIS 演示" : source + "KERIS 读取中"
        let menu = NSMenu()
        let open = menu.addItem(withTitle: "打开设置…", action: #selector(openSettings), keyEquivalent: ",")
        open.target = self
        if let monitor {
            let refresh = menu.addItem(withTitle: "刷新设备", action: #selector(refreshDevice), keyEquivalent: "r")
            refresh.target = self
            monitor.onChange = { [weak self] snapshot in
                self?.statusItem?.button?.title = source + snapshot.menuTitle
                self?.statusItem?.button?.toolTip = source + snapshot.toolTip
            }
        }
        menu.addItem(.separator())
        menu.addItem(withTitle: "退出 KERIS AP", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        statusItem.menu = menu
        self.statusItem = statusItem
        monitor?.start()
        if demo || CommandLine.arguments.contains("--show") { openSettings() }
    }

    @objc func refreshDevice() { monitor?.refresh() }

    @objc func openSettings() {
        let window = settingsWindow ?? makeWindow()
        settingsWindow = window
        if NSApp.delegate === self { NSApp.activate(ignoringOtherApps: true) }
        window.makeKeyAndOrderFront(nil)
        positionControls(window)
    }

    private func makeWindow() -> NSWindow {
        let frame = NSRect(x: 0, y: 0, width: 1120, height: 728)
        let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                              backing: .buffered, defer: false)
        window.title = "KERIS AP"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 850, height: 552.5)
        window.contentAspectRatio = NSSize(width: 100, height: 65)
        let page = SettingsPage(entry: entry, monitor: monitor)
        monitor?.openWindow { [weak page] snapshot in page?.push(snapshot) }
        self.page = page
        window.contentView = page.web
        window.delegate = self
        window.center()
        return window
    }

    /// Match the centered .traffic slot in design.css using real AppKit controls.
    private func positionControls(_ window: NSWindow) {
        guard !window.styleMask.contains(.fullScreen),
              let middle = window.standardWindowButton(.miniaturizeButton) else { return }
        let width = window.frame.width
        let centerX = min(129, max(83, width * 0.09375)) / 2
        let top = min(60, max(46, width * 0.044)) / 2
        page?.positionHandle(rail: centerX * 2, height: top * 2)
        let frame = middle.convert(middle.bounds, to: nil)
        let dx = (centerX - frame.midX).rounded()
        let dy = (window.frame.height - top - frame.midY).rounded()
        for type in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            guard let button = window.standardWindowButton(type), let bar = button.superview else { continue }
            button.setFrameOrigin(button.frame.offsetBy(dx: dx, dy: bar.isFlipped ? -dy : dy).origin)
        }
    }

    func windowDidResize(_ notification: Notification) {
        if let window = notification.object as? NSWindow { positionControls(window) }
    }

    func windowDidBecomeKey(_ notification: Notification) {
        if let window = notification.object as? NSWindow, window === settingsWindow { monitor?.refresh() }
    }

    func windowWillClose(_ notification: Notification) {
        if let window = notification.object as? NSWindow, window === settingsWindow {
            monitor?.closeWindow()
            page?.close()
            page = nil
            settingsWindow = nil
        }
    }

    func applicationWillTerminate(_ notification: Notification) {
        monitor?.stop()
        settingsWindow?.close()
        if let statusItem { NSStatusBar.system.removeStatusItem(statusItem) }
        statusItem = nil
    }
}
