"""Accounting and display checks for the offline native study."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from study_metrics import cpu_percent, frame_stats, totals


class StudyMetrics(unittest.TestCase):
    def test_gpu_separate_and_child_cpu_counted(self):
        def sample(t, user, child):
            return {"seconds": t, "processes": {
                "host": {"footprint": 3, "cpu": user, "children": child},
                "web": {"footprint": 17, "cpu": 14},
                "helper": {"footprint": 12, "cpu": 8},
                "gpu": {"footprint": 999, "cpu": 500}}}
        a, b = sample(4, 1000, 0), sample(14, 1005, 5)
        self.assertEqual(totals(a), (32, 999))
        self.assertAlmostEqual(cpu_percent(a, b), 0.1)  # CPU units are milliseconds

    def test_unmeasured_cpu_is_not_zero(self):
        with self.assertRaises(ValueError):
            cpu_percent({"seconds": 1}, {"seconds": 1})

    def test_single_redraw_is_not_an_animation(self):
        self.assertIsNone(frame_stats([76]))
        self.assertIsNone(frame_stats([]))

    def test_cadence(self):
        m = frame_stats([0, 17, 33, 50, 100])
        self.assertEqual(m["fps"], 40)
        self.assertEqual(m["missed60"], 2)
        self.assertEqual(m["p95ms"], 50)

if __name__ == "__main__":
    unittest.main()
