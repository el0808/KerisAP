//! Convert Squire's broad mouse model to the stricter AP display contract.
//! Retain raw selectors only where the general parser loses information.
use serde_json::{json, Map, Value};
use squire_core::settings::MouseSettings;

pub(crate) fn low_threshold(m: &MouseSettings) -> Value {
    json!(m.low_warning.filter(|v| POWER_LOW.contains(v)))
}

const AP_RATES: [u32; 4] = [125, 250, 500, 1000];
pub(crate) const POWER_IDLE: [u8; 6] = [1, 2, 3, 5, 10, 0];
pub(crate) const POWER_LOW: [u8; 5] = [10, 20, 30, 40, 50];

#[derive(Default)]
pub struct Fields {
    pub snap: Option<u8>,
    pub issues: Map<String, Value>,
}

impl Fields {
    pub fn project(mut self, report: &mut Value, m: &MouseSettings, power: &[u8]) {
        report["capabilities"] = json!({"rates": AP_RATES, "power": true,
                                          "powerIdle": POWER_IDLE, "powerLow": POWER_LOW});
        report["profile"] = json!(m.profile.filter(|n| (1..=5).contains(n)));
        report["activeStage"] = json!(m.dpi_stage.filter(|n| (1..=4).contains(n)));
        report["rate"] = json!(m.polling_hz.filter(|hz| AP_RATES.contains(hz)));
        crate::sensor::KERIS_AP.project(report, m.debounce_ms);
        report["snap"] = json!(m
            .angle_snapping
            .filter(|_| matches!(self.snap, Some(0 | 1))));
        report["angle"] = json!(m.angle_tuning.filter(|n| (-20..=20).contains(n)));

        apply_dpi(report, m, &mut self.issues);
        // Squire maps both never and an unknown delay code to None.
        report["idle"] = json!(if power.get(5) == Some(&0xff) {
            Some(0)
        } else {
            m.power_off_minutes
        });
        report["low"] = low_threshold(m);
        report["firmware"] = json!(m.firmware);
        report["receiverFirmware"] = json!(m.receiver_firmware);
        report["light"] = json!(m.leds.get("logo").map(|led| {
            let mode = match led.mode.as_str() {
                known @ ("static" | "breathing" | "color-cycle" | "react" | "battery" | "off") => {
                    known
                }
                _ => "unknown",
            };
            json!({"mode":mode,"brightness":(led.brightness <= 100).then_some(led.brightness),
                "color":led.color,"speed":m.led_speed_raw.get("logo")})
        }));
        for (group, keys) in [
            ("profile", &["profile", "activeStage"][..]),
            ("settings", &["rate", "snap", "angle", "debounce"][..]),
            ("battery", &["battery", "charging", "idle", "low"][..]),
            ("led_logo", &["light"][..]),
            ("dpi_colors", &["dpiColors"][..]),
        ] {
            let reason = self.issues.get(group).cloned().unwrap_or(json!("unknown"));
            for &key in keys {
                if report[key].is_null() {
                    self.issues.entry(key).or_insert_with(|| reason.clone());
                }
            }
        }
        if !self.issues.is_empty() {
            report["issues"] = Value::Object(self.issues);
        }
    }
}

// On this model Squire can fall back to X for asymmetric pairs. The UI
// must never mistake such a fallback for a verified scalar.
fn apply_dpi(report: &mut Value, m: &MouseSettings, issues: &mut serde_json::Map<String, Value>) {
    let mut axes = [None; 4];
    let mut stages = [None; 4];
    for (i, &[x, y]) in m.dpi_xy.iter().take(4).enumerate() {
        if [x, y]
            .iter()
            .any(|v| !(100..=36000).contains(v) || v % 50 != 0)
        {
            issues.insert(format!("dpi.{}", i + 1), json!("range"));
        } else {
            axes[i] = Some([x, y]);
            if x == y {
                stages[i] = Some(x);
            } else {
                issues.insert(format!("dpi.{}", i + 1), json!("xy-mismatch"));
            }
        }
    }
    let missing = issues.get("dpi_xy").cloned().unwrap_or(json!("unknown"));
    for (i, stage) in stages.iter().enumerate() {
        if stage.is_none() {
            issues
                .entry(format!("dpi.{}", i + 1))
                .or_insert_with(|| missing.clone());
        }
    }
    report["dpiXY"] = json!(axes);
    report["dpi"] = json!(stages);
    report["dpiColors"] = json!((m.dpi_colors.len() == 4).then_some(&m.dpi_colors));
}
