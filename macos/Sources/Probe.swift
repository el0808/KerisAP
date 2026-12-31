import Foundation

enum KerisAP {
    static let model = "keris-wireless-aimpoint"
    static let vendor = 0x0b05
    static let wired = 0x1a66
    static let products = [wired, 0x1a68, 0x1ace]
    static let slots = [0, 1, 2, 4, 3]
    static func receiverID(_ value: Any?) -> String? {
        guard let id = value as? String, id.range(of: "^receiver:usb:[a-f0-9]{16}$", options: .regularExpression) != nil else { return nil }
        return id
    }
}

enum Query {
    case battery, snapshot
}

struct DeviceSnapshot {
    enum Status: String {
        case online, offline, ambiguous, asleep, error
    }

    private enum Connection: String {
        case wired, dongle, omni
        var name: String {
            switch self {
            case .wired: "有线"
            case .dongle: "2.4 GHz"
            case .omni: "Omni"
            }
        }
    }

    let status: Status
    let battery: Int?
    let charging: Bool?
    private(set) var body: [String: Any]

    static func isWiredAP(_ body: JSONFields) -> Bool {
        body["status"] as? String == "online" &&
            body["model"] as? String == KerisAP.model &&
            body["connection"] as? String == "wired" && body["receiver"] == nil
    }

    init(_ state: Status) {
        precondition(state != .online)
        status = state
        battery = nil
        charging = nil
        body = ["v": 1, "status": state.rawValue]
    }

    init(data: Data?, allowReceiverReplay: Bool = false) {
        guard let data, var fields = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              integer(fields["v"]) == 1,
              let name = fields["status"] as? String, let state = Status(rawValue: name) else {
            self = Self(.error)
            return
        }
        guard state == .online else {
            self = Self(state)
            if let reason = fields["reason"] as? String { body["reason"] = reason }
            if let receiver = fields["receiver"] as? String, ["dongle","omni","multiple"].contains(receiver) {
                body["receiver"] = receiver
                if receiver != "multiple" { body["receiverId"] = KerisAP.receiverID(fields["receiverId"]) }
            }
            return
        }
        guard let id = fields["id"] as? String, !id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              let path = fields["connection"] as? String, let connection = Connection(rawValue: path) else {
            self = Self(.error)
            return
        }
        // A fixture can describe a receiver, but cannot confer permission to
        // edit, select a USB target, or enable that transport for real devices.
        if fields["receiver"] != nil && (connection == .wired || fields["receiver"] as? String != path) {
            self = Self(.error)
            return
        }
        if connection == .wired {
            guard fields["model"] == nil || fields["model"] as? String == KerisAP.model,
                  !id.hasPrefix("omni:"), !id.hasPrefix("dongle:") else {
                self = Self(.error)
                return
            }
        } else {
            guard allowReceiverReplay, boolean(fields["replay"]) == true,
                  fields["model"] as? String == KerisAP.model,
                  id.hasPrefix(path + ":"), id.count > path.count + 1 else {
                self = Self(.error)
                return
            }
        }
        if connection != .wired || fields["model"] == nil {
            var capabilities = fields["capabilities"] as? JSONFields ?? [:]
            capabilities.removeValue(forKey: "editable")
            capabilities.removeValue(forKey: "writable")
            fields["capabilities"] = capabilities
        }
        status = state
        if let percent = integer(fields["battery"]), (0...100).contains(percent) {
            battery = percent
        } else {
            battery = nil
            fields["battery"] = NSNull()
        }
        charging = boolean(fields["charging"])
        if charging == nil { fields["charging"] = NSNull() }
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
        let connection = Connection(rawValue: body["connection"] as? String ?? "")?.name ?? "连接未知"
        return "KERIS AP · \(connection) · \(level) · \(state)"
    }
}

