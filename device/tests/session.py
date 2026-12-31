"""Stateful, strictly offline AP sessions through the packaged helper interface."""
import copy
import fcntl
import json
import os
import pathlib
import subprocess
import tempfile
import unittest

import probe


def call(*args, request=None):
    run = subprocess.run([probe.BIN, *args], input=json.dumps(request), text=True,
                         capture_output=True, timeout=8, check=True)
    return json.loads(run.stdout)


class OfflineSession(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = pathlib.Path(directory.name) / "device.json"
        self.path.write_text(json.dumps(probe.fixture("advanced")))

    def read(self):
        return call("--replay", self.path)

    def apply(self, changes, baseline=None, *, mode="--replay-session"):
        return call("--apply", mode, self.path,
                    request=dict(v=1, baseline=baseline or self.read(), changes=changes))

    def test_options_follow_the_specific_replay_device(self):
        original = self.path.read_bytes()
        snapshot = self.read()
        self.assertEqual(snapshot.get("replayGeneration"), 1)
        self.assertTrue(snapshot["replay"])
        self.assertEqual(snapshot["profile"], 1)
        caps = snapshot["capabilities"]
        self.assertEqual(caps["powerIdle"], [1, 2, 3, 5, 10, 0])
        self.assertEqual(caps["powerLow"], [10, 20, 30, 40, 50])
        self.assertEqual(caps["sensor"]["debounceValues"], [12, 16, 20, 24, 28, 32])
        self.assertEqual(caps["sensor"]["lift"], "calibration-risk")
        self.assertEqual(caps["profiles"], [1, 2, 3, 4, 5])
        self.assertEqual(caps["buttonActions"], dict(primary=496, secondary=497, middle=498,
                          forward=485, back=484, dpiCycle=486, mute=244, disabled=0))
        for field in ["profile", "button", "debounce", "light"]:
            self.assertIn(field, caps["editable"])
            self.assertIn(field, caps["writable"])
        self.assertTrue(all(row["verified"] for row in snapshot["buttons"]))
        self.assertEqual(self.path.read_bytes(), original)
        plain = call("--replay", probe.FIXTURES / "buttons.json")
        self.assertNotIn("replayGeneration", plain)
        self.assertTrue(all(not row["verified"] for row in plain["buttons"]))
        self.assertEqual(plain["capabilities"]["sensor"]["debounce"], "readonly")
        for field in ["profile", "button", "debounce"]:
            self.assertNotIn(field, plain["capabilities"]["writable"])

    def test_five_buttons_read_after_save_restore_and_switch_profiles(self):
        first = self.read()
        before = first["buttons"]
        result = self.apply({"button": {"position": 4, "code": 484}}, first)
        self.assertEqual((result["status"], result["applied"]), ("saved", ["buttons.4"]))
        now = self.read()
        self.assertEqual(result["snapshot"]["buttons"], now["buttons"])
        self.assertEqual(now["replayGeneration"], 2)
        self.assertEqual(now["buttons"][3], dict(position=4, slot=4, source=485,
                                                 code=484, action="back", verified=True))
        for index in [0, 1, 2, 4]:
            self.assertEqual(now["buttons"][index], before[index])
        for number in [2, 5, 3, 4, 1]:
            result = self.apply({"profile": {"number": number, "discardDraft": True}})
            self.assertEqual(result["status"], "switched", result)
            visible = self.read()
            self.assertEqual(visible["profile"], number)
            for key in ["profile", "buttons", "light", "dpiXY", "dpiColors", "idle", "low", "rate",
                        "activeStage", "id", "connection", "replay", "replayGeneration"]:
                self.assertEqual(result["snapshot"][key], visible[key], key)
            if number != 1:
                for key in ["dpiXY", "buttons", "light", "low"]:
                    self.assertNotEqual(visible[key], now[key], key)
        self.assertEqual(visible["buttons"], now["buttons"])
        result = self.apply({"button": {"position": 4, "code": 485}}, visible)
        self.assertEqual(result["status"], "saved")
        self.assertEqual(self.read()["buttons"], before)

    def test_common_changes_and_logo_share_the_same_bank(self):
        old = self.read()
        changes = dict(rate=500, snap=True, activeStage=4, dpi={"1": 450, "4": 36000},
                       idle=0, low=30, angle=-7,
                       light=dict(mode="breathing", color="#123456", brightness=0))
        receipt = self.apply(changes, old)
        self.assertEqual(receipt["status"], "saved", receipt)
        self.assertEqual(set(receipt["applied"]), set(changes).difference(["dpi"]) | {"dpi.1", "dpi.4"})
        current = self.read()
        for key in ["snap", "rate", "angle", "activeStage", "idle", "low"]:
            self.assertEqual(current[key], changes[key], key)
        self.assertEqual(current["buttons"], old["buttons"])
        self.assertEqual(current["dpi"], [450, 800, 1600, 36000])
        self.assertEqual(current["dpiColors"], old["dpiColors"])
        self.assertEqual(current["light"], dict(changes["light"], speed=old["light"]["speed"]))
        for mode in ["color-cycle", "battery", "react", "static"]:
            light = dict(mode=mode, brightness=75)
            if mode in ("react", "static"):
                light["color"] = "#112233"
            result = self.apply({"light": light})
            self.assertEqual(result["status"], "saved")
            self.assertEqual(result["snapshot"]["light"], self.read()["light"])
        data = self.path.read_bytes()
        self.assertEqual(self.apply({"light": {"mode": "off", "brightness": 0}})["status"], "blocked")
        self.assertEqual(data, self.path.read_bytes())

    def test_debounce_only_updates_simulated_sensor_and_can_be_restored(self):
        before = self.read()
        for ms in [16, 20, 24, 28, 32, 12]:
            result = self.apply({"debounce": ms})
            self.assertEqual((result["status"], result["applied"]), ("saved", ["debounce"]))
            self.assertEqual(result["snapshot"]["debounce"], ms)
            self.assertEqual(self.read()["debounce"], ms)
        data = self.path.read_bytes()
        for change in [{"debounce": 13}, {"debounce": 8}, {"lift": 1}, {"debounce": 16, "rate": 500}]:
            self.assertEqual(self.apply(change)["status"], "blocked")
        self.assertEqual(data, self.path.read_bytes())
        after = self.read()
        for key in ["buttons", "rate", "angle", "snap", "low", "idle", "light", "dpi", "debounce"]:
            self.assertEqual(before[key], after[key], key)

    def test_cannot_spoof_origin_lose_primary_or_reuse_an_old_snapshot(self):
        fresh = self.read()
        change = {"button": {"position": 5, "code": 244}}
        original = self.path.read_bytes()
        for key, wrong in [
            ("id", "usb:other"), ("model", "other"), ("connection", "omni"), ("replay", False),
            ("profile", 2), ("timestamp", 0), ("replayGeneration", 0), ("inspection", "buttons"),
            ("buttons", fresh["buttons"][:-1]), ("activeStage", 3), ("receiver", "dongle"),
        ]:
            with self.subTest(key=key):
                base = dict(fresh, **{key: wrong})
                self.assertEqual(self.apply(change, base)["status"], "conflict")
        for key in ["source", "slot", "code", "position", "verified"]:
            base = copy.deepcopy(fresh)
            base["buttons"][1][key] = 0
            self.assertEqual(self.apply(change, base)["status"], "conflict")
        for key in ["editable", "writable"]:
            base = copy.deepcopy(fresh)
            base["capabilities"][key].remove("button")
            self.assertNotIn(self.apply(change, base)["status"], ["saved", "switched"])
        self.assertEqual(self.apply({"button": {"position": 1, "code": 0}})["reason"], "lastPrimary")
        self.assertEqual(self.apply({"profile": {"number": 2, "discardDraft": False}})["reason"],
                         "confirmDiscard")
        for invalid in [
            {"button": {"position": 4, "code": 244, "source": 485}}, {"button": [4, 244]},
            {"profile": [2, True]}, {"profile": {"number": 2}}, {"button": None},
            {"button": {"position": 5, "code": 65535}}, {"button": {"position": 6, "code": 0}},
            {"button": {"position": 4, "code": 244}, "rate": 500},
            {"profile": {"number": 2, "discardDraft": True}, "button": {"position": 5, "code": 244}},
        ]:
            self.assertEqual(self.apply(invalid, fresh)["status"], "blocked", invalid)
        self.assertEqual(original, self.path.read_bytes())
        self.assertEqual(self.apply(change, fresh)["status"], "saved")
        self.assertEqual(self.apply({"button": {"position": 5, "code": 484}})["status"], "saved")
        self.assertEqual(self.apply(change, fresh)["reason"], "staleRevision")

    def test_never_persist_via_regular_replay_or_retarget_a_link(self):
        baseline = self.read()
        request = {"button": {"position": 4, "code": 0}}
        original = self.path.read_bytes()
        for changes in [request, {"rate": 500}]:
            self.assertNotEqual(self.apply(changes, baseline, mode="--replay")["status"], "saved")
        with self.path.open("rb") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.assertEqual(self.apply(request, baseline)["reason"], "busy")
        self.assertEqual(self.path.read_bytes(), original)
        target = self.path.with_name("source.json")
        self.path.rename(target)
        self.assertEqual(self.apply(request, baseline)["reason"], "disconnected")
        self.path.symlink_to(target)
        self.assertEqual(self.apply(request, baseline)["status"], "blocked")
        self.path.unlink()
        os.link(target, self.path)
        self.assertEqual(self.apply(request, baseline)["status"], "blocked")
        self.assertEqual(target.read_bytes(), original)

    def test_all_eight_actions_round_trip_without_touching_unknown_other_buttons(self):
        data = probe.fixture("advanced")
        probe.mutate(data, "buttons", {10: 0x34, 11: 0xab})
        self.path.write_text(json.dumps(data))
        before = self.read()
        self.assertIsNone(before["buttons"][4]["action"])
        self.assertEqual(self.apply({"button": {"position": 5, "code": 484}})["reason"], "unknownAction")
        for name, code in before["capabilities"]["buttonActions"].items():
            result = self.apply({"button": {"position": 4, "code": code}})
            self.assertEqual(result["status"], "saved")
            buttons = self.read()["buttons"]
            self.assertEqual(buttons[4], before["buttons"][4])
            self.assertEqual(buttons[3]["action"], name)
            self.assertEqual(buttons[3]["code"], code)

    def test_rejection_disconnect_readback_and_unconfirmed_save_do_not_persist(self):
        for fault, status, reason in [
            ("reject", "failed", "rejected"), ("disconnect", "failed", "disconnected"),
            ("mismatch", "failed", "readback"), ("save-timeout", "unconfirmed", "timeout"),
        ]:
            with self.subTest(fault=fault):
                data = dict(probe.fixture("advanced"), fault=fault)
                self.path.write_text(json.dumps(data))
                original = self.path.read_bytes()
                result = self.apply({"button": {"position": 5, "code": 244}})
                self.assertEqual((result["status"], result["reason"]), (status, reason))
                if fault == "disconnect":
                    self.assertEqual(result["uncertain"], ["buttons.5"])
                if fault == "save-timeout":
                    self.assertEqual(result["applied"], ["buttons.5"])
                self.assertEqual(self.path.read_bytes(), original)
                if fault != "save-timeout":
                    result = self.apply({"profile": {"number": 2, "discardDraft": True}})
                    self.assertEqual((result["status"], result["reason"]), (status, reason))
                    self.assertEqual(self.path.read_bytes(), original)

    def test_choices_and_original_actions_are_limited_to_this_virtual_device(self):
        for options, permission in [(None, "unsupported"), ([], "readonly"), ([12, 20], "verified")]:
            with self.subTest(sensor=permission):
                data = dict(probe.fixture("advanced"), simulatedDebounce=options,
                            simulatedActions=[244, 484, 496])
                self.path.write_text(json.dumps(data))
                before = self.read()
                caps = before["capabilities"]
                self.assertEqual(caps["sensor"]["debounce"], permission)
                self.assertEqual(caps["buttonActions"], dict(mute=244, back=484, primary=496))
                self.assertEqual(before["debounce"], None if options is None else 12)
                self.assertEqual(self.apply({"debounce": 16})["status"], "blocked")
                self.assertEqual(self.apply({"button": {"position": 4, "code": 244}})["status"], "blocked")
                self.assertEqual(self.apply({"button": {"position": 5, "code": 485}})["status"], "blocked")
                self.assertEqual(self.apply({"button": {"position": 5, "code": 244}})["status"], "saved")
                self.assertEqual(self.apply({"rate": 500})["status"], "saved")
                if options:
                    self.assertEqual(self.apply({"debounce": 20})["status"], "saved")
                else:
                    self.assertNotIn("debounce", caps["writable"])

    def test_unchanged_denied_and_incomplete_profile_have_explicit_receipts(self):
        initial = self.path.read_bytes()
        for number, discard, expected in [
            (1, True, "unchanged"), (1, False, "blocked"), (2, False, "blocked"), (6, True, "blocked"),
        ]:
            result = self.apply({"profile": dict(number=number, discardDraft=discard)})
            self.assertEqual(result["status"], expected)
            self.assertEqual(result["applied"], [])
            self.assertEqual(result["pending"], ["profile"] if expected == "blocked" else [])
            self.assertEqual(self.path.read_bytes(), initial)
        data = probe.fixture("advanced")
        data["otherProfiles"]["2"]["buttons"] = []
        self.path.write_text(json.dumps(data))
        result = self.apply({"profile": dict(number=2, discardDraft=True)})
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["applied"], [])
        self.assertEqual(result["uncertain"], ["profile"])
        self.assertEqual(self.read()["profile"], 1)

    def test_inspection_locks_current_physical_stage_before_and_after_buttons(self):
        sample = probe.fixture("buttons")
        first = sample["replies"]["profile"]
        probe.mutate(sample, "profile", {11: 3})
        sample["profileSequence"] = [first, sample["replies"]["profile"]]
        self.path.write_text(json.dumps(sample))
        result = call("--inspect", "buttons", "--replay", self.path)
        self.assertEqual((result["status"], result["reason"]), ("error", "device-changed"))
        self.assertNotIn("buttons", result)

    def test_expected_inspection_rechecks_selectors_immediately_around_the_query(self):
        sample = probe.fixture("inspect-buttons")
        self.path.write_text(json.dumps(sample))
        hint = self.read()
        expected = {key: hint[key] for key in ("v", "id", "profile", "activeStage")}
        current = sample["replies"]["profile"]
        probe.mutate(sample, "profile", {11: 3})
        changed = sample["replies"]["profile"]
        for sequence, reason, sent in [
            ([current, changed], "device-changed", False),
            ([current, current, changed], "device-changed", True),
            ([current, ["ff aa", *current], current], "rejected", False),
            ([current, current, ["ff aa", *current]], "rejected", True),
        ]:
            self.path.write_text(json.dumps(dict(sample, profileSequence=sequence)))
            proc = subprocess.run([probe.BIN, "--inspect", "buttons", "--expected", "--replay", self.path],
                                  input=json.dumps(expected), capture_output=True, text=True,
                                  timeout=8, check=True)
            result = json.loads(proc.stdout)
            reports = json.loads(proc.stderr.splitlines()[-1])["reports"]
            self.assertEqual(result.get("reason"), reason)
            self.assertEqual(probe.packet("12 05 00") in reports, sent)
            self.assertNotIn("buttons", result)

    def test_invalid_new_profile_or_exhausted_generation_never_commits(self):
        for name, offset, bad in [("dpi_xy", 6, 2), ("led_logo", 5, 130), ("led_logo", 4, 222)]:
            sample = probe.fixture("advanced")
            probe.mutate({"replies": sample["otherProfiles"]["2"]}, name, {offset: bad})
            self.path.write_text(json.dumps(sample))
            old = self.path.read_bytes()
            receipt = self.apply({"profile": {"number": 2, "discardDraft": True}})
            self.assertEqual(receipt["status"], "failed", name)
            self.assertEqual(receipt["uncertain"], ["profile"])
            self.assertEqual(old, self.path.read_bytes())
        sample = dict(probe.fixture("advanced"), replayGeneration=2**53 - 2)
        self.path.write_text(json.dumps(sample))
        self.assertEqual(self.apply({"rate": 500})["status"], "saved")
        self.assertEqual(self.read()["replayGeneration"], 2**53 - 1)
        self.assertEqual(self.apply({"rate": 1000})["reason"], "staleRevision")
        self.assertEqual(self.read()["rate"], 500)

    def test_missing_optional_data_does_not_disable_other_safe_operations(self):
        for group in ["led_logo", "buttons"]:
            sample = probe.fixture("advanced")
            sample["replies"][group] = []
            self.path.write_text(json.dumps(sample))
            receipt = self.apply({"rate": 500})
            self.assertEqual(receipt["status"], "saved", group)
            self.assertEqual(self.read()["rate"], 500)
            self.assertEqual(self.read()["capabilities"]["sensor"]["lift"], "calibration-risk")


if __name__ == "__main__":
    unittest.main()
