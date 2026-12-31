import Foundation

@MainActor
private final class ActionTarget: LocalActionTarget {
    var granted = Set<LocalAction>()
    var beforeReply: (() -> Void)?
    var grantOnRequest = true
    var delivered = true
    var prompts = [LocalAction]()
    var attempts = [LocalAction]()

    func authorized(_ action: LocalAction) -> Bool { granted.contains(action) }
    func request(_ action: LocalAction) async {
        prompts.append(action)
        beforeReply?()
        if grantOnRequest { granted.insert(action) }
    }
    func perform(_ action: LocalAction) -> Bool {
        attempts.append(action)
        return delivered
    }
}

extension NativeContract {
    private static func actionSnapshot(_ overrides: JSONFields = [:]) throws -> DeviceSnapshot {
        // Synthetic swapped side keys. The regular AP reader never marks these verified.
        let buttons: [JSONFields] = [
            ["position": 1, "slot": 0, "source": 496, "code": 496, "action": "primary", "verified": true],
            ["position": 2, "slot": 1, "source": 497, "code": 497, "action": "secondary", "verified": true],
            ["position": 3, "slot": 2, "source": 498, "code": 498, "action": "middle", "verified": true],
            ["position": 4, "slot": 4, "source": 485, "code": 484, "action": "back", "verified": true],
            ["position": 5, "slot": 3, "source": 484, "code": 485, "action": "forward", "verified": true]
        ]
        var sample: JSONFields = [
            "v": 1, "status": "online", "model": "keris-wireless-aimpoint", "id": "usb:ap-a",
            "connection": "wired", "replay": true, "profile": 1, "buttons": buttons
        ]
        sample.merge(overrides) { _, updated in updated }
        return DeviceSnapshot(data: try JSONSerialization.data(withJSONObject: sample))
    }

