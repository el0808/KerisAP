use crate::wire::{Read, BATTERY, SETTINGS};
use serde_json::{json, Value};
use squire_core::protocol::Exchange;
use squire_core::routes::Target;
use squire_core::settings::Settings;
use squire_core::transport::{DeviceInfo, HidDevice, Transport, VENDOR_USAGE_PAGE};
use squire_core::{
    registry::{Connection, Registry},
    session::Sessions,
};
use std::collections::BTreeMap;
use std::hash::{DefaultHasher, Hash, Hasher};

pub(crate) const ASUS: u16 = 0x0b05;
pub(crate) const WIRED: u16 = 0x1a66;
pub(crate) const DONGLE: u16 = 0x1a68;
pub(crate) const OMNI: u16 = 0x1ace;

fn paths(devices: Vec<DeviceInfo>, pid: u16, interface: i32) -> impl Iterator<Item = String> {
    // Multiple top-level collections can describe one interface. Every
    // collection sharing its path must be exclusively vendor-defined.
    let mut paths = BTreeMap::new();
    for d in devices {
        let allowed = !d.path.is_empty()
            && d.vendor_id == ASUS
            && d.product_id == pid
            && d.usage_page >= VENDOR_USAGE_PAGE
            && d.interface == Some(interface);
        *paths.entry(d.path).or_insert(true) &= allowed;
    }
    paths.retain(|_, allowed| *allowed);
    paths.into_keys()
}

pub(crate) fn select(bus: &dyn Transport) -> Result<String, Value> {
    let mut candidates = paths(bus.enumerate(ASUS, WIRED), WIRED, 0);
    match (candidates.next(), candidates.next()) {
        (_, Some(_)) => Err(json!({"v":1,"status":"ambiguous"})),
        (Some(path), None) => Ok(path),
        _ => Err(ReceiverPresence::detect(bus).offline()),
    }
}

// USB presence is only a hint. No receiver handle is opened by this path.
pub(crate) enum ReceiverPresence {
    None,
    Dongle(Option<String>),
    Omni(Option<String>),
    Multiple,
}

impl ReceiverPresence {
    pub(crate) fn detect(bus: &dyn Transport) -> Self {
        let dongle = bus.enumerate(ASUS, DONGLE);
        let omni = bus.enumerate(ASUS, OMNI);
        let (devices, pid, interface) = match (dongle.is_empty(), omni.is_empty()) {
            (true, true) => return Self::None,
            (false, true) => (dongle, DONGLE, 0),
            (true, false) => (omni, OMNI, 2),
            (false, false) => return Self::Multiple,
        };
        let mut candidates = paths(devices, pid, interface);
        let path = candidates.next();
        if candidates.next().is_some() {
            Self::Multiple
        } else if pid == DONGLE {
            Self::Dongle(path)
        } else {
            Self::Omni(path)
        }
    }

    pub(crate) fn offline(self) -> Value {
        let (receiver, path) = match self {
            Self::None => return json!({"v":1,"status":"offline"}),
            Self::Dongle(path) => (Connection::Dongle.as_str(), path),
            Self::Omni(path) => (Connection::Omni.as_str(), path),
            Self::Multiple => ("multiple", None),
        };
        let mut report =
            json!({"v":1,"status":"offline","reason":"receiver-only","receiver":receiver});
        if let Some(path) = path {
            report["receiverId"] = json!(receiver_instance(&path));
        }
        report
    }
}

pub(crate) const MODEL: &str = "keris-wireless-aimpoint";
pub enum Scope {
    Battery,
    Snapshot,
}

pub(crate) fn instance(path: &str) -> String {
    // A transport incarnation is enough for freshness checks. No serial,
    // registry path or hardware inventory leaves this process.
    let mut h = DefaultHasher::new();
    path.hash(&mut h);
    format!("usb:{:016x}", h.finish())
}

