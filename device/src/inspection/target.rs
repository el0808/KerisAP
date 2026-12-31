//! Validate the trusted host's prior selection before any transport is created.
use serde::Deserialize;
use squire_core::registry::Connection;

pub(super) enum Source<'a> {
    Hardware(Expected),
    Replay(&'a str, Option<Expected>),
}

impl<'a> Source<'a> {
    pub(super) fn parse(
        route: Connection,
        rest: &'a [String],
        input: Option<&str>,
    ) -> Result<Self, &'static str> {
        let expected = input
            .map(|body| Expected::parse(route, body).ok_or("invalid inspection target"))
            .transpose()?;
        match (rest, expected) {
            ([], Some(expected)) => Ok(Self::Hardware(expected)),
            ([flag, path], expected) if flag == "--replay" && !path.is_empty() => {
                Ok(Self::Replay(path, expected))
            }
            _ => Err("invalid inspection arguments"),
        }
    }
}

pub(super) struct Expected {
    pub id: String,
    pub selectors: Option<[u8; 2]>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Wired {
    v: u8,
    id: String,
    profile: u8,
    active_stage: u8,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Receiver {
    v: u8,
    receiver_id: String,
}

impl Expected {
    fn parse(route: Connection, input: &str) -> Option<Self> {
        // Reject positional arrays and parse the original JSON to catch duplicates.
        if input.len() > crate::REQUEST_LIMIT || !input.trim_start().starts_with('{') {
            return None;
        }
        let (version, id, prefix, selectors) = if route == Connection::Wired {
            let target: Wired = serde_json::from_str(input).ok()?;
            if !(1..=5).contains(&target.profile) || !(1..=4).contains(&target.active_stage) {
                return None;
            }
            (
                target.v,
                target.id,
                "usb:",
                Some([target.profile, target.active_stage]),
            )
        } else {
            let target: Receiver = serde_json::from_str(input).ok()?;
            (target.v, target.receiver_id, "receiver:usb:", None)
        };
        let suffix = id.strip_prefix(prefix)?;
        if version != 1
            || suffix.len() != 16
            || !suffix
                .bytes()
                .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        {
            return None;
        }
        Some(Self { id, selectors })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_replay_can_omit_expected_identity() {
        for route in [Connection::Wired, Connection::Dongle, Connection::Omni] {
            // Test only the parser, without instantiating an HID backend.
            assert!(Source::parse(route, &[], None).is_err());
            assert!(Source::parse(route, &[], Some("")).is_err());
            let replay = ["--replay".to_string(), "fixture.json".to_string()];
            let input = if route == Connection::Wired {
                r#"{"v":1,"id":"usb:0123456789abcdef","profile":1,"activeStage":2}"#
            } else {
                r#"{"v":1,"receiverId":"receiver:usb:0123456789abcdef"}"#
            };
            assert!(matches!(
                Source::parse(route, &[], Some(input)),
                Ok(Source::Hardware(_))
            ));
            assert!(Source::parse(route, &replay[..1], Some(input)).is_err());
            assert!(matches!(
                Source::parse(route, &replay, Some(input)),
                Ok(Source::Replay(_, Some(_)))
            ));
            assert!(matches!(
                Source::parse(route, &replay, None),
                Ok(Source::Replay(_, None))
            ));
        }
    }
}
