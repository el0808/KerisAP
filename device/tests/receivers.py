"""Public CLI contracts for USB presence and isolated receiver fixtures only."""

import copy
import unittest

import probe

BASE = probe.fixture()
DONGLE = dict(BASE["devices"][0], pid=0x1A68, path="sim-dongle")
OMNI = dict(BASE["devices"][0], pid=0x1ACE, interface=2, path="sim-omni")


def wireless():
    replies = copy.deepcopy(BASE["replies"])
    profile = bytearray.fromhex(replies["profile"][0])
    profile[4:7] = b"\x2b\x1a\x03"
    replies["profile"] = [profile.hex(" ")]
    return {"devices": [DONGLE], "receiverReplies": replies}


def read_packet(body, length=65):
    return bytes.fromhex(body).ljust(length, b"\x00").hex(" ")


def pair_list(*slots):
    raw = bytes([0x01, 0xA0, 0x00, len(slots), 0])
    for pid, rid in slots:
        raw += pid.to_bytes(2, "little") + bytes([rid, 0])
    return raw.ljust(64, b"\0").hex(" ")


def omni(*slots):
    sample = wireless()
    sample["devices"] = [OMNI]
    replies = sample["receiverReplies"]
    for key, frames in replies.items():
        replies[key] = [(b"\x03" + bytes.fromhex(frame)[:63]).hex(" ") for frame in frames]
    replies["pair_list"] = [pair_list(*slots)]
    return sample


PAIR = read_packet("01 a0 00 00", 64)
MOUSE = read_packet("03 12 07", 64)


