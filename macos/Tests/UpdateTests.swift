import AppKit
import WebKit

@MainActor
private final class PendingUpdate {
    var started = false
    var cancelled = false

    func run() async throws -> GitHubReleases.Result {
        started = true
        defer { cancelled = Task.isCancelled }
        try await Task.sleep(for: .seconds(30))
        return .current
    }
}

extension WindowTests {
    private static func checkMenuCancellation(page: URL) async {
        let pending = PendingUpdate()
        let updates = AppUpdates(version: "0.3.2", build: "8") { _ in try await pending.run() }
        let app = AppDelegate(entry: page, updates: updates)
        app.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        guard let menu = app.statusItem?.menu, let index = menu.items.firstIndex(where: { $0.title == "检查更新…" })
            else { fail("Missing menu update action") }
        check(!pending.started, "Menu startup must not query GitHub")
        menu.performActionForItem(at: index)
        for _ in 0..<100 where !pending.started { try? await Task.sleep(for: .milliseconds(10)) }
        check(pending.started && menu.items[index].title == "正在检查更新…", "Menu did not trigger a query")
        check(settingsWindow() == nil, "Checking for updates must not require opening device settings")
        app.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification))
        for _ in 0..<100 where !pending.cancelled { try? await Task.sleep(for: .milliseconds(10)) }
        check(pending.cancelled, "Quitting must cancel an outstanding lookup")
        print("PASS manual menu update without a window, cancelled on termination")
    }

    static func checkUpdates(page: URL) async {
        let updates = AppUpdates(version: "0.3.2", build: "8") { _ in
            try await Task.sleep(for: .milliseconds(100))
            return .available("0.4.0")
        }
        await checkMenuCancellation(page: page)
        let preferences = LocalPreferences.isolated()
        let monitor = DeviceMonitor(probe: Probe(executable: nil, replay: nil))
        let window = SettingsWindow(entry: page, monitor: monitor, preferences: preferences, updates: updates)
        window.open(activate: false)
        defer {
            window.close()
            monitor.stop()
            preferences.stop()
        }
        guard let web = settingsWindow()?.contentView as? WKWebView else { fail("Missing settings window") }
        for _ in 0..<100 where web.isLoading || web.url == nil { try? await Task.sleep(for: .milliseconds(40)) }
        let result = try! await web.callAsyncJavaScript("""
            const send = data => webkit.messageHandlers.keris.postMessage(data);
            const op = 'checkForUpdates';
            const prefs = await send({v:1,op:'preferences'});
            if(prefs.appVersion!=='0.3.2' || prefs.appBuild!=='8')return false;
            for(const request of [{op,v:true},{op,v:2},{op,v:1,url:'https://example.invalid/'}]){
                try{await send(request);return false}catch{}
            }
            const [a,b] = await Promise.all([send({v:1,op}),send({v:1,op})]);
            return a.status==='appUpdate' && a.result==='available' && a.version==='0.4.0'
                && b.status==='appUpdate' && b.result==='busy';
        """,arguments: [:], in: nil, contentWorld: .page)
        check(result as? Bool == true, "Update behavior or trusted bridge validation failed")
        print("PASS menu, installed version, no device, duplicate checks and strict application update requests")
    }
}
