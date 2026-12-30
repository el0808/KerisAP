import AppKit
import WebKit

private struct Failure: Error, CustomStringConvertible {
    var description: String
    init(_ text: String) { description = text }
}

/// Use the application delegate, real local bundle, WebKit bridge and packaged
/// Swift/UniFFI diagnostic. Only the HID endpoint is substituted by default.
@main
@MainActor
struct ApplicationSmoke {
    let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    let live: Bool
    let reconnect: Bool
    let stageCheck: Bool
    var artifact: URL { root.appendingPathComponent(".build/KerisAP.app/Contents").resolvingSymlinksInPath() }
    var output: URL { root.appendingPathComponent(live ? ".build/live" : ".build/replay") }
    var replay: URL { output.appendingPathComponent("device.json") }

    static func main() {
        let options = Array(CommandLine.arguments.dropFirst())
        guard options.isEmpty || options == ["--live"] || options == ["--replug"] || options == ["--stage"] else { exit(2) }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            do {
                try await ApplicationSmoke(live: !options.isEmpty, reconnect: options == ["--replug"], stageCheck: options == ["--stage"]).run()
                exit(0)
            } catch {
                fputs("FAILED: \(error)\n", stderr)
                exit(1)
            }
        }
        app.run()
    }

    private func run() async throws {
        let entry = artifact.appendingPathComponent("Resources/Web/index.html")
        let probe = artifact.appendingPathComponent("MacOS/keris-probe")
        guard FileManager.default.isExecutableFile(atPath: probe.path),
              FileManager.default.fileExists(atPath: entry.path) else { throw Failure("Build the application first") }
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        if !live { try Data(#"{"devices":[],"replies":{}}"#.utf8).write(to: replay, options: .atomic) }
        let host = AppDelegate(entry: entry, probe: probe, replay: live ? nil : replay)
        host.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        defer { host.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification)) }
        if window != nil { throw Failure("Menu-only launch opened settings") }
        host.openSettings()
        guard let web = window?.contentView as? WKWebView else { throw Failure("Missing WebView") }
        if !live {
            try await wait(web, "document.body.innerText.includes('未连接') && !document.querySelector('.choice')")
            try await load("online", web)
        }
        try await wait(web, "document.querySelectorAll('.values .digit').length === 4")
        try await wait(web, "document.body.innerText.includes('只读') && !document.body.innerText.includes('演示')")
        let percent = try await web.evaluateJavaScript("document.querySelector('.choice [data-pct]').innerText") as? String
        guard let percent, host.statusItem?.button?.title.contains(percent) == true else {
            throw Failure("Menu and sidebar battery disagree")
        }
        try await wait(web, "document.querySelectorAll('footer .actions button:disabled').length === 2")
        let source = host.statusItem?.button?.title.contains("回放") ?? false
        guard source == !live else { throw Failure("Incorrect menu source") }
        try await wait(web, "document.querySelector('aside').innerText.includes('回放') === \(!live)")
        let revision = try await web.evaluateJavaScript("window.latestRevision = 0; window.addEventListener('keris:snapshot', e => {window.latestRevision = e.detail.revision}); true")
        guard revision as? Bool == true else { throw Failure("Refresh observation failed") }
        try await click("[data-do=refresh]", web)
        try await wait(web, "window.latestRevision > 0")
        if stageCheck {
            try await checkStage(web)
            window?.close()
            return
        }
        if reconnect {
            print("READY menu + window online", percent)
            try await wait(web, "document.body.innerText.includes('未连接') && !document.querySelector('.choice')", attempts: 2200)
            guard host.statusItem?.button?.title.contains("离线") == true else { throw Failure("Stale menu after disconnect") }
            print("PASS disconnect in window and menu")
            try await wait(web, "document.querySelectorAll('.values .digit').length === 4", attempts: 1200)
            let level = try await web.evaluateJavaScript("document.querySelector('.choice [data-pct]').innerText") as? String
            guard let level, host.statusItem?.button?.title.contains(level) == true else { throw Failure("Stale menu after reconnect") }
            print("PASS reconnected automatically",level)
            window?.close()
            return
        }
        if !live {
            try await wait(web, """
              document.querySelector('.choice [data-pct]').innerText === '86%' &&
              document.querySelector('.values .active .digit').innerText === '800' &&
              document.querySelector('.seg .active .digit').innerText === '1000'
              """)
        }
        // WebKit pauses animation in occluded windows. Run with a visible
        // window and an AppKit event loop, without activating other apps.
        window?.orderFrontRegardless()
        try await wait(web, "document.visibilityState === 'visible'")
        for (tab, name) in ["performance", "buttons", "lights", "power", "firmware"].enumerated() {
            if tab > 0 { try await click("nav [data-do=tab][data-v='\(tab)']", web) }
            try await wait(web, "document.querySelector(\"nav [data-v='\(tab)']\").getAttribute('aria-pressed') === 'true'")
            try await capture(name, web)
            switch tab {
            case 1:
                for key in [4,5] {
                    try await click(".mapPick[data-v='\(key)']", web)
                    try await wait(web, "document.querySelector(\".mapPick[data-v='\(key)']\").getAttribute('aria-pressed') === 'true'")
                    try await capture("side-\(key)", web)
                }
            case 3:
                try await wait(web, "document.querySelector('output[data-pct]').innerText === document.querySelector('.choice [data-pct]').innerText")
            case 4:
                try await wait(web, "document.body.innerText.includes('接收器') && !/已是最新|1\\.02\\.04|模拟检查/.test(document.body.innerText)")
            default: break
            }
        }
        if !live {
            try await load("ambiguous", web)
            try await wait(web, "document.body.innerText.includes('多个') && !document.querySelector('.choice')")
            try await load("online", web)
            try await wait(web, "document.querySelector('.choice [data-pct]').innerText === '86%'")
        }
        window?.close()
        host.openSettings()
        guard let reopened = window?.contentView as? WKWebView, reopened !== web else { throw Failure("Reopen failed") }
        try await wait(reopened, "document.querySelectorAll('.values .digit').length === 4")
        window?.close()
        print("PASS \(live ? "live" : "replay"): menu, real UI, five pages, both side keys, battery, reopen")
    }

    /// Two user actions, two manual refreshes. No polling while the user
    /// operates the mouse, and no automatic attempt to restore a setting.
    private func checkStage(_ web: WKWebView) async throws {
        let selection = """
            Array.from(document.querySelectorAll('.values .slope')).findIndex(el => el.classList.contains('active')) + 1
        """
        func readStage() async throws -> Int {
            let index = try await web.evaluateJavaScript(selection) as? Int
            let dpi = try await web.evaluateJavaScript("document.querySelector('.values .active .digit').innerText") as? String
            guard let index, (1...4).contains(index), let dpi else { throw Failure("Missing active stage") }
            print("STAGE",index,"DPI",dpi)
            return index
        }
        let original = try await readStage()
        for step in 1...2 {
            print("READY press Enter after physical action",step)
            let confirmed = await Task.detached { readLine() != nil }.value
            guard confirmed else { throw Failure("Cancelled") }
            _ = try await web.evaluateJavaScript("window.latestRevision = 0; true")
            try await click("[data-do=refresh]", web)
            try await wait(web, "window.latestRevision > 0")
            let current = try await readStage()
            guard step == 1 ? current != original : current == original else {
                throw Failure("Unexpected stage after action")
            }
        }
        print("PASS physical stage changed and returned to baseline")
    }

    private var window: NSWindow? { NSApp.windows.first { $0.title == "KERIS AP" && $0.isVisible } }

    private func load(_ name: String, _ web: WKWebView) async throws {
        let file = root.appendingPathComponent("device/tests/fixtures/\(name).json")
        try Data(contentsOf: file).write(to: replay, options: .atomic)
        try await click("[data-do=refresh]", web)
    }

    private func click(_ selector: String, _ web: WKWebView) async throws {
        _ = try await web.evaluateJavaScript("document.querySelector(\"\(selector)\").click(); true")
    }

    private func wait(_ web: WKWebView, _ condition: String, attempts: Int = 120) async throws {
        for _ in 0..<attempts {
            if !web.isLoading, web.url != nil,
               let result = try? await web.evaluateJavaScript("Boolean(\(condition))") as? Bool, result { return }
            try await Task.sleep(nanoseconds: 75_000_000)
        }
        let visible = try? await web.evaluateJavaScript("document.body.innerText.slice(0,400)")
        throw Failure("Timeout: \(condition) · \(visible as? String ?? "empty page")")
    }

    private func capture(_ name: String, _ web: WKWebView) async throws {
        try await Task.sleep(nanoseconds: 1_250_000_000)
        try await wait(web, "document.visibilityState === 'visible'")
        let image = try await web.takeSnapshot(configuration: nil)
        guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
              let png = bitmap.representation(using: .png, properties: [:]) else { throw Failure("Snapshot failed") }
        try png.write(to: output.appendingPathComponent(name + ".png"))
        if name == "buttons" {
            try await wait(web, "document.querySelectorAll('[data-mark]:not([hidden])').length >= 3")
        }
        if name == "power" {
            try await wait(web, "getComputedStyle(document.querySelector('.racing')).opacity < 0.3")
        }
        print("PASS \(name)")
    }
}
