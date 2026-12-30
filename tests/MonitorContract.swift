import Foundation

@main @MainActor
struct MonitorContract {
    static func main() {
        let monitor = DeviceMonitor(probe: Probe(executable: URL(fileURLWithPath: "/bin/cat"),
                                                replay: URL(fileURLWithPath: "/dev/null")))
        var replies = [[String:Any]]()
        monitor.openWindow { replies.append($0) }
        monitor.read(refresh: true) { replies.append($0) }
        monitor.closeWindow()
        monitor.openWindow { replies.append($0) }
        monitor.handle(.sleep)
        monitor.read(refresh: true) { replies.append($0) }
        monitor.stop()
        let revisions = replies.compactMap { $0["revision"] as? Int }
        guard replies.count == 3, revisions.count == replies.count,
              zip(revisions, revisions.dropFirst()).allSatisfy({ $0 < $1 }),
              replies.allSatisfy({ $0["timestamp"] is Int }) else {
            print("FAIL unstamped or stale status replies", revisions)
            exit(1)
        }
        guard replies.allSatisfy({ ($0["replay"] as? Bool) == true }) else {
            print("FAIL replay presented as real hardware")
            exit(1)
        }
        for (reason, expected) in [("timeout", "超时"), ("rejected", "可能休眠")] {
            let report = DeviceSnapshot(data: Data(#"{"v":1,"status":"error","reason":"\#(reason)"}"#.utf8))
            guard report.menuTitle.contains(expected) else {
                print("FAIL connection reason lost", reason)
                exit(1)
            }
        }
        print("PASS replay provenance and ordered close/sleep responses")
    }
}
