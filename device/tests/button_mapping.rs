//! The only transport here is an anonymous fixture. Replies and expectations are
//! literal external observations, never inferred from what the candidate sends.
#![cfg(feature = "interactive")]

mod board;
use board::{session, writes};
use serde_json::{json, Value};

const SWAPPED: &str = "12 05 00 00 f0 01 f1 01 f2 01 e5 01 e4 01 e6 01 e8 01 e9 01";
const MUTED: &str = "12 05 00 00 f0 01 f1 01 f2 01 e5 01 f4 00 e6 01 e8 01 e9 01";
const MUTE_FRONT: &str = "51 21 00 00 e5 01 f4 00";

fn fixture(writes: Value) -> Value {
    let mut fixture: Value = serde_json::from_str(include_str!("fixtures/online.json")).unwrap();
    fixture["replies"]["buttons"] = json!([SWAPPED]);
    fixture["writes"] = writes;
    fixture
}

#[test]
fn front_switch_uses_fixed_source_and_restores_the_actual_previous_action() {
    let mut mouse = session(&fixture(json!([
        {"expect":MUTE_FRONT,"reply":["51 21"],"replies":{"buttons":[MUTED]}},
        {"expect":"50 03","reply":["50 03"]},
        {"expect":"51 21 00 00 e5 01 e4 01","reply":["51 21"],"replies":{"buttons":[SWAPPED]}},
        {"expect":"50 03","reply":["50 03"]}
    ])));
    let before = mouse.snapshot().clone();
    let result = mouse.map_button(before["revision"].as_u64().unwrap(), 4, 0x00f4);
    assert_eq!(result["status"], "saved");
    assert_eq!(result["applied"], json!(["buttons.4"]));
    assert_eq!(result["snapshot"]["buttons"][3]["action"], "mute");
    for i in [0, 1, 2, 4] {
        assert_eq!(result["snapshot"]["buttons"][i], before["buttons"][i]);
    }
    let revision = result["snapshot"]["revision"].as_u64().unwrap();
    let restored = mouse.map_button(revision, 4, 0x01e4);
    assert_eq!(restored["status"], "saved");
    assert_eq!(restored["snapshot"]["buttons"], before["buttons"]);
    assert_eq!(
        writes(&mouse),
        [
            "00 51 21 00 00 e5 01 f4 00",
            "00 50 03",
            "00 51 21 00 00 e5 01 e4 01",
            "00 50 03"
        ]
    );
}

#[test]
fn only_known_reversible_changes_may_be_sent_and_a_primary_click_must_remain() {
    let moved = "12 05 00 00 f1 01 f1 01 f2 01 f0 01 e4 01";
    let unknown = "12 05 00 00 f0 01 f1 01 f2 01 e5 01 12 ab";
    let missing_primary = "12 05 00 00 f1 01 f1 01 f2 01 e5 01 e4 01";
    for (frame, revision, key, dest, status, reason) in [
        (SWAPPED, 1, 0, 0x00f4, "blocked", "invalid"),
        (SWAPPED, 1, 6, 0x00f4, "blocked", "invalid"),
        (SWAPPED, 1, 4, 0xabcd, "blocked", "capability"),
        (SWAPPED, 1, 4, 0x01e4, "unchanged", ""),
        (SWAPPED, 2, 4, 0x00f4, "conflict", "staleRevision"),
        (SWAPPED, 1, 1, 0, "blocked", "lastPrimary"),
        (moved, 1, 5, 0x01f2, "blocked", "lastPrimary"),
        // Restoring this baseline would itself remove the last primary click.
        (missing_primary, 1, 1, 0x01f0, "blocked", "missingPrimary"),
        (unknown, 1, 4, 0x00f4, "blocked", "unknownAction"),
        ("12 05 00", 1, 4, 0x00f4, "conflict", "missingOriginal"),
    ] {
        let mut input = fixture(json!([]));
        input["replies"]["buttons"] = json!([frame]);
        let mut mouse = session(&input);
        let result = mouse.map_button(revision, key, dest);
        assert!(
            writes(&mouse).is_empty(),
            "{reason} sent {:?}",
            writes(&mouse)
        );
        assert_eq!(result["status"], status, "{reason}: {result}");
        if status != "unchanged" {
            assert_eq!(result["reason"], reason);
        }
    }
}

#[test]
fn rejection_or_invalid_report_never_becomes_success_through_a_late_echo() {
    for (reply, reason) in [
        (json!(["ff aa", "51 21"]), "rejected"),
        (json!(["03 51 21"]), "invalid-reply"),
        (json!(["51 23"]), "timeout"),
        (json!([]), "timeout"),
    ] {
        let mut mouse = session(&fixture(json!([
            {"expect":MUTE_FRONT,"reply":reply,"replies":{"buttons":[MUTED]}},
            {"expect":"50 03","reply":["50 03"]}
        ])));
        let receipt = mouse.map_button(1, 4, 0xf4);
        assert_eq!(writes(&mouse).len(), 1, "must stop after {reply}");
        assert_eq!(receipt["status"], "partial");
        assert_eq!(receipt["reason"], reason);
        assert_eq!(receipt["applied"], json!(["buttons.4"]));
        assert_eq!(receipt["snapshot"]["buttons"][3]["action"], "mute");
    }
}

