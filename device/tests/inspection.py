"""Explicit one-shot inspection, with synthetic endpoints only."""
import json
import pathlib
import subprocess
import tempfile
import unittest

import probe


class Inspection(unittest.TestCase):
    def inspect(self, kind, sample, expected=None):
        with tempfile.TemporaryDirectory() as root:
            path = pathlib.Path(root) / "sample.json"
            raw = json.dumps(sample)
            path.write_text(raw)
            cmd = [probe.BIN, "--inspect", kind]
            if expected is not None:
                cmd.append("--expected")
            cmd += ["--replay", path]
            proc = subprocess.run(cmd, input=json.dumps(expected) if expected else None,
                                  capture_output=True, text=True, timeout=8, check=True)
            self.assertEqual(raw, path.read_text())
        self.trace = json.loads(proc.stderr.splitlines()[-1])
        result = json.loads(proc.stdout)
        self.assertEqual(result["inspection"], kind)
        self.assertTrue(result["replay"])
        self.assertEqual(result["capabilities"]["editable"], [])
        self.assertEqual(result["capabilities"]["writable"], [])
        return result

    def expected(self, kind, sample):
        hint = probe.Probe.replay(self, sample)
        keys = ["v", "id", "profile", "activeStage"] if kind == "buttons" else ["v", "receiverId"]
        return {key: hint[key] for key in keys}

    def test_expected_instance_is_checked_before_opening_any_handle(self):
        for kind in ["buttons", "dongle", "omni"]:
            sample = probe.fixture("inspect-" + kind)
            expected = self.expected(kind, sample)
            result = self.inspect(kind, sample, expected)
            self.assertEqual(result["status"], "online")
            for key in expected:
                self.assertEqual(result[key], expected[key])
            sample["devices"][0]["path"] = "sim-replacement"
            changed = self.inspect(kind, sample, expected)
            self.assertEqual((changed["status"], changed["reason"]), ("error", "device-changed"))
            self.assertNotIn("buttons", changed)
            self.assertEqual(self.trace, {"opened": [], "reports": []})

    def test_expected_profile_and_stage_guard_the_candidate_read(self):
        for offset, value in [(10, 1), (11, 3)]:
            sample = probe.fixture("inspect-buttons")
            expected = self.expected("buttons", sample)
            probe.mutate(sample, "profile", {offset: value})
            changed = self.inspect("buttons", sample, expected)
            self.assertEqual(changed["reason"], "device-changed")
            self.assertNotIn(probe.packet("12 05 00"), self.trace["reports"])
            self.assertNotIn("buttons", changed)

    def test_expected_route_is_never_substituted_for_another_connection(self):
        for kind, alternate in [("dongle", "omni"), ("omni", "dongle")]:
            source = probe.fixture("inspect-" + kind)
            expected = self.expected(kind, source)
            replacement = probe.fixture("inspect-" + alternate)
            replacement["devices"][0]["path"] = source["devices"][0]["path"]
            self.assertEqual(self.inspect(kind, replacement, expected)["reason"], "wrong-route")
            self.assertEqual(self.trace, {"opened": [], "reports": []})
            source["devices"] += probe.fixture("inspect-buttons")["devices"]
            self.assertEqual(self.inspect(kind, source, expected)["reason"], "wrong-route")
            self.assertEqual(self.trace, {"opened": [], "reports": []})
        wired = probe.fixture("inspect-buttons")
        expected = self.expected("buttons", wired)
        self.assertEqual(self.inspect("buttons", probe.fixture("inspect-omni"), expected)["status"], "offline")
        self.assertEqual(self.trace, {"opened": [], "reports": []})

    def test_expected_read_supports_64_byte_fallback_and_checks_final_identity(self):
        for kind in ["buttons", "dongle", "omni"]:
            sample = dict(probe.fixture("inspect-" + kind), only64=True)
            expected = self.expected(kind, sample)
            self.assertEqual(self.inspect(kind, sample, expected)["status"], "online")
            sample["after"] = [dict(sample["devices"][0], path="sim-next")]
            report = self.inspect(kind, sample, expected)
            self.assertEqual(report["reason"], "device-changed")
            self.assertNotIn("id", report)
            self.assertNotIn("battery", report)
            self.assertNotIn("buttons", report)
            self.assertNotIn("sim-next", self.trace["opened"])

    def test_malformed_expected_identity_is_rejected_before_transport(self):
        wired = self.expected("buttons", probe.fixture("inspect-buttons"))
        receiver = self.expected("dongle", probe.fixture("inspect-dongle"))
        for kind, values in [
            ("buttons", [receiver, list(wired.values()), {}, dict(wired, v=2),
                         dict(wired, profile=True), dict(wired, profile=6), dict(wired, profile=0),
                         dict(wired, activeStage=None), dict(wired, activeStage=5),
                         dict(wired, id="usb:"), dict(wired, id="usb:" + "G" * 16),
                         dict(wired, id=receiver["receiverId"]), dict(wired, source=0)]),
            ("dongle", [wired, dict(receiver, id=wired["id"]), dict(receiver, receiverId=wired["id"])]),
            ("omni", [wired, dict(receiver, v=True), dict(receiver, receiverId=None)]),
        ]:
            path = probe.FIXTURES / ("inspect-" + kind + ".json")
            cmd = [probe.BIN, "--inspect", kind, "--expected", "--replay", path]
            valid = json.dumps(wired if kind == "buttons" else receiver).encode()
            payloads = [json.dumps(value).encode() for value in values] + [
                b"", b"\xff", b'{"v":1,' + valid[1:], valid + b" " * 16384, valid + b"{}",
            ]
            for body in payloads:
                proc = subprocess.run(cmd, input=body, capture_output=True, timeout=8)
                self.assertNotEqual(proc.returncode, 0)
                self.assertFalse(proc.stdout)
                self.assertNotIn(b'"opened"', proc.stderr)

    def test_same_wired_device_has_five_unverified_positions(self):
        for name in ["buttons", "advanced"]:
            data = probe.fixture(name)
            plain = probe.Probe.replay(self, data)
            result = self.inspect("buttons", data)
            self.assertEqual(result["status"], "online")
            for key in ["id", "model", "profile", "connection"]:
                self.assertEqual(result[key], plain[key])
            self.assertEqual(result["buttons"], [dict(row, verified=False) for row in plain["buttons"]])
            self.assertNotIn("replayGeneration", result)
            self.assertEqual(len(self.trace["opened"]), 1)
            self.assertEqual(self.trace["reports"], [probe.packet(q) for q in [
                "12 07", "12 00", "12 04 00", "12 04 02", "12 04 03", "12 03 00",
                "12 05 00", "12 00"]])

    def test_wireless_requires_matching_route_and_no_cable(self):
        for kind, wrong in [("omni", "dongle"), ("dongle", "omni")]:
            sample = probe.fixture(kind)
            observed = self.inspect(kind, sample)
            self.assertEqual(observed["receiver"], kind)
            self.assertEqual(observed["connection"], kind)
            self.assertEqual(observed["profile"], 1)
            self.assertEqual(observed["receiverFirmware"], "03.1A.2B")
            self.assertIsNone(observed["firmware"])
            self.assertEqual(len(self.trace["reports"]), 8 if kind == "omni" else 6)
            self.assertEqual(self.inspect(wrong, sample)["reason"], "wrong-route")
            self.assertEqual(self.trace["reports"], [])
            sample["devices"] += probe.fixture()["devices"]
            self.assertEqual(self.inspect(kind, sample)["reason"], "wrong-route")
            self.assertEqual(self.trace["opened"], [])

    def test_untrusted_wired_response_never_has_a_binding(self):
        for frames, reason in [([], "timeout"), (["ff aa"], "rejected"),
                               (["12 05 00 00 00"], "invalid-reply")]:
            sample = probe.fixture("buttons")
            sample["replies"]["buttons"] = frames
            observed = self.inspect("buttons", sample)
            self.assertEqual((observed["status"], observed["reason"]), ("error", reason))
            self.assertNotIn("buttons", observed)
        sample = probe.fixture("buttons")
        sample["after"] = []
        self.assertEqual(self.inspect("buttons", sample)["reason"], "device-changed")
        self.assertNotIn(probe.packet("12 05 00"), self.trace["reports"])

    def test_unsupported_or_refused_bindings_do_not_use_a_late_echo(self):
        sample = probe.fixture("inspect-buttons")
        original = sample["replies"]["buttons"][0]
        sample["replies"]["buttons"] = ["ff aa", original]
        self.assertEqual(self.inspect("buttons", sample)["reason"], "rejected")
        sample["replies"]["buttons"] = ["03 " + original]
        self.assertEqual(self.inspect("buttons", sample)["reason"], "invalid-reply")
        sample["replies"]["buttons"] = [original.replace("e4 01", "ef be")]
        reading = self.inspect("buttons", sample)
        self.assertEqual(reading["buttons"][3]["code"], 0xbeef)
        self.assertIsNone(reading["buttons"][3]["action"])
        sample["replies"]["profile"] = []
        self.assertEqual(self.inspect("buttons", sample)["reason"], "missingOriginal")
        self.assertNotIn(probe.packet("12 05 00"), self.trace["reports"])

    def test_malformed_inspection_is_not_a_live_request(self):
        path = probe.FIXTURES / "inspect-buttons.json"
        for args in [
            ["buttons", "--replay"], ["buttons", "--replay", ""],
            ["buttons", "--replay", path, "--apply"], ["buttons", "--replay-session", path],
            ["firmware", "--replay", path], ["12 05", "--replay", path],
        ]:
            proc = subprocess.run([probe.BIN, "--inspect", *args], capture_output=True, timeout=8)
            self.assertNotEqual(proc.returncode, 0)
            self.assertFalse(proc.stdout)

    def test_omni_fails_closed_on_conflicting_or_replaced_pairs(self):
        from receivers import omni, pair_list
        for sample, reason in [
            (omni(), "unpaired"),
            (omni((0x1A6A, 2)), "unpaired"),
            (omni((0x1A68, 3), (0x1B06, 3)), "pair-conflict"),
        ]:
            self.assertEqual(self.inspect("omni", sample)["reason"], reason)
            self.assertEqual(len(self.trace["reports"]), 1)
        sample = omni((0x1A6A, 3))
        sample["receiverReplies"]["pair_list_after"] = [pair_list((0x1A68, 3))]
        self.assertEqual(self.inspect("omni", sample)["reason"], "device-changed")

    def test_only_an_explicit_inspection_may_read_candidate_routes(self):
        sample = probe.fixture("inspect-buttons")
        first = probe.Probe.replay(self, sample)
        self.assertNotIn("buttons", first)
        self.assertNotIn(probe.packet("12 05 00"), self.trace["reports"])
        self.assertEqual(self.inspect("buttons", sample)["id"], first["id"])
        for kind in ["dongle", "omni"]:
            sample = probe.fixture("inspect-" + kind)
            hint = probe.Probe.replay(self, sample)
            self.assertEqual((hint["status"], hint["reason"]), ("offline", "receiver-only"))
            self.assertEqual(self.trace, {"reports": [], "opened": []})
            self.assertNotIn("id", hint)
            self.assertEqual(hint["receiverId"], self.inspect(kind, sample)["receiverId"])
            device = sample["devices"][0]
            sample["devices"] = [dict(device, path="sim-new")]
            self.assertNotEqual(self.inspect(kind, sample)["receiverId"], hint["receiverId"])
            sample["devices"].append(device)
            both = probe.Probe.replay(self, sample)
            self.assertEqual(both["receiver"], "multiple")
            self.assertNotIn("receiverId", both)
            self.assertEqual(self.inspect(kind, sample)["status"], "ambiguous")
            self.assertEqual(self.trace["reports"], [])


if __name__ == "__main__":
    unittest.main()
