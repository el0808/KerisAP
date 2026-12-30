mod fields;
mod probe;
mod replay;
mod wire;

use probe::{snapshot, Scope};
use serde_json::json;
use squire_io::hidapi_backend::HidApiTransport;

/// Run one observation. Only the two exact live forms construct a HID transport.
/// Replay errors never fall back to a real device.
pub fn run(args: &[String]) -> Result<serde_json::Value, Box<dyn std::error::Error>> {
    let mut result = match args {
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
            let replay: replay::Replay = serde_json::from_slice(&std::fs::read(path)?)?;
            let report = snapshot(&replay, scope);
            eprintln!("{}", serde_json::to_string(&*replay.trace.borrow())?);
            report
        }
        _ => return Err("expected --snapshot | --battery | --replay FIXTURE [--battery]".into()),
    };
    // This command owns a one-observation session. The host assigns its
    // own monotonically increasing revision when merging child sessions.
    result["revision"] = json!(1);
    result["timestamp"] = json!(std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?.as_millis() as u64);
    result["replay"] = json!(args.first().is_some_and(|x| x == "--replay"));
    Ok(result)
}
