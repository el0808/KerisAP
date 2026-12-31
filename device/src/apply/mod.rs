//! Wired AP settings. The read-only build omits this module entirely.
mod guard;
mod outcome;
mod plan;
mod request;
pub(crate) mod session;
mod transaction;
mod transport;

use crate::replay::Replay;
use outcome::failure;
use request::Request;
use serde_json::{json, Value};
use transaction::execute;

/// Settings checked for collateral changes. Each operation separately
/// verifies device / profile identity and decides whether gaps are allowed.
pub(crate) const SETTINGS_GROUPS: [&[&str]; 4] = [
    &["rate", "angle", "snap", "debounce"],
    &["activeStage", "dpi", "dpiXY", "dpiColors"],
    &["idle", "low"],
    &["light"],
];

const EDITABLE: [&str; 8] = [
    "rate",
    "activeStage",
    "dpi",
    "snap",
    "angle",
    "idle",
    "low",
    "light",
];
const LOGO_MODES: [&str; 5] = ["static", "breathing", "color-cycle", "react", "battery"];

pub(super) fn capabilities(snapshot: &mut Value, replay: bool) {
    if snapshot["status"] != "online" || !snapshot["capabilities"].is_object() {
        return;
    }
    // Every transaction checks both selectors, even for non-DPI settings.
    let enabled = if snapshot["profile"].is_null() || snapshot["activeStage"].is_null() {
        &[][..]
    } else if replay || cfg!(feature = "validation") {
        &EDITABLE[..]
    } else {
        crate::verified::writable()
    };
    let writable: Vec<_> = EDITABLE
        .into_iter()
        .filter(|field| enabled.contains(field) && available(snapshot, field))
        .collect();
    let mut modes = LOGO_MODES.to_vec();
    modes.push("off"); // Preview only. No off command is registered on the AP.
    let caps = &mut snapshot["capabilities"];
    caps["editable"] = json!(EDITABLE);
    caps["writable"] = json!(writable);
    caps["lightModes"] = json!(modes);
}

fn available(s: &Value, field: &str) -> bool {
    match field {
        "dpi" => {
            s["dpiColors"].is_array()
                && s["dpi"]
                    .as_array()
                    .is_some_and(|a| a.iter().any(Value::is_number))
        }
        "low" | "idle" => s["idle"].is_number() && s["low"].is_number(),
        "light" => {
            s["light"]["mode"]
                .as_str()
                .is_some_and(|m| LOGO_MODES.contains(&m))
                && s["light"]["brightness"].is_number()
                && s["light"]["color"].is_string()
        }
        _ => !s[field].is_null(),
    }
}

pub(super) fn run(input: &str, replay: Option<&str>) -> Value {
    let Some(request) = Request::parse(input) else {
        return failure("invalid", &[]);
    };
    let pending = &request.changes.fields();
    if request.baseline.get("replayGeneration").is_some() {
        return failure("changedDevice", pending);
    }
    if let Err(reason) = guard::source(&request.baseline, replay.is_some()) {
        return failure(reason, pending);
    }
    if pending.is_empty() {
        return json!({"v":1,"status":"unchanged","applied":[],"pending":[]});
    }
    let result = if let Some(path) = replay {
        let Some(sim) = std::fs::read(path)
            .ok()
            .and_then(|s| serde_json::from_slice::<Replay>(&s).ok())
            .filter(|sim| !sim.stateful)
        else {
            return failure("transport", pending);
        };
        let result = execute(&request, &sim, true);
        eprintln!("{}", json!(*sim.trace.borrow()));
        result
    } else {
        let allowed = if cfg!(feature = "validation") {
            pending.len() == 1
        } else {
            pending
                .iter()
                .all(|k| crate::verified::writable().contains(&request::capability(k)))
        };
        if !allowed
            || !pending
                .iter()
                .all(|key| guard::authorized(&request.baseline, request::capability(key)))
        {
            return failure("capability", pending);
        }
        let Ok(usb) = squire_io::hidapi_backend::HidApiTransport::new() else {
            return failure("transport", pending);
        };
        execute(&request, &usb, false)
    };
    result.unwrap_or_else(|reason| failure(reason, pending))
}
