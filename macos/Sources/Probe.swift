import Foundation

enum Query {
    case battery, snapshot
}

struct DeviceSnapshot {
    enum Status: String {
        case online, offline, ambiguous, asleep, error
    }

    let status: Status
    let battery: Int?
    let charging: Bool?
    private(set) var body: [String: Any]

    init(_ state: Status) {
        precondition(state != .online)
        status = state
        battery = nil
        charging = nil
        body = ["v": 1, "status": state.rawValue]
    }

    init(data: Data?) {
        guard let data, var fields = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let version = fields["v"] as? NSNumber, CFGetTypeID(version) != CFBooleanGetTypeID(), version == 1,
              let name = fields["status"] as? String, let state = Status(rawValue: name) else {
            self = Self(.error)
            return
        }
        guard state == .online else {
            self = Self(state)
            if let reason = fields["reason"] as? String { body["reason"] = reason }
            return
        }
        guard let id = fields["id"] as? String, !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              fields["connection"] as? String == "wired" else {
            self = Self(.error)
            return
        }
        status = state
        if let n = fields["battery"] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
           let percent = n as? Int, (0...100).contains(percent) {
            battery = percent
        } else {
            battery = nil
            fields["battery"] = NSNull()
        }
        if let flag = fields["charging"] as? NSNumber, CFGetTypeID(flag) == CFBooleanGetTypeID() {
            charging = flag.boolValue
        } else {
            charging = nil
            fields["charging"] = NSNull()
        }
        body = fields
    }

    var menuTitle: String {
        switch status {
        case .online:
            let level = battery.map { "\($0)%" } ?? "未知"
            return charging == true ? "KERIS ⚡︎\(level)" : "KERIS \(level)"
        case .offline: return "KERIS 离线"
        case .asleep: return "KERIS 休眠"
        case .ambiguous: return "KERIS 多个设备"
        case .error:
            switch body["reason"] as? String {
            case "rejected": return "KERIS 可能休眠"
            case "timeout": return "KERIS 读取超时"
            default: return "KERIS 读取失败"
            }
        }
    }

    var toolTip: String {
        guard status == .online else { return menuTitle }
        let state = charging.map { $0 ? "充电中" : "未充电" } ?? "充电状态未知"
        let level = battery.map { "\($0)%" } ?? "电量未知"
        return "KERIS AP · 有线 · \(level) · \(state)"
    }
}

/// A probe executes one bounded read. Drain stdout on a worker so a slow USB
/// endpoint cannot stall AppKit, including while the menu is tracking a click.
@MainActor
final class Probe {
    private let executable: URL?
    let replay: URL?
    private var child: Process?
    private var watchdog: DispatchWorkItem?

    init(executable: URL?, replay: URL?) {
        self.executable = executable
        self.replay = replay
    }

    func start(_ query: Query, completion: @escaping @MainActor @Sendable (DeviceSnapshot) -> Void) {
        precondition(child == nil)
        guard let executable else { completion(DeviceSnapshot(.error)); return }
        let process = Process()
        process.executableURL = executable
        if let replay {
            process.arguments = ["--replay", replay.path] + (query == .battery ? ["--battery"] : [])
        } else {
            process.arguments = [query == .battery ? "--battery" : "--snapshot"]
        }
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardInput = FileHandle.nullDevice
        // Real observations can be audited without payloads or USB identifiers.
        // Replay stderr includes fixture data and must not be forwarded.
        let audit = replay == nil && ProcessInfo.processInfo.environment["KERIS_TRACE"] == "1"
        process.standardError = audit ? FileHandle.standardError : FileHandle.nullDevice
        do { try process.run() } catch { completion(DeviceSnapshot(.error)); return }
        child = process
        let timeout = DispatchWorkItem { [weak self, weak process] in
            guard let self, let process, self.child === process else { return }
            self.cancel()
            completion(DeviceSnapshot(.error))
        }
        watchdog = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: timeout)
        DispatchQueue.global(qos: .utility).async { [weak self] in
            let output = pipe.fileHandleForReading
            let limit = 32 * 1024
            var bytes = Data()
            do {
                while bytes.count <= limit, let chunk = try output.read(upToCount: limit + 1 - bytes.count),
                      !chunk.isEmpty { bytes.append(chunk) }
            } catch { bytes.removeAll() }
            try? output.close()
            process.waitUntilExit()
            let valid = process.terminationStatus == 0 && bytes.count <= limit
            let data = valid ? bytes : nil
            DispatchQueue.main.async {
                guard let self, self.child === process else { return }
                self.cancel()
                completion(DeviceSnapshot(data: data))
            }
        }
    }

    func cancel() {
        watchdog?.cancel()
        watchdog = nil
        if let child, child.isRunning { kill(child.processIdentifier, SIGKILL) }
        child = nil
    }
}
