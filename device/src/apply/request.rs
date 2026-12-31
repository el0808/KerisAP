use serde::{Deserialize, Deserializer};
use serde_json::Value;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Request {
    pub v: u8,
    pub baseline: Value,
    pub changes: Changes,
}

// A missing setting means unchanged. An explicit null is a malformed edit.
fn present<'de, T: Deserialize<'de>, D: Deserializer<'de>>(d: D) -> Result<Option<T>, D::Error> {
    T::deserialize(d).map(Some)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub(super) struct Changes {
    #[serde(default, deserialize_with = "present")]
    pub rate: Option<u16>,
    #[serde(default, deserialize_with = "present")]
    pub active_stage: Option<u8>,
    #[serde(default, deserialize_with = "present")]
    pub dpi: Option<Slots>,
    #[serde(default, deserialize_with = "present")]
    pub snap: Option<bool>,
    #[serde(default, deserialize_with = "present")]
    pub angle: Option<i8>,
    #[serde(default, deserialize_with = "present")]
    pub idle: Option<u8>,
    #[serde(default, deserialize_with = "present")]
    pub low: Option<u8>,
    #[serde(default, deserialize_with = "present")]
    pub light: Option<Logo>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Logo {
    pub mode: String,
    pub brightness: u8,
    #[serde(default, deserialize_with = "present")]
    pub color: Option<String>,
}

impl Logo {
    fn valid(&self) -> bool {
        let colored = matches!(self.mode.as_str(), "static" | "breathing" | "react");
        super::LOGO_MODES.contains(&self.mode.as_str())
            && self.brightness <= 100
            && self.color.is_some() == colored
            && self.color.as_deref().is_none_or(|s| {
                s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|c| c.is_ascii_hexdigit())
            })
    }
}

pub(super) const DPI: [&str; 4] = ["dpi.1", "dpi.2", "dpi.3", "dpi.4"];

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Slots {
    #[serde(rename = "1", default, deserialize_with = "present")]
    one: Option<u16>,
    #[serde(rename = "2", default, deserialize_with = "present")]
    two: Option<u16>,
    #[serde(rename = "3", default, deserialize_with = "present")]
    three: Option<u16>,
    #[serde(rename = "4", default, deserialize_with = "present")]
    four: Option<u16>,
}

impl Slots {
    pub(super) fn iter(&self) -> impl Iterator<Item = (usize, u16)> {
        [self.one, self.two, self.three, self.four]
            .into_iter()
            .enumerate()
            .filter_map(|(index, value)| value.map(|v| (index, v)))
    }
}

pub(super) fn capability(field: &str) -> &str {
    if DPI.contains(&field) {
        "dpi"
    } else {
        field
    }
}

impl Changes {
    pub fn fields(&self) -> Vec<&'static str> {
        let mut fields = Vec::new();
        if self.rate.is_some() {
            fields.push("rate");
        }
        if let Some(slots) = &self.dpi {
            fields.extend(slots.iter().map(|(index, _)| DPI[index]));
        }
        if self.active_stage.is_some() {
            fields.push("activeStage");
        }
        if self.snap.is_some() {
            fields.push("snap");
        }
        if self.angle.is_some() {
            fields.push("angle");
        }
        if self.idle.is_some() {
            fields.push("idle");
        }
        if self.low.is_some() {
            fields.push("low");
        }
        if self.light.is_some() {
            fields.push("light");
        }
        fields
    }
}

impl Request {
    pub fn parse(input: &str) -> Option<Self> {
        if input.len() > crate::REQUEST_LIMIT {
            return None;
        }
        // Serde also accepts positional arrays for structs. Require named
        // JSON objects, then parse the original bytes to catch duplicate keys.
        let shape: Value = serde_json::from_str(input).ok()?;
        if !shape["changes"].is_object() {
            return None;
        }
        let req: Self = serde_json::from_str(input).ok()?;
        if req.v != 1
            || !req.baseline.is_object()
            || req
                .changes
                .low
                .is_some_and(|v| !crate::fields::POWER_LOW.contains(&v))
            || req
                .changes
                .idle
                .is_some_and(|v| !crate::fields::POWER_IDLE.contains(&v))
            || !matches!(req.changes.angle, None | Some(-20..=20))
            || !matches!(req.changes.active_stage, None | Some(1..=4))
            || !matches!(req.changes.rate, None | Some(125 | 250 | 500 | 1000))
        {
            return None;
        }
        if let Some(logo) = &req.changes.light {
            if !shape["changes"]["light"].is_object() || !logo.valid() {
                return None;
            }
        }
        if let Some(slots) = &req.changes.dpi {
            if !shape["changes"]["dpi"].is_object()
                || slots.iter().next().is_none()
                || slots
                    .iter()
                    .any(|(_, v)| !(100..=36000).contains(&v) || v % 50 != 0)
            {
                return None;
            }
        }
        Some(req)
    }
}
