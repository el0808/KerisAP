"""Run only the simulated apply path, including deliberately forged baselines."""

import unittest
import apply
from probe import fixture
from receivers import wireless, omni


class ReceiverApply(unittest.TestCase):
    def test_receiver_cannot_be_used_to_apply_over_a_cable(self):
        session = apply.Apply()
        cable = fixture("rate")
        wired = session.invoke(cable)
        for sample in [wireless(), omni((0x1A68, 3)), omni((0x1A6A, 3))]:
            remote = session.invoke(sample)
            self.assertEqual(remote["status"], "online")
            self.assertFalse(remote["capabilities"].get("editable"))
            self.assertFalse(remote["capabilities"].get("writable"))
            fake = dict(remote, capabilities=wired["capabilities"])
            for baseline in (
                remote,
                fake,
                dict(fake, connection="wired"),
                dict(fake, connection="wired", id=wired["id"], receiver=remote["connection"]),
            ):
                for context in [sample, cable]:
                    with self.subTest(
                        connection=remote["connection"],
                        origin=baseline["connection"],
                        cable=context is cable,
                        copied_id=baseline["id"] == wired["id"],
                    ):
                        result = session.submit({"rate": 500}, data=context, baseline=baseline)
                        self.assertEqual(result["status"], "conflict")
                        self.assertEqual(result["applied"], [])
                        self.assertFalse(session.audit)
                        self.assertEqual(session.trace, {"opened": [], "reports": []})


if __name__ == "__main__":
    unittest.main()
