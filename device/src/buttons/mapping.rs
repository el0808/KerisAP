use super::{Action, POSITIONS};
use crate::ReplaySession;
use serde_json::{json, Value};

impl ReplaySession {
    /// Try one ordinary-layer binding in this fixture. The source comes from the
    /// physical key, even if its current action has been reassigned.
    pub fn map_button(&mut self, revision: u64, position: u8, code: u16) -> Value {
        let field = format!("buttons.{position}");
        let reject = |status: &str, reason: &str| {
            json!({"v":1, "status":status,
            "reason":reason, "applied":[], "pending":[field]})
        };
        let Some(index) = position
            .checked_sub(1)
            .map(usize::from)
            .filter(|&i| i < POSITIONS.len())
        else {
            return reject("blocked", "invalid");
        };
        let Some(target) = Action::decode(code) else {
            return reject("blocked", "capability");
        };
        if self.snapshot()["revision"] != revision {
            return reject("conflict", "staleRevision");
        }
        let before = self.snapshot().clone();
        let Some(original) = before["buttons"]
            .as_array()
            .filter(|items| items.len() == POSITIONS.len())
        else {
            return reject("conflict", "missingOriginal");
        };
        if original[index]["action"].is_null() {
            return reject("blocked", "unknownAction");
        }
        // Explicit simulator actions must permit both applying and restoring.
        if before["replayGeneration"].is_number() {
            let allowed = before["capabilities"]["buttonActions"].as_object();
            if original[index]["verified"] != true
                || !allowed.is_some_and(|options| {
                    options.values().any(|v| *v == code)
                        && options.values().any(|v| *v == original[index]["code"])
                })
            {
                return reject("blocked", "capability");
            }
        }
        let primary_count = original
            .iter()
            .filter(|button| button["code"] == Action::Primary as u16)
            .count();
        if primary_count == 0 {
            return reject("blocked", "missingPrimary");
        }
        if primary_count == 1
            && original[index]["code"] == Action::Primary as u16
            && target != Action::Primary
        {
            return reject("blocked", "lastPrimary");
        }
        self.refresh();
        if let Err(reason) = self.same_target(&before) {
            return reject("conflict", reason);
        }
        if self.snapshot()["buttons"] != before["buttons"] {
            return reject("conflict", "changedValue");
        }
        if original[index]["code"] == code {
            return json!({"v":1,"status":"unchanged","applied":[],"pending":[],"snapshot":self.snapshot()});
        }
        let mut expected = before["buttons"].clone();
        expected[index]["code"] = code.into();
        expected[index]["action"] = json!(target);
        let (_, source) = POSITIONS[index];
        let sent = self.send_binding(source as u16, code);
        self.refresh();
        if let Err(reason) = self.same_target(&before) {
            return json!({"v":1,"status":"failed","reason":reason,"applied":[],"pending":[],
                          "uncertain":[field],"snapshot":self.snapshot()});
        }
        let observed = &self.snapshot()["buttons"];
        let preserved = |sample: &Value| {
            crate::apply::SETTINGS_GROUPS
                .into_iter()
                .flatten()
                .all(|&key| sample[key] == before[key])
        };
        if sent.is_err() || *observed != expected || !preserved(self.snapshot()) {
            let reason = sent.err().unwrap_or("readback");
            if observed[index]["code"] == code {
                return json!({"v":1, "status":"partial", "reason":reason, "applied":[field],
                              "pending":[], "snapshot":self.snapshot()});
            }
            let mut result = reject("failed", reason);
            result["snapshot"] = self.snapshot().clone();
            return result;
        }
        let saved = self.save();
        self.refresh();
        let target = self.same_target(&before);
        let confirmed =
            target.is_ok() && self.snapshot()["buttons"] == expected && preserved(self.snapshot());
        if saved.is_err() || !confirmed {
            let reason = target.err().or(saved.err()).unwrap_or("readback");
            let applied = if confirmed {
                vec![field.as_str()]
            } else {
                Vec::new()
            };
            let uncertain = if confirmed {
                Vec::new()
            } else {
                vec![field.as_str()]
            };
            return json!({"v":1,"status":"unconfirmed","reason":reason,"applied":applied,
                          "uncertain":uncertain,"pending":[],"snapshot":self.snapshot()});
        }
        json!({"v":1,"status":"saved","applied":[field],"pending":[],"snapshot":self.snapshot()})
    }
}
