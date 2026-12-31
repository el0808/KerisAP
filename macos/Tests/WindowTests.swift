import AppKit
import WebKit

@main
@MainActor
struct WindowTests {
    static func main() async {
        checkLinks()
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.finishLaunching()
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try! FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let page = directory.appendingPathComponent("index.html")
        try! "<meta charset=utf-8><title>Test</title><body>未连接设备<div class=traffic><i></i></div></body>".write(to: page, atomically: true, encoding: .utf8)
        let host = AppDelegate(entry: page)
        host.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        check(settingsWindow() == nil, "Settings must only open on demand")
        host.openSettings()
        guard let first = settingsWindow() else { fail("Missing settings window") }
        host.openSettings()
        check(settingsWindow() === first && visibleSettings().count == 1)
        await checkBridge(first)
        first.close()
        check(settingsWindow() == nil)
        host.openSettings()
        guard let second = settingsWindow() else { fail("Cannot reopen settings") }
        check(second !== first)
        second.close()
        host.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification))
        print("PASS launch, open once, close and reopen, terminate")
        await checkUpdates(page: page)
        await checkMenu(page: page)
        await checkEvents(page: page)
        let demo = AppDelegate(entry: page, demo: true)
        demo.openSettings()
        guard let win = settingsWindow(), let preview = win.contentView as? WKWebView else {
            fail("No preview")
        }
        for _ in 0..<100 where preview.isLoading || preview.url == nil { try? await Task.sleep(nanoseconds: 50_000_000) }
        let isolated = try! await preview.evaluateJavaScript("""
             location.search === '?demo=1' && !window.webkit?.messageHandlers?.keris
        """)
        check(isolated as? Bool == true)
        win.close()
        print("PASS preview cannot access the native bridge")
    }

    private static func checkBridge(_ window: NSWindow) async {
        guard let web = window.contentView as? WKWebView else { fail("Local web page missing") }
        for _ in 0..<100 where web.isLoading || web.url == nil { try? await Task.sleep(nanoseconds: 50_000_000) }
        guard let middle = window.standardWindowButton(.miniaturizeButton), !middle.isHidden else {
            fail("No native traffic lights")
        }
        let frame = middle.convert(middle.bounds, to: nil)
        let top = window.frame.height - frame.midY
        check(abs(frame.midX - 52.5) < 3 && abs(top - 24.6) < 3,
              "native traffic light centered at x=\(frame.midX), top=\(top)")
        let hit = web.superview?.hitTest(NSPoint(x: frame.midX, y: frame.midY))
        check(hit === middle || hit?.isDescendant(of: middle) == true, "native minimize button covered by \(String(describing: hit))")
        let navHit = web.superview?.hitTest(NSPoint(x: 760, y: window.frame.height - 24))
        check(navHit === web || navHit?.isDescendant(of: web) == true, "native titlebar blocked navigation \(String(describing: navHit))")
        let dragHit = web.superview?.hitTest(NSPoint(x: 220, y: window.frame.height - 24))
        check(dragHit?.mouseDownCanMoveWindow == true, "the empty title area must drag the window")
        let hidden = try! await web.evaluateJavaScript("getComputedStyle(document.querySelector('.traffic i')).visibility === 'hidden'")
        check(hidden as? Bool == true, "duplicate traffic lights")
        let result = try! await web.callAsyncJavaScript("""
            const call = arg => webkit.messageHandlers.keris.postMessage(arg);
            const denied = [];
            for (const arg of [{v:2,op:"refresh"},{v:1,op:"hid"},{v:1,op:"refresh",cmd:"write"},{v:true,op:"snapshot"}]) {
                try { await call(arg); denied.push(false); } catch { denied.push(true); }
            }
            const response = await call({v:1,op:"snapshot"});
            return denied.every(Boolean) && response.v === 1 && response.status === "error" && document.body.innerText === "未连接设备";
        """, arguments: [:], in: nil, contentWorld: .page)
        check(result as? Bool == true, "Bridge accepted an unsafe request or returned fabricated data")
        print("PASS local-only bridge, version, unknown operations, no hardware fallback")
    }

    static func settingsWindow() -> NSWindow? { visibleSettings().first }
    private static func visibleSettings() -> [NSWindow] {
        NSApp.windows.filter { $0.isVisible && $0.title == "KERIS AP" }
    }
}

/// Fail without asking the OS to present a crash report for a test assertion.
func fail(_ message: String) -> Never {
    fputs("FAIL \(message)\n", stderr)
    exit(1)
}

func check(_ value: Bool, _ message: String = "unexpected state", file: StaticString = #file, line: UInt = #line) {
    if !value { fail("\(file):\(line) \(message)") }
}
