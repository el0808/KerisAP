use crate::probe::{self, Scope};
use crate::replay::Replay;
use serde_json::{json, Value};
use squire_core::transport::Transport;

/// An isolated, stateful fixture session. It cannot accept a live transport,
/// choose a device path or forward a request to the production apply endpoint.
pub struct ReplaySession {
    bus: Replay,
    current: Value,
}

impl ReplaySession {
    pub fn from_fixture(bytes: &[u8]) -> Result<Self, serde_json::Error> {
        let mut session = Self {
            bus: Replay::load(bytes)?,
            current: Value::Null,
        };
        session.refresh();
        Ok(session)
    }

    pub fn snapshot(&self) -> &Value {
        &self.current
    }

    pub(crate) fn replay(&self) -> &Replay {
        &self.bus
    }

    pub fn trace(&self) -> Value {
        json!(*self.bus.trace.borrow())
    }

    /// A synthetic external event supplies a fresh set of literal replies.
    /// The revision belongs to the observation request, not to the fixture.
    pub fn observe_fixture(
        &mut self,
        revision: u64,
        bytes: &[u8],
    ) -> Result<Value, serde_json::Error> {
        if self.current["revision"] != revision {
            return Ok(json!({"v":1,"status":"conflict","reason":"staleRevision"}));
        }
        let mut next = Self::from_fixture(bytes).inspect_err(|_| {
            // A failed external observation invalidates the old editing target.
            self.current = json!({"v":1,"status":"error","reason":"transport",
                                  "revision":revision+1,"replay":true});
        })?;
        next.current["revision"] = (revision + 1).into();
        next.bus.include_trace(&mut self.bus);
        let conflict = next.same_target(&self.current).err();
        *self = next;
        let mut report = self.current.clone();
        if let Some(reason) = conflict {
            report["draftConflict"] = reason.into();
        }
        Ok(report)
    }

    pub(crate) fn simulated_profiles(&self) -> &[u8] {
        &self.bus.simulated_profiles
    }

    pub(crate) fn refresh(&mut self) {
        let revision = self.current["revision"].as_u64().unwrap_or(0) + 1;
        self.current = self.bus.report(Scope::Snapshot);
        self.current["revision"] = revision.into();
    }

    pub(crate) fn same_device(&self, before: &Value) -> Result<(), &'static str> {
        match self.current["status"].as_str() {
            Some("online") => (),
            Some("ambiguous") => return Err("ambiguous"),
            _ => return Err("disconnected"),
        }
        if self.current["id"] != before["id"] {
            return Err("changedDevice");
        }
        Ok(())
    }

    pub(crate) fn same_target(&self, before: &Value) -> Result<(), &'static str> {
        self.same_device(before)?;
        if self.current["profile"].is_null() {
            return Err("missingOriginal");
        }
        if self.current["profile"] != before["profile"] {
            return Err("changedProfile");
        }
        if self.current["buttons"].is_null() {
            return Err("missingOriginal");
        }
        Ok(())
    }

    pub(crate) fn send_binding(&self, source: u16, code: u16) -> Result<(), &'static str> {
        let [lo, hi] = source.to_le_bytes();
        let [a, b] = code.to_le_bytes();
        self.exchange(&[0x51, 0x21, 0, 0, lo, hi, a, b])
    }

    pub(crate) fn save(&self) -> Result<(), &'static str> {
        let sessions = probe::sessions()?;
        let caps = sessions
            .allowlist()
            .capabilities(probe::MODEL)
            .ok_or("protocol")?;
        let save = caps
            .save_command()
            .filter(|&cmd| cmd == [0x50, 3] && caps.is_allowed_write(cmd))
            .ok_or("protocol")?;
        self.exchange(save)
    }

    pub(super) fn send_profile(&self, profile: u8) -> Result<(), &'static str> {
        self.exchange(&[0x50, 0x02, profile.checked_sub(1).ok_or("invalid")?])
    }

    fn exchange(&self, command: &[u8]) -> Result<(), &'static str> {
        use squire_core::protocol::{self, ERROR_REPLY, MAX_READS};
        use squire_core::transport::{DRAIN_TIMEOUT_MS, READ_TIMEOUT_MS};
        let path = probe::select(&self.bus).map_err(|_| "disconnected")?;
        if self.current["id"] != probe::instance(&path) {
            return Err("changedDevice");
        }
        let mut handle = self.bus.open(&path).map_err(|_| "open")?;
        let mut quiet = false;
        for _ in 0..MAX_READS {
            if handle.read(DRAIN_TIMEOUT_MS).map_err(|_| "io")?.is_empty() {
                quiet = true;
                break;
            }
        }
        if !quiet {
            return Err("busy");
        }
        let packet = protocol::frame(None, command, 65);
        if handle.write(&packet).map_err(|_| "io")? != packet.len() {
            return Err("io");
        }
        // An ordinary wired refusal is final. Squire's shared receiver exchange
        // treats it as provisional and can otherwise accept a later stale echo.
        for _ in 0..MAX_READS {
            let raw = handle.read(READ_TIMEOUT_MS).map_err(|_| "io")?;
            if raw.is_empty() {
                break;
            }
            let response = raw.strip_prefix(&[0]).unwrap_or(&raw);
            if response.starts_with(&ERROR_REPLY) {
                return Err("rejected");
            }
            if let Some(offset) = protocol::find_echo(&raw, &command[..2]) {
                if (offset == 1 && raw[0] != 0) || response.len() > 64 {
                    return Err("invalid-reply");
                }
                return Ok(());
            }
        }
        Err("timeout")
    }
}
