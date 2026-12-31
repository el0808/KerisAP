//! Fixture transport, entirely independent of IOHID and the device lock.
#[cfg(feature = "interactive")]
mod simulation;
#[cfg(feature = "interactive")]
pub(crate) const MAX_GENERATION: u64 = (1 << 53) - 1;
use crate::probe::{self, Scope};
use crate::wire::{BATTERY, SETTINGS};
use serde::{Deserialize, Serialize};
use squire_core::hex;
use squire_core::transport::{DeviceInfo, HidDevice, OpenError, Transport};
#[cfg(feature = "interactive")]
use std::cell::Cell;
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::num::NonZeroU32;

#[derive(Deserialize, Serialize)]
struct Collection {
    path: String,
    bus: String,
    vid: u16,
    pid: u16,
    page: u16,
    interface: i32,
}

#[derive(Deserialize)]
pub struct Replay {
    devices: Vec<Collection>,
    after: Option<Vec<Collection>>,
    #[serde(default)]
    replies: BTreeMap<String, Vec<String>>,
    #[serde(rename = "receiverReplies")]
    pub(crate) receiver_replies: Option<crate::receivers::Replies>,
    #[serde(default, rename = "inspectionOnly")]
    inspection_only: bool,
    #[serde(default)]
    pending: Vec<String>,
    #[serde(default, rename = "only64")]
    only_64: bool,
    #[serde(default)]
    unavailable: bool,
    #[serde(skip)]
    pub trace: RefCell<Trace>,
    #[cfg(feature = "interactive")]
    #[serde(default)]
    pub(crate) stateful: bool,
    #[cfg(feature = "interactive")]
    #[serde(skip)]
    simulated: Option<RefCell<simulation::Mouse>>,
    #[cfg(feature = "interactive")]
    #[serde(default)]
    writes: Vec<Step>,
    #[cfg(feature = "interactive")]
    #[serde(default, rename = "simulatedProfiles")]
    pub(crate) simulated_profiles: Vec<u8>,
    #[cfg(feature = "interactive")]
    #[serde(skip)]
    consumed: Cell<usize>,
    // A physical button can change state between any two profile queries,
    // independently of whether an application command was accepted.
    #[cfg(feature = "interactive")]
    #[serde(rename = "profileSequence")]
    profile_sequence: Option<Vec<Vec<String>>>,
    #[cfg(feature = "interactive")]
    #[serde(skip)]
    profile_reads: Cell<usize>,
}

#[derive(Serialize, Default)]
pub struct Trace {
    opened: Vec<String>,
    reports: Vec<String>,
}

impl Replay {
    pub(crate) fn load(bytes: &[u8]) -> Result<Self, serde_json::Error> {
        let replay: Self = serde_json::from_slice(bytes)?;
        #[cfg(feature = "interactive")]
        if replay.stateful {
            return simulation::attach(replay, bytes);
        }
        Ok(replay)
    }

    pub(crate) fn report(&self, scope: Scope) -> serde_json::Value {
        let result = if self.receiver_replies.is_some() && !self.inspection_only {
            crate::receivers::snapshot(self, scope)
        } else {
            self.snapshot(scope)
        };
        let report = crate::tag(result, true);
        #[cfg(feature = "interactive")]
        if let Some(mouse) = &self.simulated {
            return mouse.borrow().project(report);
        }
        report
    }

    /// Optional experimental observations are confined to fixture transports.
    /// Live snapshots and the small battery-only request keep their wire contract.
    pub(crate) fn snapshot(&self, scope: Scope) -> serde_json::Value {
        let include_buttons = !self.inspection_only
            && matches!(scope, Scope::Snapshot)
            && self.replies.contains_key("buttons");
        let mut report = probe::snapshot(self, scope);
        if include_buttons && report["status"] == "online" {
            crate::buttons::observe(self, &mut report);
        }
        report
    }

    fn replies_for(&self, name: &str) -> Option<&Vec<String>> {
        #[cfg(feature = "interactive")]
        if let ("profile", Some(sequence)) = (name, &self.profile_sequence) {
            let index = self.profile_reads.get();
            self.profile_reads.set(index + 1);
            // Exhaustion is a lost response, never a return to the baseline.
            return sequence.get(index);
        }
        #[cfg(feature = "interactive")]
        for step in self.applied() {
            let frames = step.replies.get(name);
            // Do not carry an old control value into a new profile, or reuse
            // the previous bindings if their post-change report is missing.
            let fresh_only = match hex::parse(&step.expect).as_deref() {
                Some([0x50, 0x02, _]) => true,
                Some([0x51, 0x21, ..]) => name == "buttons",
                _ => false,
            };
            if frames.is_some() || fresh_only {
                return frames;
            }
        }
        self.replies.get(name)
    }
}

