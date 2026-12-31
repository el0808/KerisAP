//! Plan every capability before sending anything. Expected values include
//! related settings which must remain unchanged between steps.
use super::{
    guard,
    request::{self, Request, DPI},
};
use serde_json::{json, Value};
use squire_core::capabilities::{Change, DeviceCapabilities, Refused};
use squire_core::settings::Settings;

pub(super) struct Step {
    pub fields: Vec<&'static str>,
    pub command: Packet,
    change: Change,
    before: Value,
    expected: Value,
}

impl Step {
    pub fn confirmed(&self, settings: &Settings, actual: &Value) -> bool {
        // The shared parser accepts some values which are invalid on this
        // model (for example, any selector except 1 reads as snap=false).
        self.change
            .matches(&self.change.extract(settings), &self.before)
            && self.fields.iter().all(|&field| {
                if let Some(index) = DPI.iter().position(|&key| key == field) {
                    self.expected["dpiXY"][index] == actual["dpiXY"][index]
                } else {
                    self.expected[field] == actual[field]
                }
            })
    }

    // Each power packet carries two independent settings. An interrupted
    // packet can leave one changed and the other unchanged.
    pub fn effect(&self, field: &str, settings: &Settings, actual: &Value) -> Option<bool> {
        if matches!(field, "idle" | "low") {
            return actual[field]
                .is_number()
                .then(|| self.expected[field] == actual[field]);
        }
        let known = if let Some(index) = DPI.iter().position(|&key| key == field) {
            actual["dpi"][index].is_number() && actual["dpiColors"][index].is_string()
        } else {
            super::available(actual, field)
        };
        known.then(|| self.confirmed(settings, actual))
    }

    pub fn preserved(&self, batch: &[Step], previous: &Value, actual: &Value) -> bool {
        // Keep every group touched by the batch exact, even if its command
        // will come later. Only unrelated observations may recover.
        self.expected["profile"] == actual["profile"]
            && super::SETTINGS_GROUPS.iter().all(|group| {
                let related = batch
                    .iter()
                    .flat_map(|step| &step.fields)
                    .any(|field| group.contains(&request::capability(field)));
                group.iter().all(|&key| {
                    if related || key == "activeStage" {
                        self.expected[key] == actual[key]
                    } else {
                        independent(previous, actual, key)
                    }
                })
            })
    }
}

// Independent readings can recover after a timeout. Compare each step to
// the latest readback so a recovered value cannot change or disappear later.
fn independent(previous: &Value, actual: &Value, key: &str) -> bool {
    let (old, new) = (&previous[key], &actual[key]);
    if old == new {
        return true;
    }
    match key {
        "light" => {
            actual["capabilities"]["lightModes"]
                .as_array()
                .is_some_and(|modes| modes.contains(&new["mode"]))
                && new["brightness"].is_number()
                && new["color"].is_string()
                && new["speed"].is_number()
                && ["mode", "brightness", "color", "speed"]
                    .iter()
                    .all(|&field| {
                        old[field].is_null()
                            || old[field] == new[field]
                            || (field == "mode" && old[field] == "unknown")
                    })
        }
        // An invalid or asymmetric axis pair has no verified scalar DPI.
        "dpi" | "dpiXY" => (0..4).all(|slot| {
            old[slot] == new[slot] || old[slot].is_null() && actual["dpi"][slot].is_number()
        }),
        // The projection already validates scalar ranges and all four colors.
        _ => old.is_null() && !new.is_null(),
    }
}

// Defense in depth. A new upstream command cannot silently expand this app.
pub(super) struct Packet {
    bytes: Vec<u8>,
    label: &'static str,
}

impl Packet {
    fn setting(fields: &[&str], bytes: Vec<u8>) -> Result<Self, &'static str> {
        let label = match (fields, bytes.as_slice()) {
            ([field], [0x51, 0x31, slot @ 0..=3, 0, _, _, _, _, _])
                if *field == DPI[*slot as usize] =>
            {
                "dpi"
            }
            (["rate"], [0x51, 0x31, 4, 0, 0..=3]) => "rate",
            (["snap"], [0x51, 0x31, 6, 0, 0..=1]) => "snap",
            (["angle"], [0x51, 0x31, 0x0b, 0, _, _]) => "angle",
            (
                ["idle"] | ["low"] | ["idle", "low"],
                [0x51, 0x37, 0, 0, 0..=4 | 0xff, 0, 10 | 20 | 30 | 40 | 50],
            ) => "power",
            (["light"], [0x51, 0x28, 0, 0, 0..=2 | 4 | 6, 0..=100, _, _, _, 0, 0, 0]) => "light",
            (["activeStage"], [0x51, 0x31, 9, 0, 1..=4]) => "activeStage",
            _ => return Err("protocol"),
        };
        Ok(Self { bytes, label })
    }

    pub fn save(caps: &DeviceCapabilities) -> Result<Self, &'static str> {
        let bytes = caps
            .save_command()
            .filter(|&c| c == [0x50, 3] && caps.is_allowed_write(c))
            .ok_or("protocol")?
            .to_vec();
        Ok(Self {
            label: "save",
            bytes,
        })
    }

    pub fn bytes(&self) -> &[u8] {
        &self.bytes
    }
    pub fn label(&self) -> &'static str {
        self.label
    }
}

