import AppKit
import WebKit

struct Failure: Error, CustomStringConvertible {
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
        let requested = Array(CommandLine.arguments.dropFirst())
        if requested == ["--focus-peer"] {
            // A second, disposable application owns the keyboard. It never
            // reads key events and has no reference to the hardware probe.
            let app = NSApplication.shared
            app.setActivationPolicy(.accessory)
            Task { @MainActor in
                app.activate(ignoringOtherApps: true)
                try? await Task.sleep(for: .seconds(12))
                exit(0)
            }
            app.run()
            return
        }
        let practice = requested == ["--practice"]
        let inspect = requested == ["--inspect-fixtures"]
        let options = practice || inspect || requested == ["--edits"] || requested == ["--focus"] ? [] : requested
        guard options.isEmpty || options == ["--live"] || options == ["--replug"] || options == ["--stage"] else { exit(2) }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            do {
                let smoke = ApplicationSmoke(live: !options.isEmpty, reconnect: options == ["--replug"], stageCheck: options == ["--stage"])
                if practice { try await smoke.practice() }
                else if inspect { try await smoke.inspectFixtures() }
                else { try await smoke.run() }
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
        try await wait(web, "document.body.innerText.includes('有线') && !document.body.innerText.includes('演示')")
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
        if !live && CommandLine.arguments.dropFirst().first == "--focus" {
            try await checkEditorFocus(web)
            window?.close()
            return
        }
        if !live && CommandLine.arguments.dropFirst().first == "--edits" {
            try await checkEdits(web, host:host)
            try await checkPreferences(web, host:host)
            try await checkObservations(web)
            window?.close()
            return
        }
        if stageCheck {
            window?.orderFrontRegardless()
            try await wait(web, "document.visibilityState === 'visible'")
            try await checkStage(web)
            window?.close()
            return
        }
        _ = try await web.evaluateJavaScript("window.addEventListener('keris:refresh',()=>window.didRequest=true,{once:true}); true")
        host.refreshDevice()
        try await wait(web, "window.didRequest && window.latestRevision > 0")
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
        // Keep WebKit visible during all captures, including read-only checks.
        // Only the test harness window floats and ignores physical clicks.
        window?.level = .floating
        window?.ignoresMouseEvents = true
        window?.orderFrontRegardless()
        try await wait(web, "document.visibilityState === 'visible'")
        for (tab, name) in ["performance", "buttons", "lights", "power", "firmware"].enumerated() {
            if tab > 0 { try await click("nav [data-do=tab][data-v='\(tab)']", web) }
            try await wait(web, "document.querySelector(\"nav [data-v='\(tab)']\").getAttribute('aria-pressed') === 'true'")
            try await capture(name, web)
            if !live && (tab == 3 || tab == 4) { try await checkOverview(web,tab:tab) }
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
            try await checkEdits(web, host:host)
            try await checkPreferences(web, host:host)
            try await checkObservations(web)
            try await load("ambiguous", web)
            try await wait(web, "document.body.innerText.includes('多个') && !document.querySelector('.choice')")
            try await load("online", web)
            try await wait(web, "document.querySelector('.choice [data-pct]').innerText === '86%'")
        }
        window?.close()
        host.openSettings()
        guard let reopened = window?.contentView as? WKWebView, reopened !== web else { throw Failure("Reopen failed") }
        try await wait(reopened, "document.querySelectorAll('.values .digit').length === 4")
        if !live {
            try await click("[data-do=prefs]", reopened)
            try await wait(reopened, "document.querySelector('[data-field=login]')?.checked === true && document.querySelector('[data-field=notifications]')?.checked === true")
            print("PASS local preferences survive WebView release and reopen")
        }
        window?.close()
        print("PASS \(live ? "live" : "replay"): menu, real UI, five pages, both side keys, battery, reopen")
    }

