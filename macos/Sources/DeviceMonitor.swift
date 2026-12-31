import Foundation

/// Owns the only probe and the current device state, even without a window.
/// A battery-only response must never become a full snapshot.
@MainActor
final class DeviceMonitor {
    typealias Reply = ([String: Any]) -> Void
    typealias StageSubscription = @MainActor (
        _ shouldRead: @escaping @MainActor () -> Bool,
        _ change: @escaping @MainActor (Int, Int) -> Void
    ) -> @MainActor () -> Void

    private let probe: Probe
    private let practiceActions: PracticeActions?
    private let refreshInterval: TimeInterval
    private static let timeoutBackoff: [TimeInterval] = [1, 3, 9]
    private var timeoutRetries = 0
    private let observeStage: StageSubscription?
    private var stopStage: (@MainActor () -> Void)?
    private var stageGeneration = 0
    private var lastSignal: (profile: Int, stage: Int)?
    private var visible = false
    private var running: Query?
    private struct Submission {
        var interrupted = false
        var windowClosed = false
        var needsRead = false
        var quit: (() -> Void)?
    }
    private var submission: Submission?
    private var applying: Bool { submission != nil }
    private var wantsFullRead = false
    private var replies: [Reply] = []
    private var fullSnapshot: [String: Any]?
    private var pendingInspection: Reply?
    private var requestedSession: SessionTarget?
    private var draft = DraftSession()
    private var persistence = PersistenceCheck()
    private var revision = 0
    private var timer: Timer?
    private var events: DeviceEvents?
    private var reconnect: DispatchWorkItem?
    private var stopped = false
    private var sleeping = false
    private var wiredOnline = false

    var onChange: ((DeviceSnapshot) -> Void)?
    var onSnapshot: Reply?

    var isReplay: Bool { probe.replay != nil }
    var isPractice: Bool { probe.isPractice }

    init(probe: Probe, refreshInterval: TimeInterval = 90, observeStage: StageSubscription? = nil) {
        self.probe = probe
        practiceActions = probe.isPractice ? PracticeActions() : nil
        self.refreshInterval = refreshInterval
        self.observeStage = observeStage
    }

    func start() {
        if probe.replay == nil {
            events = DeviceEvents { [weak self] in self?.handle($0) }
        }
        refresh()
    }

    func handle(_ event: DeviceEvent) {
        guard !stopped, !sleeping || event == .wake else { return }
        // Receiver enumeration is independent of a wired transaction.
        if event == .receiversChanged {
            guard !wiredOnline, !applying else { return }
            fullSnapshot = nil
            cancelReads()
            scheduleEnumeration()
            return
        }
        wiredOnline = false
        submission?.interrupted = true
        persistence.disconnected()
        fullSnapshot = nil
        updateStageListener()
        cancelReads()
        if event == .connect { draft.invalidate("changedDevice") }
        switch event {
        case .receiversChanged: break
        case .sleep:
            sleeping = true
            publish(DeviceSnapshot(.asleep), query: .snapshot)
        case .disconnect, .connect, .wake:
            sleeping = false
            if event == .disconnect { publish(DeviceSnapshot(.offline), query: .snapshot) }
            scheduleEnumeration()
        }
    }

