//! One advisory profile / DPI observation. Only the full snapshot is ever
//! presented as confirmed state. This path cannot change the device.
use crate::probe::{self, MODEL};
use crate::replay::Replay;
use crate::wire::SETTINGS;
use squire_core::registry::Connection;
use squire_core::session::Sessions;
use squire_core::settings::Settings;
use squire_core::transport::{HidDevice, Transport};
use squire_io::hidapi_backend::HidApiTransport;
use squire_io::lock::DeviceLock;
use std::sync::OnceLock;

// Only cache the validated model registry inside the read-only stage feed.
// Every observation still selects a fresh path and owns its transport lock.
// Never share a writable session, a device handle, or the observed values.
static STAGE_REGISTRY: OnceLock<Option<Sessions>> = OnceLock::new();

pub fn sample(replay: Option<&str>) -> Option<[u8; 2]> {
    match replay {
        Some(path) => {
            let bus: Replay = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
            read(&bus)
        }
        None => {
            let bus = HidApiTransport::new().ok()?;
            let guard = bus.lock();
            if !guard.downcast_ref::<DeviceLock>()?.is_held() {
                return None;
            }
            read(&bus)
        }
    }
}

fn read(bus: &dyn Transport) -> Option<[u8; 2]> {
    let path = probe::select(bus).ok()?;
    let sessions = STAGE_REGISTRY
        .get_or_init(|| probe::sessions().ok())
        .as_ref()?;
    let reading = {
        let mut handle = bus.open(&path).ok()?;
        read_on_handle(sessions, handle.as_mut()).ok()?
    };
    (probe::select(bus).ok()? == path).then_some(reading)
}

/// Read one registered profile report. Callers own the lock, handle and
/// session. In particular, a transaction never borrows the feed's registry.
pub(crate) fn read_on_handle(
    sessions: &Sessions,
    handle: &mut dyn HidDevice,
) -> Result<[u8; 2], &'static str> {
    let target = sessions
        .target(MODEL, Connection::Wired)
        .ok_or("protocol")?;
    let caps = sessions.allowlist().capabilities(MODEL).ok_or("protocol")?;
    let query = SETTINGS
        .iter()
        .find(|q| q.name == "profile")
        .ok_or("protocol")?;
    let mut settings = Settings::new(target.kind, &target.name, "wired");
    // Unlike a shared receiver observation, a wired profile check cannot
    // recover from rejection through a subsequent, potentially stale echo.
    let report = query.registered(sessions, target, handle, true)?;
    caps.parse(&mut settings, query.name, report.payload());
    let m = settings.mouse().ok_or("protocol")?;
    let profile = m
        .profile
        .filter(|n| (1..=5).contains(n))
        .ok_or("missingOriginal")?;
    let stage = m
        .dpi_stage
        .filter(|n| (1..=4).contains(n))
        .ok_or("missingOriginal")?;
    Ok([profile as u8, stage])
}

#[cfg(all(test, feature = "interactive"))]
#[test]
fn simulated_apply_cannot_grant_the_observer_write_acceptance() {
    use serde_json::{json, Value};
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/rate.json");
    let observe = || {
        assert_eq!(sample(Some(path)), Some([1, 2]));
        let cached = STAGE_REGISTRY.get().unwrap().as_ref().unwrap();
        assert!(!cached.is_accepted(MODEL));
    };
    observe();
    let base = crate::run(&["--replay".into(), path.into()]).unwrap();
    let request = json!({"v":1,"baseline":base,"changes":{"rate":500}});
    let response = crate::apply(&request.to_string(), Some(path));
    assert_eq!(
        serde_json::from_str::<Value>(&response).unwrap()["status"],
        "saved"
    );
    observe();
}
