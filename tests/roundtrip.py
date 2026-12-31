"""Acceptance driver tests use no attached hardware."""
import copy
import sys

if not __debug__:
    raise SystemExit("Validation needs Python assertions. Unset PYTHONOPTIMIZE and omit -O.")
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import wired_roundtrip as test

class TestWired(unittest.TestCase):
    def setUp(self):
        self.state = copy.deepcopy(test.ORIGINAL)
        self.state.update(id="test",replay=False,capabilities={"writable":list(test.TRIALS)})
        self.port = ("sample","port","one")
        self.events = []
        self.events_on_write = []
        self.confirmed = True
    def identity(self):
        return self.port
    def read(self):
        return copy.deepcopy(self.state)
    def submit(self,base,change):
        assert len(change)==1
        field=next(iter(change))
        self.events_on_write.append(change)
        self.state=test.after(base,field,change[field])
        return {"status":"saved" if self.confirmed else "unconfirmed","snapshot":self.read(),
                "applied":["dpi.1" if field=="dpi" else field],"pending":[]},test.audit(field)
    def log(self,mark,data):
        self.events.append(mark)
    def round(self,field):
        return test.Round(field,self.read,self.identity,self.submit,self.log)
    def test_both_writes_recheck_the_profile(self):
        for field in test.TRIALS:
            trace = test.audit(field)
            positions = [i for i, row in enumerate(trace) if " write=" in row]
            self.assertEqual(positions,[7,15])
            for i in positions:
                self.assertEqual(trace[i-1],"keris-probe read=profile size=65 allowed=true")

    def test_test_replug_restore(self):
        for field in test.TRIALS:
            with self.subTest(field=field):
                self.setUp()
                run=self.round(field)
                run.begin()
                self.assertEqual(self.events_on_write,[{field:test.TRIALS[field]}])
                self.port=("sample","port","two")
                run.finish()
                self.assertEqual(len(self.events_on_write),2)
                self.assertEqual(test.settings(self.read()),test.settings(test.ORIGINAL))
                self.assertEqual(self.events[-1],"restored")
    def test_changed_original_never_sent(self):
        self.state["activeStage"]=3
        with self.assertRaises(test.Stop): self.round("rate").begin()
        self.assertFalse(self.events_on_write)
    def test_wrong_unit_or_missing_disconnect(self):
        for identity in [("other","port","two"),("sample","another","two"),("sample","port","one")]:
            self.setUp()
            run=self.round("rate"); run.begin()
            self.port=identity
            with self.assertRaises(test.Stop): run.finish()
            self.assertEqual(len(self.events_on_write),1)
    def test_no_automatic_retry(self):
        self.confirmed=False
        with self.assertRaises(test.Stop): self.round("rate").begin()
        self.assertEqual(len(self.events_on_write),1)
    def test_no_unauthorized_key(self):
        for k in ("firmware","buttons","light","debounce"):
            with self.assertRaises(test.Stop): self.round(k)
        self.assertFalse(self.events_on_write)
    def test_readback_changed_unrelated_value(self):
        run=self.round("rate")
        run.begin()
        self.state["low"]=20
        self.port=("sample","port","two")
        with self.assertRaises(test.Stop): run.finish()
        self.assertEqual(len(self.events_on_write),1)
if __name__=="__main__":unittest.main()
