import AppKit

extension WindowTests {
    static func checkEvents(page: URL) async {
        let helper = page.deletingLastPathComponent().appendingPathComponent("event-fixture")
        try! """
            #!/bin/sh
            echo "$1" >> "$0.reads"
            case "$1" in
                --battery) exec /bin/sleep 6 ;;
                --snapshot) echo '{"v":1,"status":"online","id":"new","connection":"wired","battery":21}' ;;
                *) exit 3 ;;
            esac
            """.write(to: helper, atomically: true, encoding: .utf8)
        try! FileManager.default.setAttributes([.posixPermissions: 0o700], ofItemAtPath: helper.path)
        let monitor = DeviceMonitor(probe: Probe(executable: helper, replay: nil))
        var statuses = [String]()
        monitor.onChange = { statuses.append($0.menuTitle) }
        monitor.refresh()
        let log = helper.path + ".reads"
        for _ in 0..<100 where !FileManager.default.fileExists(atPath: log) {
            try? await Task.sleep(nanoseconds: 20_000_000)
        }
        check(FileManager.default.fileExists(atPath: log) && statuses.isEmpty, "battery read not in progress")
        monitor.handle(.disconnect)
        check(statuses == ["KERIS 离线"])
        monitor.openWindow { _ in }
        monitor.handle(.connect)
        for _ in 0..<100 where statuses.last != "KERIS 21%" { try? await Task.sleep(nanoseconds: 20_000_000) }
        check(statuses.last == "KERIS 21%", "USB reattach must refresh the window")
        monitor.handle(.sleep)
        monitor.refresh()
        monitor.handle(.connect)
        check(statuses.last == "KERIS 休眠")
        monitor.handle(.wake)
        for _ in 0..<100 where statuses.last != "KERIS 21%" { try? await Task.sleep(nanoseconds: 20_000_000) }
        check(statuses.last == "KERIS 21%")
        monitor.stop()
        monitor.refresh()
        monitor.handle(.wake)
        let calls = try! String(contentsOfFile: helper.path + ".reads", encoding: .utf8).split(separator: "\n")
        check(calls == ["--battery","--snapshot","--snapshot"], "unexpected helper commands \(calls)")
        print("PASS disconnect cancels blocked read, attach, sleep/wake, shutdown")
    }
}
