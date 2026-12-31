//! Isolated AP simulator. Literal profiles belong to this fixture only.
//! No capability here is available to a hardware or scripted-replay target.
use super::{Collection, Replay};
use crate::{buttons, probe, sensor};
use serde::de::Error;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::BTreeMap;

mod packets;

type Bank = BTreeMap<String, Vec<String>>;

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Fault {
    Reject,
    Disconnect,
    Mismatch,
    SaveTimeout,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Mouse {
    stateful: bool,
    devices: Vec<Collection>,
    replay_generation: u64,
    simulated_profiles: Vec<u8>,
    simulated_debounce: Option<Vec<u8>>,
    simulated_actions: Vec<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    fault: Option<Fault>,
    #[serde(skip)]
    pub(super) disconnected: bool,
    replies: Bank,
    other_profiles: BTreeMap<u8, Bank>,
}

pub(super) fn attach(mut bus: Replay, bytes: &[u8]) -> Result<Replay, serde_json::Error> {
    let mouse: Mouse = serde_json::from_slice(bytes)?;
    if !mouse.valid() {
        return Err(serde_json::Error::custom("invalid AP simulation"));
    }
    bus.simulated = Some(RefCell::new(mouse));
    Ok(bus)
}

impl Replay {
    pub(crate) fn next_generation(&self) -> Option<(u64, Vec<u8>)> {
        let mut mouse = self.simulated.as_ref()?.borrow_mut();
        mouse.replay_generation += 1;
        let bytes = serde_json::to_vec(&*mouse).ok()?;
        Some((mouse.replay_generation, bytes))
    }
}

fn number(bank: &Bank) -> Option<u8> {
    let frame = squire_core::hex::parse(bank.get("profile")?.first()?)?;
    frame.get(10)?.checked_add(1)
}

impl Mouse {
    fn valid(&self) -> bool {
        let [device] = self.devices.as_slice() else {
            return false;
        };
        let Some(active) = number(&self.replies) else {
            return false;
        };
        let mut profiles = self.simulated_profiles.clone();
        profiles.sort_unstable();
        profiles.dedup();
        self.stateful
            && (1..=super::MAX_GENERATION).contains(&self.replay_generation)
            && device.vid == probe::ASUS
            && device.pid == probe::WIRED
            && device.page >= squire_core::transport::VENDOR_USAGE_PAGE
            && device.bus == "usb"
            && device.interface == 0
            && device.path.starts_with("sim-")
            && profiles.len() == self.simulated_profiles.len()
            && profiles.len() == self.other_profiles.len() + 1
            && profiles.contains(&active)
            && !self.other_profiles.contains_key(&active)
            && profiles.iter().all(|n| (1..=5).contains(n))
            && self
                .other_profiles
                .iter()
                .all(|(n, bank)| profiles.contains(n) && number(bank) == Some(*n))
    }

    pub(super) fn project(&self, mut report: Value) -> Value {
        if report["status"] != "online" || report["capabilities"]["editable"].is_null() {
            return report;
        }
        report["replayGeneration"] = self.replay_generation.into();
        let debounce = report["debounce"].as_u64().map(|n| n as u8);
        sensor::Sensor::simulated(self.simulated_debounce.as_deref())
            .project(&mut report, debounce);
        if report["activeStage"].is_null() || report["profile"].is_null() {
            return report;
        }
        let mut extra = Vec::new();
        let can_switch = self.simulated_profiles.len() > 1 && crate::profiles::complete(&report);
        if report["capabilities"]["sensor"]["debounce"] == "verified" {
            extra.push("debounce");
        }
        if let Some(rows) = report["buttons"].as_array_mut() {
            for row in &mut *rows {
                row["verified"] = true.into();
            }
            let actions = buttons::simulated_actions(&self.simulated_actions);
            if rows.iter().any(|r| r["action"] == "primary")
                && actions["primary"].is_number()
                && actions.as_object().is_some_and(|map| map.len() > 1)
            {
                extra.push("button");
                report["capabilities"]["buttonActions"] = actions;
            }
            if can_switch {
                extra.push("profile");
                report["capabilities"]["profiles"] = json!(self.simulated_profiles);
            }
        }
        for key in ["editable", "writable"] {
            if let Some(fields) = report["capabilities"][key].as_array_mut() {
                fields.extend(extra.iter().map(|name| json!(name)));
            }
        }
        report
    }
}
