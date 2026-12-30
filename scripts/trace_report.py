"""Parse only the opt-in, identity-free transport records, never raw HID data."""
from pathlib import Path
import re
import sys

QUERIES = ["battery","profile","settings","dpi_xy","dpi_colors","led_logo"]

def observe(log):
    operations = []
    for line in log.splitlines():
        if not line.startswith("keris-probe "):
            continue
        request = re.fullmatch(r"keris-probe read=(\w+) size=(64|65) allowed=true", line)
        if not request or request[1] not in QUERIES:
            raise SystemExit("Unexpected diagnostic. Review transport before acceptance.")
        operations.append([request[1],int(request[2])])
    if not operations:
        raise SystemExit("Missing transport trace")
    return operations

if __name__ == "__main__":
    ops = observe(Path(sys.argv[1]).read_text())
    names = [name for name,_ in ops]
    # Menu-only battery, full snapshot on open, manual refresh and reopen.
    if len(sys.argv) > 2 and sys.argv[2] == "--stage":
        expected = ["battery"] + QUERIES * 4
    else:
        expected = ["battery"] + QUERIES * 3
    if names != expected:
        raise SystemExit(f"Unexpected sequence: {names}")
    print(f"PASS {len(ops)} allowed query reports. No configuration or save report.")
    for index,(name,size) in enumerate(ops,1):
        print(f"{index:02} {name:12} {size} bytes")
