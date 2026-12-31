"""The interactive CLI, exercised only through anonymous HID replays."""
import json
import os
import pathlib
import subprocess
import tempfile
import unittest

from probe import BIN, fixture, mutate, packet


class Apply(unittest.TestCase):
    def invoke(self, data, request=None):
        with tempfile.TemporaryDirectory() as root:
            path = pathlib.Path(root) / "replay.json"
            path.write_text(json.dumps(data))
            flags = ["--apply"] if request is not None else []
            proc = subprocess.run([BIN, *flags, "--replay", path],
                                  input=request, timeout=8, text=True,
                                  capture_output=True, check=True)
        self.assertEqual(len(proc.stdout.splitlines()), 1)
        self.audit = [line for line in proc.stderr.splitlines() if "write=" in line]
        if proc.stderr:
            self.trace = json.loads(proc.stderr.splitlines()[-1])
        else:
            self.trace = {"opened": [], "reports": []}
        return json.loads(proc.stdout)

    def submit(self, changes, data=None, baseline=None, **extra):
        if baseline is None:
            baseline = self.invoke(fixture())
        request = dict(v=1, baseline=baseline, changes=changes, **extra)
        return self.invoke(data or fixture(), json.dumps(request))

    def test_interactive_capabilities(self):
        caps = self.invoke(fixture())["capabilities"]
        fields = {"rate", "activeStage", "dpi", "snap", "angle", "idle", "low", "light"}
        self.assertEqual(set(caps["editable"]), fields)
        self.assertEqual(set(caps["writable"]), fields)
        self.assertEqual(set(caps["lightModes"]),
                         {"static", "breathing", "color-cycle", "react", "battery", "off"})
        data = fixture()
        mutate(data, "led_logo", {4: 0xf0, 5: 0, 12: 0})
        self.assertNotIn("light", self.invoke(data)["capabilities"]["writable"])
        data["replies"]["dpi_colors"] = []
        self.assertNotIn("dpi", self.invoke(data)["capabilities"]["writable"])


    def test_missing_active_stage_preserves_readings_but_disables_every_write(self):
        data = fixture("rate")
        mutate(data, "profile", {11: 0})
        base = self.invoke(data)
        self.assertEqual((base["profile"], base["activeStage"], base["rate"]), (1, None, 1000))
        self.assertIn("light", base["capabilities"]["editable"])
        self.assertEqual(base["capabilities"]["writable"], [])
        result = self.submit({"rate": 500}, data, base)
        self.assertEqual((result["status"], result["reason"]), ("conflict", "missingOriginal"))
        self.assertFalse(self.writes())

    def test_strict_request_no_implicit_conversion_or_raw_commands(self):
        base = self.invoke(fixture())
        for patch in ({"raw": "50 03"}, {"buttons": [0]}, {"firmware": 1},
                      {"rate": None}, {"rate": True}, {"rate": 500.5}, {"rate": "500"},
                      {"rate": 2000}, {"rate": 0}, {"rate": 500, "data": [1]}):
            with self.subTest(patch=patch):
                result = self.submit(patch, baseline=base)
                self.assertEqual((result["status"], result["reason"]), ("blocked", "invalid"))
                self.assertEqual(self.trace["opened"], [])
        for raw in ("{}", "[]", " " * 16384 + "{}", '{"v":1,"v":1}',
                    json.dumps(dict(v=1, changes={"rate": 500}, baseline=base, accept=True))):
            self.assertEqual(self.invoke(fixture(), raw)["reason"], "invalid")
            self.assertEqual(self.trace["opened"], [])


    def test_guard_wire_identity_and_baseline(self):
        base = self.invoke(fixture())
        for field, value, reason in (
            ("status", "offline", "disconnected"), ("id", "usb:other", "changedDevice"),
            ("model", "other", "changedDevice"), ("connection", "omni", "changedDevice"),
            ("profile", 2, "changedProfile"), ("revision", 0, "staleRevision"),
            ("replay", False, "changedDevice"), ("profile", None, "missingOriginal"),
            ("activeStage", 3, "changedValue"), ("activeStage", None, "missingOriginal"),
            ("rate", None, "missingOriginal"), ("rate", 125, "changedValue"),
            ("capabilities", {"writable": []}, "capability")
        ):
            with self.subTest(field=field, value=value):
                result = self.submit({"rate": 500}, baseline=dict(base, **{field: value}))
                self.assertIn(result["status"], ("blocked", "conflict"))
                self.assertEqual(result["reason"], reason)
                self.assertEqual(result["pending"], ["rate"])
                self.assertEqual(result["applied"], [])
                self.assertFalse(self.writes())
        data = fixture()
        for after, reason in (([], "disconnected"),
                              ([dict(data["devices"][0], path="sim-B")], "changedDevice"),
                              (fixture("ambiguous")["devices"], "ambiguous")):
            result = self.submit({"rate": 500}, dict(data, after=after), base)
            self.assertEqual(result["reason"], reason)
            self.assertFalse(self.writes())
        self.assertEqual(self.submit({"rate": 1000})["status"], "unchanged")
        self.assertFalse(self.writes())

    def writes(self):
        return [p for p in self.trace["reports"] if not p.startswith("00 12 ")]

    def assert_guarded_sequence(self):
        reads = [packet(body) for body in ("12 07", "12 00", "12 04 00", "12 04 02",
                                           "12 04 03", "12 03 00", "12 00")]
        expected = [frame for command in self.writes() for frame in [*reads, command]]
        self.assertEqual(self.trace, {"opened": ["sim-A"], "reports": expected})

    @staticmethod
    def change_at_guard(data, profile_reads, edits):
        other = fixture()
        mutate(other, "profile", edits)
        data["profileSequence"] = [data["replies"]["profile"]] * profile_reads + [other["replies"]["profile"]]

    def test_profile_changed_during_preflight_stops_before_first_write(self):
        for edits, reason in (({10: 1}, "changedProfile"), ({11: 3}, "changedValue")):
            with self.subTest(edits=edits):
                data = fixture("rate")
                self.change_at_guard(data, 1, edits)
                result = self.submit({"rate": 500}, data)
                self.assertFalse(self.writes())
                self.assertEqual((result["status"], result["reason"]), ("conflict", reason))
                self.assertEqual((result["pending"], result["applied"]), (["rate"], []))

    def test_changed_target_after_readback_blocks_next_write_or_save(self):
        for edits, reason in (({10: 1}, "changedProfile"), ({11: 3}, "changedValue")):
            for name, extra, pending in (("rate", {}, []), ("mixed", {"dpi": {"1": 450}}, ["dpi.1"])):
                with self.subTest(edits=edits, name=name):
                    data = fixture(name)
                    self.change_at_guard(data, 3, edits)
                    result = self.submit({"rate": 500, **extra}, data)
                    self.assertEqual(self.writes(), [packet("51 31 04 00 02")])
                    same_profile = reason == "changedValue"
                    self.assertEqual(result["status"], "partial" if same_profile else "failed")
                    self.assertEqual((result["reason"], result["pending"]), (reason, pending))
                    self.assertEqual(result["applied"], ["rate"] if same_profile else [])
                    self.assertEqual(result.get("uncertain", []), [] if same_profile else ["rate"])
                    self.assertNotIn("snapshot", result)

    def test_rejected_write_cannot_attribute_an_unverified_readback(self):
        data = fixture("rate")
        data["writes"][0]["reply"] = ["ff aa"]
        self.change_at_guard(data, 3, {10: 1})
        result = self.submit({"rate": 500}, data)
        self.assertEqual(self.writes(), [packet("51 31 04 00 02")])
        self.assertEqual(result["applied"], [])
        self.assertEqual((result["status"], result["reason"]), ("failed", "changedProfile"))
        self.assertEqual(result["uncertain"], ["rate"])
        self.assertNotIn("snapshot", result)

    def test_lost_profile_after_second_step_preserves_only_earlier_confirmations(self):
        data = fixture("rate")
        stage = fixture("stage")["writes"][0]
        data["writes"].insert(1, stage)
        initial = data["replies"]["profile"]
        data["profileSequence"] = [initial] * 4 + [stage["replies"]["profile"]]
        # The profile sequence is exhausted during the final check for this
        # step, so the newest readback cannot be tied to the original profile.
        result = self.submit({"rate": 500, "activeStage": 3, "idle": 5}, data)
        self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("51 31 09 00 03")])
        self.assertEqual((result["status"], result["reason"]), ("partial", "timeout"))
        self.assertEqual(result["applied"], ["rate"])
        self.assertEqual(result["uncertain"], ["activeStage"])
        self.assertEqual(result["pending"], ["idle"])
        self.assertNotIn("snapshot", result)

    def test_missing_invalid_or_refused_guard_never_accepts_a_late_echo(self):
        normal = fixture()["replies"]["profile"]
        invalid = fixture()
        mutate(invalid, "profile", {10: 5})
        unknown = fixture()
        mutate(unknown, "profile", {11: 0})
        for response, reason in (
            ([], "timeout"), (["not hex"], "io"),
            (invalid["replies"]["profile"], "missingOriginal"),
            (unknown["replies"]["profile"], "missingOriginal"),
            (["ff aa", *normal], "rejected"), (["00 ff aa", *normal], "rejected"),
            (["12 00", *normal], "invalid-reply"), (["02 " + normal[0], *normal], "invalid-reply"),
        ):
            for reads in (1, 3):
                with self.subTest(reads=reads, reason=reason, first=response[0][:12] if response else ""):
                    data = fixture("rate")
                    data["profileSequence"] = [normal] * reads + [response]
                    result = self.submit({"rate": 500}, data)
                    self.assertEqual(self.writes(), [] if reads == 1 else [packet("51 31 04 00 02")])
                    self.assertEqual(result["reason"], reason)
                    self.assertEqual(result["applied"], [])
                    self.assertEqual(result.get("uncertain", []), [] if reads == 1 else ["rate"])
                    self.assertEqual(result["pending"], ["rate"] if reads == 1 else [])
                    self.assertNotIn("snapshot", result)

    def test_forged_receiver_marker_never_reaches_the_wired_transport(self):
        base = self.invoke(fixture())
        for marker in (None, False, "", "wireless", "omni", {}):
            with self.subTest(marker=marker):
                result = self.submit({"rate": 500}, fixture("rate"), dict(base, receiver=marker))
                self.assertEqual((result["status"], result["reason"]), ("conflict", "changedDevice"))
                self.assertEqual(self.trace, {"opened": [], "reports": []})

    def test_physical_override_of_a_confirmed_stage_never_retries_or_reports_it_applied(self):
        data = fixture("stage")
        original = data["replies"]["profile"]
        target = data["writes"][0]["replies"]["profile"]
        data["profileSequence"] = [original, original, target, original]
        result = self.submit({"activeStage": 3}, data)
        self.assertEqual(self.writes(), [packet("51 31 09 00 03")])
        self.assertEqual((result["status"], result["reason"]), ("failed", "changedValue"))
        self.assertEqual((result["pending"], result["applied"]), (["activeStage"], []))
        self.assertNotIn("snapshot", result)

    def test_failed_write_or_save_respects_last_same_profile_stage_without_replaying(self):
        for saving, last_is_target in ((False, False), (False, True), (True, False), (True, True)):
            with self.subTest(saving=saving, last_is_target=last_is_target):
                data = fixture("stage")
                edits = {"activeStage": 3}
                if not saving:
                    data["writes"].insert(1, fixture("power")["writes"][0])
                    edits["idle"] = 5
                data["writes"][1]["reply"] = []
                original = data["replies"]["profile"]
                target = data["writes"][0]["replies"]["profile"]
                last_pair = [original, target] if last_is_target else [target, original]
                data["profileSequence"] = [original, original, target, target, *last_pair]
                result = self.submit(edits, data)
                second = "50 03" if saving else "51 37 00 00 03 00 0a"
                self.assertEqual(self.writes(), [packet("51 31 09 00 03"), packet(second)])
                self.assertEqual(result.get("uncertain", []), [] if saving else ["idle"])
                self.assertEqual(result["status"], "unconfirmed" if saving else
                                 "partial" if last_is_target else "failed")
                self.assertEqual(result["applied"], ["activeStage"] if last_is_target else [])
                self.assertEqual(result["pending"], [] if last_is_target else ["activeStage"])
                self.assertNotIn("snapshot", result)


    def test_reject_an_array_in_place_of_an_object(self):
        base = self.invoke(fixture())
        malformed = [json.dumps([1, base, {"rate": 500}]),
                     json.dumps(dict(v=1, baseline=base, changes=[500])),
                     '{"v":1,"baseline":%s,"changes":{"rate":125,"rate":500}}' % json.dumps(base)]
        for raw in malformed:
            with self.subTest(request=raw[:5]):
                self.assertEqual(self.invoke(fixture(), raw)["reason"], "invalid")
                self.assertEqual(self.trace["opened"], [])


    def test_rate_saved_only_after_independent_readback(self):
        result = self.submit({"rate": 500}, fixture("rate"))
        self.assertEqual(result["status"], "saved")
        self.assertEqual(result["applied"], ["rate"])
        self.assertEqual(result["pending"], [])
        self.assertEqual(result["snapshot"]["rate"], 500)
        self.assertIs(result["snapshot"]["replay"], True)
        self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("50 03")])
        self.assert_guarded_sequence()


    def test_rate_rejection_mismatch_and_save_confirmation(self):
        for ack, changed, status, reason in (
            (["ff aa"], False, "failed", "rejected"),
            (["51 31"], False, "failed", "readback"),
            ([], False, "failed", "timeout"),
            ([], True, "partial", "timeout"),
            (["03 51 31"], False, "failed", "timeout"),
        ):
            with self.subTest(ack=ack, changed=changed):
                data = fixture("rate")
                data["writes"][0]["reply"] = ack
                if not changed:
                    data["writes"][0]["replies"] = {}
                result = self.submit({"rate": 500}, data)
                self.assertEqual((result["status"], result["reason"]), (status, reason))
                self.assertEqual(result["snapshot"]["rate"], 500 if changed else 1000)
                self.assertEqual(result["applied"], ["rate"] if changed else [])
                self.assertEqual(result["pending"], [] if changed else ["rate"])
                self.assertEqual(self.writes(), [packet("51 31 04 00 02")])
        for ack in ([], ["ff aa"], ["51 31"], ["02 50 03"], ["50"]):
            with self.subTest(save_ack=ack):
                data = fixture("rate")
                data["writes"][1]["reply"] = ack
                result = self.submit({"rate": 500}, data)
                self.assertEqual(result["status"], "unconfirmed")
                self.assertEqual(result["snapshot"]["rate"], 500)
                self.assertEqual(result["applied"], ["rate"])
                self.assertEqual(result["pending"], [])
                self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("50 03")])


    def test_rate_change_never_saves_after_collateral_change_or_replacement(self):
        for group, index, value, reason in (
            ("settings", 14, 3, "readback"), ("settings", 16, 1, "readback"),
            ("settings", 18, 2, "readback"), ("profile", 10, 1, "changedProfile")
        ):
            with self.subTest(offset=index):
                data = fixture("rate")
                step = data["writes"][0]
                if group not in step["replies"]:
                    step["replies"][group] = data["replies"][group]
                mutate(step, group, {index: value})
                result = self.submit({"rate": 500}, data)
                self.assertEqual(result["reason"], reason)
                self.assertNotEqual(result["status"], "saved")
                self.assertEqual(self.writes(), [packet("51 31 04 00 02")])
        data = fixture("rate")
        data["writes"][1]["devices"] = []
        result = self.submit({"rate": 500}, data)
        self.assertEqual(result["status"], "unconfirmed")
        self.assertNotIn("snapshot", result)
        self.assertEqual(len(self.writes()), 2)

    def test_independent_missing_group_may_recover_during_rate_readback(self):
        for group, field in (("led_logo", "light"), ("dpi_xy", "dpiXY"), ("dpi_colors", "dpiColors")):
            with self.subTest(group=group):
                data = fixture("rate")
                expected = self.invoke(data)[field]
                data["writes"][0]["replies"][group] = data["replies"][group]
                data["replies"][group] = []
                result = self.submit({"rate": 500}, data)
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["snapshot"][field], expected)
                self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("50 03")])

    def test_recovered_logo_must_be_valid_and_remain_unchanged_for_later_steps(self):
        for fault in ("unknown-mode", "invalid-brightness", "changed", "gone", "same"):
            with self.subTest(fault=fault):
                data = fixture("rate")
                first = data["writes"][0]
                first["replies"]["led_logo"] = data["replies"]["led_logo"]
                data["replies"]["led_logo"] = []
                second = fixture("power")["writes"][0]
                data["writes"].insert(1, second)
                if fault in ("unknown-mode", "invalid-brightness"):
                    mutate(first, "led_logo", {4: 0xfe} if fault == "unknown-mode" else {5: 101})
                elif fault == "changed":
                    second["replies"]["led_logo"] = first["replies"]["led_logo"]
                    mutate(second, "led_logo", {5: 71})
                elif fault == "gone":
                    second["replies"]["led_logo"] = []
                result = self.submit({"rate": 500, "idle": 5}, data)
                if fault == "same":
                    self.assertEqual(result["status"], "saved")
                    self.assertEqual(len(self.writes()), 3)
                else:
                    self.assertEqual(result["status"], "partial")
                    self.assertEqual(len(self.writes()), 1 if fault in ("unknown-mode", "invalid-brightness") else 2)
                    self.assertNotIn(packet("50 03"), self.writes())

    def test_unknown_logo_parts_can_recover_without_hiding_changes_to_known_parts(self):
        for missing in ({4: 0xfe}, {5: 101}):
            for changed_color in (False, True):
                with self.subTest(missing=missing, changed_color=changed_color):
                    data = fixture("rate")
                    changed = data["writes"][0]
                    changed["replies"]["led_logo"] = data["replies"]["led_logo"]
                    mutate(data, "led_logo", missing)
                    if changed_color:
                        mutate(changed, "led_logo", {6: 0})
                    result = self.submit({"rate": 500}, data, self.invoke(data))
                    self.assertEqual(result["status"], "partial" if changed_color else "saved")
                    self.assertEqual(len(self.writes()), 1 if changed_color else 2)

    def test_sensor_group_in_a_later_step_is_not_independent(self):
        data = fixture("stage")
        # Snap becomes readable after selecting a stage, then unreadable
        # again in the angle response. No angle command may follow.
        data["writes"][0]["replies"]["settings"] = data["replies"]["settings"]
        mutate(data, "settings", {16: 2})
        angle = dict(expect="51 31 0b 00 01 00", reply=["51 31"],
                     replies={"settings": data["replies"]["settings"]})
        mutate(angle, "settings", {18: 1})
        data["writes"].insert(1, angle)
        result = self.submit({"activeStage": 3, "angle": 1}, data)
        self.assertNotIn(packet("50 03"), self.writes())
        self.assertNotIn(packet(angle["expect"]), self.writes())
        self.assertIn("angle", result["pending"])

    def test_known_unedited_fields_must_not_change_or_disappear(self):
        for group, edits in (
            ("battery", {5: 3}), ("battery", {6: 20}), ("profile", {11: 3}),
            ("dpi_xy", {4: 8, 6: 8}), ("dpi_xy", {6: 8}), ("dpi_colors", {4: 0}),
            ("led_logo", {4: 1}), ("led_logo", {5: 71}), ("led_logo", {6: 0}),
            ("led_logo", {12: 1}), ("led_logo", None), ("dpi_colors", None),
            ("dpi_xy", None),
        ):
            with self.subTest(group=group, edits=edits):
                data = fixture("rate")
                changed = data["writes"][0]
                changed["replies"][group] = data["replies"][group] if edits else []
                if edits:
                    mutate(changed, group, edits)
                result = self.submit({"rate": 500}, data)
                self.assertEqual((result["status"], result["reason"]), ("partial", "readback"))
                self.assertEqual(self.writes(), [packet("51 31 04 00 02")])

    def test_rate_requires_registered_option_and_one_authorization(self):
        base = self.invoke(fixture())
        for rates in ([125, 250, 1000], None, ["500"]):
            with self.subTest(rates=rates):
                base["capabilities"]["rates"] = rates
                result = self.submit({"rate": 500}, fixture("rate"), base)
                self.assertEqual(result["status"], "blocked")
                self.assertFalse(self.writes())
        for rate, code in ((125, 0), (250, 1), (500, 2), (1000, 3)):
            data = fixture("rate")
            original = fixture()
            if rate == 1000:
                mutate(original, "settings", {12: 2})
                mutate(data, "settings", {12: 2})
            step = data["writes"][0]
            command = "51 31 04 00 0%d" % code
            step["expect"] = command
            mutate(step, "settings", {12: code})
            result = self.submit({"rate": rate}, data, self.invoke(original))
            self.assertEqual(result["status"], "saved")
            self.assertEqual(self.writes(), [packet(command), packet("50 03")])
        no_change = self.submit({}, fixture("rate"))
        self.assertEqual(no_change["status"], "unchanged")
        self.assertFalse(self.writes())


    def test_selecting_stage_is_one_independent_command(self):
        data = fixture("stage")
        result = self.submit({"activeStage": 3}, data)
        self.assertEqual(result["status"], "saved")
        self.assertEqual(result["snapshot"]["activeStage"], 3)
        self.assertEqual(result["snapshot"]["dpi"], [400, 800, 1600, 3200])
        self.assertEqual(result["applied"], ["activeStage"])
        self.assertEqual(self.writes(), [packet("51 31 09 00 03"), packet("50 03")])
        for bad in (0, -1, 5, True, 1.5, "1", None):
            self.assertEqual(self.submit({"activeStage": bad}, data)["reason"], "invalid")
            self.assertFalse(self.writes())
        mutate(data, "profile", {11: 4})
        result = self.submit({"activeStage": 3}, data)
        self.assertEqual(result["reason"], "changedValue")
        self.assertFalse(self.writes())


    def test_editing_dpi_keeps_color_active_slot_and_other_slots(self):
        for slot, dpi, command, raw in (
            (1, 100, "51 31 00 00 01 00 ff 00 00", [1, 0]),
            (2, 850, "51 31 01 00 10 00 00 ff 00", [16, 0]),
            (3, 1700, "51 31 02 00 21 00 00 00 ff", [33, 0]),
            (4, 36000, "51 31 03 00 cf 02 ff ff ff", [207, 2]),
        ):
            with self.subTest(slot=slot):
                data = fixture("stage")
                after = fixture()
                mutate(after, "dpi_xy", {slot*4+i: value for i, value in enumerate(raw*2)})
                step = dict(expect=command, reply=["51 31"], replies={"dpi_xy": after["replies"]["dpi_xy"]})
                data["writes"][0] = step
                result = self.submit({"dpi": {str(slot): dpi}}, data)
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["applied"], ["dpi.%d" % slot])
                self.assertEqual(result["snapshot"]["activeStage"], 2)
                self.assertEqual(self.writes(), [packet(command), packet("50 03")])
                data["writes"].insert(1, fixture("stage")["writes"][0])
                result = self.submit({"dpi": {str(slot): dpi}, "activeStage": 3}, data)
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["snapshot"]["activeStage"], 3)
                self.assertEqual(self.writes(), [packet(command), packet("51 31 09 00 03"), packet("50 03")])


    def test_dpi_invalid_input_missing_color_xy_and_new_profile(self):
        base = self.invoke(fixture())
        for slots in ({}, [], [100], {"0": 800}, {"5": 1600}, {"02": 200},
                      {"1": 50}, {"1": 36050}, {"2": 125}, {"2": None},
                      {"3": True}, {"4": 900.5}):
            with self.subTest(slots=slots):
                self.assertEqual(self.submit({"dpi": slots}, baseline=base)["reason"], "invalid")
                self.assertFalse(self.writes())
        patch = {"dpi": {"1": 450}}
        for missing in ("activeStage", "dpi", "dpiXY", "dpiColors"):
            with self.subTest(missing=missing):
                result = self.submit(patch, baseline=dict(base, **{missing: None}))
                self.assertIn(result["reason"], ("missingOriginal", "capability"))
                self.assertFalse(self.writes())
        for group, index, value in (("dpi_xy", 6, 15), ("dpi_colors", 4, 100),
                                    ("profile", 10, 1), ("profile", 11, 0)):
            data = fixture()
            mutate(data, group, {index: value})
            self.assertNotEqual(self.submit(patch, data, base)["status"], "saved")
            self.assertFalse(self.writes())
        data = fixture()
        data["replies"]["dpi_colors"] = []
        self.assertNotEqual(self.submit(patch, data, base)["status"], "saved")
        self.assertFalse(self.writes())


    def test_independent_sensor_updates_preserve_other_values(self):
        for field, before, value, command, offset, encoded in (
            ("snap", False, True, "51 31 06 00 01", 16, [1]),
            ("snap", True, False, "51 31 06 00 00", 16, [0]),
            ("angle", 0, -20, "51 31 0b 00 ec ff", 18, [236, 255]),
            ("angle", 0, -1, "51 31 0b 00 ff ff", 18, [255, 255]),
            ("angle", 1, 0, "51 31 0b 00 00 00", 18, [0, 0]),
            ("angle", 0, 20, "51 31 0b 00 14 00", 18, [20, 0]),
        ):
            with self.subTest(field=field, value=value):
                data = fixture("rate")
                mutate(data, "settings", {offset: int(before)})
                step = data["writes"][0]
                step["expect"] = command
                step["replies"]["settings"] = data["replies"]["settings"]
                mutate(step, "settings", {offset+i: byte for i, byte in enumerate(encoded)})
                result = self.submit({field: value}, data, self.invoke(data))
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["snapshot"][field], value)
                self.assertEqual(self.writes(), [packet(command), packet("50 03")])
                mutate(step, "settings", {14: 4})
                result = self.submit({field: value}, data, self.invoke(data))
                self.assertEqual(result["status"], "partial")
                self.assertEqual(self.writes(), [packet(command)])
        for field, bad in (("angle", -21), ("angle", 21), ("angle", True), ("angle", 1.5),
                           ("snap", 1), ("snap", "on"), ("snap", None)):
            self.assertEqual(self.submit({field: bad})["reason"], "invalid")
            self.assertFalse(self.writes())


    def test_invalid_sensor_reply_is_not_counted_as_temporary_success(self):
        data = fixture("rate")
        mutate(data, "settings", {16: 1})
        step = data["writes"][0]
        step["expect"] = "51 31 06 00 00"
        step["replies"]["settings"] = data["replies"]["settings"]
        mutate(step, "settings", {16: 2})
        result = self.submit({"snap": False}, data, self.invoke(data))
        self.assertEqual(result["status"], "failed")
        self.assertEqual(result["applied"], [])
        self.assertEqual(result["pending"], [])
        self.assertEqual(result["uncertain"], ["snap"])
        self.assertIsNone(result["snapshot"]["snap"])
        self.assertEqual(self.writes(), [packet("51 31 06 00 00")])
        step["expect"] = "51 31 0b 00 ec ff"
        step["replies"]["settings"] = ["12 04 00 00"]
        result = self.submit({"angle": -20}, data, self.invoke(data))
        self.assertEqual(result["status"], "failed")
        self.assertIsNone(result["snapshot"]["angle"])
        self.assertEqual(self.writes(), [packet("51 31 0b 00 ec ff")])


    def test_power_packages_both_values_in_one_write(self):
        for patch, code, warning, command in (
            ({"idle": 1}, 0, 10, "51 37 00 00 00 00 0a"),
            ({"idle": 2}, 1, 10, "51 37 00 00 01 00 0a"),
            ({"idle": 5}, 3, 10, "51 37 00 00 03 00 0a"),
            ({"idle": 10}, 4, 10, "51 37 00 00 04 00 0a"),
            ({"idle": 0}, 255, 10, "51 37 00 00 ff 00 0a"),
            ({"low": 20}, 2, 20, "51 37 00 00 02 00 14"),
            ({"low": 30}, 2, 30, "51 37 00 00 02 00 1e"),
            ({"idle": 0, "low": 40}, 255, 40, "51 37 00 00 ff 00 28"),
            ({"idle": 10, "low": 50}, 4, 50, "51 37 00 00 04 00 32"),
        ):
            with self.subTest(patch=patch):
                data = fixture("rate")
                step = data["writes"][0]
                step.update(expect=command, reply=["51 37"], replies={"battery": data["replies"]["battery"]})
                mutate(step, "battery", {5: code, 6: warning})
                result = self.submit(patch, data)
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["applied"], list(patch))
                self.assertEqual((result["snapshot"]["idle"], result["snapshot"]["low"]),
                                 (patch.get("idle", 3), warning))
                self.assertEqual(self.writes(), [packet(command), packet("50 03")])
        for bad in ({"idle": -1}, {"idle": 4}, {"idle": None}, {"low": 0},
                    {"low": 15}, {"low": 60}, {"low": True}):
            self.assertEqual(self.submit(bad)["reason"], "invalid")
            self.assertFalse(self.writes())


    def test_power_guard_and_never_is_not_an_unknown_code(self):
        sample = fixture("power")
        patch = {"idle": 5}
        baseline = self.invoke(sample)
        result = self.submit(patch, sample, baseline)
        self.assertEqual(result["status"], "saved")
        for level in (None, 20):
            result = self.submit(patch, sample, dict(baseline, low=level))
            self.assertEqual(result["status"], "conflict")
            self.assertFalse(self.writes())
        baseline["capabilities"]["power"] = False
        self.assertEqual(self.submit(patch, sample, baseline)["status"], "blocked")
        self.assertFalse(self.writes())
        step = sample["writes"][0]
        step["expect"] = "51 37 00 00 ff 00 0a"
        mutate(step, "battery", {5: 6})
        result = self.submit({"idle": 0}, sample)
        self.assertEqual(result["status"], "failed")
        self.assertIsNone(result["snapshot"]["idle"])
        self.assertEqual(len(self.writes()), 1)
        mutate(sample, "battery", {5: 0xff})
        step["expect"] = "51 37 00 00 ff 00 14"
        mutate(step, "battery", {5: 0xff, 6: 20})
        result = self.submit({"low": 20}, sample, self.invoke(sample))
        self.assertEqual(result["status"], "saved")
        self.assertEqual(result["snapshot"]["idle"], 0)


    def test_logo_one_zone_checked_modes_and_brightness(self):
        for mode, code, brightness, color, rgb in (
            ("static", 0, 0, "#88BBee", "88 bb ee"),
            ("breathing", 1, 100, "#123456", "12 34 56"),
            ("color-cycle", 2, 50, None, "ff 12 36"),
            ("react", 4, 60, "#cc00cc", "cc 00 cc"),
            ("battery", 6, 25, None, "ff 12 36"),
        ):
            with self.subTest(mode=mode):
                patch = dict(mode=mode, brightness=brightness)
                if color:
                    patch["color"] = color
                command = "51 28 00 00 %02x %02x %s 00 00 00" % (code, brightness, rgb)
                data = fixture("rate")
                step = data["writes"][0]
                step.update(expect=command, reply=["51 28"], replies={"led_logo": data["replies"]["led_logo"]})
                mutate(step, "led_logo", {4: code, 5: brightness,
                       **{6+i: b for i, b in enumerate(bytes.fromhex(rgb))}})
                result = self.submit({"light": patch}, data)
                self.assertEqual(result["status"], "saved")
                self.assertEqual(result["snapshot"]["light"]["mode"], mode)
                self.assertEqual(result["snapshot"]["light"]["brightness"], brightness)
                self.assertEqual(self.writes(), [packet(command), packet("50 03")])
                mutate(step, "led_logo", {5: 99})
                self.assertEqual(self.submit({"light": patch}, data)["status"], "failed")
                self.assertEqual(self.writes(), [packet(command)])


    def test_logo_off_unsupported_and_unexpected_color_never_saved(self):
        valid = dict(mode="static", brightness=25, color="#777777")
        for bad in (dict(valid, zone=1), dict(valid, brightness=101), dict(valid, mode="off"),
                    dict(valid, mode="react", color="#fed"), dict(valid, mode="unknown"),
                    dict(valid, mode="color-cycle"), dict(mode="static", brightness=50),
                    dict(mode="battery", brightness=0, color=None), dict(valid, speed=1)):
            self.assertEqual(self.submit({"light": bad})["reason"], "invalid")
            self.assertFalse(self.writes())
        for code in (0xf0, 3, 5, 255):
            data = fixture()
            mutate(data, "led_logo", {4: code})
            result = self.submit({"light": valid}, data, self.invoke(data))
            self.assertEqual(result["reason"], "capability")
            self.assertFalse(self.writes())
        for reply in ("wrong-color", "wrong-zone", "sleep"):
            data = fixture("rate")
            step = data["writes"][0]
            step.update(expect="51 28 00 00 00 19 77 77 77 00 00 00", reply=["51 28"],
                        replies={"led_logo": data["replies"]["led_logo"]})
            mutate(step, "led_logo", {2: int(reply == "wrong-zone"), 5: 25,
                   6: 119, 7: 119, 8: 118 if reply == "wrong-color" else 119})
            if reply == "sleep":
                step["replies"]["led_logo"] = ["ff aa"]
            result = self.submit({"light": valid}, data)
            self.assertEqual(result["status"], "failed")
            self.assertEqual(len(self.writes()), 1)


    def test_preflight_mixed_submit_and_interrupted_save(self):
        data = fixture("mixed")
        patch = {"rate": 500, "dpi": {"1": 450}, "activeStage": 3}
        first = packet("51 31 04 00 02")
        second = packet("51 31 00 00 08 00 ff 00 00")
        result = self.submit(patch, data)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["applied"], ["rate"])
        self.assertEqual(result["pending"], ["dpi.1", "activeStage"])
        self.assertEqual(result["snapshot"]["rate"], 500)
        self.assertEqual(result["snapshot"]["dpi"][0], 400)
        self.assertEqual(self.writes(), [first, second])
        stale = self.invoke(data)
        stale["dpiColors"][0] = "#000000"
        self.assertEqual(self.submit(patch, data, stale)["reason"], "changedValue")
        self.assertFalse(self.writes())
        for interrupted in (0, 1):
            for failure in ("disconnect", "io", "profile", "different-mouse"):
                with self.subTest(step=interrupted, failure=failure):
                    data = fixture("mixed")
                    step = data["writes"][interrupted]
                    if failure == "disconnect":
                        step["devices"] = []
                    elif failure == "different-mouse":
                        step["devices"] = [dict(data["devices"][0], path="sim-X")]
                    elif failure == "profile":
                        step.setdefault("replies", {})["profile"] = data["replies"]["profile"]
                        mutate(step, "profile", {10: 1})
                    else:
                        step.setdefault("replies", {})["battery"] = []
                    result = self.submit(patch, data)
                    self.assertEqual(result["status"], "partial" if interrupted else "failed")
                    self.assertEqual(result["applied"], ["rate"] if interrupted else [])
                    self.assertEqual(result["uncertain"], ["dpi.1"] if interrupted else ["rate"])
                    self.assertEqual(result["pending"], ["activeStage"] if interrupted else ["dpi.1", "activeStage"])
                    self.assertNotIn("snapshot", result)
                    self.assertEqual(self.writes(), [first, second][:interrupted+1])


    def test_redacted_write_audit(self):
        from unittest.mock import patch
        with patch.dict(os.environ, KERIS_TRACE="1"):
            self.submit({"rate": 500}, fixture("rate"))
            self.assertEqual(self.audit, [
                "keris-probe write=rate size=65 echo=true",
                "keris-probe write=save size=65 echo=true",
            ])
            self.submit({"rate": 500}, fixture("unconfirmed"))
            self.assertEqual(self.audit[-1], "keris-probe write=save size=65 echo=false")
            self.submit({"idle": 5}, fixture("power"))
            self.assertEqual(self.audit[0], "keris-probe write=power size=65 echo=true")
            self.submit({"rate": 1000}, fixture("rate"))
            self.assertFalse(self.audit)


    def test_second_readback_can_invalidate_an_earlier_value(self):
        patch = {"rate": 500, "dpi": {"1": 450}}
        data = fixture("mixed")
        step = data["writes"][1]
        step["replies"] = {"settings": data["replies"]["settings"]}
        result = self.submit(patch, data)
        self.assertEqual(result["snapshot"]["rate"], 1000)
        self.assertEqual(result["applied"], [])
        self.assertEqual(result["pending"], ["rate", "dpi.1"])
        self.assertEqual(len(self.writes()), 2)
        step["replies"]["settings"] = []
        result = self.submit(patch, data)
        self.assertEqual(result["uncertain"], ["rate"])
        self.assertEqual(result["pending"], ["dpi.1"])
        self.assertEqual(len(self.writes()), 2)


    def test_broken_transport_stops_even_when_the_target_had_answered(self):
        data = fixture("rate")
        data["replies"]["dpi_xy"] = ["malformed"]
        result = self.submit({"rate": 500}, data)
        self.assertEqual(result["reason"], "io")
        self.assertFalse(self.writes())
        data = fixture("rate")
        data["writes"][0]["replies"]["dpi_xy"] = ["bad-read"]
        result = self.submit({"rate": 500}, data)
        self.assertEqual(result["reason"], "io")
        self.assertEqual(result["applied"], ["rate"])
        self.assertEqual(len(self.writes()), 1)


    def test_unconfirmed_save_rechecks_effects_without_resending(self):
        data = fixture("unconfirmed")
        data["writes"][1]["replies"] = {"settings": data["replies"]["settings"]}
        result = self.submit({"rate": 500}, data)
        self.assertEqual(result["status"], "unconfirmed")
        self.assertEqual(result["applied"], [])
        self.assertEqual(result["pending"], ["rate"])
        self.assertEqual(result["snapshot"]["rate"], 1000)
        self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("50 03")])

    def test_unconfirmed_save_cannot_replace_confirmed_steps_with_a_mixed_snapshot(self):
        for edits, reason in (({10: 1}, "changedProfile"), ({11: 0}, "missingOriginal")):
            with self.subTest(edits=edits):
                data = fixture("unconfirmed")
                data["writes"][1]["replies"] = {"settings": data["replies"]["settings"]}
                self.change_at_guard(data, 5, edits)
                result = self.submit({"rate": 500}, data)
                self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("50 03")])
                self.assertEqual((result["status"], result["reason"]), ("unconfirmed", reason))
                self.assertEqual((result["applied"], result["pending"]), (["rate"], []))
                self.assertNotIn("snapshot", result)


    def test_an_explicit_wired_rejection_cannot_be_overruled_by_a_late_echo(self):
        data = fixture("rate")
        data["writes"][0]["reply"] = ["ff aa", "51 31"]
        result = self.submit({"rate": 500}, data)
        self.assertEqual((result["status"], result["reason"]), ("partial", "rejected"))
        self.assertEqual(self.writes(), [packet("51 31 04 00 02")])
        data = fixture("rate")
        data["writes"][1]["reply"] = ["00 ff aa", "00 50 03"]
        self.assertEqual(self.submit({"rate": 500}, data)["status"], "unconfirmed")
        self.assertEqual(len(self.writes()), 2)


    def test_requested_and_original_values_both_require_declared_capabilities(self):
        base = self.invoke(fixture())
        base["capabilities"]["rates"] = [500]
        result = self.submit({"rate": 500}, fixture("rate"), base)
        self.assertEqual(result.get("reason"), "capability")
        self.assertFalse(self.writes())
        base = self.invoke(fixture())
        base["capabilities"]["lightModes"] = ["breathing"]
        patch = {"light": {"mode": "breathing", "brightness": 70, "color": "#ff1236"}}
        self.assertEqual(self.submit(patch, baseline=base).get("reason"), "capability")
        self.assertFalse(self.writes())


    def test_combined_request_uses_single_save_and_skips_unchanged_fields(self):
        data = fixture("rate")
        dpi = fixture()
        mutate(dpi, "dpi_xy", {4: 8, 6: 8})
        sensor = dict(replies=dict(data["writes"][0]["replies"]))
        mutate(sensor, "settings", {16: 1})
        data["writes"][1:1] = [
            dict(expect="51 31 00 00 08 00 ff 00 00", reply=["51 31"],
                 replies={"dpi_xy": dpi["replies"]["dpi_xy"]}),
            fixture("stage")["writes"][0],
            dict(expect="51 31 06 00 01", reply=["51 31"], replies=sensor["replies"]),
            fixture("power")["writes"][0],
        ]
        patch = {"rate": 500, "dpi": {"1": 450, "2": 800}, "snap": True,
                 "angle": 0, "activeStage": 3, "idle": 5, "low": 10}
        result = self.submit(patch, data)
        self.assertEqual(result["status"], "saved")
        self.assertEqual(result["applied"], ["rate", "dpi.1", "activeStage", "snap", "idle"])
        self.assertEqual(result["pending"], [])
        self.assertEqual(self.writes(), [packet("51 31 04 00 02"), packet("51 31 00 00 08 00 ff 00 00"),
                                         packet("51 31 09 00 03"), packet("51 31 06 00 01"),
                                         packet("51 37 00 00 03 00 0a"), packet("50 03")])
        self.assert_guarded_sequence()


    def test_one_power_field_took_effect_in_paired_packet(self):
        data = fixture("power")
        data["writes"][0]["expect"] = "51 37 00 00 03 00 14"
        result = self.submit({"idle": 5, "low": 20}, data)
        self.assertEqual(result["status"], "partial")
        self.assertEqual(result["applied"], ["idle"])
        self.assertEqual(result["pending"], ["low"])
        self.assertEqual(result["snapshot"]["low"], 10)
        self.assertEqual(self.writes(), [packet("51 37 00 00 03 00 14")])


    def test_invalid_replay_file_never_falls_through(self):
        base = self.invoke(fixture())
        request = json.dumps(dict(v=1, changes={"rate": 500}, baseline=base))
        for path in ("missing-replay-file", ""):
            proc = subprocess.run([BIN, "--apply", "--replay", path], input=request,
                                  text=True, timeout=8, capture_output=True)
            self.assertTrue(proc.returncode != 0 or json.loads(proc.stdout)["reason"] == "transport")
            self.assertNotIn("write=", proc.stderr)
        for args in (["--save"], ["--accept-untested"], ["--validation"], ["--write", "50 03"]):
            proc = subprocess.run([BIN, "--apply", "--replay", "missing-replay-file", *args],
                                  input=request, text=True, timeout=8, capture_output=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertFalse(proc.stdout)

    def test_inspections_and_session_baselines_do_not_reenter_ordinary_apply(self):
        data = fixture("rate")
        base = self.invoke(data)
        for key, value in [("inspection", "buttons"), ("receiverId", "receiver:usb:other"),
                           ("replayGeneration", 1)]:
            result = self.submit({"rate": 500}, data, dict(base, **{key: value}))
            self.assertEqual((result["status"], result["reason"]), ("conflict", "changedDevice"))
            self.assertEqual(self.trace["opened"], [])

    def test_power_packet_must_preserve_both_supported_fields(self):
        data = fixture("power")
        for key, choices in [("powerLow", []), ("powerIdle", [3]), ("powerIdle", [5])]:
            base = self.invoke(data)
            base["capabilities"][key] = choices
            result = self.submit({"idle": 5}, data, base)
            self.assertEqual((result["status"], result["reason"]), ("blocked", "capability"))
            self.assertEqual(self.writes(), [])


if __name__ == "__main__":
    unittest.main()
