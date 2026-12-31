"""Exercise the shipping gate with intentionally damaged copies, never the originals."""
import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import verify_evidence as evidence

HERE = Path(__file__).resolve().parent

class EvidenceContract(unittest.TestCase):
    def test_bad_evidence_cannot_pass(self):
        path = evidence.wired.RECORD / 'wired-02/rate.jsonl'
        baseline = path.read_text().splitlines()
        for idx, bad in [(1,{"status":"unconfirmed"}), (3,{"rate":1000}), (5,{"angle":2})]:
            with self.subTest(idx=idx), tempfile.TemporaryDirectory() as scratch:
                target = Path(scratch) / "wired-02"
                target.mkdir()
                lines = baseline.copy()
                entry = json.loads(lines[idx])
                entry["data"].update(bad)
                lines[idx] = json.dumps(entry)
                (target / path.name).write_text("\n".join(lines))
                with patch.object(evidence.wired,"RECORD",Path(scratch)), contextlib.redirect_stdout(io.StringIO()):
                    with self.assertRaises((AssertionError,ValueError)):
                        evidence.verify("rate")

    def test_gates_never_run_with_assertions_optimized_out(self):
        for file in ("verify_evidence", "stage_stream", "check_apply_bridge", "check_bridge", "roundtrip"):
            with self.subTest(file=file):
                p = subprocess.run([sys.executable, HERE/(file+".py"), "not-an-executable"],
                                   env=dict(os.environ,PYTHONOPTIMIZE="1"),capture_output=True,text=True)
                self.assertNotEqual(p.returncode,0)
                self.assertIn("PYTHONOPTIMIZE", p.stderr)
                self.assertNotIn("PASS", p.stdout)

if __name__ == '__main__':
    unittest.main()
