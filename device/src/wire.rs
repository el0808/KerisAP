//! The last boundary before a shared HID handle. Registering a new
//! Squire capability cannot enable its commands in this process.
use squire_core::protocol::{Exchange, Status, ERROR_REPLY};
use squire_core::routes::Target;
use squire_core::session::Sessions;
use squire_core::transport::{HidDevice, DRAIN_TIMEOUT_MS};
use std::num::NonZeroU32;
use std::time::{Duration, Instant};

#[derive(Clone, Copy)]
pub struct Read {
    pub name: &'static str,
    bytes: &'static [u8],
}

pub const BATTERY: Read = Read {
    name: "battery",
    bytes: &[0x12, 0x07],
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
        matches!(report.len(), 64 | 65)
            && report[0] == 0
            && report[1..].starts_with(self.bytes)
            && report[1 + self.bytes.len()..].iter().all(|&v| v == 0)
    }

    pub fn execute(
        self,
        sessions: &Sessions,
        target: &Target,
        device: &mut dyn HidDevice,
    ) -> Result<Exchange, &'static str> {
        let registered = sessions
            .registry()
            .by_id(&target.device)
            .and_then(|model| model.read(self.name));
        if registered != Some(self.bytes) {
            return Err("protocol");
        }
        let mut reader = ReadOnly {
            device,
            query: self,
            drained: false,
            malformed: false,
            deadline: Instant::now() + Duration::from_millis(800),
        };
        let exchange = sessions
            .exchange(&mut reader, target, self.bytes, false)
            .map_err(|_| "protocol")?;
        match exchange.status {
            Status::Ok => Ok(exchange),
            Status::Asleep => Err("rejected"),
            Status::Error => Err("io"),
            Status::NoResponse if reader.malformed => Err("invalid-reply"),
            Status::NoResponse => Err("timeout"),
        }
    }
}

struct ReadOnly<'a> {
    device: &'a mut dyn HidDevice,
    query: Read,
    drained: bool,
    malformed: bool,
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
        let min = if self.query.name == "battery" { 10 } else { 20 };
        if p.len() <= 64
            && (p.starts_with(&ERROR_REPLY) || (p.starts_with(self.query.bytes) && p.len() >= min))
        {
            return Ok(frame);
        }
        self.malformed = true;
        // An empty read means timeout. Preserve a nonmatching one-byte
        // event so Squire can still consume a subsequent valid response.
        Ok(vec![0x7f])
    }
}
