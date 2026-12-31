//! A missing reply is not evidence that a command was ignored. Keep the
//! already observed results separate from operations that were never sent.
use super::plan::Step;
use serde_json::{json, Value};

pub(super) fn failure(reason: &str, pending: &[&str]) -> Value {
    let status = match reason {
        "invalid" | "capability" | "busy" | "confirmDiscard" => "blocked",
        "changedDevice" | "changedValue" | "changedProfile" | "missingOriginal"
        | "disconnected" | "ambiguous" | "staleRevision" => "conflict",
        _ => "failed",
    };
    json!({"v":1,"status":status,"reason":reason,"applied":[],"pending":pending})
}

pub(super) fn interrupted(
    reason: &str,
    applied: &[&str],
    uncertain: &[&str],
    remaining: &[Step],
) -> Value {
    status(reason, applied, uncertain, vec![], remaining)
}

// A physical override is evidence against the last confirmed stage only
// when that specific value differs from the final same-profile sample.
pub(super) fn stage_conflict(
    stage: u8,
    last: &Value,
    applied: &[&str],
    uncertain: &[&str],
    remaining: &[Step],
) -> Value {
    if last["activeStage"] == stage || !applied.contains(&"activeStage") {
        return interrupted("changedValue", applied, uncertain, remaining);
    }
    let mut still_applied = applied.to_vec();
    still_applied.retain(|&field| field != "activeStage");
    status(
        "changedValue",
        &still_applied,
        uncertain,
        vec!["activeStage"],
        remaining,
    )
}

// A later snapshot may show that an earlier edit reverted or became
// unreadable. Prefer the latest observation whenever it is available.
pub(super) fn observed(
    reason: &str,
    attempted: &[Step],
    remaining: &[Step],
    settings: &squire_core::settings::Settings,
    snapshot: Value,
) -> Value {
    let mut applied = Vec::new();
    let mut uncertain = Vec::new();
    let mut pending = Vec::new();
    for step in attempted {
        for &field in &step.fields {
            match step.effect(field, settings, &snapshot) {
                Some(true) => applied.push(field),
                Some(false) => pending.push(field),
                None => uncertain.push(field),
            }
        }
    }
    let mut result = status(reason, &applied, &uncertain, pending, remaining);
    result["snapshot"] = snapshot;
    result
}

fn status(
    reason: &str,
    applied: &[&str],
    uncertain: &[&str],
    mut pending: Vec<&str>,
    remaining: &[Step],
) -> Value {
    pending.extend(remaining.iter().flat_map(|s| s.fields.iter().copied()));
    let status = if applied.is_empty() {
        "failed"
    } else {
        "partial"
    };
    let mut result = json!({"v":1,"status":status,"reason":reason,
        "applied":applied,"pending":pending});
    if !uncertain.is_empty() {
        result["uncertain"] = json!(uncertain);
    }
    result
}

pub(super) fn unconfirmed(reason: &str, applied: &[&str]) -> Value {
    json!({"v":1,"status":"unconfirmed","reason":reason,"applied":applied,"pending":[]})
}
