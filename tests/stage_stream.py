"""Exercise the actual Swift + UniFFI diagnostic with a changing HID fixture."""
from pathlib import Path
import json
import os
import selectors
import subprocess
import sys

if not __debug__:
    raise SystemExit("Validation needs Python assertions. Unset PYTHONOPTIMIZE and omit -O.")
import tempfile

root = Path(__file__).resolve().parents[1]
binary = Path(sys.argv[1] if len(sys.argv) > 1 else ".build/KerisAP.app/Contents/MacOS/keris-probe")
source = json.loads((root / "device/tests/fixtures/online.json").read_text())

def sample(proc):
    assert proc.poll() is None, "stage reader stopped early"
    proc.stdin.write(b"?")
    proc.stdin.flush()
    with selectors.DefaultSelector() as sel:
        sel.register(proc.stdout, selectors.EVENT_READ)
        assert sel.select(2), "stage query blocked"
        return os.read(proc.stdout.fileno(), 2)

with tempfile.TemporaryDirectory(prefix="keris-stage-") as tmp:
    fixture = Path(tmp) / "online.json"
    def set_stage(stage, profile=1, selector=0):
        packet = source["replies"]["profile"][0].split()
        packet[2], packet[10], packet[11] = (f"{x:02x}" for x in (selector, profile-1, stage))
        source["replies"]["profile"][0] = " ".join(packet)
        fixture.write_text(json.dumps(source))
    set_stage(2)
    cmd = [binary, "--stage-stream", "--replay", fixture]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.PIPE, stderr=subprocess.PIPE,
                          env=dict(os.environ, KERIS_TRACE="1")) as proc:
        try:
            first = sample(proc)
            assert first == bytes([1,2]), f"no physical-stage feed, got {first!r}"
            set_stage(3)
            assert sample(proc) == bytes([1,3])
            set_stage(2,5)
            assert sample(proc) == bytes([5,2])
            for args in [(0,), (5,), (1,6), (1,1,9)]:
                set_stage(*args)
                assert sample(proc) == bytes([0,0]), args
            fixture.unlink()
            assert sample(proc) == bytes([0,0])
            proc.stdin.close()
            assert proc.wait(timeout=2) == 0
            queries = proc.stderr.read().decode().splitlines()
            assert len(queries) == 7 and all("read=profile " in s and "allowed=true" in s for s in queries), queries
        finally:
            if proc.poll() is None: proc.kill()
    for extra in (["--stage-stream", "--replay"], ["--stage-stream","--replay",fixture,"--apply"]):
        bad = subprocess.run([binary, *extra], input=b"?", capture_output=True, timeout=3)
        assert bad.returncode == 2 and not bad.stdout, bad
print("PASS live stage semantics via replay, one profile query per request, invalid frames and closed stream")
