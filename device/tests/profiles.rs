//! Switching a board profile is a separate, reversible simulation. No invocation
//! below exposes an action to either the native bridge or a USB transport.
#![cfg(feature = "interactive")]

mod board;
use board::{session, writes};
use serde_json::{json, Value};

fn original() -> Value {
    let mut data: Value = serde_json::from_str(include_str!("fixtures/online.json")).unwrap();
    data["replies"]["buttons"] = json!(["12 05 00 00 f0 01 f1 01 f2 01 e4 01 e5 01"]);
    data["simulatedProfiles"] = json!([1, 5]);
    data
}

fn alternate() -> Value {
    let mut data = original();
    data["replies"]["profile"] =
        json!(["12 00 00 00 00 00 00 00 00 00 04 03 00 00 00 00 00 00 00 00"]);
    data["replies"]["buttons"] = json!(["12 05 00 00 f0 01 f1 01 f2 01 f4 00 e5 01"]);
    data["replies"]["settings"] =
        json!(["12 04 00 00 ff ff ff ff ff ff ff ff 02 00 02 00 00 00 00 00"]);
    data["replies"]["battery"] =
        json!(["12 07 00 00 56 02 14 00 00 01 00 00 00 00 00 00 00 00 00 00"]);
    data["replies"]["led_logo"] =
        json!(["12 03 00 00 00 37 12 34 56 00 00 00 02 00 00 00 00 00 00 00"]);
    data
}

#[test]
fn confirmed_profile_transition_reloads_every_group_without_saving_old_edits() {
    let mut fixture = original();
    fixture["writes"] = json!([
        {"expect":"50 02 04","reply":["50 02"],"replies":alternate()["replies"]},
        {"expect":"50 02 00","reply":["50 02"],"replies":original()["replies"]}
    ]);
    let mut mouse = session(&fixture);
    let before = mouse.snapshot().clone();
    assert_eq!(before["profile"], 1);
    assert_eq!(before["activeStage"], 2);
    let result = mouse.switch_profile(1, 5, true);
    assert_eq!(result["status"], "switched");
    let updated = &result["snapshot"];
    assert_eq!(updated["profile"], 5);
    assert_eq!(updated["activeStage"], 3);
    assert_eq!(updated["rate"], 500);
    assert_eq!(updated["low"], 20);
    assert_eq!(updated["light"]["brightness"], 55);
    assert_eq!(updated["buttons"][4]["action"], "mute");
    let revision = updated["revision"].as_u64().unwrap();
    let restore = mouse.switch_profile(revision, 1, true);
    assert_eq!(restore["status"], "switched");
    for key in [
        "profile",
        "activeStage",
        "buttons",
        "rate",
        "dpiXY",
        "dpiColors",
        "light",
        "idle",
        "low",
    ] {
        assert_eq!(
            mouse.snapshot()[key],
            before[key],
            "{key} must be refreshed"
        );
    }
    assert_eq!(writes(&mouse), ["00 50 02 04", "00 50 02 00"]);
}

#[test]
fn no_profile_change_without_recovery_capability_or_explicit_discard() {
    for (profiles, revision, target, discard, reason) in [
        (json!([]), 1, 5, true, "capability"),
        (json!([5]), 1, 5, true, "capability"),
        (json!([1, 5, 5]), 1, 5, true, "capability"),
        (json!([0, 1, 5]), 1, 5, true, "capability"),
        (json!([1, 5]), 1, 3, true, "capability"),
        (json!([1, 5]), 2, 5, true, "staleRevision"),
        (json!([1, 5]), 1, 5, false, "confirmDiscard"),
    ] {
        let mut input = original();
        input["simulatedProfiles"] = profiles;
        let mut mouse = session(&input);
        let result = mouse.switch_profile(revision, target, discard);
        assert!(
            writes(&mouse).is_empty(),
            "unexpected transition for {input:?}"
        );
        assert_eq!(result["reason"], reason);
        assert_eq!(mouse.snapshot()["profile"], 1);
    }
    let mut input = original();
    input.as_object_mut().unwrap().remove("simulatedProfiles");
    let mut mouse = session(&input);
    assert!(mouse.snapshot()["capabilities"].get("profiles").is_none());
    assert_eq!(mouse.switch_profile(1, 5, true)["status"], "blocked");
    assert!(writes(&mouse).is_empty());
    let mut mouse = session(&original());
    assert_eq!(mouse.switch_profile(1, 1, false)["status"], "unchanged");
    assert!(writes(&mouse).is_empty());
}

