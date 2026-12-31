import AppKit
import WebKit

/// One window owns one page and one monitor. No window or WebView exists at
/// menu-only startup. The exercise window only receives the simulation monitor.
@MainActor
final class SettingsWindow: NSObject, NSWindowDelegate {
    private var settingsWindow: NSWindow?
    private var page: SettingsPage?
    private let entry: URL
    private let title: String
    private let monitor: DeviceMonitor?
    private let preferences: LocalPreferences?
    private let updates: AppUpdates?
    var didClose: (() -> Void)?
    var isKey: Bool { settingsWindow?.isKeyWindow == true }

    init(entry: URL, monitor: DeviceMonitor?, preferences: LocalPreferences?,
         updates: AppUpdates? = nil, title: String = "KERIS AP") {
        self.entry = entry
        self.title = title
        self.monitor = monitor
        self.preferences = preferences
        self.updates = updates
    }

    func close() { settingsWindow?.close() }

    func refreshDevice() {
        if let page { page.requestRefresh() } else { monitor?.refresh() }
    }

    func open(activate: Bool) {
        let window = settingsWindow ?? makeWindow()
        settingsWindow = window
        if activate { NSApp.activate(ignoringOtherApps: true) }
        window.makeKeyAndOrderFront(nil)
        monitor?.setWindowVisible(window.occlusionState.contains(.visible))
        positionControls(window)
    }

    private func makeWindow() -> NSWindow {
        let frame = NSRect(x: 0, y: 0, width: 1120, height: 728)
        let window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                              backing: .buffered, defer: false)
        window.title = title
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 850, height: 552.5)
        window.contentAspectRatio = NSSize(width: 100, height: 65)
        let page = SettingsPage(entry: entry, monitor: monitor, preferences: preferences, updates: updates)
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

    func windowDidChangeOcclusionState(_ notification: Notification) {
        guard let window = notification.object as? NSWindow, window === settingsWindow else { return }
        monitor?.setWindowVisible(window.occlusionState.contains(.visible))
    }

    func windowWillClose(_ notification: Notification) {
        if let window = notification.object as? NSWindow, window === settingsWindow {
            monitor?.closeWindow()
            page?.close()
            page = nil
            settingsWindow = nil
            didClose?()
        }
    }
}
