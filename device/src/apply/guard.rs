use crate::probe::{self, MODEL};
use serde_json::Value;
use squire_core::transport::Transport;

pub(super) fn source(baseline: &Value, replay: bool) -> Result<(), &'static str> {
    if baseline["status"] != "online" {
        return Err("disconnected");
    }
    if baseline["v"] != 1
        || baseline["model"] != MODEL
        || baseline["connection"] != "wired"
        || baseline.get("receiver").is_some()
        || baseline.get("receiverId").is_some()
        || baseline.get("inspection").is_some()
        || baseline["replay"] != replay
        || !baseline["id"].is_string()
    {
        return Err("changedDevice");
    }
    if !baseline["revision"].as_u64().is_some_and(|n| n > 0)
        || !baseline["timestamp"].as_u64().is_some_and(|n| n > 0)
    {
        return Err("staleRevision");
    }
    if !matches!(baseline["profile"].as_u64(), Some(1..=5)) {
        return Err("missingOriginal");
    }
    Ok(())
}

pub(super) fn unique(bus: &dyn Transport, base: &Value) -> Result<String, &'static str> {
    let path = probe::select(bus).map_err(|state| {
        if state["status"] == "ambiguous" {
            "ambiguous"
        } else {
            "disconnected"
        }
    })?;
    if probe::instance(&path) != base["id"] {
        return Err("changedDevice");
    }
    Ok(path)
}

pub(super) fn comparison(base: &Value, fresh: &Value, field: &str) -> Result<(), &'static str> {
    if base[field].is_null() || fresh[field].is_null() {
        return Err("missingOriginal");
    }
    if fresh[field] != base[field] {
        return Err(if field == "profile" {
            "changedProfile"
        } else {
            "changedValue"
        });
    }
    Ok(())
}

pub(super) fn authorized(snapshot: &Value, field: &str) -> bool {
    ["editable", "writable"].iter().all(|key| {
        snapshot["capabilities"][key]
            .as_array()
            .is_some_and(|a| a.iter().any(|f| f == field))
    })
}

pub(super) fn transport(snapshot: &Value) -> Result<(), &'static str> {
    // Unknown optional fields are independent. A broken handle is not.
    if let Some(issues) = snapshot["issues"].as_object() {
        if issues.values().any(|reason| reason == "io") {
            return Err("io");
        }
        if issues.values().any(|reason| reason == "protocol") {
            return Err("protocol");
        }
    }
    Ok(())
}

pub(super) fn choices(
    base: &Value,
    fresh: &Value,
    key: &str,
    from: &Value,
    to: Value,
) -> Result<(), &'static str> {
    // Both directions must be supported. The original value is also the
    // destination when an operator restores this setting during validation.
    if [base, fresh].iter().all(|s| {
        s["capabilities"][key]
            .as_array()
            .is_some_and(|options| options.contains(from) && options.contains(&to))
    }) {
        Ok(())
    } else {
        Err("capability")
    }
}
