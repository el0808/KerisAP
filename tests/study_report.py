"""Regression tests for offline release reporting."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class StudyReport(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)

    def write(self, name, rows, length=10, build="one"):
        header = {"event":"meta", "count":length, "mode":name, "sha256":{"KerisAP":build}}
        data = [header] + rows
        (self.path / (name + ".jsonl")).write_text("".join(json.dumps(r)+"\n" for r in data))

    def run_report(self, *args):
        return subprocess.run([sys.executable, ROOT / "scripts/report_study.py", self.path, *args],
                              capture_output=True, text=True)

    def samples(self):
        return [{"event":event,"seconds":i*5,"processes":{
            "host":{"cpu":20+i*5,"footprint": (i+1)*1000000}}}
                for i,event in enumerate(["menu-start","menu-sample","menu-end"])]

    def test_no_gpu_estimates_and_no_precomputed_totals(self):
        rows = self.samples()
        rows[0]["bytes"] = 1234
        self.write("menu", rows)
        proc = self.run_report()
        self.assertEqual(proc.returncode, 0, proc.stderr)
        summary = json.loads(proc.stdout)["menu"]
        self.assertEqual(summary["meanMB"], 2)
        self.assertEqual(summary["peakMB"], 3)
        self.assertEqual(summary["cpuPercent"], .1)
        self.assertIsNone(summary["gpuMeanMB"])

    def test_short_runs_are_not_full_runs(self):
        self.write("menu", self.samples(), 600)
        proc = self.run_report()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("short", proc.stderr)

    def test_missing_process_cannot_look_like_zero(self):
        rows = self.samples()
        del rows[1]["processes"]
        self.write("menu", rows)
        proc = self.run_report()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("host", proc.stderr)

    def static_samples(self):
        rows = self.samples()
        for i, row in enumerate(rows):
            row["event"] = ("static-start", "sample", "static-end")[i]
            row["processes"]["web"] = {"cpu": 0, "footprint": 123}
        rows[-1].update(hidden=False, changes=0, frames=[])
        for name in ("power", "firmware", "returned"):
            for ending in ("start", "settled"):
                rows.append(dict(event=name+"-"+ending, processes=rows[0]["processes"],
                                 hidden=False, changes=0, frames=[11, 32]))
        return rows

    def test_foreground_measurement_rejects_a_temporary_lock_even_after_unlock(self):
        rows = self.static_samples()
        self.write("static", rows)
        self.assertEqual(self.run_report().returncode, 0)
        for index in [2, 4, 6, 8]:
            with self.subTest(event=rows[index]["event"]):
                rows[index]["changes"] = 2
                self.write("static", rows)
                proc = self.run_report()
                self.assertNotEqual(proc.returncode, 0)
                self.assertIn("visibility", proc.stderr)
                rows[index]["changes"] = 0

    def test_hidden_or_skipped_xray_frames_cannot_certify_stable_memory(self):
        for bad in (dict(hidden=True), dict(frames=[])):
            rows = self.static_samples()
            rows[4].update(bad)
            self.write("static", rows)
            self.assertNotEqual(self.run_report().returncode, 0)

    def test_packaged_ui_must_match_measurements_even_when_app_version_matches(self):
        self.write("menu", self.samples())
        app = self.path / "test release.app"
        files = ("MacOS/KerisAP", "MacOS/keris-probe", "Resources/Web/index.html",
                 "Resources/Web/app.js", "Resources/Web/app.css")
        checks = {}
        for file in files:
            target = app / "Contents" / file
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_text(file)
            checks[target.name] = hashlib.sha256(target.read_bytes()).hexdigest()
        path = self.path / "menu.jsonl"
        lines = path.read_text().splitlines()
        header = json.loads(lines[0])
        header["sha256"] = checks
        path.write_text("\n".join([json.dumps(header)] + lines[1:]))
        proc = self.run_report("--app", app)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        (app / "Contents" / files[-1]).write_text("changed")
        proc = self.run_report("--app", app)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("app.css", proc.stderr)

    def test_mixed_builds_are_not_comparable(self):
        self.write("menu", self.samples(), build="second")
        self.write("cold", [{"event":"ready","openMillis":123}], 1)
        proc = self.run_report()
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("different builds", proc.stderr)


if __name__ == "__main__":
    unittest.main()
