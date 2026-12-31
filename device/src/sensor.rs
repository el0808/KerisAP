//! Per-device sensor limits. Reading a switch response time or confirming
//! angle correction does not authorize changing debounce or surface calibration.
use serde_json::{json, Value};

const CANDIDATES: [u8; 6] = [12, 16, 20, 24, 28, 32];

pub(crate) struct Sensor<'a> {
    // None: no debounce reader. Some(empty): observations only.
    verified_debounce: Option<&'a [u8]>,
    preserves_calibration: bool,
}

pub(crate) const KERIS_AP: Sensor<'static> = Sensor {
    verified_debounce: Some(&[]),
    preserves_calibration: false,
};

impl<'a> Sensor<'a> {
    #[cfg(feature = "interactive")]
    pub(crate) fn simulated(verified_debounce: Option<&'a [u8]>) -> Self {
        Self {
            verified_debounce,
            preserves_calibration: false,
        }
    }

    pub(crate) fn project(&self, report: &mut Value, observed: Option<u8>) {
        let reading =
            observed.filter(|n| self.verified_debounce.is_some() && CANDIDATES.contains(n));
        report["debounce"] = json!(reading);
        let mut meta = json!({
            "debounce": if self.verified_debounce.is_some() { "readonly" } else { "unsupported" },
            "lift": if self.preserves_calibration { "unverified" } else { "calibration-risk" },
        });
        // Only advertise a reversible choice. The command allowlist is a
        // separate gate; neither setting has a writer in the AP build.
        if let (Some(steps), Some(current)) = (self.verified_debounce, reading) {
            let options: Vec<_> = CANDIDATES
                .into_iter()
                .filter(|n| steps.contains(n))
                .collect();
            if options.len() > 1 && options.contains(&current) {
                meta["debounce"] = json!("verified");
                meta["debounceValues"] = json!(options);
            }
        }
        report["capabilities"]["sensor"] = meta;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unavailable_observations_and_calibration_guards_are_independent() {
        let mut report = json!({"capabilities":{}});
        let unsupported = Sensor {
            verified_debounce: None,
            preserves_calibration: true,
        };
        unsupported.project(&mut report, Some(12));
        assert_eq!(report["capabilities"]["sensor"]["debounce"], "unsupported");
        assert!(report["debounce"].is_null());
        assert_eq!(report["capabilities"]["sensor"]["lift"], "unverified");
        KERIS_AP.project(&mut report, Some(12));
        assert_eq!(report["capabilities"]["sensor"]["debounce"], "readonly");
        assert_eq!(report["debounce"], 12);
        assert_eq!(report["capabilities"]["sensor"]["lift"], "calibration-risk");
    }

    #[test]
    fn simulated_choices_require_a_verified_original_and_never_unlock_lift() {
        let test_device = Sensor {
            verified_debounce: Some(&[8, 12, 20, 31, 32, 36]),
            preserves_calibration: false,
        };
        let mut report = json!({"capabilities":{}});
        for original in [None, Some(8), Some(16)] {
            test_device.project(&mut report, original);
            assert_eq!(report["capabilities"]["sensor"]["debounce"], "readonly");
            assert!(report["capabilities"]["sensor"]
                .get("debounceValues")
                .is_none());
        }
        for (actual, requested) in [(12, 20), (20, 12)] {
            test_device.project(&mut report, Some(actual));
            let caps = &report["capabilities"]["sensor"];
            assert_eq!(caps["lift"], "calibration-risk");
            assert_eq!(caps["debounceValues"], json!([12, 20, 32]));
            assert!(caps["debounceValues"]
                .as_array()
                .unwrap()
                .contains(&json!(requested)));
            test_device.project(&mut report, Some(requested));
            assert_eq!(report["debounce"], requested);
        }
    }
}
