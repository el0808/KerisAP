"""No live commands. Prove the packaged helper cannot confuse apply, replay and read-only."""
from pathlib import Path
import json
import subprocess
import sys

if not __debug__:
    raise SystemExit("Validation needs Python assertions. Unset PYTHONOPTIMIZE and omit -O.")

root = Path(__file__).resolve().parents[1]
binary = Path(sys.argv[1]).resolve()
fixture = root / "device/tests/fixtures/rate.json"
args = ["--apply","--replay",str(fixture)]

def invoke(op, body=b""):
    return subprocess.run([binary,*op],input=body,capture_output=True,timeout=5)

def rejected(op, body=b""):
    p = invoke(op,body)
    assert p.returncode == 2 and not p.stdout, (op,p)

def reply(p):
    assert not p.returncode and len(p.stdout.splitlines())==1, p
    return json.loads(p.stdout)

baseline = reply(invoke(["--replay",str(fixture)]))
assert baseline["rate"] == 1000 and baseline["replay"] is True
def request(changes):
    return json.dumps({"v":1,"baseline":baseline,"changes":changes}).encode()

if len(sys.argv) > 2 and sys.argv[2] == "--readonly":
    rejected(args,request({"rate":500}))
    print("PASS no configuration operation in read-only bridge")
    raise SystemExit

success = reply(invoke(args,request({"rate":500})))
assert success["status"] == "saved" and success["snapshot"]["rate"] == 500 and success["snapshot"]["replay"], success
assert success["applied"] == ["rate"] and not success["pending"],success
for op in (["--apply","--replay"],[*args,"--snapshot"], ["--apply","--replay",""]):
    rejected(op,request({"rate":500}))
assert reply(invoke(args,b"a" * 16385))["reason"] == "invalid"
for data in (b"",b"\x80"):
    rejected(args,data)
for changes in ({"buttons":{"1":"x"}},{"firmware":0},{"raw":"1207"},{"activeStage":False},{"rate":135}):
    data = reply(invoke(args,request(changes)))
    assert data["status"] in ("conflict","failed","blocked","invalid") and not data["applied"], data
bad = reply(invoke(["--apply","--replay",str(root / ".build/absent.json")],request({"rate":500})))
assert bad["status"] in ("failed","blocked","conflict") and not bad["applied"], bad
print("PASS typed apply through Swift + UniFFI, replay-only, no arbitrary commands or fallback")
