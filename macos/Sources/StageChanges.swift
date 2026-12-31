import Foundation
import Darwin

/// Ask the AP's dedicated settings endpoint for the active stage only while
/// the window is visible. No Input Monitoring permission or pointer events.
/// The helper waits for a single '?' and releases the HID handle between reads.
@MainActor
final class StageChanges {
    private let executable: URL
    private let replay: URL?
    private let shouldRead: @MainActor () -> Bool
    private let onChange: @MainActor (Int, Int) -> Void
    private var child: Process?
    private var request: FileHandle?
    private var response: FileHandle?
    private var timer: Timer?
    private var busy = false
    private var failures = 0
    private var deadline: DispatchWorkItem?

    init(executable: URL, replay: URL? = nil, shouldRead: @escaping @MainActor () -> Bool = { true },
         onChange: @escaping @MainActor (Int, Int) -> Void) {
        self.executable = executable
        self.replay = replay
        self.shouldRead = shouldRead
        self.onChange = onChange
    }

    func start() {
        guard child == nil else { return }
        let process = Process()
        let input = Pipe()
        let output = Pipe()
        process.executableURL = executable
        process.arguments = ["--stage-stream"] + (replay.map { ["--replay", $0.path] } ?? [])
        process.standardInput = input
        process.standardOutput = output
        process.standardError = replay == nil && ProcessInfo.processInfo.environment["KERIS_TRACE"] == "1"
            ? FileHandle.standardError : FileHandle.nullDevice
        // A short-lived or replaced helper cannot terminate the app via SIGPIPE.
        guard fcntl(input.fileHandleForWriting.fileDescriptor, F_SETNOSIGPIPE, 1) != -1 else { recover(); return }
        do { try process.run() } catch { recover(); return }
        child = process
        request = input.fileHandleForWriting
        response = output.fileHandleForReading
        arm(after: 0.75)
    }

    func stop() {
        timer?.invalidate()
        timer = nil
        deadline?.cancel()
        deadline = nil
        if let child, child.isRunning { child.terminate() }
        child = nil
        request = nil
        response = nil
        busy = false
        failures = 0
    }

    /// A failed helper cannot leave the subscription stuck in a live-looking
    /// state. Stop also cancels this delayed restart when the window closes.
    private func recover() {
        let attempts = min(failures + 1, 3)
        stop()
        failures = attempts
        arm(after: [1.5, 15, 90][attempts - 1])
    }

    private func arm(after delay: TimeInterval) {
        let timer = Timer(timeInterval: delay, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self else { return }
                if self.child == nil { self.start() } else { self.sample() }
            }
        }
        timer.tolerance = delay * 0.1
        self.timer = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    private func sample() {
        guard let child, let request, let response, !busy else { return }
        guard child.isRunning else { recover(); return }
        guard shouldRead() else { arm(after: 0.8); return }
        busy = true
        let limit = DispatchWorkItem { [weak self] in
            guard let self, self.child === child else { return }
            self.recover()
        }
        deadline = limit
        DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: limit)
        DispatchQueue.global(qos: .utility).async { [weak self] in
            let reading: Data?
            do {
                try request.write(contentsOf: Data([63]))
                reading = try response.read(upToCount: 2)
            } catch { reading = nil }
            DispatchQueue.main.async {
                guard let self, self.child === child else { return }
                self.deadline?.cancel()
                self.deadline = nil
                self.busy = false
                guard let reading, reading.count == 2 else { self.recover(); return }
                let profile = Int(reading[0])
                let stage = Int(reading[1])
                guard (1...5).contains(profile), (1...4).contains(stage) else {
                    self.arm(after: self.failures > 0 ? 90 : 15)
                    self.failures = 1
                    return
                }
                self.failures = 0
                self.arm(after: 0.8)
                self.onChange(profile, stage)
            }
        }
    }
}
