import AppKit
import WebKit

extension WindowTests {
    static func checkMenu(page: URL) async {
        let dir = page.deletingLastPathComponent()
        let probe = dir.appendingPathComponent("querier")
        let sample = dir.appendingPathComponent("sample.json")
        try! """
            #!/bin/sh
            [ "$1" = "--replay" ] || exit 1
            echo "read$3" >> "$2.calls"
            exec /bin/cat "$2"
            """.write(to: probe, atomically: true, encoding: .utf8)
        try! FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: probe.path)
        try! FileManager.default.copyItem(at: URL(fileURLWithPath: "../contracts/snapshot.json"), to: sample)
        let updates = AppUpdates(version: "0.3.2", build: "8") { _ in .current }
        let host = AppDelegate(entry: page, probe: probe, replay: sample, updates: updates)
        host.applicationDidFinishLaunching(Notification(name: NSApplication.didFinishLaunchingNotification))
        guard let button = host.statusItem?.button, let menu = host.statusItem?.menu,
              let index = menu.items.firstIndex(where: { $0.title == "刷新设备" }) else { fail("Missing refresh") }
        check(menu.item(withTitle: "检查更新…") == nil, "A replay must not start online updates")
        guard let icon = button.image, icon.isTemplate, button.imagePosition == .imageLeading else {
            fail("Expected a template mouse icon before the status")
        }
        check(button.title == "回放 · 读取中")
        check(button.toolTip == "回放 · KERIS AP · 读取中")
        check(button.accessibilityLabel() == button.toolTip)
        func until(_ text: String) async {
            for _ in 0..<100 where !button.title.contains(text) { try? await Task.sleep(nanoseconds: 20_000_000) }
            check(button.image === icon && !button.title.contains("KERIS"), "Keep the icon across status updates")
            check(button.title.hasPrefix("回放 · "))
            check(button.toolTip?.contains("KERIS AP") == true)
            check(button.accessibilityLabel() == button.toolTip)
            check(button.title.contains(text), "Menu expected \(text), got \(button.title)")
        }
        func refresh(_ json: String) {
            try! json.write(to: sample, atomically: true, encoding: .utf8)
            menu.performActionForItem(at: index)
            menu.performActionForItem(at: index)
        }
        await until("⚡︎86%")
        check(button.toolTip?.contains("充电中") == true && settingsWindow() == nil)
        refresh(#"{"v":1,"status":"online","id":"usb:sample","connection":"wired","battery":0}"#)
        await until("0%")
        check(button.title == "回放 · 0%")
        refresh(#"{"v":1,"status":"online","id":"usb:sample","connection":"wired","battery":null}"#)
        await until("未知")
        refresh(#"{"v":1,"status":"asleep"}"#)
        await until("休眠")
        refresh(#"{"v":1,"status":"offline","battery":87}"#)
        await until("离线")
        refresh(#"{"v":1,"status":"ambiguous"}"#)
        await until("多个设备")
        refresh(#"{"v":1,"status":"online"}"#)
        await until("读取失败")
        let calls = try! String(contentsOfFile: sample.path + ".calls", encoding: .utf8).split(separator: "\n")
        check(calls.allSatisfy { $0 == "read--battery" }, "menu replay must use --battery")
        check(calls.count == 7, "Repeated refreshes must coalesce")
        try! Data(contentsOf: URL(fileURLWithPath: "../contracts/snapshot.json")).write(to: sample)
        host.openSettings()
        guard let window = settingsWindow(), let web = window.contentView as? WKWebView else { fail("No web page") }
        for _ in 0..<100 where web.isLoading || web.url == nil { try? await Task.sleep(nanoseconds: 50_000_000) }
        let initial = try! await web.callAsyncJavaScript("""
            const request = op => webkit.messageHandlers.keris.postMessage({v:1,op});
            try { await request("checkForUpdates"); return false; } catch {}
            const x = await request("snapshot");
            window.updates = [];
            window.addEventListener("keris:refresh", e => {
                e.preventDefault();
                window.explicitRefresh = true;
                request("refresh");
            });
            window.addEventListener("keris:snapshot", e => updates.push(e.detail));
            window.lastRevision = x.revision;
            return x.v === 1 && x.status === "online" && x.battery === 86 && x.dpi[1] === 800
                && x.revision > 1 && Math.abs(Date.now() - x.timestamp) < 10000;
        """, arguments: [:], in: nil, contentWorld: .page)
        check(initial as? Bool == true, "window must receive a timestamped complete snapshot")
        await until("86%")
        refresh(#"{"v":1,"status":"ambiguous"}"#)
        await until("多个设备")
        let pushed = try! await web.callAsyncJavaScript("""
            for (let i=0; i<50 && updates.length===0; i++) await new Promise(r => setTimeout(r,10));
            return window.explicitRefresh && updates.length === 1 && updates[0].revision > lastRevision &&
                updates[0].status === "ambiguous" && updates[0].battery === undefined;
        """, arguments: [:], in: nil, contentWorld: .page)
        check(pushed as? Bool == true, "manual menu refresh did not reach settings")
        try! #"{"v":1,"status":"online","id":"u","connection":"wired","dpi":[null,800,1600,3200]}"#
            .write(to: sample, atomically: true, encoding: .utf8)
        let partial = try! await web.callAsyncJavaScript("""
            const next = await webkit.messageHandlers.keris.postMessage({v:1,op:"refresh"});
            return next.revision > updates[0].revision && next.status === "online" && next.battery === null &&
                next.dpi[0] === null && next.dpi[3] === 3200;
        """, arguments: [:], in: nil, contentWorld: .page)
        check(partial as? Bool == true, "reload partial data")
        await until("未知")
        window.close()
        refresh(#"{"v":1,"status":"offline"}"#)
        await until("离线")
        print("PASS full snapshot, menu push, unplug, partial data, revisions, close")
        host.applicationWillTerminate(Notification(name: NSApplication.willTerminateNotification))
        check(host.statusItem == nil)
        print("PASS menu-only battery, unknown vs zero, sleep, disconnect, ambiguity, errors, coalescing")
    }
}