#[test]
fn losing_device_profile_or_readback_never_saves_or_replays_the_attempt() {
    let changed_profile = "12 00 00 00 00 00 00 00 00 00 01 02 00 00 00 00 00 00 00 00";
    for (effect, reason) in [
        (
            json!({"replies":{"profile":[changed_profile],"buttons":[MUTED]}}),
            "changedProfile",
        ),
        (json!({"devices":[]}), "disconnected"),
        (json!({"replies":{"buttons":[]}}), "missingOriginal"),
    ] {
        let mut input = fixture(json!([
            {"expect":MUTE_FRONT,"reply":["51 21"]},
            {"expect":"50 03","reply":["50 03"]}
        ]));
        input["writes"][0]
            .as_object_mut()
            .unwrap()
            .extend(effect.as_object().unwrap().clone());
        let mut mouse = session(&input);
        let result = mouse.map_button(1, 4, 0xf4);
        assert_eq!(writes(&mouse).len(), 1, "{reason} must stop before saving");
        assert_eq!(result["reason"], reason);
        assert_eq!(result["status"], "failed");
        assert_eq!(result["uncertain"], json!(["buttons.4"]));
        assert_eq!(result["pending"], json!([]));
        assert_eq!(result["snapshot"], *mouse.snapshot());
        assert_eq!(mouse.map_button(1, 4, 0xf4)["reason"], "staleRevision");
        assert_eq!(writes(&mouse).len(), 1);
    }
}

#[test]
fn rejection_and_collateral_changes_use_the_actual_readback() {
    let other_changed = "12 05 00 00 f0 01 f1 01 f2 01 e6 01 f4 00 e6 01 e8 01 e9 01";
    let changed_stage = "12 00 00 00 00 00 00 00 00 00 00 03 00 00 00 00 00 00 00 00";
    for (reply, replies, status, reason) in [
        ("ff aa", json!({"buttons":[SWAPPED]}), "failed", "rejected"),
        ("51 21", json!({"buttons":[SWAPPED]}), "failed", "readback"),
        (
            "51 21",
            json!({"buttons":[other_changed]}),
            "partial",
            "readback",
        ),
        (
            "51 21",
            json!({"buttons":[MUTED],"profile":[changed_stage]}),
            "partial",
            "readback",
        ),
    ] {
        let mut mouse = session(&fixture(json!([
            {"expect":MUTE_FRONT,"reply":[reply],"replies":replies},
            {"expect":"50 03","reply":["50 03"]}
        ])));
        let receipt = mouse.map_button(1, 4, 0xf4);
        assert_eq!(writes(&mouse).len(), 1, "{reason} prevents save");
        assert_eq!(receipt["status"], status);
        assert_eq!(receipt["reason"], reason);
        if status == "partial" {
            assert_eq!(receipt["applied"], json!(["buttons.4"]));
            assert_eq!(receipt["snapshot"]["buttons"][3]["action"], "mute");
        } else {
            assert_eq!(receipt["applied"], json!([]));
            assert_eq!(receipt["snapshot"]["buttons"][3]["action"], "back");
        }
    }
}

#[test]
fn missing_save_echo_or_changed_profile_does_not_claim_persistence() {
    let changed = "12 00 00 00 00 00 00 00 00 00 01 02 00 00 00 00 00 00 00 00";
    for (reply, updates, reason, observed) in [
        (json!([]), json!({}), "timeout", "mute"),
        (json!(["ff aa", "50 03"]), json!({}), "rejected", "mute"),
        (json!([]), json!({"buttons":[SWAPPED]}), "timeout", "back"),
        (
            json!(["50 03"]),
            json!({"buttons":[SWAPPED]}),
            "readback",
            "back",
        ),
        (
            json!(["50 03"]),
            json!({"profile":[changed]}),
            "changedProfile",
            "mute",
        ),
    ] {
        let mut mouse = session(&fixture(json!([
            {"expect":MUTE_FRONT,"reply":["51 21"],"replies":{"buttons":[MUTED]}},
            {"expect":"50 03","reply":reply,"replies":updates}
        ])));
        let receipt = mouse.map_button(1, 4, 0xf4);
        assert_eq!(receipt["status"], "unconfirmed");
        assert_eq!(receipt["reason"], reason);
        assert_eq!(receipt["snapshot"]["buttons"][3]["action"], observed);
        assert_eq!(writes(&mouse).len(), 2);
    }
}

