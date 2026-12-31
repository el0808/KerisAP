"""Replay cost only: no HID traffic, no claim about full-application CPU."""
import resource
import statistics
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
helper = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'.build/KerisAP.app/Contents/MacOS/keris-probe'
cmd = [helper,'--stage-stream','--replay',root/'device/tests/fixtures/online.json']
def cpu():
    r = resource.getrusage(resource.RUSAGE_CHILDREN)
    return r.ru_utime + r.ru_stime
n=320
times=[]
for _ in range(3):
    t=cpu()
    p = subprocess.run(cmd,input=b'?'*n,capture_output=True,check=True,timeout=15)
    times.append((cpu()-t)*1e3/n)
    if p.stdout != bytes([1,2])*n:
        raise SystemExit("Unexpected profile or stage during replay")
print("Median CPU %.4f ms/sample over 3 × %d profile reads (replay, startup included)" %
      (statistics.median(times),n))
