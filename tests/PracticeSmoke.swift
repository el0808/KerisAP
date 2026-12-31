import AppKit
import WebKit

extension ApplicationSmoke {
    /// Exercise the complete UI → AppKit → packaged helper roundtrip. Never
    /// pass a nil source or call an installed application from this harness.
    func practice() async throws {
        let entry = artifact.appendingPathComponent("Resources/Web/index.html")
        let source = artifact.appendingPathComponent("Resources/advanced.json")
        let helper = artifact.appendingPathComponent("MacOS/keris-probe")
        let original = try Data(contentsOf: source)
        let mode = try LaunchMode(["--practice"], bundledFixture: source)
        guard !live, let session = mode.practice, session.file == mode.replay, source != session.file else {
            throw Failure("No independent practice source")
        }
        let host = AppDelegate(entry: entry, probe: helper, replay: session.file, practice: session)
        host.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        defer { host.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification)) }
        host.openSettings()
        guard let view = window?.contentView as? WKWebView else { throw Failure("No practice WebView") }
        try await wait(view, "document.querySelector('aside')?.innerText.includes('离线体验') && document.querySelector('[data-picker=profile]')")
        let idle = "document.querySelector('[data-do=apply]')?.disabled && !document.querySelector('footer .status')?.innerText"
        let active = "document.querySelector('.values .active .digit')?.innerText"
        try await wait(view, "\(idle) && \(active) === '800' && !document.querySelector('[data-do=refresh]')")
        try await select("debounce", value: "16", in: view)
        try await click("[data-do=apply]", view)
        try await wait(view, "\(idle) && document.querySelector('select[data-field=debounce]').value === '16'")
        try await click("nav [data-v='1']", view)
        try await select("b4", value: "484", in: view)
        try await click("[data-do=apply]", view)
        try await wait(view, "\(idle) && document.querySelector('select[data-field=b4]').value === '484'")
        try await select("b4", value: "mac:missionControl", in: view)
        try await wait(view, "document.querySelector('dialog[open]') != null")
        try await click("dialog [value=confirm]", view)
        try await wait(view, "document.querySelector('[data-do=press]') != null")
        try await click("[data-do=press]", view)
        try await wait(view, "document.body.innerText.includes('模拟触发调度中心')")
        try await click("[data-do=restore]", view)
        try await wait(view, "document.body.innerText.includes('已恢复板载按键')")
        try await click("nav [data-v='0']", view)
        try await click("[data-do=rate][data-v='125']", view)
        for (profile, expected) in [("2","1600"),("1","800")] {
            try await select("profile", value: profile, in: view)
            try await click("dialog [value=confirm]", view)
            try await wait(view, "\(idle) && \(active) === '\(expected)' && document.querySelector('select[data-field=profile]').value === '\(profile)'")
        }
        try await wait(view, "document.querySelector('.seg .active .digit').innerText==='1000' && document.querySelector('select[data-field=debounce]').value==='16'")
        try await click("nav [data-v='2']", view)
        try await select("light", value: "breathing", in: view)
        try await click("[data-do=apply]", view)
        try await wait(view, "\(idle) && document.querySelector('select[data-field=light]').value === 'breathing'")
        try await click("nav [data-v='3']", view)
        try await select("low", value: "30", in: view)
        try await click("[data-do=apply]", view)
        try await wait(view, "\(idle) && document.querySelector('select[data-field=low]').value === '30'")
        window?.close()
        host.openSettings()
        guard let reopened = window?.contentView as? WKWebView else { throw Failure("No reopened practice window") }
        try await wait(reopened, "document.querySelector('select[data-field=debounce]')?.value === '16'")
        try await click("nav [data-v='1']", reopened)
        try await wait(reopened, "document.querySelector('select[data-field=b4]')?.value === '484'")
        window?.close()
        guard try Data(contentsOf: source) == original else { throw Failure("modified packaged fixture") }
        print("PASS app practice, debounce, binding, simulated Mac action, profiles, Logo, power, reopen and unchanged source")
    }

    private func select(_ key: String, value: String, in view: WKWebView) async throws {
        try await wait(view, "document.querySelector('[data-picker=\(key)]') != null")
        try await click("[data-picker=\(key)]", view)
        let index = try await view.evaluateJavaScript("""
            Array.from(document.querySelector('select[data-field=\(key)]').options).findIndex(o=>o.value==='\(value)')
            """) as? Int
        guard let index, index >= 0 else { throw Failure("No \(value) in \(key)") }
        try await click("[role=option][data-index='\(index)']", view)
    }
}

