"""Accept only complete read cycles and bounded, independent profile observations."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from trace_report import QUERIES, observe, verify_sequence

def trace(*groups):
    return "\n".join("keris-probe read="+name+" size=65 allowed=true" for group in groups for name in group)
menu=["battery"]
sample=["profile"]

class TraceTest(unittest.TestCase):
    def test_old_menu_plus_open_refresh_reopen(self):
        self.assertEqual(verify_sequence(observe(trace(menu,QUERIES,QUERIES,QUERIES))),0)

    def test_two_stage_changes_with_variable_profile_read_counts(self):
        log=trace(menu,QUERIES,sample,sample,QUERIES,sample,QUERIES,sample)
        self.assertEqual(verify_sequence(observe(log),stage=True),4)

    def test_old_manual_refresh_stage_observation(self):
        self.assertEqual(verify_sequence(observe(trace(menu,QUERIES,QUERIES,QUERIES,QUERIES)),stage=True),0)

    def test_incomplete_or_interleaved_snapshot_is_invalid(self):
        for events in [QUERIES[:-1],QUERIES[:2]+sample+QUERIES[2:], ['dpi_xy'],['profile']]:
            with self.subTest(events=events),self.assertRaises(SystemExit):
                verify_sequence(observe(trace(menu,QUERIES,events,QUERIES)))

    def test_rejected_or_foreign_reports_fail_even_between_reads(self):
        for line in ['keris-probe write=rate size=65 allowed=true','keris-probe read=foo size=65 allowed=true',
                     'keris-probe read=profile size=65 allowed=false','keris-probe save=true']:
            with self.subTest(line=line), self.assertRaises(SystemExit):
                observe(trace(menu,QUERIES)+"\n"+line)

if __name__=='__main__':
    unittest.main()
