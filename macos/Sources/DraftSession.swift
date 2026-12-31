import Foundation

/// A recovery read may discard a previous device's draft only after
/// re-observing the selectors the user just confirmed on this connection.
struct SessionTarget: Equatable {
    let id: String
    let profile: Int
    let stage: Int
    let replay: Bool

    init?(_ reading: JSONFields) {
        guard DeviceSnapshot.isWiredAP(reading),
              let id = reading["id"] as? String, !id.isEmpty,
              let profile = integer(reading["profile"]), (1...5).contains(profile),
              let stage = integer(reading["activeStage"]), (1...4).contains(stage),
              let replay = boolean(reading["replay"]) else { return nil }
        self.id = id
        self.profile = profile
        self.stage = stage
        self.replay = replay
    }
}

/// A receipt belongs to the submitted device and profile, even after the
/// editing window goes away. Never infer that an ordinary draft was sent.
private struct IncompleteApply {
    let temporary: [String]
    let uncertain: [String]
    private let baseline: JSONFields
    let saveUnconfirmed: Bool
    private let sent: SettingsChanges

    init?(_ receipt: ApplyReceipt, submitted: SettingsChanges, baseline: JSONFields) {
        temporary = receipt.status == "partial" ? receipt.applied : []
        // A lost save echo may be followed by a successful read of the
        // original value. Do not mask that value with the retry draft.
        saveUnconfirmed = receipt.status == "unconfirmed" && !receipt.pending.isEmpty
        if receipt.status == "unconfirmed" {
            uncertain = submitted.names.filter { !receipt.pending.contains($0) }
        } else {
            uncertain = receipt.uncertain
        }
        let review = saveUnconfirmed ? submitted.names : temporary + uncertain
        guard let sent = submitted.subset(review) else { return nil }
        self.sent = sent
        self.baseline = baseline
    }

    func belongs(to reading: JSONFields) -> Bool {
        DeviceSnapshot.isWiredAP(reading) &&
            reading["id"] as? String == baseline["id"] as? String &&
            (integer(reading["profile"]) == integer(baseline["profile"]) ||
             (sent.practice?.targetProfile != nil && sent.practice?.targetProfile == integer(reading["profile"]) &&
              boolean(reading["replay"]) == true && PracticeEdit.hasProfileReadback(reading))) &&
            boolean(reading["replay"]) == boolean(baseline["replay"])
    }

    func replacement(in reading: JSONFields) -> SessionTarget? {
        guard let target = SessionTarget(reading),
              let prior = baseline["id"] as? String, target.id != prior,
              target.replay == boolean(baseline["replay"]) else { return nil }
        return target
    }

    /// A fresh reading must show the actual result even if the device reverted.
    func resolves(with reading: JSONFields) -> Bool {
        belongs(to: reading) && sent.rejection(in: reading) == nil
    }
}

/// One in-memory draft for one confirmed device session. Invalidation is
/// sticky until the user explicitly discards it, even if the same AP returns.
struct DraftSession {
    private(set) var changes: SettingsChanges?
    private var invalidation: String?
    private var original: JSONFields?
    private var awaitingRead: SettingsChanges?
    private var incomplete: IncompleteApply?
    private var reviewing = false

    var conflict: String? { incomplete == nil ? invalidation : "uncertain" }

    func replacement(in reading: JSONFields) -> SessionTarget? {
        incomplete?.replacement(in: reading)
    }

    /// Acknowledgment belongs to one explicit refresh, not a future push.
    mutating func beginReview() -> Bool {
        reviewing = incomplete != nil
        return reviewing
    }

    mutating func cancelReview() { reviewing = false }

    mutating func update(_ edits: SettingsChanges, in snapshot: JSONFields) -> String? {
        if edits.fields.isEmpty {
            // Discarding local edits cannot undo or acknowledge a device write.
            changes = nil
            awaitingRead = nil
            original = nil
            invalidation = nil
            return nil
        }
        if let reason = conflict ?? edits.rejection(in: snapshot) { return reason }
        awaitingRead = nil
        changes = edits
        original = snapshot
        return nil
    }

    mutating func check(_ snapshot: JSONFields) {
        if reviewing {
            reviewing = false
            if incomplete?.resolves(with: snapshot) == true { incomplete = nil }
        }
        if let pending = awaitingRead {
            awaitingRead = nil
            // Keep only the untouched fields whose own dependencies are still valid.
            let safe = pending.names.filter { name in
                pending.subset([name])?.rejection(in: snapshot, comparedTo: original) == nil
            }
            changes = pending.subset(safe)
            if changes == nil { invalidation = pending.rejection(in: snapshot, comparedTo: original) }
            original = changes == nil ? nil : snapshot
        }
        if let reason = changes?.rejection(in: snapshot, comparedTo: original) { invalidate(reason) }
    }

    mutating func reconcile(_ receipt: ApplyReceipt, submitted: SettingsChanges, baseline: JSONFields) {
        // Switching is a one-shot, separately confirmed command. A rejected
        // switch must never be restored or submitted as a settings draft.
        let pending = submitted.practice?.targetProfile == nil ? changes?.subset(receipt.pending) : nil
        // A disconnect may have discarded the draft before the late result.
        // Only the actual submission can identify fields at risk.
        incomplete = IncompleteApply(receipt, submitted: submitted, baseline: baseline)
        changes = nil
        awaitingRead = pending
        if pending == nil {
            original = nil
        } else if receipt.status == "partial" {
            // The next power command depends on both values. Accept the
            // confirmed companion only if the new reading matches our target.
            for key in ["idle", "low"] where receipt.applied.contains(key) {
                original?[key] = submitted.fields[key]
            }
        }
        reviewing = false
        invalidation = nil
        if let current = receipt.snapshot?.body { check(current) }
    }

    mutating func invalidate(_ reason: String) {
        guard changes != nil || awaitingRead != nil else { return }
        changes = nil
        awaitingRead = nil
        original = nil
        invalidation = reason
    }

    func decorate(_ snapshot: JSONFields) -> JSONFields {
        var result = snapshot
        result["canStartNewSession"] = replacement(in: snapshot) != nil ? true : nil
        if let incomplete, snapshot["status"] as? String == "online", !incomplete.belongs(to: snapshot) {
            result["draftConflict"] = "previousTarget"
            for field in ["uncertain", "temporary", "saveUnconfirmed", "draft"] { result.removeValue(forKey: field) }
            return result
        }
        let temporary = incomplete?.temporary ?? []
        let uncertain = incomplete?.uncertain ?? []
        result["temporary"] = temporary.isEmpty ? nil : temporary
        result["uncertain"] = uncertain.isEmpty ? nil : uncertain
        let holdRetry = incomplete?.saveUnconfirmed == true
        result["saveUnconfirmed"] = holdRetry ? true : nil
        result["draft"] = holdRetry || changes?.practice?.targetProfile != nil ? nil : changes?.fields
        result["draftConflict"] = uncertain.isEmpty ? invalidation : "uncertain"
        return result
    }
}