extension ApplicationSmoke {
    func inspectFixtures() async throws {
        guard !live else { throw Failure("fixture mode only") }
        let entry = artifact.appendingPathComponent("Resources/Web/index.html")
        let helper = artifact.appendingPathComponent("MacOS/keris-probe")
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let source = root.appendingPathComponent("device/tests/fixtures/inspect-buttons.json")
        try Data(contentsOf: source).write(to: replay, options: .atomic)
        let host = AppDelegate(entry: entry, probe: helper, replay: replay)
        host.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        defer { host.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification)) }
        host.openSettings()
        guard let view = window?.contentView as? WKWebView else { throw Failure("No observation window") }
        try await wait(view, "document.querySelectorAll('.values .digit').length===4")
        try await click("nav [data-v='1']", view)
        try await wait(view, "document.querySelectorAll('[data-maprow] .hint').length===5 && document.body.innerText.includes('未读取')")
        try await click("[data-do=inspect]", view)
        try await click("dialog [value=confirm]", view)
        try await wait(view, "document.querySelector('[data-maprow=\"4\"] .hint')?.innerText==='后退' && !document.querySelector('.keyGroup select')")
        for receiver in ["dongle","omni"] {
            try await load("inspect-" + receiver, view)
            let sourceTitle = receiver == "omni" ? "Omni" : "2.4 GHz"
            try await wait(view, "document.querySelector('h1')?.innerText.includes('\(sourceTitle)') && document.querySelector('[data-do=inspect]')?.innerText==='检测鼠标' && !document.querySelector('footer')")
            try await click("[data-do=inspect]", view)
            try await click("dialog [value=confirm]", view)
            try await wait(view, "document.body.innerText.includes('03.1A.2B') && document.querySelector('.renderSlot canvas') && !document.querySelector('footer')")
        }
        print("PASS native one-shot candidate bindings and independent dongle and Omni observations")
        guard let menu = host.statusItem?.menu, let item = menu.items.firstIndex(where: { $0.title == "打开离线体验…" }) else {
            throw Failure("missing practice menu")
        }
        menu.performActionForItem(at: item)
        guard let exercise = NSApp.windows.first(where: { $0.title == "KERIS AP · 离线体验" }),
              let child = exercise.contentView as? WKWebView else { throw Failure("missing exercise window") }
        try await wait(child, "document.querySelector('[data-picker=profile]') && document.querySelector('aside').innerText.includes('离线体验')")
        menu.performActionForItem(at: item)
        guard NSApp.windows.filter({ $0.title == exercise.title && $0.isVisible }).count == 1 else {
            throw Failure("duplicate exercise window")
        }
        try await select("debounce", value: "16", in: child)
        try await click("[data-do=apply]", child)
        try await wait(child, "document.querySelector('[data-do=apply]').disabled && document.querySelector('select[data-field=debounce]')?.value==='16'")
        exercise.close()
        try await wait(view, "document.body.innerText.includes('03.1A.2B') && !document.querySelector('footer')")
        menu.performActionForItem(at: item)
        guard let reopened = NSApp.windows.first(where: { $0.title == exercise.title && $0.isVisible }),
              let fresh = reopened.contentView as? WKWebView else { throw Failure("exercise did not reopen") }
        try await wait(fresh, "document.querySelector('select[data-field=debounce]')?.value==='12'")
        reopened.close()
        window?.close()
        print("PASS native practice menu opens once, starts fresh and keeps the original session independent")
    }
}
