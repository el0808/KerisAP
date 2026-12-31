//! A profile response alone never proves which mouse is behind report 03.
use super::ReceiverBus;
use crate::probe::{self, Scope, MODEL, OMNI};
use crate::wire::{Read, EXCHANGE_TIMEOUT};
use serde_json::Value;
use squire_core::protocol::{self, Exchange, Status};
use squire_core::receiver::{parse_pair_list, Paired, PAIR_LIST_ECHO};
use squire_core::registry::Connection;
use squire_core::session::Sessions;
use squire_core::transport::{HidDevice, DRAIN_TIMEOUT_MS};
use std::num::NonZeroU32;
use std::time::Instant;

const RECEIVER: &str = "rog-omni";
const PAIR: u8 = 1;
pub(super) const MOUSE: u8 = 3;
pub(super) const PAIR_PACKET: [u8; 64] = {
    let mut data = [0; 64];
    data[0] = PAIR;
    data[1] = 0xa0;
    data
};

pub(super) fn read(bus: &dyn ReceiverBus, path: &str, scope: Scope) -> Result<Value, &'static str> {
    let sessions = probe::sessions()?;
    let target = sessions.target(MODEL, Connection::Omni).ok_or("protocol")?;
    if target.pid != OMNI
        || target.interface != Some(2)
        || target.receiver.as_deref() != Some(RECEIVER)
        || target.report_id != Some(MOUSE)
        || target.report_lengths != [64]
        || target.paired_pids != [0x1a68, 0x1a6a]
    {
        return Err("protocol");
    }
    let mut handle = bus.receiver(path).map_err(|_| "open")?;
    let dev = handle.as_mut();
    let table = pairs(&sessions, dev)?;
    let paired = &table.entries;
    let ap = |p: &&Paired| target.paired_pids.contains(&p.pid);
    if paired.iter().filter(ap).count() > 1 {
        return Err("pair-conflict");
    }
    if !paired.iter().filter(ap).any(|p| p.report_id == MOUSE) {
        return Err("unpaired");
    }
    let id = format!(
        "omni:{}",
        probe::instance(&format!("{path}\0{:?}", table.slots))
    );
    let model = sessions.registry().by_id(MODEL).ok_or("protocol")?;
    let (report, _) = probe::decode(&sessions, target, id, scope, |query| {
        let command = model.read(query.name).ok_or("protocol")?;
        if !query.matches(&protocol::frame(None, command, 64)) {
            return Err("protocol");
        }
        let mut input = Numbered::new(dev, Some(query));
        let message = sessions
            .exchange(&mut input, target, command, false)
            .map_err(|_| "protocol")?;
        input.checked(message)
    })?;
    if pairs(&sessions, dev).as_ref() != Ok(&table) {
        return Err("device-changed");
    }
    Ok(report)
}

#[derive(PartialEq)]
struct PairTable {
    entries: Vec<Paired>,
    // The last byte in each slot is unspecified. A change cannot prove
    // continued identity, even if the PID and report ID still match.
    slots: Vec<u8>,
}

fn pairs(sessions: &Sessions, dev: &mut dyn HidDevice) -> Result<PairTable, &'static str> {
    let gate = sessions.allowlist();
    let (command, id) = gate.pair_list(RECEIVER).ok_or("protocol")?;
    if command != [0xa0, 0, 0] || id != PAIR {
        return Err("protocol");
    }
    let mut input = Numbered::new(dev, None);
    let message = protocol::exchange(
        &mut input,
        Some(PAIR),
        &[64],
        &command[..PAIR_LIST_ECHO],
        &|n| gate.receiver_packet(RECEIVER, Some(PAIR), command, n),
        &|_| {},
    )
    .map_err(|_| "protocol")?;
    let result = input.checked(message).map_err(|_| "pair-list")?;
    let payload = result.payload();
    if payload.len() != 63 {
        return Err("pair-list");
    }
    let list = parse_pair_list(payload);
    // The shared parser stops on a zero PID. Fail closed on a count
    // mismatch, an additional slot after the terminator or a reserved ID.
    let trailing = &payload[4 + 4 * list.len()..];
    if usize::from(payload[2]) != list.len()
        || trailing.iter().any(|&b| b != 0)
        || list.iter().any(|p| p.report_id <= PAIR)
    {
        return Err("pair-list");
    }
    for (index, item) in list.iter().enumerate() {
        if list[..index]
            .iter()
            .any(|earlier| earlier.report_id == item.report_id || earlier.pid == item.pid)
        {
            return Err("pair-conflict");
        }
    }
    let slots = payload[4..4 + 4 * list.len()].to_vec();
    Ok(PairTable {
        entries: list,
        slots,
    })
}

// Squire accepts an echo at offset 0 or 1. Here require the exact report ID
// and collection length, and discard input that predates the current request.
struct Numbered<'a> {
    dev: &'a mut dyn HidDevice,
    mouse: Option<Read>,
    deadline: Instant,
    quiet: bool,
    malformed: bool,
}

impl<'a> Numbered<'a> {
    fn new(dev: &'a mut dyn HidDevice, mouse: Option<Read>) -> Self {
        Self {
            dev,
            mouse,
            deadline: Instant::now() + EXCHANGE_TIMEOUT,
            quiet: false,
            malformed: false,
        }
    }

    fn checked(&self, message: Exchange) -> Result<Exchange, &'static str> {
        match message.status {
            Status::Ok if message.base == 1 => Ok(message),
            Status::Asleep => Err("rejected"),
            Status::Error => Err("io"),
            Status::NoResponse if !self.malformed => Err("timeout"),
            _ => Err("invalid-reply"),
        }
    }
}

impl HidDevice for Numbered<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        let permitted = match self.mouse {
            Some(query) => data.len() == 64 && query.matches_id(data, MOUSE),
            None => data == PAIR_PACKET,
        };
        if !self.quiet || !permitted {
            return Err("invalid receiver request".into());
        }
        let written = self.dev.write(data)?;
        if written != data.len() {
            return Err("short receiver report".into());
        }
        Ok(written)
    }
    fn read(&mut self, timeout: NonZeroU32) -> Result<Vec<u8>, String> {
        let left = self.deadline.saturating_duration_since(Instant::now());
        let Some(limit) = NonZeroU32::new(left.as_millis() as u32) else {
            return Ok(Vec::new());
        };
        let frame = self.dev.read(timeout.min(limit))?;
        if timeout == DRAIN_TIMEOUT_MS {
            self.quiet = frame.is_empty();
            return Ok(frame);
        }
        // AP events can also start with 12 00. Match the profile selector
        // before Squire accepts the first echo so a later reply can win.
        let unrelated = frame.starts_with(&[MOUSE, 0x12, 0]) && frame.get(3) != Some(&0);
        let id = if self.mouse.is_some() { MOUSE } else { PAIR };
        if frame.is_empty()
            || frame.len() == 64 && frame[0] == id && !unrelated
            || frame == [id, 0xff, 0xaa]
        {
            return Ok(frame);
        }
        self.malformed = true;
        Ok(vec![0x7f])
    }
}
