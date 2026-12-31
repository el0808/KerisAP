//! Explicit, offline-only v1 endpoint. A host supplies a temporary copy of
//! a stateful fixture. The regular replay endpoint has no storage dependency.
mod storage;

use super::{guard, outcome::failure, request::Request, SETTINGS_GROUPS};
use crate::ReplaySession;
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit {
    v: u8,
    baseline: Value,
    changes: Change,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
enum Change {
    Button {
        position: u8,
        code: u16,
    },
    Profile {
        number: u8,
        #[serde(rename = "discardDraft")]
        discard_draft: bool,
    },
    Debounce(u8),
}

impl Edit {
    fn parse(input: &str) -> Option<Self> {
        let shape: Value = serde_json::from_str(input).ok()?;
        let change = &shape["changes"];
        if !change["button"].is_object()
            && !change["profile"].is_object()
            && !change["debounce"].is_u64()
        {
            return None;
        }
        let edit: Self = serde_json::from_str(input).ok()?;
        (edit.v == 1 && edit.baseline.is_object()).then_some(edit)
    }

    fn perform(self, session: &mut ReplaySession) -> Result<Value, &'static str> {
        let fresh = session.snapshot();
        check(&self.baseline, fresh)?;
        let field = match self.changes {
            Change::Button { .. } => "button",
            Change::Profile { .. } => "profile",
            Change::Debounce(_) => "debounce",
        };
        if ![&self.baseline, fresh]
            .iter()
            .all(|s| guard::authorized(s, field))
        {
            return Err("capability");
        }
        let revision = fresh["revision"].as_u64().ok_or("staleRevision")?;
        Ok(match self.changes {
            Change::Button { position, code } => session.map_button(revision, position, code),
            Change::Profile {
                discard_draft: false,
                ..
            } => {
                return Err("confirmDiscard");
            }
            Change::Profile {
                number,
                discard_draft,
            } => session.switch_profile(revision, number, discard_draft),
            Change::Debounce(ms) => debounce(session, ms)?,
        })
    }
}

fn debounce(session: &mut ReplaySession, ms: u8) -> Result<Value, &'static str> {
    let current = session.snapshot();
    let choices = &current["capabilities"]["sensor"]["debounceValues"];
    if !choices
        .as_array()
        .is_some_and(|values| values.contains(&json!(ms)) && values.contains(&current["debounce"]))
    {
        return Err("capability");
    }
    if current["debounce"] == ms {
        return Ok(
            json!({"v":1,"status":"unchanged","applied":[],"pending":[],"snapshot":current}),
        );
    }
    let mut expected = current.clone();
    expected["debounce"] = json!(ms);
    session.replay().simulate_debounce(ms)?;
    session.refresh();
    check(&expected, session.snapshot())?;
    let ack = session.save();
    session.refresh();
    let checked = check(&expected, session.snapshot());
    if let Err(reason) = ack.and(checked) {
        return Ok(super::outcome::unconfirmed(reason, &["debounce"]));
    }
    Ok(
        json!({"v":1,"status":"saved","applied":["debounce"],"pending":[],"snapshot":session.snapshot()}),
    )
}

fn check(base: &Value, fresh: &Value) -> Result<(), &'static str> {
    guard::source(base, true)?;
    guard::source(fresh, true)?;
    if base["id"] != fresh["id"] {
        return Err("changedDevice");
    }
    guard::comparison(base, fresh, "profile")?;
    if !fresh["replayGeneration"]
        .as_u64()
        .is_some_and(|n| n < crate::replay::MAX_GENERATION)
        || base["replayGeneration"] != fresh["replayGeneration"]
    {
        return Err("staleRevision");
    }
    guard::comparison(base, fresh, "activeStage")?;
    guard::comparison(base, fresh, "capabilities")?;
    if base["buttons"] != fresh["buttons"] {
        return Err("changedValue");
    }
    compare_settings(base, fresh)
}

// An optional observation may be absent on both sides. The operation's
// own planner still requires every original value that it will touch.
fn compare_settings(expected: &Value, fresh: &Value) -> Result<(), &'static str> {
    for &key in SETTINGS_GROUPS.into_iter().flatten() {
        if key == "debounce" && fresh["capabilities"]["sensor"]["debounce"] == "unsupported" {
            continue;
        }
        if expected[key] != fresh[key] {
            return Err("changedValue");
        }
    }
    Ok(())
}

pub(crate) fn run(input: &str, path: &str) -> Value {
    if let Some(request) = Request::parse(input) {
        let pending = request.changes.fields();
        return execute(path, |session| common(&request, session))
            .unwrap_or_else(|reason| failure(reason, &pending));
    }
    let Some(edit) = (input.len() <= crate::REQUEST_LIMIT)
        .then(|| Edit::parse(input))
        .flatten()
    else {
        return failure("invalid", &[]);
    };
    let pending = match edit.changes {
        Change::Button { position, .. } => format!("buttons.{position}"),
        Change::Profile { .. } => "profile".into(),
        Change::Debounce(_) => "debounce".into(),
    };
    execute(path, |session| edit.perform(session))
        .unwrap_or_else(|reason| failure(reason, &[&pending]))
}

fn common(request: &Request, session: &mut ReplaySession) -> Result<Value, &'static str> {
    check(&request.baseline, session.snapshot())?;
    let mut result = super::transaction::execute(request, session.replay(), true)?;
    if matches!(result["status"].as_str(), Some("saved" | "unchanged")) {
        session.refresh();
        let fresh = session.snapshot();
        session.same_device(&request.baseline)?;
        guard::comparison(&request.baseline, fresh, "profile")?;
        if request.baseline["buttons"] != fresh["buttons"] {
            return Err("changedValue");
        }
        compare_settings(&result["snapshot"], fresh)?;
        result["snapshot"] = fresh.clone();
    }
    Ok(result)
}

fn execute(
    path: &str,
    apply: impl FnOnce(&mut ReplaySession) -> Result<Value, &'static str>,
) -> Result<Value, &'static str> {
    let (store, bytes) = storage::Store::open(path)?;
    let mut session = ReplaySession::from_fixture(&bytes).map_err(|_| "transport")?;
    let mut result = apply(&mut session)?;
    eprintln!("{}", session.trace());
    if result["status"] == "saved" || result["status"] == "switched" {
        let (generation, bytes) = session.replay().next_generation().ok_or("transport")?;
        store.replace(&bytes)?;
        result["snapshot"]["replayGeneration"] = json!(generation);
    }
    Ok(result)
}
