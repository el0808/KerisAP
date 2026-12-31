"""Anonymous, synthetic ordinary-layer bindings. No live probe invocation."""
import unittest

import probe


SWAPPED = "12 05 00 00 f0 01 f1 01 f2 01 e5 01 e4 01 e6 01 e8 01 e9 01"


def bindings(*replies):
    data = probe.fixture()
    data["replies"]["buttons"] = list(replies)
    return data


class ButtonRead(unittest.TestCase):
    replay = probe.Probe.replay

    def test_swapped_destinations_do_not_relabel_the_physical_side_switches(self):
        report = self.replay(bindings(SWAPPED))
        self.assertEqual(report.get("buttons"), [
            dict(position=1, slot=0, source=496, code=496, action="primary", verified=False),
            dict(position=2, slot=1, source=497, code=497, action="secondary", verified=False),
            dict(position=3, slot=2, source=498, code=498, action="middle", verified=False),
            dict(position=4, slot=4, source=485, code=484, action="back", verified=False),
            dict(position=5, slot=3, source=484, code=485, action="forward", verified=False),
        ])
        self.assertNotIn("buttons", report["capabilities"].get("writable", []))
        self.assertEqual(self.trace["reports"], [probe.packet(q) for q in (
            "12 07", "12 00", "12 04 00", "12 04 02", "12 04 03", "12 03 00", "12 05 00")])

    def test_optional_zero_report_id_unknown_code_and_explicit_disabled(self):
        data = bindings("00 12 05 00 00 f0 01 00 00 f4 00 34 ab e6 01")
        result = self.replay(data)
        self.assertEqual([(b["code"], b["action"]) for b in result["buttons"]], [
            (0x01F0, "primary"), (0, "disabled"), (0xF4, "mute"),
            (0x01E6, "dpiCycle"), (0xAB34, None)])

    def test_no_guess_on_missing_invalid_or_unattributable_packet(self):
        for frames in ([], ["ff aa"], ["01 " + SWAPPED], [SWAPPED.replace("12 05", "12 04")],
                       [SWAPPED.replace("05 00", "05 01")], [SWAPPED + " 00" * 45],
                       ["12 05 00 00 f0 01 f1 01 f2 01 e5 01 e4"]):
            with self.subTest(frames=frames):
                result = self.replay(bindings(*frames))
                self.assertIsNone(result["buttons"])
                self.assertIn("buttons", result["issues"])
                self.assertEqual(result["battery"], 86)
                self.assertEqual(result["activeStage"], 2)
        data = bindings(SWAPPED)
        data["replies"]["profile"] = []
        result = self.replay(data)
        self.assertIsNone(result["buttons"])
        self.assertNotIn(probe.packet("12 05 00"), self.trace["reports"])

    def test_scope_and_existing_snapshot_contract_are_unchanged(self):
        data = bindings(SWAPPED)
        fast = self.replay(data, "--battery")
        self.assertNotIn("buttons", fast)
        self.assertEqual(self.trace["reports"], [probe.packet("12 07")])
        plain = self.replay(probe.fixture())
        self.assertNotIn("buttons", plain)
        self.assertEqual(len(self.trace["reports"]), 6)
        extra = self.replay(data)
        extra.pop("buttons")
        for report in (plain, extra):
            report.pop("timestamp")
        self.assertEqual(plain, extra)
        data["devices"] = probe.fixture("ambiguous")["devices"]
        self.assertNotIn("buttons", self.replay(data))
        self.assertEqual(self.trace, {"opened": [], "reports": []})

    def test_stale_and_unrelated_traffic_is_not_a_binding(self):
        data = bindings("12 07 00 00 37 00 00 00 00 00", "ff aa", SWAPPED)
        data["only64"] = True
        data["pending"] = [SWAPPED.replace("e5 01 e4 01", "e4 01 e5 01")]
        result = self.replay(data)
        self.assertEqual(result["buttons"][3]["action"], "back")
        self.assertEqual(self.trace["reports"][-2:],
                         [probe.packet("12 05 00"), probe.packet("12 05 00", 64)])


if __name__ == "__main__":
    unittest.main()