pub(super) fn prepare(
    req: &Request,
    fresh: &Value,
    original: &Settings,
    caps: &DeviceCapabilities,
) -> Result<Vec<Step>, &'static str> {
    let base = &req.baseline;
    let mut plan = Plan {
        original,
        caps,
        expected: fresh.clone(),
        steps: Vec::new(),
    };
    let edits = &req.changes;
    for field in edits.fields() {
        let field = request::capability(field);
        if field != "dpi" {
            guard::comparison(base, fresh, field)?;
        }
        if !guard::authorized(base, field) || !guard::authorized(fresh, field) {
            return Err("capability");
        }
    }

    if let Some(rate) = edits.rate {
        guard::choices(base, fresh, "rates", &fresh["rate"], json!(rate))?;
        let polling = caps.polling().ok_or("capability")?;
        plan.scalar("rate", json!(rate), polling.change(rate.into()))?;
    }
    if let Some(slots) = &edits.dpi {
        plan.dpi(base, slots)?;
    }
    if let Some(stage) = edits.active_stage {
        let dpi = caps.dpi().ok_or("capability")?;
        plan.scalar(
            "activeStage",
            json!(stage),
            dpi.active_stage_change(stage.into()),
        )?;
    }
    if let Some(on) = edits.snap {
        let sensor = caps.sensor().ok_or("capability")?;
        plan.scalar("snap", json!(on), sensor.snapping_change(on))?;
    }
    if let Some(angle) = edits.angle {
        let sensor = caps.sensor().ok_or("capability")?;
        plan.scalar("angle", json!(angle), sensor.tuning_change(angle.into()))?;
    }
    if edits.idle.is_some() || edits.low.is_some() {
        plan.power(base, edits.idle, edits.low)?;
    }
    if let Some(logo) = &edits.light {
        plan.logo(base, logo)?;
    }
    Ok(plan.steps)
}

struct Plan<'a> {
    original: &'a Settings,
    caps: &'a DeviceCapabilities,
    expected: Value,
    steps: Vec<Step>,
}

impl Plan<'_> {
    fn push(
        &mut self,
        fields: Vec<&'static str>,
        edit: Result<Change, Refused>,
    ) -> Result<(), &'static str> {
        let change = edit.map_err(|_| "invalid")?;
        let before = change.extract(self.original);
        let mut commands = change.commands(&before).map_err(|_| "capability")?;
        let command = commands.pop().ok_or("protocol")?;
        if !commands.is_empty() || !self.caps.is_allowed_write(&command) {
            return Err("protocol");
        }
        self.steps.push(Step {
            command: Packet::setting(&fields, command)?,
            fields,
            change,
            before,
            expected: self.expected.clone(),
        });
        Ok(())
    }

    fn scalar(
        &mut self,
        field: &'static str,
        value: Value,
        edit: Result<Change, Refused>,
    ) -> Result<(), &'static str> {
        if self.expected[field] != value {
            self.expected[field] = value;
            self.push(vec![field], edit)?;
        }
        Ok(())
    }

    fn dpi(&mut self, base: &Value, slots: &request::Slots) -> Result<(), &'static str> {
        if !matches!(base["activeStage"].as_u64(), Some(1..=4))
            || ["dpi", "dpiXY", "dpiColors"]
                .iter()
                .any(|key| !base[key].as_array().is_some_and(|v| v.len() == 4))
        {
            return Err("missingOriginal");
        }
        let dpi = self.caps.dpi().ok_or("capability")?;
        for (index, value) in slots.iter() {
            for field in ["dpi", "dpiXY", "dpiColors"] {
                let current = &self.expected[field][index];
                if current.is_null() || base[field][index].is_null() {
                    return Err("missingOriginal");
                }
                if current != &base[field][index] {
                    return Err("changedValue");
                }
            }
            if self.expected["dpi"][index] != value {
                // Passing no new color asks Squire to preserve this slot's RGB.
                self.expected["dpiXY"][index] = json!([value, value]);
                self.expected["dpi"][index] = json!(value);
                self.push(
                    vec![DPI[index]],
                    dpi.change(index as i64 + 1, value.into(), None),
                )?;
            }
        }
        Ok(())
    }

    fn power(
        &mut self,
        base: &Value,
        idle: Option<u8>,
        low: Option<u8>,
    ) -> Result<(), &'static str> {
        if base["capabilities"]["power"] != true || self.expected["capabilities"]["power"] != true {
            return Err("capability");
        }
        // Both values travel together, including the field left untouched.
        let mut fields = Vec::new();
        for (key, options, edited) in [("idle", "powerIdle", idle), ("low", "powerLow", low)] {
            guard::comparison(base, &self.expected, key)?;
            let old = &self.expected[key];
            let target = edited.map_or_else(|| old.clone(), |n| json!(n));
            guard::choices(base, &self.expected, options, old, target)?;
            if let Some(value) = edited.filter(|v| self.expected[key] != *v) {
                self.expected[key] = json!(value);
                fields.push(key);
            }
        }
        if !fields.is_empty() {
            let idle = self.expected["idle"].as_i64().ok_or("missingOriginal")?;
            let low = self.expected["low"].as_i64().ok_or("missingOriginal")?;
            let power = self.caps.power().ok_or("capability")?;
            self.push(fields, power.change((idle != 0).then_some(idle), low))?;
        }
        Ok(())
    }

    fn logo(&mut self, base: &Value, logo: &request::Logo) -> Result<(), &'static str> {
        guard::choices(
            base,
            &self.expected,
            "lightModes",
            &self.expected["light"]["mode"],
            json!(logo.mode),
        )?;
        let mut light = self.expected["light"].clone();
        light["mode"] = json!(logo.mode);
        light["brightness"] = json!(logo.brightness);
        if let Some(color) = &logo.color {
            light["color"] = json!(color.to_ascii_lowercase());
        }
        let color = light["color"].as_str().ok_or("missingOriginal")?;
        let zones = self.caps.led_zones().ok_or("capability")?;
        let change = zones.change("logo", &logo.mode, logo.brightness.into(), color);
        self.scalar("light", light, change)
    }
}
