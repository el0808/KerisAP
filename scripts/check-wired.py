"""Read one attached wired AP. Preserve only allowlisted measurements."""
import json
import os
from pathlib import Path
from trace_report import observe, QUERIES
import subprocess
import sys

if sys.argv[1:] != ["--live"]:
    raise SystemExit("Supply --live to query the connected AP once")
root = Path(__file__).resolve().parents[1]
probe = root / ".build/KerisAP.app/Contents/MacOS/keris-probe"
result = subprocess.run([probe, "--snapshot"], env={**os.environ, "KERIS_TRACE":"1"},
                        timeout=9, check=True, text=True, capture_output=True)
data = json.loads(result.stdout)
operations = observe(result.stderr)
if data["status"] != "online":
    raise SystemExit("No usable wired AP. Status: " + data["status"] + ", " + data.get("reason",""))
if [name for name,_ in operations] != QUERIES:
    raise SystemExit("Unexpected request sequence, review before acceptance")
keys = ["v","status","model","connection","battery","charging","profile","activeStage","rate",
        "dpi","dpiXY","dpiColors","debounce","snap","angle","idle","low","light","firmware","receiverFirmware"]
record = {"queries":operations,"reading":{k:data.get(k) for k in keys}}
print(json.dumps(record,ensure_ascii=False,indent=2))
