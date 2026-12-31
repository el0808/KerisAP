import AppKit
import WebKit

// Private benchmark executable. It loads only a checked-in local replay and
// links the application sources with release optimization. It has no live mode.
@main @MainActor
struct WindowStudy {
    enum Problem: Error { case arguments, missingBundle, missingView, timeout, invalid, leaked }
    static let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    let fixture = root.appendingPathComponent("device/tests/fixtures/online.json")
    let resources = root.appendingPathComponent(".build/KerisAP.app/Contents").resolvingSymlinksInPath()
    let mode: String
    let count: Int
    var now: Double { ProcessInfo.processInfo.systemUptime }

    static func main() {
        let args = CommandLine.arguments.dropFirst().filter { $0 != "--compare" }
        guard let mode = args.first, ["cold","cycles","static","animation"].contains(mode),
              args.count <= 2, let amount = Int(args.dropFirst().first ?? "1"), (1...600).contains(amount) else { exit(2) }
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        Task { @MainActor in
            do {
                try await WindowStudy(mode:mode,count:amount).run()
                exit(0)
            } catch {
                fputs("Study failed: \(error)\n",stderr)
                exit(1)
            }
        }
        app.run()
    }

    func log(_ event: String, _ data: JSONFields = [:]) throws {
        var record = data
        record["event"] = event
        record["time"] = now
        let output = try JSONSerialization.data(withJSONObject:record,options:[.sortedKeys])
        FileHandle.standardOutput.write(output + Data([10]))
    }

    func measureOpen(_ host: AppDelegate) async throws -> (NSWindow, WKWebView, Double) {
        let start = now
        host.openSettings()
        guard let w = NSApp.windows.first(where: { $0.title == "KERIS AP" && $0.isVisible }),
              let web = w.contentView as? WKWebView else { throw Problem.missingView }
        // Never activate the application or inspect other windows.
        if mode != "cycles" { w.orderFrontRegardless() }
        let ready = """
        document.querySelector('.values .active .digit')?.innerText === '800' &&
        document.querySelectorAll('[data-do=edit]:enabled').length===4 &&
        !!document.querySelector('.renderSlot canvas') && document.fonts.status==='loaded'
        """
        while now-start < 8 {
            if web.url != nil, !web.isLoading, let ok = try? await web.evaluateJavaScript(ready) as? Bool, ok {
                return (w,web,(now-start)*1000)
            }
            try await Task.sleep(for:.milliseconds(12))
        }
        throw Problem.timeout
    }

    final class WeakView {
        weak var value: WKWebView?
        init(_ web: WKWebView) { value = web }
    }

    func oneCycle(_ host: AppDelegate) async throws -> (WeakView, Double) {
        let (window, web, elapsed) = try await measureOpen(host)
        let record = WeakView(web)
        window.close()
        return (record, elapsed)
    }

    func cycles(_ host: AppDelegate) async throws {
        var windows: [WeakView] = []
        var times: [Double] = []
        for i in 1...count {
            let (view, elapsed) = try await oneCycle(host)
            windows.append(view)
            times.append(elapsed)
            if i % 10 == 0 || i == count {
                try await Task.sleep(for:.seconds(1))
                let retained = windows.filter { $0.value != nil }.count
                try log("closed", ["count":i,"retainedViews":retained,"openMillis":times])
                if retained > 0 { throw Problem.leaked }
                times.removeAll()
            }
        }
    }

