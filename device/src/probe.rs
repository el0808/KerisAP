use crate::wire::{BATTERY, SETTINGS};
use serde_json::{json, Value};
use squire_core::settings::Settings;
use squire_core::transport::{Transport, VENDOR_USAGE_PAGE};
use squire_core::{
    registry::{Connection, Registry},
    session::Sessions,
};
use std::collections::BTreeMap;
use std::hash::{DefaultHasher, Hash, Hasher};

const ASUS: u16 = 0x0b05;
const WIRED: u16 = 0x1a66;
const RECEIVERS: [u16; 2] = [0x1a68, 0x1ace];

fn select(bus: &dyn Transport) -> Result<String, Value> {
    // Multiple top-level collections can describe one interface. Every
    // collection sharing its path must be exclusively vendor-defined.
    let mut paths = BTreeMap::new();
    for d in bus.enumerate(ASUS, WIRED) {
        let allowed = !d.path.is_empty()
            && d.vendor_id == ASUS
            && d.product_id == WIRED
            && d.usage_page >= VENDOR_USAGE_PAGE
            && d.interface == Some(0);
        *paths.entry(d.path).or_insert(true) &= allowed;
    }
    paths.retain(|_, allowed| *allowed);
    let mut candidates = paths.into_keys();
    match (candidates.next(), candidates.next()) {
        (_, Some(_)) => Err(json!({"v":1,"status":"ambiguous"})),
        (Some(path), None) => Ok(path),
        _ if RECEIVERS
            .iter()
            .any(|&pid| !bus.enumerate(ASUS, pid).is_empty()) =>
        {
            Err(json!({"v":1,"status":"offline","reason":"receiver-only"}))
        }
        _ => Err(json!({"v":1,"status":"offline"})),
    }
}

const MODEL: &str = "keris-wireless-aimpoint";
pub enum Scope {
    Battery,
    Snapshot,
}

fn instance(path: &str) -> String {
    // A transport incarnation is enough for freshness checks. No serial,
    // registry path or hardware inventory leaves this process.
    let mut h = DefaultHasher::new();
    path.hash(&mut h);
    format!("usb:{:016x}", h.finish())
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
    let report = read_selected(bus, &path, scope).unwrap_or_else(|| error("protocol"));
    // Re-check once after closing the handle. A late reply cannot be
    // attributed to a replacement, even when the model is identical.
    match select(bus) {
        Ok(current) if current == path => report,
        Ok(_) => error("device-changed"),
        Err(status) => status,
    }
}

fn read_selected(bus: &dyn Transport, path: &str, scope: Scope) -> Option<Value> {
    let sessions = Sessions::new(Registry::bundled().ok()?).ok()?;
    let target = sessions.target(MODEL, Connection::Wired)?;
    if sessions.registry().vendor_id() != ASUS
        || target.pid != WIRED
        || target.interface != Some(0)
        || target.report_id.is_some()
    {
        return None;
    }
    let caps = sessions.allowlist().capabilities(MODEL)?;
    let battery = caps.battery()?;
    let Ok(mut handle) = bus.open(path) else {
        return Some(error("open"));
    };
    let exchange = match BATTERY.execute(&sessions, target, &mut *handle) {
        Ok(exchange) => exchange,
        Err(reason) => return Some(error(reason)),
    };
    let p = exchange.payload();
    let (percent, charging) = battery.reading(p, 0);
    let charging = p.get(9).filter(|&&flag| flag <= 1).map(|_| charging);
    let mut report = json!({"v":1,"status":"online","model":MODEL, "id":instance(path),
        "connection":"wired","battery":percent,"charging":charging});
    if matches!(scope, Scope::Battery) {
        return Some(report);
    }
    let mut settings = Settings::new(target.kind, &target.name, "wired");
    caps.parse(&mut settings, BATTERY.name, p);
    let mut fields = crate::fields::Fields::default();
    for query in SETTINGS {
        match query.execute(&sessions, target, &mut *handle) {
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
    fields.project(&mut report, settings.mouse()?, p);
    Some(report)
}
