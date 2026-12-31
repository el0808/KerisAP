//! A transaction owns exactly one open, locked wired target from preflight
//! through save. No path below the first write can return an empty failure
//! and lose track of what was already sent.
use super::{guard, outcome, plan, request::Request, transport};
use crate::probe;
use serde_json::{json, Value};
use squire_core::session::Sessions;
use squire_core::settings::Settings;
use squire_core::transport::{HidDevice, Transport};

struct Target<'a> {
    bus: &'a dyn Transport,
    baseline: &'a Value,
    path: String,
    replay: bool,
    sessions: Sessions,
    handle: Box<dyn HidDevice + 'a>,
    _lock: Box<dyn std::any::Any>,
}

pub(super) fn execute(
    req: &Request,
    bus: &dyn Transport,
    replay: bool,
) -> Result<Value, &'static str> {
    let lock = bus.lock();
    if !replay
        && !lock
            .downcast_ref::<squire_io::lock::DeviceLock>()
            .is_some_and(|l| l.is_held())
    {
        return Err("busy");
    }
    let baseline = &req.baseline;
    let path = guard::unique(bus, baseline)?;
    let sessions = probe::sessions()?;
    let handle = bus.open(&path).map_err(|_| "open")?;
    let mut target = Target {
        bus,
        baseline,
        path,
        replay,
        sessions,
        handle,
        _lock: lock,
    };
    let (fresh, original) = target.readback()?;
    guard::transport(&fresh)?;
    guard::comparison(baseline, &fresh, "activeStage")?;
    let caps = target
        .sessions
        .allowlist()
        .capabilities(probe::MODEL)
        .ok_or("protocol")?;
    let steps = plan::prepare(req, &fresh, &original, caps)?;
    if steps.is_empty() {
        return Ok(json!({"v":1,"status":"unchanged","applied":[],"pending":[],"snapshot":fresh}));
    }
    let save = plan::Packet::save(caps)?;
    // Per-session only, after every step passed both capability gates.
    target.sessions.accept_untested(probe::MODEL);
    if fresh["activeStage"] != target.stage_in_profile()? {
        return Err("changedValue");
    }
    Ok(target.commit(&steps, &save, fresh))
}

impl Target<'_> {
    fn check(&self) -> Result<(), &'static str> {
        if guard::unique(self.bus, self.baseline)? != self.path {
            return Err("changedDevice");
        }
        Ok(())
    }

    fn readback(&mut self) -> Result<(Value, Settings), &'static str> {
        self.check()?;
        let (report, settings) = probe::read(
            &self.sessions,
            &self.path,
            self.handle.as_mut(),
            probe::Scope::Snapshot,
        )?;
        self.check()?;
        guard::comparison(self.baseline, &report, "profile")?;
        Ok((crate::tag(report, self.replay), settings))
    }

    // USB identity alone does not detect a hardware profile or DPI switch
    // while the other groups of the full snapshot are being collected.
    fn stage_in_profile(&mut self) -> Result<u8, &'static str> {
        self.check()?;
        let [profile, stage] = transport::read_profile(&self.sessions, self.handle.as_mut())?;
        self.check()?;
        if self.baseline["profile"] != profile {
            return Err("changedProfile");
        }
        Ok(stage)
    }

    fn commit(&mut self, steps: &[plan::Step], save: &plan::Packet, mut snapshot: Value) -> Value {
        let mut applied = Vec::new();
        for (index, step) in steps.iter().enumerate() {
            let remaining = &steps[index + 1..];
            let sent = transport::send(&self.sessions, self.handle.as_mut(), &step.command);
            let (report, settings) = match self.readback() {
                Ok(result) => result,
                Err(reason) => {
                    return outcome::interrupted(reason, &applied, &step.fields, remaining);
                }
            };
            let feedback = sent.and_then(|_| guard::transport(&report));
            let confirmed = feedback.is_ok()
                && step.confirmed(&settings, &report)
                && step.preserved(steps, &snapshot, &report);
            // Even a rejected write may have taken effect. Check the profile
            // before attributing any readback, including a partial result.
            // On success the same check guards the next command or save.
            let stage = match self.stage_in_profile() {
                Ok(stage) => stage,
                Err(reason) => {
                    return outcome::interrupted(reason, &applied, &step.fields, remaining);
                }
            };
            if report["activeStage"] != stage {
                if confirmed {
                    applied.extend_from_slice(&step.fields);
                    return outcome::stage_conflict(stage, &report, &applied, &[], remaining);
                }
                return outcome::stage_conflict(
                    stage,
                    &snapshot,
                    &applied,
                    &step.fields,
                    remaining,
                );
            }
            if !confirmed {
                let reason = feedback.err().unwrap_or("readback");
                return outcome::observed(reason, &steps[..=index], remaining, &settings, report);
            }
            snapshot = report;
            applied.extend_from_slice(&step.fields);
        }
        let saved = transport::send(&self.sessions, self.handle.as_mut(), save).is_ok();
        if !saved {
            return self.recheck_unsaved(steps, &snapshot, &applied);
        }
        if let Err(reason) = self.check() {
            return outcome::unconfirmed(reason, &applied);
        }
        json!({"v":1,"status":"saved","applied":applied,"pending":[],"snapshot":snapshot})
    }

    fn recheck_unsaved(&mut self, steps: &[plan::Step], last: &Value, applied: &[&str]) -> Value {
        let (current, settings) = match self.readback() {
            Ok(reading) => reading,
            Err(reason) => return outcome::unconfirmed(reason, applied),
        };
        let stage = match self.stage_in_profile() {
            Ok(stage) => stage,
            Err(reason) => return outcome::unconfirmed(reason, applied),
        };
        // Don't publish an inconsistent snapshot. Only the final stage can
        // supersede an earlier confirmed stage in the same profile.
        let mut result = if current["activeStage"] == stage {
            outcome::observed("unconfirmed", steps, &[], &settings, current)
        } else {
            outcome::stage_conflict(stage, last, applied, &[], &[])
        };
        result["status"] = json!("unconfirmed");
        result
    }
}
