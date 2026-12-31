import Foundation

/// An observation after reconnection can disagree with a confirmed save.
/// It never grants permission to write or restores the previous settings.
struct PersistenceCheck {
    private struct Saved {
        let id: String
        let profile: Int
        let edits: SettingsChanges
    }

    private var saved: Saved?
    private var reconnecting = false

    mutating func remember(_ changes: SettingsChanges, in snapshot: JSONFields) {
        guard let id = snapshot["id"] as? String, let profile = integer(snapshot["profile"]) else { return }
        var combined = changes
        if let last = saved, last.id == id, last.profile == profile,
           let retained = last.edits.subset(last.edits.names.filter({ name in
               // A new confirmed save supersedes any earlier value that was
               // explicitly changed in between, including by the DPI switch.
               guard let field = last.edits.subset([name]) else { return false }
               return field.rejection(in: snapshot) != nil || field.matches(snapshot)
           })) {
            var fields = retained.fields.merging(changes.fields) { _, current in current }
            let dpi = retained.dpi.merging(changes.dpi) { _, current in current }
            if !dpi.isEmpty { fields["dpi"] = dpi }
            combined = SettingsChanges(fields) ?? changes
        }
        saved = Saved(id: id, profile: profile, edits: combined)
        reconnecting = false
    }

    mutating func disconnected() { reconnecting = true }

    mutating func check(_ snapshot: inout JSONFields) {
        guard reconnecting, let saved, snapshot["status"] as? String == "online" else { return }
        reconnecting = false
        guard saved.id == snapshot["id"] as? String, saved.profile == integer(snapshot["profile"]),
              saved.edits.rejection(in: snapshot) == nil else {
            snapshot["persistenceWarning"] = "unverified"
            return
        }
        if !saved.edits.matches(snapshot) { snapshot["persistenceWarning"] = true }
    }
}