    private func scheduleEnumeration() {
        // Wait for the endpoint to enumerate. A removal can leave another AP attached.
        let task = DispatchWorkItem { [weak self] in self?.refresh() }
        reconnect = task
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45, execute: task)
    }

    func openWindow(_ receive: @escaping Reply) {
        fullSnapshot = nil
        onSnapshot = receive
        setWindowVisible(true)
        // A query started for a previous window cannot validate a new session.
        if running != nil { wantsFullRead = true }
        submission?.needsRead = true
    }

    func closeWindow() {
        let wasInspecting = pendingInspection != nil
        if wasInspecting { cancelReads() }
        draft.cancelReview()
        requestedSession = nil
        submission?.windowClosed = true
        setWindowVisible(false)
        onSnapshot = nil
        fullSnapshot = nil
        wantsFullRead = false
        if !replies.isEmpty { finishReplies(envelope(DeviceSnapshot(.error))) }
        if wasInspecting { refresh() }
    }

    func read(refresh: Bool, reply: @escaping Reply) {
        if !refresh, !applying, running == nil, let fullSnapshot { reply(draft.decorate(fullSnapshot)); return }
        guard !stopped && !sleeping else { reply(envelope(DeviceSnapshot(stopped ? .error : .asleep))); return }
        // A user can explicitly request review while the last reading was
        // offline. Only the *new* read can prove that it is the original target.
        // A new window must first present the risk, even when its first read
        // happened to be initiated by a refresh command.
        if refresh, !applying, requestedSession == nil, fullSnapshot != nil, draft.beginReview(), running != nil {
            // A transfer already underway predates the explicit review.
            wantsFullRead = true
        }
        replies.append(reply)
        request(.snapshot)
    }

    /// The trusted page passes only versioned commands. Unsupported messages
    /// reject the promise, whereas a malformed setting receives a typed error.
    @discardableResult
    func receive(_ message: JSONFields, reply: @escaping Reply) -> Bool {
        guard integer(message["v"]) == 1, let operation = message["op"] as? String else { return false }
        switch operation {
        case "snapshot", "refresh":
            guard message.count == 2 else { return false }
            read(refresh: operation == "refresh", reply: reply)
        #if KERIS_INTERACTIVE
        case "practiceAction":
            guard let practiceActions, let command = PracticeActions.Command(message),
                  let position = integer(message["position"]), (1...5).contains(position),
                  let revision = integer(message["revision"]) else { return false }
            runAction(practiceActions, command: command, position: position, revision: revision, reply: reply)
        case "inspect":
            guard message.count == 5, boolean(message["confirm"]) == true,
                  let name = message["route"] as? String, let route = Inspection(rawValue: name),
                  let revision = integer(message["revision"]), revision > 0 else { return false }
            inspect(route, revision: revision, reply: reply)
        case "startNewSession":
            guard message.count == 4, boolean(message["confirm"]) == true,
                  let revision = integer(message["revision"]) else { return false }
            guard let fullSnapshot else {
                reply(draft.decorate(envelope(DeviceSnapshot(sleeping ? .asleep : .error))))
                return true
            }
            guard !stopped, !sleeping, !applying, running == nil, onSnapshot != nil,
                  integer(fullSnapshot["revision"]) == revision,
                  let target = draft.replacement(in: fullSnapshot) else {
                reply(draft.decorate(fullSnapshot))
                return true
            }
            requestedSession = target
            replies.append(reply)
            request(.snapshot)
        #endif
        case "draft", "apply":
            let submit = operation == "apply"
            guard message.count == 4, let revision = integer(message["revision"]),
                  let fields = message["changes"] as? JSONFields, let changes = SettingsChanges(fields) else {
                reply(submit ? ApplyReceipt("blocked", "invalid").fields :
                      ["v": 1, "status": "invalid", "reason": "invalid"])
                return true
            }
            if changes.practice != nil && !probe.isPractice {
                reply(ApplyReceipt("blocked", "capability", pending: changes.names).fields)
                return true
            }
            if applying || (submit && running != nil) {
                reply(ApplyReceipt(submit ? "blocked" : "conflict", "busy", pending: changes.names).fields)
                return true
            }
            guard let fullSnapshot, revision == fullSnapshot["revision"] as? Int else {
                reply(ApplyReceipt("conflict", "staleRevision", pending: changes.names).fields)
                return true
            }
            if submit {
                #if KERIS_INTERACTIVE
                apply(changes, baseline: fullSnapshot, reply: reply)
                #else
                reply(ApplyReceipt("blocked", "capability", pending: changes.names).fields)
                #endif
                return true
            }
            if let reason = draft.update(changes, in: fullSnapshot) {
                reply(["v": 1, "status": "conflict", "reason": reason])
                return true
            }
            reply(["v": 1, "status": "draft"])
        default:
            return false
        }
        return true
    }

    #if KERIS_INTERACTIVE
    private func runAction(_ actions: PracticeActions, command: PracticeActions.Command,
                           position: Int, revision: Int, reply: @escaping Reply) {
        Task { @MainActor [weak self] in
            guard let self, self.visible, !self.stopped, !self.sleeping, !self.applying, self.running == nil,
                  !actions.busy, self.draft.changes == nil, self.draft.conflict == nil else {
                reply(["v": 1, "status": "blocked", "reason": "busy"])
                return
            }
            guard let reading = self.fullSnapshot, integer(reading["revision"]) == revision,
                  boolean(reading["replay"]) == true, integer(reading["replayGeneration"]) != nil else {
                reply(["v": 1, "status": "conflict", "reason": "staleRevision"])
                return
            }
            let status = await actions.execute(command, position: position)
            if integer(self.fullSnapshot?["revision"]) == revision {
                self.fullSnapshot?["practiceActions"] = actions.bindings
            }
            reply(["v": 1, "status": status, "position": position, "revision": revision, "practiceActions": actions.bindings])
        }
    }

    private func inspect(_ route: Inspection, revision: Int, reply: @escaping Reply) {
        guard visible, !stopped, !sleeping, !applying, running == nil, requestedSession == nil else {
            reply(Inspection.failure("busy"))
            return
        }
        guard let baseline = fullSnapshot, integer(baseline["revision"]) == revision else {
            reply(Inspection.failure("staleRevision"))
            return
        }
        guard let expected = route.expected(in: baseline) else { reply(Inspection.failure("wrong-route")); return }
        pendingInspection = reply
        running = .snapshot
        updateStageListener()
        probe.inspect(route, expected: expected) { [weak self] data in
            guard let self, let callback = self.pendingInspection else { return }
            self.pendingInspection = nil
            self.running = nil
            self.updateStageListener()
            let deferred = self.wantsFullRead
            self.wantsFullRead = false
            callback(self.visible && self.revision == revision ? route.result(data, for: baseline) : Inspection.failure("staleRevision"))
            if deferred { self.refresh() }
        }
    }

    private func apply(_ requested: SettingsChanges, baseline: JSONFields, reply: @escaping Reply) {
        guard draft.conflict == nil, !requested.names.isEmpty, draft.changes == requested else {
            reply(ApplyReceipt("blocked", draft.conflict ?? "invalid", pending: requested.names).fields)
            return
        }
        guard let changes = requested.differences(from: baseline) else {
            draft = DraftSession()
            reply(ApplyReceipt("unchanged").fields)
            return
        }
        if let reason = changes.rejection(in: baseline, writing: true) {
            reply(ApplyReceipt("blocked", reason, pending: changes.names).fields)
            return
        }
        submission = Submission()
        timer?.invalidate()
        updateStageListener()
        var original = baseline
        original.removeValue(forKey: "persistenceWarning")
        original.removeValue(forKey: "inspectionRoute")
        original.removeValue(forKey: "practiceActions")
        probe.apply(baseline: original, changes: changes) { [weak self] execution in
            guard let self else { return }
            let result: ApplyReceipt
            switch execution {
            case .notStarted:
                result = ApplyReceipt("failed", "launch", pending: changes.names)
            case .finished where self.submission?.interrupted == true:
                result = ApplyReceipt("unconfirmed", "uncertain", uncertain: changes.names)
            case .finished(let data):
                result = ApplyReceipt.decode(data, baseline: baseline, changes: changes)
            }
            if result.status == "saved", let snapshot = result.snapshot {
                self.persistence.remember(changes, in: snapshot.body)
            } else if result.status == "switched" {
                self.persistence = PersistenceCheck()
            }
            self.complete(result, submitted: changes, baseline: baseline, reply: reply)
        }
    }

    private func complete(_ result: ApplyReceipt, submitted: SettingsChanges, baseline: JSONFields, reply: Reply) {
        var response = result.fields
        draft.reconcile(result, submitted: submitted, baseline: baseline)
        if let snapshot = result.snapshot {
            response["snapshot"] = publish(snapshot, query: .snapshot, toWindow: submission?.windowClosed != true)
        } else if submission?.interrupted != true {
            submission?.needsRead = true
        }
        let needsRead = submission?.needsRead == true
        let quit = submission?.quit
        submission = nil
        reply(response)
        if let quit { quit(); return }
        updateStageListener()
        if needsRead { refresh() }
    }
    #endif

    func refresh() { request(onSnapshot == nil ? .battery : .snapshot) }

    func setWindowVisible(_ visible: Bool) {
        let resumed = !self.visible && visible
        self.visible = visible
        updateStageListener()
        if resumed && fullSnapshot != nil { refresh() }
    }

    private func updateStageListener() {
        guard visible, !stopped, !sleeping, !applying, pendingInspection == nil, let fullSnapshot, DeviceSnapshot.isWiredAP(fullSnapshot),
              integer(fullSnapshot["profile"]) != nil || integer(fullSnapshot["activeStage"]) != nil,
              let observeStage else {
            stageGeneration += 1
            stopStage?()
            stopStage = nil
            lastSignal = nil
            return
        }
        guard stopStage == nil else { return }
        let generation = stageGeneration
        stopStage = observeStage({ [weak self] in
            guard let self else { return false }
            return self.stageGeneration == generation && self.running == nil && !self.applying && !self.sleeping && !self.stopped
        }) { [weak self] profile, stage in
            guard let self, self.stageGeneration == generation else { return }
            self.stageChanged(profile: profile, stage: stage)
        }
    }

    private func stageChanged(profile: Int, stage: Int) {
        guard (1...5).contains(profile), (1...4).contains(stage) else { return }
        let previousProfile = lastSignal?.profile ?? integer(fullSnapshot?["profile"])
        let previousStage = lastSignal?.stage ?? integer(fullSnapshot?["activeStage"])
        guard previousProfile != profile || previousStage != stage else { return }
        lastSignal = (profile, stage)
        // An event invalidates a read already in flight. Multiple events only
        // require one trailing read, shared by all outstanding callers.
        if running != nil { wantsFullRead = true }
        else { request(.snapshot) }
    }

    private func request(_ query: Query) {
        guard !stopped && !sleeping else { return }
        if applying { submission?.needsRead = true; return }
        if let running {
            if pendingInspection != nil || (running == .battery && query == .snapshot) { wantsFullRead = true }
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
        }
    }

    private func scheduleRefresh(for result: DeviceSnapshot) {
        timer?.invalidate()
        timer = nil
        let delay: TimeInterval
        if result.status == .online {
            timeoutRetries = 0
            delay = refreshInterval
        } else {
            // Only transient timeouts are probed. A refusal could be a
            // sleeping mouse and must not trigger repeated wake-up queries.
            guard result.status == .error, result.body["reason"] as? String == "timeout",
                  timeoutRetries < Self.timeoutBackoff.count else { return }
            delay = min(3, refreshInterval) * Self.timeoutBackoff[timeoutRetries]
            timeoutRetries += 1
        }
        let timer = Timer(timeInterval: delay, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated { self?.refresh() }
        }
        timer.tolerance = delay / 9
        self.timer = timer
        RunLoop.main.add(timer, forMode: .common)
    }

    @discardableResult
    private func publish(_ result: DeviceSnapshot, query: Query, toWindow: Bool = true) -> JSONFields? {
        wiredOnline = result.status == .online && result.body["connection"] as? String == "wired"
        practiceActions?.observe(result, query: query)
        scheduleRefresh(for: result)
        onChange?(result)
        guard query == .snapshot || result.status != .online else { return nil }
        var body = envelope(result)
        if let requestedSession {
            self.requestedSession = nil
            if query == .snapshot, requestedSession == draft.replacement(in: body) {
                // Drop the abandoned session, without ever acknowledging its write.
                draft = DraftSession()
                persistence = PersistenceCheck()
            }
        }
        if result.status != .online { persistence.disconnected() }
        if toWindow, onSnapshot != nil { persistence.check(&body) }
        draft.check(body)
        let decorated = draft.decorate(body)
        if toWindow, let onSnapshot {
            fullSnapshot = body
            lastSignal = nil
            updateStageListener()
            onSnapshot(decorated)
        }
        if !applying || submission?.interrupted == true { finishReplies(decorated) }
        return decorated
    }

    private func envelope(_ result: DeviceSnapshot) -> [String: Any] {
        var body = result.body
        body.removeValue(forKey: "temporary")
        body.removeValue(forKey: "saveUnconfirmed")
        body.removeValue(forKey: "uncertain")
        body.removeValue(forKey: "draft")
        body.removeValue(forKey: "draftConflict")
        body.removeValue(forKey: "canStartNewSession")
        body.removeValue(forKey: "persistenceWarning")
        if !probe.isPractice {
            if body.removeValue(forKey: "replayGeneration") != nil, var capabilities = body["capabilities"] as? JSONFields {
                capabilities.removeValue(forKey: "writable")
                capabilities.removeValue(forKey: "editable")
                body["capabilities"] = capabilities
            }
        }
        #if !KERIS_INTERACTIVE
        if var capabilities = body["capabilities"] as? JSONFields {
            capabilities.removeValue(forKey: "writable")
            body["capabilities"] = capabilities
        }
        #endif
        revision += 1
        body["replay"] = isReplay
        body.removeValue(forKey: "inspectionRoute")
        body["practiceActions"] = practiceActions?.bindings
        #if KERIS_INTERACTIVE
        if !probe.isPractice { body["inspectionRoute"] = Inspection.allCases.first { $0.expected(in: body) != nil }?.rawValue }
        #endif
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
        draft.cancelReview()
        requestedSession = nil
        timeoutRetries = 0
        reconnect?.cancel()
        reconnect = nil
        timer?.invalidate()
        timer = nil
        if !applying { probe.cancel() }
        let interrupted = pendingInspection
        pendingInspection = nil
        running = nil
        interrupted?(Inspection.failure("device-changed"))
        wantsFullRead = false
    }

    /// A normal AppKit quit can wait for the existing bounded helper. Never
    /// launch a replacement write or block the main thread while waiting.
    func deferQuitIfApplying(_ ready: @escaping () -> Void) -> Bool {
        guard applying else { return false }
        submission?.quit = ready
        return true
    }

    func stop() {
        stopped = true
        practiceActions?.stop()
        events?.stop()
        events = nil
        cancelReads()
        closeWindow()
        draft = DraftSession()
        probe.stop()
        onChange = nil
    }
}
