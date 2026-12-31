//! The last boundary before a shared HID handle. Registering a new
//! Squire capability cannot enable its commands in this process.
use squire_core::protocol::{Exchange, Status, ERROR_REPLY};
use squire_core::routes::Target;
use squire_core::session::Sessions;
use squire_core::transport::{HidDevice, DRAIN_TIMEOUT_MS};
use std::num::NonZeroU32;
use std::time::{Duration, Instant};

pub const EXCHANGE_TIMEOUT: Duration = Duration::from_millis(800);

#[derive(Clone, Copy)]
pub struct Read {
    pub name: &'static str,
    bytes: &'static [u8],
}

pub const BATTERY: Read = Read {
    name: "battery",
    bytes: &[0x12, 0x07],
};

// G-Helper's AsusMouse.QueryAllButtonBindings(group: 0). No public packet
// parameter. This unregistered reader is never part of the ordinary snapshot.
pub(crate) const BUTTONS: Read = Read {
    name: "buttons",
    bytes: &[0x12, 0x05, 0],
};

pub const SETTINGS: [Read; 5] = [
    Read {
        name: "profile",
        bytes: &[0x12, 0x00],
    },
    Read {
        name: "settings",
        bytes: &[0x12, 0x04, 0x00],
    },
    Read {
        name: "dpi_xy",
        bytes: &[0x12, 0x04, 0x02],
    },
    Read {
        name: "dpi_colors",
        bytes: &[0x12, 0x04, 0x03],
    },
    Read {
        name: "led_logo",
        bytes: &[0x12, 0x03, 0x00],
    },
];

impl Read {
    pub fn matches(self, report: &[u8]) -> bool {
        self.matches_id(report, 0)
    }

    pub(crate) fn matches_id(self, report: &[u8], id: u8) -> bool {
        matches!(report.len(), 64 | 65)
            && report[0] == id
            && report[1..].starts_with(self.bytes)
            && report[1 + self.bytes.len()..].iter().all(|&v| v == 0)
    }

    pub fn execute(
        self,
        sessions: &Sessions,
        target: &Target,
        device: &mut dyn HidDevice,
    ) -> Result<Exchange, &'static str> {
        self.registered(sessions, target, device, false)
    }

    pub(crate) fn registered(
        self,
        sessions: &Sessions,
        target: &Target,
        device: &mut dyn HidDevice,
        reject_immediately: bool,
    ) -> Result<Exchange, &'static str> {
        let registered = sessions
            .registry()
            .by_id(&target.device)
            .and_then(|model| model.read(self.name));
        if registered != Some(self.bytes) {
            return Err("protocol");
        }
        let mut reader = ReadOnly::new(device, self);
        reader.reject_immediately = reject_immediately;
        let exchange = sessions
            .exchange(&mut reader, target, self.bytes, false)
            .map_err(|_| "protocol")?;
        reader.checked(exchange)
    }
}

pub(crate) fn read_buttons(
    device: &mut dyn HidDevice,
    strict: bool,
) -> Result<Exchange, &'static str> {
    let mut reader = ReadOnly::new(device, BUTTONS);
    reader.reject_immediately = strict;
    let exchange = squire_core::protocol::exchange(
        &mut reader,
        Some(0),
        &[65, 64],
        BUTTONS.bytes,
        &|length| Ok(squire_core::protocol::frame(None, BUTTONS.bytes, length)),
        &|_| {},
    )
    .map_err(|_| "protocol")?;
    reader.checked(exchange)
}

impl<'a> ReadOnly<'a> {
    fn new(device: &'a mut dyn HidDevice, query: Read) -> Self {
        Self {
            device,
            query,
            drained: false,
            malformed: false,
            reject_immediately: false,
            refused: false,
            deadline: Instant::now() + EXCHANGE_TIMEOUT,
        }
    }

    fn checked(&self, exchange: Exchange) -> Result<Exchange, &'static str> {
        match exchange.status {
            Status::Ok => Ok(exchange),
            Status::Asleep => Err("rejected"),
            Status::Error => Err("io"),
            Status::NoResponse if self.malformed => Err("invalid-reply"),
            Status::NoResponse => Err("timeout"),
        }
    }
}

struct ReadOnly<'a> {
    device: &'a mut dyn HidDevice,
    query: Read,
    drained: bool,
    malformed: bool,
    reject_immediately: bool,
    refused: bool,
    deadline: Instant,
}

impl HidDevice for ReadOnly<'_> {
    fn write(&mut self, data: &[u8]) -> Result<usize, String> {
        let allowed = self.drained && self.query.matches(data);
        if std::env::var("KERIS_TRACE").as_deref() == Ok("1") {
            eprintln!(
                "keris-probe read={} size={} allowed={allowed}",
                self.query.name,
                data.len()
            );
        }
        if !allowed {
            return Err("not an AP read".into());
        }
        self.device.write(data)
    }

    fn read(&mut self, timeout: NonZeroU32) -> Result<Vec<u8>, String> {
        if self.refused {
            return Ok(Vec::new());
        }
        let left = self.deadline.saturating_duration_since(Instant::now());
        let Some(limit) = NonZeroU32::new(left.as_millis() as u32) else {
            return Ok(Vec::new());
        };
        let frame = self.device.read(timeout.min(limit))?;
        if timeout == DRAIN_TIMEOUT_MS {
            // After a full drain budget without a quiet interval, a
            // subsequent same-command echo could still be stale.
            self.drained = frame.is_empty();
        }
        if frame.is_empty() || timeout == DRAIN_TIMEOUT_MS {
            return Ok(frame);
        }
        // Wired reports are unnumbered. Squire accepts echo offset one
        // for any ID; the AP route must only tolerate an explicit zero.
        let p = frame.strip_prefix(&[0]).unwrap_or(&frame);
        let min = match self.query.name {
            "battery" => 10,
            "buttons" => 14,
            _ => 20,
        };
        // AP's 12 00 is followed by selector 00 in a profile reply.
        // Other events sharing the first two bytes cannot establish identity.
        let expected = p.starts_with(self.query.bytes)
            && p.len() >= min
            && (self.query.name != "profile" || p[2] == 0);
        if p.len() <= 64 && (p.starts_with(&ERROR_REPLY) || expected) {
            self.refused = self.reject_immediately && p.starts_with(&ERROR_REPLY);
            return Ok(frame);
        }
        self.malformed = true;
        // An empty read means timeout. Preserve a nonmatching one-byte
        // event so Squire can still consume a subsequent valid response.
        Ok(vec![0x7f])
    }
}
