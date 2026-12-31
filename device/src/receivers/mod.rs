//! A receiver handle is only opened for an explicit read-only inspection or
//! a synthetic receiver fixture. Presence alone does not establish a mouse.
mod omni;

use crate::probe::{self, ReceiverPresence, Scope, ASUS, DONGLE, MODEL, WIRED};
use crate::replay::Replay;
use crate::wire::{BATTERY, SETTINGS};
use serde::Deserialize;
use serde_json::{json, Value};
use squire_core::registry::Connection;
use squire_core::transport::{HidDevice, OpenError, Transport};
use std::collections::BTreeMap;
use std::num::NonZeroU32;

pub(crate) trait ReceiverBus: Transport {
    fn receiver(&self, path: &str) -> Result<Box<dyn HidDevice + '_>, OpenError>;
}

impl ReceiverBus for Replay {
    fn receiver(&self, path: &str) -> Result<Box<dyn HidDevice + '_>, OpenError> {
        self.open_receiver(path)
    }
}

impl ReceiverBus for squire_io::hidapi_backend::HidApiTransport {
    fn receiver(&self, path: &str) -> Result<Box<dyn HidDevice + '_>, OpenError> {
        self.open(path)
    }
}

#[derive(Deserialize)]
pub(crate) struct Replies {
    #[serde(flatten)]
    frames: BTreeMap<String, Vec<String>>,
    #[serde(skip)]
    initial_pair_read: std::cell::Cell<bool>,
}

impl Replies {
    pub(crate) fn respond(&self, data: &[u8]) -> Result<std::slice::Iter<'_, String>, String> {
        if data == omni::PAIR_PACKET {
            let key = if self.initial_pair_read.replace(true)
                && self.frames.contains_key("pair_list_after")
            {
                "pair_list_after"
            } else {
                "pair_list"
            };
            return Ok(self
                .frames
                .get(key)
                .map_or([].iter(), |frames| frames.iter()));
        }
        let mut normalized = data.to_vec();
        match data.first().copied() {
            Some(0) => (),
            Some(omni::MOUSE) if data.len() == 64 => normalized[0] = 0,
            _ => return Err("unexpected receiver report".into()),
        }
        let query = std::iter::once(BATTERY)
            .chain(SETTINGS)
            .find(|q| q.matches(&normalized))
            .ok_or("not a receiver read")?;
        Ok(self
            .frames
            .get(query.name)
            .map_or([].iter(), |frames| frames.iter()))
    }
}

pub(crate) fn snapshot(bus: &Replay, scope: Scope) -> Value {
    // Never fall back from a missing, ambiguous or failed cable interface
    // to a receiver. Wired and wireless response fixtures are independent.
    if !bus.enumerate(ASUS, WIRED).is_empty() {
        return bus.snapshot(scope);
    }
    observe(bus, scope, None, None)
}

pub(crate) fn inspect(
    bus: &dyn ReceiverBus,
    requested: Connection,
    expected_id: Option<&str>,
) -> Value {
    observe(bus, Scope::Snapshot, Some(requested), expected_id)
}

fn observe(
    bus: &dyn ReceiverBus,
    scope: Scope,
    requested: Option<Connection>,
    expected_id: Option<&str>,
) -> Value {
    let wrong_route = || json!({"v":1,"status":"error","reason":"wrong-route"});
    if !bus.enumerate(ASUS, WIRED).is_empty() {
        return wrong_route();
    }
    let route = match select(bus) {
        Ok(route) => route,
        Err(status) => return status,
    };
    if requested.is_some_and(|connection| route.connection != connection) {
        return wrong_route();
    }
    let receiver_id = probe::receiver_instance(&route.path);
    if expected_id.is_some_and(|id| id != receiver_id) {
        return json!({"v":1,"status":"error","reason":"device-changed"});
    }
    let receiver = route.connection.as_str();
    let observation = match route.connection {
        Connection::Dongle => read_dongle(bus, &route.path, scope),
        Connection::Omni => omni::read(bus, &route.path, scope),
        _ => Err("protocol"),
    };
    if !bus.enumerate(ASUS, WIRED).is_empty() || select(bus).as_ref() != Ok(&route) {
        return json!({"v":1,"status":"error","reason":"device-changed"});
    }
    match observation {
        Ok(mut report) => {
            report["receiver"] = json!(receiver);
            report["receiverId"] = json!(receiver_id);
            report
        }
        Err(reason) => {
            let status = match reason {
                "unpaired" => "offline",
                "pair-conflict" => "ambiguous",
                _ => "error",
            };
            json!({"v":1,"status":status,"reason":reason,"receiver":receiver})
        }
    }
}

#[derive(PartialEq)]
struct Route {
    path: String,
    connection: Connection,
}

fn select(bus: &dyn Transport) -> Result<Route, Value> {
    let (connection, path) = match ReceiverPresence::detect(bus) {
        ReceiverPresence::Dongle(Some(path)) => (Connection::Dongle, path),
        ReceiverPresence::Omni(Some(path)) => (Connection::Omni, path),
        ReceiverPresence::Multiple => {
            return Err(json!({"v":1,"status":"ambiguous","receiver":"multiple"}))
        }
        other => return Err(other.offline()),
    };
    Ok(Route { path, connection })
}

fn read_dongle(bus: &dyn ReceiverBus, path: &str, scope: Scope) -> Result<Value, &'static str> {
    let sessions = probe::sessions()?;
    let target = sessions
        .target(MODEL, Connection::Dongle)
        .ok_or("protocol")?;
    if target.pid != DONGLE
        || target.interface != Some(0)
        || target.report_id.is_some()
        || target.report_lengths != [65, 64]
    {
        return Err("protocol");
    }
    let mut handle = DongleFrames(bus.receiver(path).map_err(|_| "open")?);
    let id = format!("dongle:{}", probe::instance(path));
    let (report, _) = probe::decode(&sessions, target, id, scope, |query| {
        query.execute(&sessions, target, &mut handle)
    })?;
    Ok(report)
}

// The dedicated receiver only accepts complete receiver replies. Keep
// the short provisional refusal, as long as its report ID belongs to us.
struct DongleFrames<'a>(Box<dyn HidDevice + 'a>);

impl HidDevice for DongleFrames<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        self.0.write(data)
    }

    fn read(&mut self, timeout: NonZeroU32) -> Result<Vec<u8>, String> {
        let frame = self.0.read(timeout)?;
        if frame.is_empty()
            || frame.len() == 64
            || (frame.len() == 65 && frame[0] == 0)
            || frame == [0xff, 0xaa]
            || frame == [0, 0xff, 0xaa]
        {
            return Ok(frame);
        }
        Ok(vec![0x7f])
    }
}