#[test]
fn each_candidate_action_preserves_unrelated_unknown_codes_and_remaining_primary() {
    // A second primary on the wheel permits remapping position 1. Position 5
    // holds an unknown code that must never be interpreted as a spare primary.
    let before = "12 05 00 00 f0 01 f1 01 f0 01 34 ab e5 01";
    for (key, action, command, after) in [
        (
            1,
            0x01f1,
            "51 21 00 00 f0 01 f1 01",
            "12 05 00 00 f1 01 f1 01 f0 01 34 ab e5 01",
        ),
        (
            2,
            0x01f0,
            "51 21 00 00 f1 01 f0 01",
            "12 05 00 00 f0 01 f0 01 f0 01 34 ab e5 01",
        ),
        (
            3,
            0x01f2,
            "51 21 00 00 f2 01 f2 01",
            "12 05 00 00 f0 01 f1 01 f2 01 34 ab e5 01",
        ),
        (
            4,
            0x01e4,
            "51 21 00 00 e5 01 e4 01",
            "12 05 00 00 f0 01 f1 01 f0 01 34 ab e4 01",
        ),
        (
            2,
            0x01e5,
            "51 21 00 00 f1 01 e5 01",
            "12 05 00 00 f0 01 e5 01 f0 01 34 ab e5 01",
        ),
        (
            4,
            0x01e6,
            "51 21 00 00 e5 01 e6 01",
            "12 05 00 00 f0 01 f1 01 f0 01 34 ab e6 01",
        ),
        (
            4,
            0x00f4,
            MUTE_FRONT,
            "12 05 00 00 f0 01 f1 01 f0 01 34 ab f4 00",
        ),
        (
            4,
            0x0000,
            "51 21 00 00 e5 01 00 00",
            "12 05 00 00 f0 01 f1 01 f0 01 34 ab 00 00",
        ),
    ] {
        let mut input = fixture(json!([
            {"expect":command,"reply":["51 21"],"replies":{"buttons":[after]}},
            {"expect":"50 03","reply":["50 03"]}
        ]));
        input["replies"]["buttons"] = json!([before]);
        let mut mouse = session(&input);
        assert_eq!(mouse.map_button(1, key, action)["status"], "saved");
        assert_eq!(mouse.snapshot()["buttons"][4]["code"], 0xab34);
        assert!(mouse.snapshot()["buttons"][4]["action"].is_null());
        assert_eq!(writes(&mouse).len(), 2);
    }
}

#[test]
fn rear_switch_is_addressed_by_its_fixed_source_despite_the_swapped_destination() {
    let mut mouse = session(&fixture(json!([
        {"expect":"51 21 00 00 e4 01 e6 01","reply":["51 21"],
         "replies":{"buttons":["12 05 00 00 f0 01 f1 01 f2 01 e6 01 e4 01 e6 01 e8 01 e9 01"]}},
        {"expect":"50 03","reply":["50 03"]}
    ])));
    let receipt = mouse.map_button(1, 5, 0x1e6);
    assert_eq!(receipt["status"], "saved");
    assert_eq!(receipt["snapshot"]["buttons"][4]["action"], "dpiCycle");
    assert_eq!(receipt["snapshot"]["buttons"][3]["action"], "back");
}

#[test]
fn an_omitted_post_write_answer_is_not_the_pre_write_answer() {
    let mut mouse = session(&fixture(json!([{"expect":MUTE_FRONT,"reply":["51 21"]}])));
    let receipt = mouse.map_button(1, 4, 0xf4);
    assert_eq!(receipt["status"], "failed");
    assert!(receipt["snapshot"]["buttons"].is_null());
    assert_eq!(receipt["uncertain"], json!(["buttons.4"]));
    assert_eq!(writes(&mouse).len(), 1);
}

#[test]
fn ordinary_apply_cannot_use_a_replay_snapshot_as_an_authorization_for_new_fields() {
    let fixture = include_bytes!("fixtures/buttons.json");
    let mouse = keris_probe::ReplaySession::from_fixture(fixture).unwrap();
    let baseline = mouse.snapshot();
    assert_eq!(baseline["buttons"][3]["action"], "back");
    let file = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/fixtures/buttons.json");
    for changes in [
        json!({"buttons":{"4":244}}),
        json!({"buttons.4":244}),
        json!({"profile":3}),
        json!({"simulatedProfiles":[1,3]}),
        json!({"rate":500,"buttons":{"4":244}}),
        json!({"rate":500,"profile":3}),
    ] {
        let request = json!({"v":1, "baseline":baseline, "changes":changes});
        let reply: Value =
            serde_json::from_str(&keris_probe::apply(&request.to_string(), Some(file))).unwrap();
        assert_eq!(reply["status"], "blocked");
        assert_eq!(reply["reason"], "invalid");
    }
}
