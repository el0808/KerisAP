import Foundation

/// Owns the only probe and the current device state, even without a window.
/// A battery-only response must never become a full snapshot.
@MainActor
final class DeviceMonitor {
    typealias Reply = ([String: Any]) -> Void

    private let probe: Probe
    private var running: Query?
    private var wantsFullRead = false
    private var replies: [Reply] = []
    private var fullSnapshot: [String: Any]?
    private var revision = 0
    private var timer: Timer?
    private var events: DeviceEvents?
    private var reconnect: DispatchWorkItem?
    private var stopped = false
    private var sleeping = false

    var onChange: ((DeviceSnapshot) -> Void)?
    var onSnapshot: Reply?

    var isReplay: Bool { probe.replay != nil }

    init(probe: Probe) { self.probe = probe }

    func start() {
        if probe.replay == nil {
            events = DeviceEvents { [weak self] in self?.handle($0) }
        }
        refresh()
    }

    func handle(_ event: DeviceEvent) {
        guard !stopped, !sleeping || event == .wake else { return }
        cancelReads()
        switch event {
        case .sleep:
            sleeping = true
            publish(DeviceSnapshot(.asleep), query: .snapshot)
        case .disconnect, .connect, .wake:
            sleeping = false
            if event == .disconnect { publish(DeviceSnapshot(.offline), query: .snapshot) }
            // Wait for the HID endpoint to enumerate. A removal can leave a second AP attached.
            let task = DispatchWorkItem { [weak self] in self?.refresh() }
            reconnect = task
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.45, execute: task)
        }
    }

    func openWindow(_ receive: @escaping Reply) {
        fullSnapshot = nil
        onSnapshot = receive
    }

    func closeWindow() {
        onSnapshot = nil
        fullSnapshot = nil
        wantsFullRead = false
        if !replies.isEmpty { finishReplies(envelope(DeviceSnapshot(.error))) }
    }

    func read(refresh: Bool, reply: @escaping Reply) {
        if !refresh, running == nil, let fullSnapshot { reply(fullSnapshot); return }
        guard !stopped && !sleeping else { reply(envelope(DeviceSnapshot(stopped ? .error : .asleep))); return }
        replies.append(reply)
        request(.snapshot)
    }

    func refresh() { request(onSnapshot == nil ? .battery : .snapshot) }

    private func request(_ query: Query) {
        guard !stopped && !sleeping else { return }
        if let running {
            if running == .battery && query == .snapshot { wantsFullRead = true }
            return
        }
        reconnect?.cancel()
        reconnect = nil
        running = query
        timer?.invalidate()
        probe.start(query) { [weak self] result in
            guard let self else { return }
            self.running = nil
            if self.wantsFullRead {
                self.wantsFullRead = false
                self.request(.snapshot)
                return
            }
            self.publish(result, query: query)
            if result.status == .online {
                let timer = Timer(timeInterval: 90, repeats: false) { [weak self] _ in
                    MainActor.assumeIsolated { self?.refresh() }
                }
                timer.tolerance = 10
                self.timer = timer
                RunLoop.main.add(timer, forMode: .common)
            }
        }
    }

    private func publish(_ result: DeviceSnapshot, query: Query) {
        onChange?(result)
        guard query == .snapshot || result.status != .online else { return }
        let body = envelope(result)
        if let onSnapshot {
            fullSnapshot = body
            onSnapshot(body)
        }
        finishReplies(body)
    }

    private func envelope(_ result: DeviceSnapshot) -> [String: Any] {
        var body = result.body
        revision += 1
        body["replay"] = isReplay
        body["revision"] = revision
        body["timestamp"] = Int(Date().timeIntervalSince1970 * 1000)
        return body
    }

    private func finishReplies(_ body: [String: Any]) {
        let pending = replies
        replies.removeAll()
        for reply in pending { reply(body) }
    }

    private func cancelReads() {
        reconnect?.cancel()
        reconnect = nil
        timer?.invalidate()
        timer = nil
        probe.cancel()
        running = nil
        wantsFullRead = false
    }

    func stop() {
        stopped = true
        events?.stop()
        events = nil
        cancelReads()
        closeWindow()
        onChange = nil
    }
}
