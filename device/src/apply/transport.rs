//! The allowlisted AP writes use one exact report and never fall back to a
//! second path or packet size. A timeout does not guarantee nothing changed.
use crate::probe::MODEL;
use squire_core::protocol::{Status, ERROR_REPLY};
use squire_core::registry::Connection;
use squire_core::session::Sessions;
use squire_core::transport::{HidDevice, DRAIN_TIMEOUT_MS};
use std::num::NonZeroU32;
use std::time::Instant;

/// Receivers may send a provisional refusal, but for a wired write guard
/// neither a refusal nor a malformed answer can be undone by a later echo.
/// Leave ordinary read-only observations and their drain behavior untouched.
pub(super) fn read_profile(
    sessions: &Sessions,
    handle: &mut dyn HidDevice,
) -> Result<[u8; 2], &'static str> {
    let mut single = FirstReply {
        handle,
        sent: false,
        consumed: false,
    };
    crate::stage::read_on_handle(sessions, &mut single)
}

struct FirstReply<'a> {
    handle: &'a mut dyn HidDevice,
    sent: bool,
    consumed: bool,
}

impl HidDevice for FirstReply<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        if self.sent {
            return Err("duplicate guard".into());
        }
        self.sent = true;
        let length = self.handle.write(data)?;
        if length != data.len() {
            return Err("short report".into());
        }
        Ok(length)
    }

    fn read(&mut self, timeout: NonZeroU32) -> Result<Vec<u8>, String> {
        if self.consumed {
            return Ok(Vec::new());
        }
        // Before the query, the registered reader still drains stale input.
        self.consumed = self.sent;
        self.handle.read(timeout)
    }
}

pub(super) fn send(
    sessions: &Sessions,
    handle: &mut dyn HidDevice,
    packet: &super::plan::Packet,
) -> Result<(), &'static str> {
    let command = packet.bytes();
    let target = sessions
        .target(MODEL, Connection::Wired)
        .ok_or("protocol")?;
    let mut once = OneReport {
        handle,
        command,
        drained: false,
        sent: false,
        rejected: false,
        deadline: Instant::now() + crate::wire::EXCHANGE_TIMEOUT,
    };
    let exchange = sessions
        .exchange(&mut once, target, command, true)
        .map_err(|_| "protocol")?;
    if once.sent && std::env::var("KERIS_TRACE").as_deref() == Ok("1") {
        eprintln!(
            "keris-probe write={} size=65 echo={}",
            packet.label(),
            exchange.status == Status::Ok
        );
    }
    match exchange.status {
        Status::Ok => Ok(()),
        Status::Asleep => Err("rejected"),
        Status::NoResponse => Err("timeout"),
        Status::Error => Err("io"),
    }
}

struct OneReport<'a> {
    handle: &'a mut dyn HidDevice,
    command: &'a [u8],
    drained: bool,
    sent: bool,
    rejected: bool,
    deadline: Instant,
}

impl HidDevice for OneReport<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        if self.sent
            || !self.drained
            || data.len() != 65
            || data[0] != 0
            || !data[1..].starts_with(self.command)
            || data[1 + self.command.len()..].iter().any(|&v| v != 0)
        {
            return Err("invalid transaction".into());
        }
        self.sent = true;
        let length = self.handle.write(data)?;
        if length != data.len() {
            return Err("short report".into());
        }
        Ok(length)
    }

    fn read(&mut self, timeout: NonZeroU32) -> Result<Vec<u8>, String> {
        // Only receivers can report a provisional refusal. Wired AP writes
        // must never proceed on a late echo that follows an explicit refusal.
        let left = self.deadline.saturating_duration_since(Instant::now());
        let Some(limit) = NonZeroU32::new(left.as_millis() as u32) else {
            return Ok(Vec::new());
        };
        if self.rejected {
            return Ok(Vec::new());
        }
        let frame = self.handle.read(timeout.min(limit))?;
        if timeout == DRAIN_TIMEOUT_MS {
            self.drained = frame.is_empty();
        } else if !frame.is_empty() {
            let p = frame.strip_prefix(&[0]).unwrap_or(&frame);
            self.rejected = p.starts_with(&ERROR_REPLY);
            if p.len() > 64 || !(p.starts_with(&self.command[..2]) || self.rejected) {
                return Ok(vec![0x7f]);
            }
        }
        Ok(frame)
    }
}
