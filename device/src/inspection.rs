//! Only this one-shot entry point may initiate a candidate hardware read.
//! The native host supplies only a prior instance fingerprint and selectors.
//! No HID bytes, device paths or target addresses come from the UI.
mod target;

use crate::{buttons, probe, receivers, replay::Replay, stage};
use serde_json::{json, Value};
use squire_core::registry::Connection;
use squire_core::transport::Transport;
use squire_io::{hidapi_backend::HidApiTransport, lock::DeviceLock};
use target::{Expected, Source};

pub(crate) fn run(
    name: &str,
    rest: &[String],
    input: Option<&str>,
) -> Result<Value, Box<dyn std::error::Error>> {
    let route = match name {
        "buttons" => Connection::Wired,
        "dongle" => Connection::Dongle,
        "omni" => Connection::Omni,
        _ => return Err("invalid inspection".into()),
    };
    let (result, simulated) = match Source::parse(route, rest, input)? {
        Source::Replay(path, expected) => {
            let bus = Replay::load(&std::fs::read(path)?)?;
            let report = inspect(&bus, route, expected.as_ref());
            eprintln!("{}", json!(*bus.trace.borrow()));
            (report, true)
        }
        Source::Hardware(expected) => {
            let report = match HidApiTransport::new() {
                Ok(bus) => {
                    let lock = bus.lock();
                    if lock
                        .downcast_ref::<DeviceLock>()
                        .is_some_and(|l| l.is_held())
                    {
                        inspect(&bus, route, Some(&expected))
                    } else {
                        failure("busy")
                    }
                }
                Err(_) => failure("transport"),
            };
            (report, false)
        }
    };
    let mut report = crate::tag(result, simulated);
    if report["reason"].is_null() {
        match report["status"].as_str() {
            Some("offline") => report["reason"] = json!("disconnected"),
            Some("ambiguous") => report["reason"] = json!("multiple"),
            _ => (),
        }
    }
    report["inspection"] = json!(name);
    report["capabilities"]["editable"] = json!([]);
    report["capabilities"]["writable"] = json!([]);
    Ok(report)
}

fn failure(reason: &str) -> Value {
    json!({"v":1,"status":"error","reason":reason})
}

fn inspect(
    bus: &dyn receivers::ReceiverBus,
    route: Connection,
    expected: Option<&Expected>,
) -> Value {
    if route != Connection::Wired {
        return receivers::inspect(bus, route, expected.map(|e| e.id.as_str()));
    }
    let path = match probe::select(bus) {
        Ok(path) => path,
        Err(state) => return state,
    };
    if expected.is_some_and(|e| e.id != probe::instance(&path)) {
        return failure("device-changed");
    }
    let report =
        read_buttons(bus, &path, expected.and_then(|e| e.selectors)).unwrap_or_else(failure);
    if probe::select(bus).as_ref() != Ok(&path) {
        return failure("device-changed");
    }
    report
}

fn read_buttons(
    bus: &dyn Transport,
    path: &str,
    expected: Option<[u8; 2]>,
) -> Result<Value, &'static str> {
    let sessions = probe::sessions()?;
    let mut handle = bus.open(path).map_err(|_| "open")?;
    let dev = handle.as_mut();
    let (mut report, _) = probe::read(&sessions, path, dev, probe::Scope::Snapshot)?;
    if report["profile"].is_null() || report["activeStage"].is_null() {
        return Err("missingOriginal");
    }
    if report["issues"]
        .as_object()
        .is_some_and(|issues| issues.values().any(|r| r == "io"))
    {
        return Err("io");
    }
    // A physical switch can happen while the other settings are being
    // collected. Check immediately before the candidate query as well.
    if let Some([profile, stage]) = expected {
        if report["profile"] != profile
            || report["activeStage"] != stage
            || stage::read_on_handle(&sessions, dev)? != [profile, stage]
        {
            return Err("device-changed");
        }
    }
    if probe::select(bus).as_deref().ok() != Some(path) {
        return Err("device-changed");
    }
    let positions = buttons::read_on_handle(dev, true)?;
    let [profile, stage] = stage::read_on_handle(&sessions, dev)?;
    if report["profile"] != profile || report["activeStage"] != stage {
        return Err("device-changed");
    }
    report["buttons"] = positions;
    Ok(report)
}
