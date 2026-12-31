//! An explicit test fixture may opt into reversible board-profile transitions.
//! A profile number alone never enables switching.
mod session;
use serde_json::{json, Value};
pub use session::ReplaySession;

pub(crate) fn complete(board: &Value) -> bool {
    [
        "profile",
        "activeStage",
        "rate",
        "snap",
        "angle",
        "idle",
        "low",
        "buttons",
        "dpiColors",
    ]
    .iter()
    .all(|key| !board[key].is_null())
        && (!board["debounce"].is_null()
            || board["capabilities"]["sensor"]["debounce"] == "unsupported")
        && board["light"]["mode"].is_string()
        && board["light"]["mode"] != "unknown"
        && board["light"]["brightness"].is_number()
        && board["light"]["color"].is_string()
        && board["dpi"]
            .as_array()
            .is_some_and(|stages| stages.len() == 4 && stages.iter().all(Value::is_number))
        && board["dpiXY"]
            .as_array()
            .is_some_and(|axes| axes.len() == 4 && axes.iter().all(Value::is_array))
}

impl ReplaySession {
    pub fn switch_profile(&mut self, revision: u64, profile: u8, discard_draft: bool) -> Value {
        let before = self.snapshot().clone();
        let mut result = self.change(&before, revision, profile, discard_draft);
        let status = result["status"].as_str();
        let uncertain = status == Some("failed")
            && (result["snapshot"]["profile"] != before["profile"]
                || result["snapshot"]["id"] != before["id"]);
        let pending = !uncertain && !matches!(status, Some("switched" | "unchanged"));
        result["applied"] = if status == Some("switched") {
            json!(["profile"])
        } else {
            json!([])
        };
        result["pending"] = if pending {
            json!(["profile"])
        } else {
            json!([])
        };
        if uncertain {
            result["uncertain"] = json!(["profile"]);
        }
        result
    }

    fn change(&mut self, before: &Value, revision: u64, profile: u8, discard_draft: bool) -> Value {
        if before["revision"] != revision {
            return json!({"v":1,"status":"conflict","reason":"staleRevision"});
        }
        let profiles = self.simulated_profiles();
        if !profiles
            .iter()
            .enumerate()
            .all(|(index, n)| (1..=5).contains(n) && !profiles[..index].contains(n))
            || !profiles.contains(&profile)
            || !profiles.iter().any(|&n| before["profile"] == n)
        {
            return json!({"v":1,"status":"blocked","reason":"capability"});
        }
        if before["profile"] == profile {
            return json!({"v":1,"status":"unchanged","snapshot":before});
        }
        if !discard_draft {
            return json!({"v":1,"status":"blocked","reason":"confirmDiscard"});
        }
        self.refresh();
        if let Err(reason) = self.same_target(before) {
            return json!({"v":1,"status":"conflict","reason":reason,"snapshot":self.snapshot()});
        }
        if !complete(before) || !complete(self.snapshot()) {
            return json!({"v":1,"status":"conflict","reason":"missingOriginal","snapshot":self.snapshot()});
        }
        let sent = self.send_profile(profile);
        self.refresh();
        // Always show the newly observed board state. Never save the old
        // profile's edits or infer success from an acknowledgement alone.
        let confirmed = self.same_device(before).and(sent);
        if confirmed.is_err() || self.snapshot()["profile"] != profile {
            return json!({"v":1,"status":"failed","reason":confirmed.err().unwrap_or("readback"),"snapshot":self.snapshot()});
        }
        if !complete(self.snapshot()) {
            return json!({"v":1,"status":"failed","reason":"missingOriginal","snapshot":self.snapshot()});
        }
        json!({"v":1,"status":"switched","snapshot":self.snapshot()})
    }
}