pub(crate) fn receiver_instance(path: &str) -> String {
    format!("receiver:{}", instance(path))
}

fn error(reason: &str) -> Value {
    json!({"v":1, "status":"error","reason":reason})
}

pub fn snapshot(bus: &dyn Transport, scope: Scope) -> Value {
    let _lock = bus.lock();
    let path = match select(bus) {
        Ok(path) => path,
        Err(status) => return status,
    };
    let report = read_selected(bus, &path, scope).unwrap_or_else(error);
    // Re-check once after closing the handle. A late reply cannot be
    // attributed to a replacement, even when the model is identical.
    match select(bus) {
        Ok(current) if current == path => report,
        Ok(_) => error("device-changed"),
        Err(status) => status,
    }
}

fn read_selected(bus: &dyn Transport, path: &str, scope: Scope) -> Result<Value, &'static str> {
    let sessions = sessions()?;
    let mut handle = bus.open(path).map_err(|_| "open")?;
    read(&sessions, path, handle.as_mut(), scope).map(|(report, _)| report)
}

pub(crate) fn sessions() -> Result<Sessions, &'static str> {
    let registry = Registry::bundled().map_err(|_| "protocol")?;
    let sessions = Sessions::new(registry).map_err(|_| "protocol")?;
    let target = sessions
        .target(MODEL, Connection::Wired)
        .ok_or("protocol")?;
    if sessions.registry().vendor_id() != ASUS
        || target.pid != WIRED
        || target.interface != Some(0)
        || target.report_id.is_some()
    {
        return Err("protocol");
    }
    Ok(sessions)
}

// Read-only and transactional callers must agree on value validation.
// The caller owns the handle and the session lock for the entire operation.
pub(crate) fn read(
    sessions: &Sessions,
    path: &str,
    handle: &mut dyn HidDevice,
    scope: Scope,
) -> Result<(Value, Settings), &'static str> {
    let target = sessions
        .target(MODEL, Connection::Wired)
        .ok_or("protocol")?;
    decode(sessions, target, instance(path), scope, |query| {
        query.execute(sessions, target, handle)
    })
}

// Parse an already-selected route. The transport boundary, report validation,
// and instance identity stay with the caller, never with the UI.
pub(crate) fn decode(
    sessions: &Sessions,
    target: &Target,
    id: String,
    scope: Scope,
    mut exchange: impl FnMut(Read) -> Result<Exchange, &'static str>,
) -> Result<(Value, Settings), &'static str> {
    let caps = sessions.allowlist().capabilities(MODEL).ok_or("protocol")?;
    let battery = caps.battery().ok_or("protocol")?;
    let first = exchange(BATTERY)?;
    let p = first.payload();
    let (percent, charging) = battery.reading(p, 0);
    let charging = p.get(9).filter(|&&flag| flag <= 1).map(|_| charging);
    let mut report = json!({"v":1,"status":"online","model":MODEL, "id":id,
        "connection":target.connection.as_str(),"battery":percent,"charging":charging});
    let mut settings = Settings::new(target.kind, &target.name, target.connection.as_str());
    caps.parse(&mut settings, BATTERY.name, p);
    if matches!(scope, Scope::Battery) {
        if let Some(mouse) = settings.mouse() {
            report["low"] = crate::fields::low_threshold(mouse);
        }
        return Ok((report, settings));
    }
    let mut fields = crate::fields::Fields::default();
    for query in SETTINGS {
        match exchange(query) {
            Ok(rx) => {
                if query.name == "settings" {
                    fields.snap = rx.payload().get(16).copied();
                }
                caps.parse(&mut settings, query.name, rx.payload())
            }
            Err(reason) => {
                fields.issues.insert(query.name.to_string(), json!(reason));
                if reason == "io" {
                    break;
                }
            }
        }
    }
    fields.project(&mut report, settings.mouse().ok_or("protocol")?, p);
    Ok((report, settings))
}