    func run() async throws {
        let probe = resources.appendingPathComponent("MacOS/keris-probe")
        let page = CommandLine.arguments.contains("--compare")
            ? Self.root.appendingPathComponent(".build/study-compare-ui/index.html")
            : resources.appendingPathComponent("Resources/Web/index.html")
        guard [fixture,page,probe].allSatisfy({FileManager.default.fileExists(atPath:$0.path)}) else {
            throw Problem.missingBundle
        }
        let host = AppDelegate(entry:page,probe:probe,replay:fixture)
        host.applicationDidFinishLaunching(Notification(name:NSApplication.didFinishLaunchingNotification))
        defer { host.applicationWillTerminate(Notification(name:NSApplication.willTerminateNotification)) }
        let screen = NSScreen.main
        try log("menu",["scale":screen?.backingScaleFactor ?? 0,"refreshLimit":screen?.maximumFramesPerSecond ?? 0,
                         "lowPower":ProcessInfo.processInfo.isLowPowerModeEnabled])
        let start = now
        while host.statusItem?.button?.title.contains("86%") != true {
            guard now-start < 5 else { throw Problem.timeout }
            try await Task.sleep(for:.milliseconds(20))
        }
        try log("menu-loaded", ["replayMillis":(now-start)*1000])
        if mode == "cycles" {
            try await cycles(host)
            // Let the separate sampler read the last post-close footprint.
            try await Task.sleep(for:.milliseconds(350))
            return
        }
        let (w,web,elapsed) = try await measureOpen(host)
        defer { w.close() }
        try log("ready",["openMillis":elapsed,"width":w.frame.width,"height":w.frame.height])
        if mode == "cold" { try await Task.sleep(for:.milliseconds(120)); return }
        try await Task.sleep(for:.seconds(1))
        let script = try String(contentsOf: Self.root.appendingPathComponent("tests/window-study.js"),encoding:.utf8)
        guard let capabilities = try await web.evaluateJavaScript(script) as? JSONFields else { throw Problem.invalid }
        try log("view",capabilities)
        if mode == "animation" {
            try await animate(web)
            return
        }
        // Normal replay hosts omit the advisory stream. In this benchmark run
        // the same visible-window helper against the same read-only fixture.
        let feed = StageChanges(executable:probe,replay:fixture,shouldRead:{ w.occlusionState.contains(.visible) },
                                onChange:{ _,_ in })
        feed.start()
        defer { feed.stop() }
        try await Task.sleep(for:.seconds(count >= 60 ? 20 : 2))
        try log("static-start")
        try await Task.sleep(for:.seconds(count))
        try await sample("static-end",web)
        // Let the external sampler finish the last stationary measurement
        // before scheduling another transition.
        try await Task.sleep(for:.milliseconds(350))
        for (name,tab) in [("power",3),("firmware",4),("returned",0)] {
            try log(name+"-start")
            _ = try await web.evaluateJavaScript("study.select(\(tab))")
            try await Task.sleep(for:.seconds(3))
            if count >= 15 {
                try log(name+"-rest")
                try await Task.sleep(for:.seconds(count >= 60 ? 27 : 12))
            }
            try await sample(name+"-settled",web)
            try await Task.sleep(for:.milliseconds(350))
        }
        w.miniaturize(nil)
        try await Task.sleep(for:.seconds(1))
        try await sample("minimized",web)
        try await Task.sleep(for:.milliseconds(300))
    }

    func sample(_ event: String, _ web: WKWebView) async throws {
        guard let data = try await web.evaluateJavaScript("study.take()") as? JSONFields else { throw Problem.invalid }
        try log(event, data)
    }

    func animate(_ web: WKWebView) async throws {
        for (name,cmd) in [("keys","select(1)"),("front","key(4)"),("back","key(5)"),
                           ("lighting","select(2)"),("power","select(3)"),("firmware","select(4)"),("return","select(0)")] {
            _ = try await web.evaluateJavaScript("study."+cmd)
            try await Task.sleep(for:.milliseconds(1400))
            try await sample(name,web)
        }
        _ = try await web.evaluateJavaScript("study.select(2)")
        try await Task.sleep(for:.milliseconds(1300))
        _ = try await web.evaluateJavaScript("study.animate()")
        try await Task.sleep(for:.seconds(4))
        try await sample("pulse",web)
        try await Task.sleep(for:.milliseconds(300))
    }
}
