//! Fixture transport, entirely independent of IOHID and the device lock.
use crate::wire::{BATTERY, SETTINGS};
use serde::{Deserialize, Serialize};
use squire_core::hex;
use squire_core::transport::{DeviceInfo, HidDevice, OpenError, Transport};
use std::cell::RefCell;
use std::collections::BTreeMap;
use std::num::NonZeroU32;

#[derive(Deserialize)]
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
    #[serde(default)]
    pending: Vec<String>,
    #[serde(default, rename = "only64")]
    only_64: bool,
    #[serde(default)]
    unavailable: bool,
    #[serde(skip)]
    pub trace: RefCell<Trace>,
}

#[derive(Serialize, Default)]
pub struct Trace {
    opened: Vec<String>,
    reports: Vec<String>,
}

impl Transport for Replay {
    fn enumerate(&self, vid: u16, pid: u16) -> Vec<DeviceInfo> {
        let devices = if self.trace.borrow().opened.is_empty() {
            &self.devices
        } else {
            self.after.as_ref().unwrap_or(&self.devices)
        };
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
        self.trace.borrow_mut().opened.push(path.to_owned());
        if self.unavailable {
            return Err(OpenError::Other("unavailable".into()));
        }
        Ok(Box::new(Handle {
            replay: self,
            queue: self.pending.iter(),
        }))
    }
}

struct Handle<'a> {
    replay: &'a Replay,
    queue: std::slice::Iter<'a, String>,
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
            .find(|q| q.matches(data))
            .ok_or("unexpected report")?;
        if self.replay.only_64 && data.len() != 64 {
            return Err("report too long".into());
        }
        self.queue = self
            .replay
            .replies
            .get(query.name)
            .map_or([].iter(), |q| q.iter());
        Ok(data.len())
    }

    fn read(&mut self, _: NonZeroU32) -> Result<Vec<u8>, String> {
        match self.queue.next() {
            Some(frame) => hex::parse(frame).ok_or_else(|| "malformed fixture".into()),
            None => Ok(vec![]),
        }
    }
}