    private func checkEditorFocus(_ web: WKWebView) async throws {
        guard let window, window.canBecomeKey else { throw Failure("Settings cannot become key") }
        let peer = Process()
        peer.executableURL = URL(fileURLWithPath: CommandLine.arguments[0])
        peer.arguments = ["--focus-peer"]
        try peer.run()
        defer { if peer.isRunning { peer.terminate() } }
        for _ in 0..<80 {
            if NSWorkspace.shared.frontmostApplication?.processIdentifier == peer.processIdentifier && !NSApp.isActive { break }
            try await Task.sleep(for: .milliseconds(25))
        }
        guard !NSApp.isActive, !window.isKeyWindow,
              NSWorkspace.shared.frontmostApplication?.processIdentifier == peer.processIdentifier else {
            throw Failure("Expected peer to have focus before pencil click")
        }
        _ = try await web.evaluateJavaScript("window.latestRevision=0; true")
        try await load("online", web)
        try await wait(web, "window.latestRevision > 0")
        guard !NSApp.isActive else { throw Failure("A device refresh took focus from the peer") }
        try await click("[data-do=edit][data-v='0']", web)
        try await wait(web, "document.activeElement?.matches('.dpiTyped') === true")
        let selected = "document.activeElement.selectionStart===0 && document.activeElement.selectionEnd===3"
        try await wait(web, selected)
        for _ in 0..<40 {
            if NSApp.isActive && window.isKeyWindow { break }
            try await Task.sleep(for: .milliseconds(25))
        }
        guard NSApp.isActive, window.isKeyWindow else {
            throw Failure("400 selected but app active=\(NSApp.isActive), key window=\(window.isKeyWindow)")
        }
        try await wait(web, "document.hasFocus() && document.activeElement.matches('.dpiTyped') && " + selected)
        guard let responder = window.firstResponder as? NSView,
              responder === web || responder.isDescendant(of: web) else { throw Failure("WebView cannot receive keys") }
        // Exercise the view's actual AppKit text-input client, without
        // generating a system keystroke that could reach another application.
        guard let client = responder as? NSTextInputClient else { throw Failure("Missing native text input client") }
        client.insertText("450", replacementRange: NSRange(location: NSNotFound, length: 0))
        try await wait(web, "document.activeElement.matches('.dpiTyped') && document.activeElement.value === '450'")
        try await click("[data-do=tab][data-v='3']", web)
        try await click("[data-do=tab][data-v='0']", web)
        try await wait(web, """
            document.querySelector('[data-do=active][data-v="0"] .digit').textContent === '450' &&
            document.querySelector('[data-do=active][data-v="1"]').getAttribute('aria-pressed') === 'true'
            """)
        print("PASS native DPI input receives 450 from inactive start, keeps stage 2 across tabs")
    }

    // These tests never run against a live host. Preferences use in-memory
    // storage, and the AP, button and wireless reports come from test data.
    private func checkPreferences(_ web: WKWebView, host: AppDelegate) async throws {
        guard !live, host.statusItem?.button?.title.contains("回放") == true else {
            throw Failure("Local preference test requires isolated replay")
        }
        try await click("[data-do=prefs]",web)
        try await wait(web, "document.querySelectorAll('[data-preferences] input:enabled:not(:checked)').length === 2")
        for name in ["login", "notifications"] {
            try await click("[data-field='\(name)']",web)
            try await wait(web, "document.querySelector('[data-field=\(name)]:checked:enabled') !== null")
        }
        try await wait(web, "document.body.innerText.includes('按键防抖') && !document.querySelector('[data-do=apply]')")
        try await click("[data-do=back]",web)
        print("PASS Mac preferences isolated from mouse settings, native replay only")
    }

    private func checkObservations(_ web: WKWebView) async throws {
        guard !live else { throw Failure("Unexpected live observations test") }
        try await load("bindings",web)
        try await click("nav [data-v='1']",web)
        try await wait(web, "document.querySelector(\"[data-maprow='4']\")?.innerText.includes('后退') && document.querySelector(\"[data-maprow='5']\")?.innerText.includes('前进')")
        for (name, label) in [("receiver","2.4 GHz"),("omni","Omni")] {
            try await load(name,web)
            try await wait(web, "document.querySelector('footer')?.innerText.includes('\(label)') && document.querySelector('footer')?.innerText.includes('只读')")
            try await click("nav [data-v='4']",web)
            try await wait(web, "document.querySelector('.forms')?.innerText.includes('03.1A.2B') && document.querySelector('.forms')?.innerText.includes('未读取')")
            try await wait(web, "document.querySelector('[data-do=apply]')?.disabled === true")
        }
        try await load("unpaired", web)
        try await wait(web, "document.body.innerText.includes('未找到配对') && !document.querySelector('.choice')")
        try await load("online", web)
        try await wait(web, "document.querySelector('.values .active .digit')?.innerText==='800'")
        print("PASS full replay path for side-button identities, dedicated receiver, Omni, missing pairing, back to USB")
    }