#[test]
fn a_new_profile_cannot_borrow_missing_answers_from_the_previous_one() {
    for (packet, field) in [
        ("buttons", "buttons"),
        ("settings", "rate"),
        ("led_logo", "light"),
        ("dpi_xy", "dpi"),
        ("dpi_colors", "dpiColors"),
    ] {
        let mut input = original();
        let mut next = alternate()["replies"].clone();
        next.as_object_mut().unwrap().remove(packet);
        input["writes"] = json!([{"expect":"50 02 04","reply":["50 02"],"replies":next}]);
        let mut mouse = session(&input);
        let receipt = mouse.switch_profile(1, 5, true);
        assert_eq!(receipt["status"], "failed", "{packet}");
        assert_eq!(receipt["reason"], "missingOriginal");
        assert_eq!(receipt["snapshot"]["profile"], 5);
        if field == "dpi" {
            assert_eq!(receipt["snapshot"][field], json!([null, null, null, null]));
        } else {
            assert!(receipt["snapshot"][field].is_null());
        }
        assert_eq!(writes(&mouse), ["00 50 02 04"]);
    }
}

#[test]
fn external_profile_change_invalidates_an_open_edit_and_a_late_old_response() {
    let mut mouse = session(&original());
    let latest = serde_json::to_vec(&alternate()).unwrap();
    let late = serde_json::to_vec(&original()).unwrap();
    let changed = mouse.observe_fixture(1, &latest).unwrap();
    assert_eq!(changed["draftConflict"], "changedProfile");
    assert_eq!(mouse.snapshot()["profile"], 5);
    assert_eq!(mouse.snapshot()["rate"], 500);
    let revision = mouse.snapshot()["revision"].as_u64().unwrap();
    assert_eq!(mouse.map_button(1, 4, 0xf4)["reason"], "staleRevision");
    assert_eq!(
        mouse.observe_fixture(1, &late).unwrap()["reason"],
        "staleRevision"
    );
    assert_eq!(mouse.snapshot()["profile"], 5);
    assert_eq!(mouse.snapshot()["revision"], revision);
    let restored = mouse.observe_fixture(revision, &late).unwrap();
    assert_eq!(restored["draftConflict"], "changedProfile");
    assert_eq!(mouse.snapshot()["profile"], 1);
    assert_eq!(mouse.snapshot()["rate"], 1000);
    assert!(writes(&mouse).is_empty());
}

#[test]
fn rejected_or_misdirected_transition_never_retries_or_saves() {
    for (reply, data, changed_device, reason) in [
        (json!(["ff aa", "50 02"]), original(), false, "rejected"),
        (json!([]), alternate(), false, "timeout"),
        (json!(["50 02"]), original(), false, "readback"),
        (json!(["50 02"]), alternate(), true, "changedDevice"),
    ] {
        let mut input = original();
        input["writes"] = json!([{"expect":"50 02 04","reply":reply,"replies":data["replies"]}]);
        if changed_device {
            let mut devices = input["devices"].clone();
            devices[0]["path"] = json!("sim-B");
            input["writes"][0]["devices"] = devices;
        }
        let mut mouse = session(&input);
        let result = mouse.switch_profile(1, 5, true);
        assert_eq!(result["status"], "failed");
        assert_eq!(result["reason"], reason);
        assert_eq!(result["snapshot"], *mouse.snapshot());
        assert_eq!(mouse.map_button(1, 4, 0xf4)["reason"], "staleRevision");
        assert_eq!(writes(&mouse), ["00 50 02 04"]);
    }
}

#[test]
fn a_failed_external_observation_cannot_keep_an_old_draft_authorized() {
    let mut mouse = session(&original());
    assert!(mouse.observe_fixture(1, b"not a fixture").is_err());
    assert_eq!(mouse.snapshot()["status"], "error");
    assert_eq!(mouse.map_button(1, 4, 0xf4)["reason"], "staleRevision");
    assert_eq!(mouse.switch_profile(1, 5, true)["reason"], "staleRevision");
    assert!(writes(&mouse).is_empty());
    let revision = mouse.snapshot()["revision"].as_u64().unwrap();
    let next = mouse
        .observe_fixture(revision, &serde_json::to_vec(&alternate()).unwrap())
        .unwrap();
    assert_eq!(next["profile"], 5);
    assert_eq!(next["draftConflict"], "changedDevice");
    assert!(writes(&mouse).is_empty());
}