class ReceiverContract(unittest.TestCase):
    def observe(self, fixture, *args):
        result = probe.Probe.replay(self, fixture, *args)
        self.assertTrue(result["replay"])
        return result

    def test_dongle_has_a_distinct_read_only_source(self):
        result = self.observe(wireless())
        self.assertEqual(result["status"], "online")
        self.assertEqual(result["connection"], "dongle")
        self.assertEqual(result.get("receiver"), "dongle")
        self.assertTrue(result["id"].startswith("dongle:"))
        self.assertNotIn("sim-dongle", str(result))
        self.assertEqual(result["receiverFirmware"], "03.1A.2B")
        self.assertIsNone(result["firmware"])
        self.assertEqual(result["battery"], 86)
        self.assertEqual(result["dpi"], [400, 800, 1600, 3200])
        self.assertEqual(result["activeStage"], 2)
        self.assertFalse(result["capabilities"].get("editable"))
        self.assertFalse(result["capabilities"].get("writable"))
        self.assertEqual(self.trace["opened"], ["sim-dongle"])
        self.assertEqual(
            self.trace["reports"],
            [
                read_packet("00 " + cmd)
                for cmd in ["12 07", "12 00", "12 04 00", "12 04 02", "12 04 03", "12 03 00"]
            ],
        )

    def test_ambiguous_or_replaced_receiver_stops_before_exposing_values(self):
        second = dict(DONGLE, path="sim-other")
        for devices in [[DONGLE, second], [DONGLE, OMNI]]:
            result = self.observe(dict(wireless(), devices=devices))
            self.assertEqual(result["status"], "ambiguous")
            self.assertNotIn("battery", result)
            self.assertEqual(self.trace, {"reports": [], "opened": []})
        for after in [[], [second], [OMNI], [DONGLE, BASE["devices"][0]]]:
            result = self.observe(dict(wireless(), after=after))
            self.assertNotIn("id", result)
            self.assertNotIn("battery", result)
            self.assertEqual(result.get("reason"), "device-changed")
        original = self.observe(wireless())
        replacement = self.observe(dict(wireless(), devices=[second]))
        self.assertNotEqual(original["id"], replacement["id"])

    def test_dongle_sleep_timeout_and_valid_length(self):
        sample = wireless()
        valid = sample["receiverReplies"]["battery"][0]
        for frames, status, reason in [
            (["ff aa"], "error", "rejected"),
            ([], "error", "timeout"),
            ([valid[:29]], "error", "invalid-reply"),
            (["03 " + valid], "error", "invalid-reply"),
            ([valid + " 00"], "error", "invalid-reply"),
            (["ff aa", "00 " + valid], "online", None),
        ]:
            with self.subTest(first=frames[0][:12] if frames else ""):
                sample["receiverReplies"]["battery"] = frames
                result = self.observe(sample, "--battery")
                self.assertEqual((result["status"], result.get("reason")), (status, reason))
                self.assertEqual(result.get("battery"), 86 if status == "online" else None)
                self.assertEqual(self.trace["reports"], [read_packet("00 12 07")])
        fallback = self.observe(dict(wireless(), only64=True), "--battery")
        self.assertEqual((fallback["battery"], fallback["low"]), (86, 10))
        self.assertEqual(self.trace["reports"], [read_packet("00 12 07", n) for n in [65, 64]])

    def test_no_receiver_access_when_interface_is_missing_or_not_unique(self):
        for d in [DONGLE, OMNI]:
            for devices in [
                [dict(d, interface=-1)],
                [dict(d, page=1)],
                [d, dict(d, page=1)],
                [dict(d, path="")],
            ]:
                result = self.observe(dict(wireless(), devices=devices))
                self.assertEqual(result["status"], "offline")
                self.assertEqual(result.get("reason"), "receiver-only")
                self.assertEqual(self.trace, {"reports": [], "opened": []})

    def test_cable_takes_priority_without_sharing_replies(self):
        data = wireless()
        data["devices"].extend(BASE["devices"])
        data["replies"] = copy.deepcopy(BASE["replies"])
        data["replies"]["battery"][0] = data["replies"]["battery"][0].replace("56", "34")
        result = self.observe(data, "--battery")
        self.assertEqual((result["connection"], result["battery"]), ("wired", 52))
        self.assertEqual(self.trace["opened"], ["sim-A"])
        del data["replies"]
        result = self.observe(data, "--battery")
        self.assertEqual(result["status"], "error")
        self.assertNotIn("battery", result)
        self.assertEqual(self.trace["opened"], ["sim-A"])
        data["devices"].append(dict(BASE["devices"][0], path="sim-B"))
        self.assertEqual(self.observe(data)["status"], "ambiguous")
        self.assertFalse(self.trace["opened"])

    def test_confirmed_pair_uses_receiver_then_mouse_report_and_rechecks(self):
        for pid in (0x1A68, 0x1A6A):
            result = self.observe(omni((0x1B06, 2), (pid, 3)))
            with self.subTest(pid=pid):
                self.assertEqual(result.get("connection"), "omni")
                self.assertEqual(result.get("receiver"), "omni")
                self.assertTrue(result["id"].startswith("omni:"))
                self.assertEqual(result["battery"], 86)
                self.assertEqual(result["receiverFirmware"], "03.1A.2B")
                self.assertIsNone(result["firmware"])
                self.assertEqual(result["dpi"], [400, 800, 1600, 3200])
                self.assertFalse(result["capabilities"].get("writable"))
                self.assertFalse(result["capabilities"].get("editable"))
                self.assertEqual(self.trace["opened"], ["sim-omni"])
                expected = [
                    read_packet("03 " + cmd, 64)
                    for cmd in ["12 07", "12 00", "12 04 00", "12 04 02", "12 04 03", "12 03 00"]
                ]
                self.assertEqual(self.trace["reports"], [PAIR, *expected, PAIR])

    def test_only_complete_unambiguous_omni_pair_table_can_route_a_mouse_report(self):
        good = pair_list((0x1A68, 3))
        for frames, status, reason in [
            ([], "error", "pair-list"),
            (["01 ff aa"], "error", "pair-list"),
            (["03" + good[2:]], "error", "pair-list"),
            ([good[:26]], "error", "pair-list"),
            ([good.replace("a0 00 01", "a0 00 02")], "error", "pair-list"),
            ([good.replace("a0 00 01", "a0 00 00")], "error", "pair-list"),
            ([good[:-2] + "03"], "error", "pair-list"),
            ([pair_list()], "offline", "unpaired"),
            ([pair_list((0x1B06, 2), (0x1C0E, 3))], "offline", "unpaired"),
            ([pair_list((0x1A6A, 2))], "offline", "unpaired"),
            ([pair_list((0x1A68, 3), (0x1A6A, 3))], "ambiguous", "pair-conflict"),
            ([pair_list((0x1C0E, 3), (0x1A68, 3))], "ambiguous", "pair-conflict"),
            ([pair_list((0x1A68, 3), (0x1A68, 2))], "ambiguous", "pair-conflict"),
            ([pair_list((0x1A68, 2), (0x1A6A, 3))], "ambiguous", "pair-conflict"),
            ([pair_list((0x1A68, 3), (0x1C0E, 1))], "error", "pair-list"),
        ]:
            with self.subTest(expected=reason, frames=[f[:36] for f in frames]):
                sample = omni()
                sample["receiverReplies"]["pair_list"] = frames
                result = self.observe(sample)
                self.assertEqual((result["status"], result.get("reason")), (status, reason))
                self.assertEqual(result["receiver"], "omni")
                self.assertNotIn("battery", result)
                self.assertNotIn("id", result)
                self.assertEqual(self.trace["reports"], [PAIR])

    def test_repairing_on_same_path_invalidates_current_values_and_target(self):
        sample = omni((0x1A68, 3))
        second = omni((0x1A6A, 3))
        previous = self.observe(sample)
        current = self.observe(second)
        self.assertNotEqual(previous["id"], current["id"])
        for after in [
            [],
            [pair_list((0x1A6A, 3))],
            [pair_list((0x1C0E, 3))],
            [pair_list()],
            [pair_list((0x1A68, 3), (0x1C0E, 3))],
            [pair_list((0x1A68, 3)).replace("68 1a 03 00", "68 1a 03 01")],
        ]:
            with self.subTest(after=[f[:36] for f in after]):
                sample["receiverReplies"]["pair_list_after"] = after
                result = self.observe(sample, "--battery")
                self.assertEqual(result.get("reason"), "device-changed")
                self.assertNotIn("battery", result)
                self.assertNotIn("id", result)
                self.assertEqual(self.trace["reports"], [PAIR, MOUSE, PAIR])

    def test_other_device_traffic_cannot_wake_or_supply_a_mouse(self):
        valid = omni((0x1A68, 3))["receiverReplies"]["battery"][0]
        wrong = "02" + valid[2:]
        pair = pair_list((0x1A68, 3))
        for responses, status, reason in [
            ([wrong], "error", "invalid-reply"),
            ([pair], "error", "invalid-reply"),
            (["02 ff aa"], "error", "invalid-reply"),
            (["03 ff aa"], "error", "rejected"),
            ([valid[:-3]], "error", "invalid-reply"),
            ([valid + " 00"], "error", "invalid-reply"),
            ([valid[3:]], "error", "invalid-reply"),
            (["03 ff aa", wrong, valid], "online", None),
            ([], "error", "timeout"),
        ]:
            with self.subTest(frames=[f[:12] for f in responses]):
                d = omni((0x1A68, 3))
                d["receiverReplies"]["battery"] = responses
                result = self.observe(d, "--battery")
                self.assertEqual((result["status"], result.get("reason")), (status, reason))
                self.assertEqual(result.get("battery"), 86 if status == "online" else None)
                self.assertEqual(
                    self.trace["reports"], [PAIR, MOUSE, PAIR] if status == "online" else [PAIR, MOUSE]
                )
        d = omni((0x1A68, 3))
        profile = d["receiverReplies"]["profile"][0]
        d["receiverReplies"]["profile"] = ["02" + profile[2:]]
        result = self.observe(d)
        self.assertEqual(result["battery"], 86)
        self.assertIsNone(result["profile"])
        self.assertIsNone(result["firmware"])
        self.assertIsNone(result["receiverFirmware"])

    def test_omni_unrelated_profile_events_do_not_hide_a_later_valid_reply(self):
        data = omni((0x1A68, 3))
        packet = data["receiverReplies"]["profile"][0]
        event = packet.replace("03 12 00 00", "03 12 00 0f", 1)
        data["receiverReplies"]["profile"] = [event, packet]
        result = self.observe(data)
        self.assertEqual(result.get("activeStage"), 2)
        self.assertEqual(result.get("receiverFirmware"), "03.1A.2B")
        data["receiverReplies"]["profile"] = [event]
        partial = self.observe(data)
        self.assertEqual(partial["battery"], 86)
        self.assertIsNone(partial["activeStage"])
        self.assertIsNone(partial["receiverFirmware"])

    def test_presence_is_not_an_online_mouse(self):
        for devices, name in [([DONGLE], "dongle"), ([OMNI], "omni"), ([dict(DONGLE, pid=0x1A6A)], None)]:
            with self.subTest(name=name):
                reply = self.observe({"devices": devices})
                self.assertEqual(reply.get("receiver"), name)
                self.assertEqual(reply["status"], "offline")
                self.assertNotIn("id", reply)
                self.assertNotIn("battery", reply)
                self.assertEqual(self.trace, {"reports": [], "opened": []})


if __name__ == "__main__":
    unittest.main()
