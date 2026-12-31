import Foundation

struct ApplyReceipt {
    let status: String
    let reason: String?
    let applied: [String]
    let pending: [String]
    let uncertain: [String]
    var snapshot: DeviceSnapshot?

    init(_ status: String, _ reason: String? = nil, applied: [String] = [], pending: [String] = [],
         uncertain: [String] = []) {
        self.status = status
        self.reason = reason
        self.applied = applied
        self.pending = pending
        self.uncertain = uncertain
    }

    var fields: JSONFields {
        var result: JSONFields = ["v": 1, "status": status, "applied": applied, "pending": pending]
        result["reason"] = reason
        if !uncertain.isEmpty { result["uncertain"] = uncertain }
        return result
    }

    #if KERIS_INTERACTIVE
    static func decode(_ data: Data?, baseline: JSONFields, changes: SettingsChanges) -> ApplyReceipt {
        let unknown = ApplyReceipt("unconfirmed", "uncertain", uncertain: changes.names)
        guard let data, let body = try? JSONSerialization.jsonObject(with: data) as? JSONFields,
              integer(body["v"]) == 1, let status = body["status"] as? String,
              ["saved", "switched", "unchanged", "blocked", "conflict", "partial", "unconfirmed", "failed"].contains(status),
              let applied = body["applied"] as? [String], let pending = body["pending"] as? [String],
              let uncertain = (body["uncertain"] ?? [String]()) as? [String] else { return unknown }
        let target = changes.practice?.targetProfile
        guard status != "switched" || target != nil, status != "saved" || target == nil else { return unknown }
        let listed = applied + pending + uncertain
        guard Set(listed).isSubset(of: changes.names), Set(listed).count == listed.count else { return unknown }
        var receipt = ApplyReceipt(status, body["reason"] as? String, applied: applied, pending: pending,
                                   uncertain: uncertain)
        if let raw = body["snapshot"] as? JSONFields,
           let encoded = try? JSONSerialization.data(withJSONObject: raw) {
            let snapshot = DeviceSnapshot(data: encoded)
            if raw["status"] as? String == "online", snapshot.status != .online { return unknown }
            if snapshot.status == .online {
                guard raw["id"] as? String == baseline["id"] as? String,
                      raw["model"] as? String == baseline["model"] as? String,
                      raw["connection"] as? String == baseline["connection"] as? String,
                      integer(raw["profile"]) == (status == "switched" ? target : integer(baseline["profile"])),
                      boolean(raw["replay"]) == boolean(baseline["replay"]) else { return unknown }
            }
            receipt.snapshot = snapshot
        }
        if status == "saved" || status == "switched" || status == "unchanged" {
            guard let snapshot = receipt.snapshot, snapshot.status == .online,
                  pending.isEmpty, uncertain.isEmpty, changes.matches(snapshot.body),
                  status == "unchanged" || applied.sorted() == changes.names else { return unknown }
            if status == "switched" && !PracticeEdit.hasProfileReadback(snapshot.body) { return unknown }
            if changes.practice?.preservesOtherButtons(from: baseline, in: snapshot.body) == false { return unknown }
            if let before = integer(baseline["replayGeneration"]), status != "unchanged" {
                guard before > 0, before < Int.max, integer(snapshot.body["replayGeneration"]) == before + 1 else {
                    return unknown
                }
            }
        }
        return receipt
    }
    #endif
}
