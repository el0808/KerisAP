#[cfg(feature = "interactive")]
mod apply;
mod buttons;
mod fields;
mod inspection;
mod probe;
#[cfg(feature = "interactive")]
mod profiles;
mod receivers;
mod replay;
mod sensor;
#[cfg(feature = "interactive")]
pub use profiles::ReplaySession;
pub mod stage;
#[cfg(feature = "interactive")]
mod verified;
mod wire;

use probe::{snapshot, Scope};
use serde_json::json;
use squire_io::hidapi_backend::HidApiTransport;

pub const REQUEST_LIMIT: usize = 16 * 1024;

/// Run one observation. Only exact live forms construct a HID transport.
/// Replay errors never fall back to a real device.
pub fn run(args: &[String]) -> Result<serde_json::Value, Box<dyn std::error::Error>> {
    let result = match args {
        [flag, name, rest @ ..] if flag == "--inspect" => return inspection::run(name, rest, None),
        [flag] if matches!(flag.as_str(), "--snapshot" | "--battery") => {
            let scope = if flag == "--battery" {
                Scope::Battery
            } else {
                Scope::Snapshot
            };
            match HidApiTransport::new() {
                Ok(transport) => snapshot(&transport, scope),
                Err(_) => json!({"v":1,"status":"error","reason":"transport"}),
            }
        }
        [flag, path, rest @ ..] if flag == "--replay" => {
            let scope = match rest {
                [] => Scope::Snapshot,
                [mode] if mode == "--battery" => Scope::Battery,
                _ => return Err("invalid replay arguments".into()),
            };
            let replay = replay::Replay::load(&std::fs::read(path)?)?;
            let report = replay.report(scope);
            eprintln!("{}", serde_json::to_string(&*replay.trace.borrow())?);
            return Ok(report);
        }
        _ => return Err("expected --snapshot | --battery | --replay FIXTURE [--battery]".into()),
    };
    Ok(tag(result, false))
}

/// The host supplies the expected target on stdin, separate from CLI options.
/// Any malformed replay option must fail before creating a physical transport.
pub fn inspect_expected(
    args: &[String],
    input: &str,
) -> Result<serde_json::Value, Box<dyn std::error::Error>> {
    match args {
        [flag, name, guard, rest @ ..] if flag == "--inspect" && guard == "--expected" => {
            inspection::run(name, rest, Some(input))
        }
        _ => Err("invalid inspection request".into()),
    }
}

fn tag(mut result: serde_json::Value, replay: bool) -> serde_json::Value {
    // This command owns a one-observation session. The host assigns its
    // own monotonically increasing revision when merging child sessions.
    result["revision"] = json!(1);
    result["timestamp"] = json!(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64);
    result["replay"] = json!(replay);
    #[cfg(feature = "interactive")]
    if result["connection"] == "wired" {
        apply::capabilities(&mut result, replay);
    }
    result
}

/// Typed AP transaction. Only the interactive build links the writer.
/// A replay path always selects the simulated transport, even on errors.
#[cfg(feature = "interactive")]
pub fn apply(request: &str, replay: Option<&str>) -> String {
    apply::run(request, replay).to_string()
}

/// Edit an opt-in, private simulation copy. No live fallback exists.
#[cfg(feature = "interactive")]
pub fn apply_replay_session(request: &str, path: &str) -> String {
    apply::session::run(request, path).to_string()
}