    static func localActions() async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        manager.observe(try actionSnapshot())
        let front = LocalActions.Press(device: "usb:ap-a", profile: 1, source: 485)
        let rear = LocalActions.Press(device: "usb:ap-a", profile: 1, source: 484)
        guard manager.press(front) == .passThrough, target.prompts.isEmpty else {
            throw Failure("automatic Mac action or permission prompt")
        }
        let activation = await manager.enable(.missionControl, for: front)
        guard activation == .enabled, target.prompts == [.missionControl],
              manager.press(rear) == .passThrough, manager.press(front) == .handled,
              target.attempts == [.missionControl] else {
            throw Failure("Mac action did not follow physical button after onboard swap")
        }
        print("PASS opt-in Mac action on confirmed physical source, swapped onboard actions")
        try await unconfirmedActions(front)
        try await actionConsent(front)
        try await actionIdentity(front)
        try await actionLateApproval(front)
        try await actionRestoration(front, rear)
        try await unrelatedOnboardChange(front, rear)
        try await actionLifecycle(front)
    }

    private static func actionLifecycle(_ front: LocalActions.Press) async throws {
        let replay = try Replay()
        defer { replay.stop() }
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        replay.monitor.onChange = { manager.observe($0) }
        try replay.sample(actionSnapshot().body)
        replay.open()
        _ = try await replay.snapshot()
        guard await manager.enable(.screenshot, for: front) == .enabled,
              manager.press(front) == .handled else { throw Failure("visible action missing") }

        replay.monitor.closeWindow()
        var observedBattery = false
        replay.monitor.onChange = { snapshot in
            manager.observe(snapshot, query: .battery)
            observedBattery = true
        }
        try replay.sample(["id": "usb:ap-a", "replay": true])
        replay.monitor.refresh()
        try await replay.until { observedBattery }
        guard manager.press(.init(device: "usb:ap-a", profile: 2, source: 485)) == .passThrough,
              manager.press(.init(device: "usb:ap-b", profile: 1, source: 485)) == .passThrough,
              manager.press(front) == .handled, target.attempts == [.screenshot, .screenshot],
              replay.calls == ["--snapshot", "--battery"] else {
            throw Failure("menu-only battery read lost local action or sent an extra request")
        }
        let battery: JSONFields = ["v": 1, "status": "online", "model": "keris-wireless-aimpoint",
                                   "connection": "wired", "replay": true, "id": "usb:ap-a", "battery": 36]
        manager.observe(DeviceSnapshot(data: try JSONSerialization.data(withJSONObject: battery)), query: .battery)
        guard manager.press(front) == .handled else { throw Failure("battery-only AP lost its binding") }
        replay.monitor.handle(.disconnect)
        guard manager.press(front) == .passThrough else { throw Failure("menu-only removal ignored") }
        manager.stop()
        print("PASS settings and menu-only action dispatch, no onboard write, detached device ignored")
    }

    private static func unrelatedOnboardChange(_ front: LocalActions.Press, _ rear: LocalActions.Press) async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        let first = try actionSnapshot()
        manager.observe(first)
        guard await manager.enable(.missionControl, for: front) == .enabled,
              await manager.enable(.showDesktop, for: rear) == .enabled,
              var buttons = first.body["buttons"] as? [JSONFields] else { throw Failure("missing practice actions") }
        buttons[4]["action"] = "mute"
        buttons[4]["code"] = 244
        manager.observe(try actionSnapshot(["buttons": buttons]))
        guard manager.press(rear) == .passThrough, manager.press(front) == .handled,
              target.attempts == [.missionControl] else { throw Failure("unrelated onboard edit cleared another Mac action") }
        print("PASS changed onboard action invalidates only that physical source")
    }

    private static func actionRestoration(_ front: LocalActions.Press, _ rear: LocalActions.Press) async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        let original = try actionSnapshot()
        manager.observe(original)
        guard await manager.enable(.missionControl, for: front) == .enabled,
              await manager.enable(.showDesktop, for: rear) == .enabled else { throw Failure("missing fixture") }
        manager.restore(front)
        guard manager.press(front) == .passThrough, manager.press(rear) == .handled else {
            throw Failure("restoring one key affected its neighbor")
        }
        target.granted.remove(.showDesktop)
        manager.permissionsChanged()
        target.granted.insert(.showDesktop)
        guard manager.press(rear) == .passThrough else { throw Failure("revoked action resumed") }

        target.beforeReply = { [weak manager] in manager?.stop() }
        guard await manager.enable(.screenshot, for: rear) == .unavailable else {
            throw Failure("approval survived application quit")
        }
        manager.observe(original)
        guard await manager.enable(.missionControl, for: front) == .unavailable,
              manager.press(rear) == .passThrough, manager.press(front) == .passThrough,
              target.attempts == [.showDesktop] else { throw Failure("terminated service restarted") }
        print("PASS per-button restore, grant changes and quit during a permission request")
    }

    private static func actionLateApproval(_ front: LocalActions.Press) async throws {
        let original = try actionSnapshot()
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        manager.observe(original)
        target.beforeReply = { [weak manager] in
            manager?.observe(DeviceSnapshot(.offline))
            manager?.observe(original)
        }
        guard await manager.enable(.showDesktop, for: front) == .unavailable,
              manager.press(front) == .passThrough, target.attempts.isEmpty else {
            throw Failure("late approval bound a reconnected AP")
        }
        print("PASS late approval cannot bind a reconnected device")
    }

    private static func actionIdentity(_ front: LocalActions.Press) async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        let original = try actionSnapshot()
        guard var changed = original.body["buttons"] as? [JSONFields] else { throw Failure("no button map") }
        var moved = changed
        changed[3]["code"] = 244
        changed[3]["action"] = "mute"
        moved[3]["position"] = 5
        moved[4]["position"] = 4
        for next in try [DeviceSnapshot(.offline), .init(.asleep), actionSnapshot(["profile": 2]),
                         actionSnapshot(["id": "usb:ap-b"]), actionSnapshot(["buttons": changed]),
                         actionSnapshot(["buttons": moved])] {
            manager.observe(original)
            guard await manager.enable(.screenshot, for: front) == .enabled else { throw Failure("no fixture grant") }
            manager.observe(next)
            guard manager.press(front) == .passThrough else { throw Failure("old binding crossed device context") }
            manager.observe(original)
            guard manager.press(front) == .passThrough else { throw Failure("stale binding resumed on reconnect") }
        }
        guard target.attempts.isEmpty else { throw Failure("stale Mac action was dispatched") }
        print("PASS disconnect, sleep, profile, device and original action invalidate stale local bindings")
    }

    private static func actionConsent(_ front: LocalActions.Press) async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        manager.observe(try actionSnapshot())
        target.grantOnRequest = false
        guard await manager.enable(.screenshot, for: front) == .denied,
              manager.press(front) == .passThrough, target.prompts == [.screenshot],
              target.attempts.isEmpty else { throw Failure("denial swallowed or replayed a click") }

        target.granted = [.showDesktop]
        guard await manager.enable(.showDesktop, for: front) == .enabled,
              target.prompts == [.screenshot] else { throw Failure("repeated an existing grant") }
        target.delivered = false
        guard manager.press(front) == .passThrough else { throw Failure("undelivered action swallowed a click") }
        target.delivered = true
        target.granted.removeAll()
        guard manager.press(front) == .passThrough else { throw Failure("revoked action swallowed a click") }
        target.granted = [.showDesktop]
        guard manager.press(front) == .passThrough, target.prompts == [.screenshot],
              target.attempts == [.showDesktop] else { throw Failure("revoked binding resumed without opt-in") }
        guard await manager.enable(.showDesktop, for: front) == .enabled,
              await manager.enable(.screenshot, for: front) == .denied,
              manager.press(front) == .passThrough, target.attempts == [.showDesktop] else {
            throw Failure("denied replacement kept consuming the onboard click")
        }
        print("PASS denied, unavailable or revoked Mac action leaves the onboard click alone")
    }

    private static func unconfirmedActions(_ front: LocalActions.Press) async throws {
        let target = ActionTarget()
        let manager = LocalActions(target: target)
        let sample = try actionSnapshot()
        guard let original = sample.body["buttons"] as? [JSONFields] else { throw Failure("missing fixture") }
        for change: JSONFields in [["verified": false], ["verified": 1], ["action": NSNull()],
                                   ["action": "primary"], ["code": NSNull()], ["position": 5], ["slot": 3]] {
            var malformed = original
            malformed[3].merge(change) { _, value in value }
            manager.observe(try actionSnapshot(["buttons": malformed]))
            guard await manager.enable(.showDesktop, for: front) == .unavailable,
                  manager.press(front) == .passThrough else {
                throw Failure("accepted unconfirmed, ambiguous or protected source: " + String(describing: change))
            }
        }
        for fields: JSONFields in [["status": "ambiguous"], ["model": "different"], ["id": "usb:other"],
                                   ["connection": "dongle"], ["profile": 2], ["replay": false], ["buttons": NSNull()]] {
            manager.observe(try actionSnapshot(fields))
            guard await manager.enable(.showDesktop, for: front) == .unavailable else {
                throw Failure("non-replay or unrelated AP targeted")
            }
        }
        guard target.prompts.isEmpty, target.attempts.isEmpty else { throw Failure("unexpected system request") }
        print("PASS ambiguous, unverified, primary, unrelated and non-replay clicks remain untouched")
    }
}