    /// Only observe the visible selection. No JS refresh or direct device call.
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
        print("READY automatic stage, visible window")
        fflush(stdout)
        try await wait(web, "(\(selection)) === \(original % 4 + 1)", attempts: 2400)
        _ = try await readStage()
        print("PASS no manual refresh, waiting for original stage")
        fflush(stdout)
        try await wait(web, "(\(selection)) === \(original)", attempts: 2400)
        _ = try await readStage()
        print("PASS automatic physical DPI round trip")
    }

    /// All edits in this suite are restricted to a file-backed transport.
    /// The packaged application and its confirmation dialogs remain in use.
    private func checkEdits(_ web: WKWebView, host: AppDelegate) async throws {
        guard !live, host.statusItem?.button?.title.contains("回放") == true else {
            throw Failure("Edit test requires isolated replay")
        }
        try await click("nav [data-v='0']", web)
        let stage2 = "document.querySelector('.values .active .digit')?.innerText === '800'"
        let first = "document.querySelector('.values .digit')?.innerText"
        let rate = "document.querySelector('.seg .active .digit')?.innerText"
        let canApply = "!document.querySelector('[data-do=apply]').disabled"
        let status = "document.querySelector('footer .status').innerText"
        func editSlot() async throws {
            try await click("[data-do=edit][data-v='0']", web)
            try await wait(web, "document.querySelector('.dpiTyped') !== null")
            _ = try await web.evaluateJavaScript("""
              (() => {const input=document.querySelector('.dpiTyped')
              input.value='450'
              input.dispatchEvent(new Event('input', {bubbles:true}))
              input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter', bubbles:true}))
              return true})()
              """)
            try await wait(web, "\(first)==='450' && \(stage2)")
        }
        try await wait(web, "\(stage2) && document.querySelectorAll('.pencil').length===4")
        try await editSlot()
        try await click("nav [data-v='3']", web)
        let glowing = "document.querySelector('.energyGlow').getClientRects().length > 0"
        try await wait(web, glowing)
        // Inspect the same event turn, before the first transition frame.
        let leaked = try await web.evaluateJavaScript("""
            document.querySelector("nav [data-v='0']").click()
            \(glowing)
            """)
        guard leaked as? Bool == false else { throw Failure("Power glow lingered over performance") }
        print("PASS native power glow hidden on the first frame after navigation")
        try await wait(web, "\(first)==='450' && \(stage2)")
        try await click("[data-do=undo]", web)
        try await wait(web, "\(first)==='400' && \(stage2)")
        print("PASS non-active DPI edit, cross-page draft, revert")
        _ = try await web.evaluateJavaScript("window.latestRevision=0; true")
        try await load("off", web)
        try await wait(web, "window.latestRevision>0 && document.querySelector('[data-do=rate]') !== null")
        try await click("[data-do=rate][data-v='500']", web)
        try await wait(web,canApply)
        try await click("nav [data-v='2']", web)
        try await wait(web, "document.querySelector('[data-do=previewLogo]') !== null")
        let redFull = """
            document.querySelector('input[data-field=intensity]').value==='100' &&
            document.querySelector('[data-output=intensity]').innerText==='100%' &&
            document.querySelector('[data-do=hue][data-v="0"]').getAttribute('aria-pressed')==='true' &&
            document.querySelector('[data-do=apply]').disabled
            """
        try await click("[data-picker=light]", web)
        try await click("[role=option][data-index='1']", web)
        try await wait(web, redFull)
        try await click("[data-do=undoLogo]", web)
        try await wait(web, "document.querySelector('[data-field=light]').value==='off'")
        try await click("[data-do=previewLogo]", web)
        try await wait(web, redFull)
        try await click("[data-do=undoLogo]",web)
        try await click("nav [data-v='0']", web)
        try await wait(web, "\(rate)==='500' && \(canApply)")
        try await click("[data-do=undo]", web)
        try await wait(web, "\(rate)==='1000' && document.querySelector('[data-do=apply]').disabled")
        print("PASS native Logo off preview preserves other settings and never requires a write")

        // Each fixture has its own complete sequence of command/response pairs.
        for fixture in ["rate","dpi","stage","snap","angle","power","low","unconfirmed","mixed"] {
            _ = try await web.evaluateJavaScript("window.latestRevision=0; true")
            try await load(fixture, web)
            try await wait(web, "window.latestRevision>0 && \(stage2) && \(rate)==='1000'")
            switch fixture {
            case "stage":
                try await click("[data-do=active][data-v='2']", web)
            case "dpi": try await editSlot()
            case "snap": try await click("[data-field=snap]", web)
            case "angle": try await click("[data-do=angle][data-v='1']", web)
            case "power","low":
                try await click("nav [data-v='3']", web)
                let key = fixture == "low" ? "low" : "idle"
                let target = fixture == "low" ? "20" : "5"
                _ = try await web.evaluateJavaScript("""
                    (() => {const t=document.querySelector('select[data-field=\(key)]')
                     t.value='\(target)'
                     t.dispatchEvent(new Event('change',{bubbles:true}))
                     return true})()
                    """)
            default:
                try await click("[data-do=rate][data-v='500']", web)
                if fixture == "mixed" { try await editSlot() }
            }
            try await wait(web,canApply)
            _ = try await web.evaluateJavaScript("window.latestRevision = 0;true")
            try await click("[data-do=apply]", web)
            let settled = "window.latestRevision>0 && \(status)==='' && document.querySelector('[data-do=undo]').disabled && document.querySelector('[data-do=apply]').disabled"
            switch fixture {
            case "mixed":
                try await wait(web, "\(status).includes('临时') && \(first)==='450' && \(rate)==='500'")
            case "unconfirmed":
                try await wait(web, "\(status).includes('未确认') && !\(status).includes('已保存')")
            case "stage":
                try await wait(web, "\(settled) && document.querySelector('.values .active .digit')?.innerText==='1600'")
            case "dpi":
                try await wait(web, "\(settled) && \(first)==='450' && \(stage2)")
            case "snap","angle":
                let snap = fixture == "snap" ? "true" : "false"
                let angle = fixture == "snap" ? "0°" : "+1°"
                try await wait(web,"\(settled) && document.querySelector('[data-field=snap]')?.checked===\(snap) && document.querySelector('.angle output')?.innerText==='\(angle)'")
            case "power","low":
                let idle = fixture == "low" ? "3" : "5"
                let low = fixture == "low" ? "20" : "10"
                try await wait(web, "\(settled) && document.querySelector('select[data-field=idle]')?.value==='\(idle)' && document.querySelector('select[data-field=low]')?.value==='\(low)'")
                try await click("nav [data-v='0']", web)
            default:
                try await wait(web, "\(settled) && \(rate)==='500'")
            }
            try await wait(web, "document.querySelector('[data-do=apply]').disabled")
            print("PASS file-backed application", fixture)
            _ = try await web.evaluateJavaScript("document.querySelector('[data-do=undo]')?.click();true")
        }
    }

    var window: NSWindow? { NSApp.windows.first { $0.title == "KERIS AP" && $0.isVisible } }

    func load(_ name: String, _ web: WKWebView) async throws {
        guard !live else { throw Failure("A fixture must never be used in live mode") }
        let generated = output.appendingPathComponent("fixtures/\(name).json")
        let file = ["bindings","receiver","omni","unpaired","dpi","snap","angle","low","off"].contains(name) ? generated
            : root.appendingPathComponent("device/tests/fixtures/\(name).json")
        try Data(contentsOf: file).write(to: replay, options: .atomic)
        _ = try await web.evaluateJavaScript("window.dispatchEvent(new Event('keris:refresh'));true")
    }

    func click(_ selector: String, _ web: WKWebView) async throws {
        _ = try await web.evaluateJavaScript("document.querySelector(\"\(selector)\").click(); true")
    }

    func wait(_ web: WKWebView, _ condition: String, attempts: Int = 120) async throws {
        for _ in 0..<attempts {
            if !web.isLoading, web.url != nil,
               let result = try? await web.evaluateJavaScript("Boolean(\(condition))") as? Bool, result { return }
            try await Task.sleep(nanoseconds: 75_000_000)
        }
        let visible = try? await web.evaluateJavaScript("document.body.innerText.slice(0,400)")
        throw Failure("Timeout: \(condition) · \(visible as? String ?? "empty page")")
    }

    private func checkOverview(_ web: WKWebView, tab: Int) async throws {
        try await click("[data-do=fold]",web)
        try await wait(web, "document.querySelector('.energyGlow').hidden && document.querySelectorAll('.hot.shown button').length >= 3")
        try await capture("overview-\(tab)",web)
        try await click("[data-do=spot][data-v='0']",web)
        try await wait(web, "document.querySelector('.quickBox [data-do=active][aria-pressed=true]')?.innerText === '800'")
        try await wait(web, "document.querySelector('.quickBox [data-do=rate][aria-pressed=true]')?.innerText === '1000'")
        try await capture("quick-\(tab)",web)
        try await click("[data-do=dismiss]",web)
        try await click("[data-do=fold]",web)
        try await wait(web, "document.querySelector('nav [aria-pressed=true]')?.dataset.v === '\(tab)'")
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
            try await wait(web, "!document.querySelector('.racing') && !!document.querySelector('.studio .pool') && !document.querySelector('.energyGlow').hidden")
        }
        print("PASS \(name)")
    }
}
