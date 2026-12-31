"""Only expose the capabilities whose saved, reconnected and restored observations agree."""
import json
import re
import sys

if not __debug__:
    raise SystemExit("Validation needs Python assertions. Unset PYTHONOPTIMIZE and omit -O.")
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import wired_roundtrip as wired

def fields():
    gate=(wired.ROOT/"device/src/verified.rs").read_text()
    return re.findall(r'"(\w+)"',gate)

def verify(field):
    path=wired.RECORD/"wired-02"/(field+".jsonl")
    events=[json.loads(line) for line in path.read_text().splitlines()]
    assert [e["event"] for e in events]==["before","receipt","readback","reconnected","receipt","restored"]
    assert [e["time"] for e in events]==sorted(e["time"] for e in events)
    start,sent,read,reconnected,restore,end=[e["data"] for e in events]
    assert field==start["field"] and field in wired.TRIALS
    assert start["trial"]==wired.TRIALS[field]
    before=wired.settings(wired.ORIGINAL)
    assert start["original"]==end==before
    assert read==reconnected==wired.after(before,field,start["trial"])
    assert wired.after(read,field,start["restore"])==before
    for action in sent,restore:
        assert action["trace"]==wired.audit(field, archived_02=True)
        assert action["keys"]==["dpi.1" if field=="dpi" else field] and action["status"]=="saved"
    print("PASS",field,"one target, verified readback, save, different USB session, restored, reread")

if __name__=="__main__":
    keys=sys.argv[1:] or fields()
    if not keys: raise SystemExit("No verified fields")
    assert len(set(keys))==len(keys) and set(keys)<=set(wired.TRIALS)
    for name in keys:verify(name)