/// A probe executes one bounded request. Drain stdout on a worker so a slow USB
/// endpoint cannot stall AppKit, including while the menu is tracking a click.
@MainActor
final class Probe {
    private let executable: URL?
    let replay: URL?
    private let practice: PracticeSession?
    var isPractice: Bool { practice != nil }
    private var child: Process?
    private var watchdog: DispatchWorkItem?

    init(executable: URL?, replay: URL?, practice: PracticeSession? = nil) {
        self.executable = executable
        self.practice = practice
        self.replay = practice?.file ?? replay
    }

    enum Execution: Sendable {
        case notStarted
        case finished(Data?)

        var data: Data? {
            if case .finished(let result) = self { return result }
            return nil
        }
    }

    func start(_ query: Query, completion: @escaping @MainActor @Sendable (DeviceSnapshot) -> Void) {
        let arguments: [String]
        if let replay {
            arguments = ["--replay", replay.path] + (query == .battery ? ["--battery"] : [])
        } else {
            arguments = [query == .battery ? "--battery" : "--snapshot"]
        }
        let simulation = replay != nil
        run(arguments: arguments, input: nil) { completion(DeviceSnapshot(data: $0.data, allowReceiverReplay: simulation)) }
    }

    #if KERIS_INTERACTIVE
    func inspect(_ route: Inspection, expected: JSONFields, completion: @escaping @MainActor @Sendable (Data?) -> Void) {
        guard let input = try? JSONSerialization.data(withJSONObject: expected), input.count < 1024 else {
            completion(nil)
            return
        }
        let arguments = ["--inspect", route.rawValue, "--expected"] + (replay.map { ["--replay", $0.path] } ?? [])
        run(arguments: arguments, input: input) { completion($0.data) }
    }

    func apply(baseline: JSONFields, changes: SettingsChanges,
               completion: @escaping @MainActor @Sendable (Execution) -> Void) {
        let request: JSONFields = ["v": 1, "baseline": baseline, "changes": changes.fields]
        guard let input = try? JSONSerialization.data(withJSONObject: request), input.count <= 16 * 1024 else {
            completion(.notStarted)
            return
        }
        let arguments = ["--apply"] + (replay.map { [isPractice ? "--replay-session" : "--replay", $0.path] } ?? [])
        run(arguments: arguments, input: input, completion: completion)
    }
    #endif

    private func run(arguments: [String], input: Data?,
                     completion: @escaping @MainActor @Sendable (Execution) -> Void) {
        guard child == nil, let executable else { completion(.notStarted); return }
        let process = Process()
        process.executableURL = executable
        process.arguments = arguments
        let pipe = Pipe()
        process.standardOutput = pipe
        let stdin = input == nil ? nil : Pipe()
        if let stdin {
            guard fcntl(stdin.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1) != -1 else {
                completion(.notStarted)
                return
            }
            process.standardInput = stdin
        } else { process.standardInput = FileHandle.nullDevice }
        // Real observations can be audited without payloads or USB identifiers.
        // Replay stderr includes fixture data and must not be forwarded.
        let audit = replay == nil && ProcessInfo.processInfo.environment["KERIS_TRACE"] == "1"
        process.standardError = audit ? FileHandle.standardError : FileHandle.nullDevice
        do { try process.run() } catch { completion(.notStarted); return }
        child = process
        let timeout = DispatchWorkItem { [weak self, weak process] in
            guard let self, let process, self.child === process else { return }
            self.cancel()
            completion(.finished(nil))
        }
        watchdog = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 8, execute: timeout)
        DispatchQueue.global(qos: .utility).async { [weak self] in
            if let input, let writer = stdin?.fileHandleForWriting {
                try? writer.write(contentsOf: input)
                try? writer.close()
            }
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
                completion(.finished(data))
            }
        }
    }

    func stop() {
        cancel()
        practice?.close()
    }

    func cancel() {
        watchdog?.cancel()
        watchdog = nil
        if let child, child.isRunning { kill(child.processIdentifier, SIGKILL) }
        child = nil
    }
}
