"""Black-box tests, never enumerate or open real equipment."""
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

BIN = pathlib.Path(sys.argv.pop(1)).resolve()
FIXTURES = pathlib.Path(__file__).parent / "fixtures"


def packet(body, length=65):
    return bytes.fromhex("00 " + body).ljust(length, b'\0').hex(" ")


def fixture(name="online"):
    return json.loads((FIXTURES / (name + ".json")).read_text())


def mutate(data, group, edits):
    frame = bytearray.fromhex(data["replies"][group][0])
    for offset, value in edits.items():
        frame[offset] = value
    data["replies"][group] = [frame.hex(" ")]


class Probe(unittest.TestCase):
    def replay(self, data, *args):
        with tempfile.TemporaryDirectory() as root:
            path = pathlib.Path(root) / "fixture.json"
            path.write_text(json.dumps(data))
            proc = subprocess.run([BIN, "--replay", path, *args], text=True,
                                  capture_output=True, check=True, timeout=8)
        self.assertLess(len(proc.stdout), 32768)
        self.assertEqual(len(proc.stdout.splitlines()), 1)
        snapshot = json.loads(proc.stdout)
        self.assertEqual(snapshot["v"], 1)
        self.trace = json.loads(proc.stderr.splitlines()[-1])
        return snapshot

    def test_block_ambiguous_and_unrelated(self):
        item = fixture()["devices"][0]
        for devices, status, reason in (
            (fixture("ambiguous")["devices"], "ambiguous", None),
            ([dict(item, pid=0x1A68)], "offline", "receiver-only"),
            ([dict(item, pid=0x1ACE)], "offline", "receiver-only"),
            ([dict(item, vid=0xabcd)], "offline", None),
            ([dict(item, bus="bluetooth")], "offline", None),
            ([dict(item, interface=-1)], "offline", None),
            ([dict(item, interface=2)], "offline", None),
            ([dict(item, page=1)], "offline", None),
            ([item, dict(item, page=1)], "offline", None),
        ):
            with self.subTest(devices=devices):
                reply = self.replay({"devices": devices})
                self.assertEqual(reply["status"], status)
                self.assertEqual(reply.get("reason"), reason)
                self.assertEqual(self.trace, {"opened": [], "reports": []})

    def test_menu_reads_only_confirmed_low_threshold_from_battery(self):
        for raw,expected in [(10,10),(50,50),(0,None),(19,None),(255,None)]:
            data=fixture()
            mutate(data,"battery",{6:raw})
            result=self.replay(data,"--battery")
            self.assertEqual(result.get("low"),expected)
            self.assertNotIn("idle",result)
            self.assertEqual(self.trace["reports"],[packet("12 07")])

    def test_fast_battery(self):
        data = fixture()
        data["devices"].append(dict(data["devices"][0], page=0xff01))
        for charge, charging, percent, flag in (
            (86, 1, 86, True), (0, 0, 0, False), (0xff, 0xff, None, None)
        ):
            with self.subTest(charge=charge):
                frame = bytearray.fromhex(data["replies"]["battery"][0])
                frame[4], frame[9] = charge, charging
                data["replies"]["battery"] = [frame.hex(" ")]
                reply = self.replay(data, "--battery")
                self.assertEqual(reply["status"], "online")
                self.assertEqual(reply["connection"], "wired")
                self.assertEqual(reply["model"], "keris-wireless-aimpoint")
                self.assertTrue(reply["id"])
                self.assertNotIn("sim-A", reply["id"])
                self.assertEqual(reply["battery"], percent)
                self.assertIs(reply["charging"], flag)
                self.assertNotIn("dpi", reply)
                self.assertEqual(self.trace, {"opened":["sim-A"], "reports":[packet("12 07")]})

    def test_stale_wrong_echo_report_id_and_short_frame(self):
        data = fixture()
        fresh = data["replies"]["battery"][0]
        invalid_id = "03 " + fresh.replace("56", "11")
        old = fresh.replace("56", "12")
        data["pending"] = [old]
        data["replies"]["battery"] = [
            "ff aa", invalid_id, "12 07 00 00 19", "12 00 00 00", "00 " + fresh
        ]
        result = self.replay(data, "--battery")
        self.assertEqual(result["battery"], 86)
        self.assertEqual(len(self.trace["reports"]), 1)

    def test_timeout_sleep_and_retry_budget(self):
        data = fixture()
        fresh = data["replies"]["battery"][0]
        for responses, status, reason in (
            (["00 ff aa"], "error", "rejected"),
            ([], "error", "timeout"),
            (["12 07 00 00 7a"], "error", "invalid-reply"),
            (["02 ff aa"], "error", "invalid-reply"),
            (["03 " + fresh], "error", "invalid-reply"),
            (["ff aa"] * 8 + [fresh], "error", "rejected"),
        ):
            with self.subTest(first=responses[:1]):
                data["replies"]["battery"] = responses
                result = self.replay(data)
                self.assertEqual((result["status"], result.get("reason")), (status, reason))
                self.assertNotIn("battery", result)
                self.assertEqual(self.trace["reports"], [packet("12 07")])
        self.assertEqual(self.replay(fixture())["battery"], 86)

    def test_optional_request_log_hides_payload_and_identity(self):
        import os
        proc = subprocess.run([BIN, "--replay", FIXTURES / "online.json", "--battery"],
                              text=True, check=True, capture_output=True, timeout=8,
                              env=dict(os.environ, KERIS_TRACE="1"))
        self.assertEqual(proc.stderr.splitlines()[0], "keris-probe read=battery size=65 allowed=true")

    def test_disconnect_replacement_and_recovery(self):
        data = fixture()
        next_mouse = [dict(data["devices"][0], path="sim-B")]
        for after, expected in (
            ([], "offline"),
            (next_mouse, "error"),
            (fixture("ambiguous")["devices"], "ambiguous"),
        ):
            with self.subTest(after=after):
                result = self.replay(dict(data, after=after))
                self.assertEqual(result["status"], expected)
                self.assertNotIn("battery", result)
        previous = self.replay(data)
        data["devices"] = next_mouse
        data["replies"]["battery"][0] = data["replies"]["battery"][0].replace("56", "15")
        current = self.replay(data)
        self.assertNotEqual(current["id"], previous["id"])
        self.assertEqual(current["battery"], 21)

    def test_snapshot_reports_six_reads_and_contract(self):
        result = self.replay(fixture())
        expected = json.loads((FIXTURES.parents[2] / "contracts/snapshot.json").read_text())
        expected["light"]["speed"] = 2
        for field in set(expected) - {"revision", "timestamp", "id"}:
            self.assertEqual(result[field], expected[field], field)
        self.assertEqual(result["dpiXY"], [[x,x] for x in expected["dpi"]])
        self.assertEqual(result["dpiColors"], ["#ff0000","#00ff00","#0000ff","#ffffff"])
        self.assertEqual(self.trace["reports"], [packet(command) for command in
                         ("12 07","12 00","12 04 00","12 04 02","12 04 03","12 03 00")])
        self.assertEqual(result["id"], self.replay(fixture(), "--battery")["id"])

    def test_partial_or_mismatched_dpi_keeps_other_values(self):
        data = fixture()
        mutate(data, "dpi_xy", {6:15, 8:0xff, 9:0xff})
        data["replies"]["dpi_colors"] = ["12 04 02 00 01"]
        result = self.replay(data)
        self.assertEqual(result["dpi"], [None,None,1600,3200])
        self.assertEqual(result["dpiXY"], [[400,800],None,[1600,1600],[3200,3200]])
        self.assertIsNone(result["dpiColors"])
        self.assertEqual(result["issues"]["dpi_colors"], "invalid-reply")
        self.assertEqual(result["issues"]["dpi.1"], "xy-mismatch")
        self.assertEqual(result["issues"]["dpi.2"], "range")
        self.assertEqual(result["rate"], 1000)

    def test_only_battery_replies(self):
        data = fixture()
        data["replies"] = {"battery":data["replies"]["battery"]}
        result = self.replay(data)
        self.assertEqual(result["battery"], 86)
        self.assertEqual(result["status"], "online")
        self.assertEqual(result["dpi"], [None]*4)
        for key in ("profile", "rate", "snap", "light", "angle", "activeStage", "dpiColors"):
            self.assertIsNone(result[key])
        self.assertEqual(result["issues"]["profile"], "timeout")
        self.assertEqual(len(self.trace["reports"]), 6)

    def test_sensor_capabilities_do_not_follow_angle_access(self):
        data = fixture()
        for index, milliseconds in [(2,12),(4,20),(7,32),(0xff,None)]:
            with self.subTest(index=index):
                mutate(data,"settings",{14:index})
                reading=self.replay(data)
                self.assertEqual(reading["debounce"],milliseconds)
                limits=reading["capabilities"]
                self.assertEqual(limits.get("sensor"),{"debounce":"readonly","lift":"calibration-risk"})
                for key in ("debounce","lift"):
                    self.assertNotIn(key,limits.get("editable",[]))
                    self.assertNotIn(key,limits.get("writable",[]))
                self.assertEqual(len(self.trace["reports"]),6)

    def test_rates_come_from_model_capabilities(self):
        self.assertEqual(self.replay(fixture())["capabilities"]["rates"], [125,250,500,1000])

    def test_partial_group_has_field_reasons(self):
        data = fixture()
        for group in ("settings", "dpi_xy", "profile", "led_logo", "dpi_colors"):
            data["replies"][group] = []
        reply = self.replay(data)
        self.assertEqual(reply["battery"], 86)
        for field in ("rate", "snap", "angle", "debounce", "profile", "activeStage",
                      "dpi.1", "dpi.2", "dpi.3", "dpi.4", "light", "dpiColors"):
            self.assertEqual(reply["issues"].get(field), "timeout", field)

    def test_never_accept_a_different_profile_subcommand(self):
        data = fixture()
        mutate(data, "profile", {2: 1})
        result = self.replay(data)
        self.assertIsNone(result["profile"])
        self.assertIsNone(result["activeStage"])
        self.assertEqual(result["issues"]["profile"], "invalid-reply")

    def test_independent_sensor_and_profile_values(self):
        data = fixture()
        mutate(data, "profile", {10:4, 11:3})
        mutate(data, "settings", {12:0xff, 16:1, 18:0xec, 19:0xff})
        result = self.replay(data)
        self.assertEqual((result["profile"], result["activeStage"]), (5,3))
        self.assertEqual(result["angle"], -20)
        self.assertIs(result["snap"], True)
        self.assertIsNone(result["rate"])
        mutate(data, "profile", {10:0xff, 11:5})
        mutate(data, "settings", {12:0x02, 14:0xff, 16:2, 18:21, 19:0})
        result = self.replay(data)
        self.assertEqual(result["rate"], 500)
        for key in ("profile", "activeStage", "angle", "snap", "debounce"):
            self.assertIsNone(result[key], key)
            self.assertIn(key, result["issues"])

    def test_never_sleep_vs_unknown_and_unrecognized_light(self):
        data = fixture()
        mutate(data, "battery", {5:0xff, 6:12})
        mutate(data, "led_logo", {4:5, 5:101})
        result = self.replay(data)
        self.assertEqual(result["idle"], 0)
        self.assertIsNone(result["low"])
        self.assertEqual(result["light"]["mode"], "unknown")
        self.assertIsNone(result["light"]["brightness"])
        self.assertEqual(result["light"]["color"], "#ff1236")
        mutate(data, "battery", {5:6, 6:50})
        mutate(data, "led_logo", {4:0xf0, 5:0})
        result = self.replay(data)
        self.assertIsNone(result["idle"])
        self.assertEqual(result["low"], 50)
        self.assertEqual(result["light"]["mode"], "off")
        self.assertEqual(result["light"]["brightness"], 0)

    def test_no_probing_if_stale_queue_cannot_be_cleared(self):
        data = fixture()
        data["pending"] = data["replies"]["battery"] * 10
        reply = self.replay(data)
        self.assertEqual(reply["status"], "error")
        self.assertFalse(self.trace["reports"])

    def test_inaccessible_and_fallback_frame_size(self):
        data = fixture()
        result = self.replay(dict(data, unavailable=True))
        self.assertEqual((result["status"], result["reason"]), ("error", "open"))
        self.assertFalse(self.trace["reports"])
        result = self.replay(dict(data, only64=True), "--battery")
        self.assertEqual(result["battery"], 86)
        self.assertEqual(self.trace["reports"], [packet("12 07"), packet("12 07", 64)])

    def test_extra_cli_arguments_do_not_trigger_a_device_operation(self):
        for args in (["--write", "50 03"], ["--save"], ["--replay", FIXTURES / "online.json", "--save"]):
            result = subprocess.run([BIN, *args], text=True, timeout=8, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(result.stdout)
            self.assertNotIn("read=", result.stderr)

    def test_unavailable(self):
        self.assertEqual(self.replay({"devices": []})["status"], "offline")
        self.assertEqual(self.trace, {"opened": [], "reports": []})


if __name__ == "__main__":
    unittest.main()