// Expected output is a literal from the fixture. A successful exchange
// never creates a new value by inferring it from what the app sent.
#[cfg(feature = "interactive")]
#[derive(Deserialize)]
struct Step {
    expect: String,
    reply: Vec<String>,
    #[serde(default)]
    replies: BTreeMap<String, Vec<String>>,
    devices: Option<Vec<Collection>>,
}

#[cfg(feature = "interactive")]
impl Replay {
    pub(crate) fn include_trace(&mut self, previous: &mut Replay) {
        let mut trace = previous.trace.take();
        trace.opened.append(&mut self.trace.get_mut().opened);
        trace.reports.append(&mut self.trace.get_mut().reports);
        self.trace.replace(trace);
    }

    fn applied(&self) -> impl Iterator<Item = &Step> {
        self.writes[..self.consumed.get()].iter().rev()
    }

    fn accept(&self, data: &[u8]) -> Result<std::slice::Iter<'_, String>, String> {
        let index = self.consumed.get();
        let step = self.writes.get(index).ok_or("unexpected write")?;
        let expected = hex::parse(&step.expect).ok_or("invalid fixture")?;
        if data != squire_core::protocol::frame(None, &expected, 65) {
            return Err("unexpected report".into());
        }
        self.consumed.set(index + 1);
        Ok(step.reply.iter())
    }
}

impl Transport for Replay {
    fn enumerate(&self, vid: u16, pid: u16) -> Vec<DeviceInfo> {
        #[cfg(feature = "interactive")]
        if self
            .simulated
            .as_ref()
            .is_some_and(|mouse| mouse.borrow().disconnected)
        {
            return Vec::new();
        }
        let devices = if self.trace.borrow().opened.is_empty() {
            &self.devices
        } else {
            self.after.as_ref().unwrap_or(&self.devices)
        };
        #[cfg(feature = "interactive")]
        let devices = self
            .applied()
            .find_map(|s| s.devices.as_ref())
            .unwrap_or(devices);
        devices
            .iter()
            .filter(|d| d.bus == "usb" && d.vid == vid && d.pid == pid)
            .map(|d| DeviceInfo {
                path: d.path.clone(),
                vendor_id: d.vid,
                product_id: d.pid,
                interface: Some(d.interface),
                usage_page: d.page,
            })
            .collect()
    }

    fn open(&self, path: &str) -> Result<Box<dyn HidDevice + '_>, OpenError> {
        self.open_fixture(path, None)
    }
}

impl Replay {
    pub(crate) fn open_receiver(&self, path: &str) -> Result<Box<dyn HidDevice + '_>, OpenError> {
        let receiver = self
            .receiver_replies
            .as_ref()
            .ok_or(OpenError::Other("missing receiver".into()))?;
        self.open_fixture(path, Some(receiver))
    }

    fn open_fixture<'a>(
        &'a self,
        path: &str,
        receiver: Option<&'a crate::receivers::Replies>,
    ) -> Result<Box<dyn HidDevice + 'a>, OpenError> {
        self.trace.borrow_mut().opened.push(path.to_owned());
        if self.unavailable {
            return Err(OpenError::Other("unavailable".into()));
        }
        Ok(Box::new(Handle {
            replay: self,
            queue: self.pending.iter(),
            receiver,
            #[cfg(feature = "interactive")]
            response: None,
        }))
    }
}

struct Handle<'a> {
    replay: &'a Replay,
    queue: std::slice::Iter<'a, String>,
    receiver: Option<&'a crate::receivers::Replies>,
    #[cfg(feature = "interactive")]
    response: Option<Vec<u8>>,
}

impl HidDevice for Handle<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        self.replay
            .trace
            .borrow_mut()
            .reports
            .push(hex::format(data));
        let query = std::iter::once(BATTERY)
            .chain(SETTINGS)
            .chain([crate::wire::BUTTONS])
            .find(|q| q.matches(data))
            .map(|q| q.name);
        if self.replay.only_64 && data.len() != 64 {
            return Err("report too long".into());
        }
        if let Some(receiver) = self.receiver {
            self.queue = receiver.respond(data)?;
            return Ok(data.len());
        }
        #[cfg(feature = "interactive")]
        if let Some(mouse) = &self.replay.simulated {
            self.response = Some(mouse.borrow_mut().respond(data, query)?);
            return Ok(data.len());
        }
        #[cfg(feature = "interactive")]
        if query.is_none() {
            self.queue = self.replay.accept(data)?;
            return Ok(data.len());
        }
        let name = query.ok_or("unexpected report")?;
        let frames = self.replay.replies_for(name);
        self.queue = frames.map_or([].iter(), |q| q.iter());
        Ok(data.len())
    }

    fn read(&mut self, _: NonZeroU32) -> Result<Vec<u8>, String> {
        #[cfg(feature = "interactive")]
        if let Some(response) = self.response.take() {
            return Ok(response);
        }
        match self.queue.next() {
            Some(frame) => hex::parse(frame).ok_or_else(|| "malformed fixture".into()),
            None => Ok(vec![]),
        }
    }
}
