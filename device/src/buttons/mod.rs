//! Ordinary-layer AP binding candidates. Explicit inspections are read-only.
//! Positions are physical UI labels. Their hardware correspondence is unverified.
#[cfg(feature = "interactive")]
mod mapping;

use crate::probe;
use crate::replay::Replay;
use serde_json::{json, Value};
use squire_core::transport::{HidDevice, Transport};

#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
#[repr(u16)]
enum Action {
    Primary = 0x01f0,
    Secondary = 0x01f1,
    Middle = 0x01f2,
    Forward = 0x01e5,
    Back = 0x01e4,
    DpiCycle = 0x01e6,
    Mute = 0x00f4,
    Disabled = 0x0000,
}

impl Action {
    const ALL: [Self; 8] = [
        Self::Primary,
        Self::Secondary,
        Self::Middle,
        Self::Forward,
        Self::Back,
        Self::DpiCycle,
        Self::Mute,
        Self::Disabled,
    ];

    fn decode(code: u16) -> Option<Self> {
        Self::ALL.into_iter().find(|&action| action as u16 == code)
    }
}

// UI order, each with a stable (reply slot, source code) independent of
// the current destination. Front and rear are deliberately not in wire order.
const POSITIONS: [(usize, Action); 5] = [
    (0, Action::Primary),
    (1, Action::Secondary),
    (2, Action::Middle),
    (4, Action::Forward),
    (3, Action::Back),
];

#[cfg(feature = "interactive")]
pub(crate) fn simulated_actions(allowed: &[u16]) -> Value {
    let mut actions = json!({});
    for action in Action::ALL {
        if !allowed.contains(&(action as u16)) {
            continue;
        }
        if let Value::String(name) = json!(action) {
            actions[name] = json!(action as u16);
        }
    }
    actions
}

#[cfg(feature = "interactive")]
pub(crate) fn simulated_slot(source: u16, destination: u16) -> Option<usize> {
    Action::decode(destination)?;
    POSITIONS
        .iter()
        .find_map(|&(slot, key)| (key as u16 == source).then_some(slot))
}

pub(crate) fn observe(replay: &Replay, report: &mut Value) {
    match read(replay, report) {
        Ok(positions) => report["buttons"] = positions,
        Err(reason) => {
            report["buttons"] = Value::Null;
            report["issues"]["buttons"] = json!(reason);
        }
    }
}

fn read(replay: &Replay, report: &Value) -> Result<Value, &'static str> {
    if report["profile"].is_null() {
        return Err("missingOriginal");
    }
    let path = probe::select(replay).map_err(|_| "disconnected")?;
    if report["id"] != probe::instance(&path) {
        return Err("changedDevice");
    }
    let mut handle = replay.open(&path).map_err(|_| "open")?;
    read_on_handle(handle.as_mut(), false)
}

pub(crate) fn read_on_handle(
    handle: &mut dyn HidDevice,
    strict: bool,
) -> Result<Value, &'static str> {
    let reply = crate::wire::read_buttons(handle, strict)?;
    let payload = reply.payload();
    if reply.base == 1 && reply.reply[0] != 0 || !(14..=64).contains(&payload.len()) {
        return Err("invalid-reply");
    }
    Ok(Value::Array(
        POSITIONS
            .iter()
            .enumerate()
            .map(|(index, &(slot, source))| {
                let i = 4 + 2 * slot;
                let code = u16::from_le_bytes([payload[i], payload[i + 1]]);
                json!({
                    "position":index+1, "slot":slot, "source":source as u16,
                    "code":code, "action":Action::decode(code), "verified":false
                })
            })
            .collect(),
    ))
}
